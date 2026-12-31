import { describe, expect, test, vi } from 'vitest';
import { rng } from '#kit/rng.ts';
import { unpack, type Packed } from '#kit/nn.ts';
import { Gpt } from '../src/worlds/story/model.ts';
import { ADD, ANS, EOS, MUL, NUM, SUB, VOCAB, amiss, distract, held, luck, make, miscount, problem, read, sentence, slip, value, votes, writer, type Problem, type Say, type Step, type Thing } from '../src/sims/chain-of-thought/algo.ts';
import { FIRST, HOME, HOME_RUNS, TRICK } from '../src/sims/chain-of-thought/first.ts';
import RATES from '../src/sims/chain-of-thought/rates.json';
import chainFile from '../src/sims/chain-of-thought/chain.json';
import directFile from '../src/sims/chain-of-thought/direct.json';
import ref from './chain-of-thought.ref.json';

vi.setConfig({ testTimeout: 60000 });   // 모델을 수백 번 돌리므로, 다른 일이 함께 도는 컴퓨터에서는 5초를 넘긴다
const open = (f: unknown) => new Gpt(unpack(f as Packed), 4), gpt = { chain: open(chainFile), direct: open(directFile) };
type Row = { says: Say[]; thing: Thing; ids: number[]; answer: number; right: [number, number, number, number][][]; greedy: Record<'chain' | 'direct', number[]>; score: Record<'chain' | 'direct', number[]> };
const rows = ref.rows as unknown as Row[], WHO = ['chain', 'direct'] as const, step = ([a, op, b, c]: readonly number[]): Step => ({ a, op, b, c });
/** 화면과 같은 차례로 뽑은 답 */
const draw = (who: 'chain' | 'direct', p: Problem, seed: number, n = 30) => { const on = writer(gpt[who], p.ids); return Array.from({ length: n }, (_, k) => on(luck(seed, k))); };
const at = (o: { steps: number; seed: number }, trap = false) => { const q = problem(rng(o.steps * 1000 + o.seed), o.steps); return trap ? distract(q, rng(o.seed)) : q; };

describe('문제와 풀이를 만드는 규칙 (파이썬과 같다)', () => {
	test('조각, 문제, 답, 맞는 풀이, 남겨 둔 문제', () => {
		expect(VOCAB).toEqual(ref.vocab);
		for (const r of rows) {
			const p = make(r.says, r.thing);
			expect([p.ids, p.answer, held(p.ids)]).toEqual([r.ids, r.answer, true]);
			for (const w of r.right) { expect(p.right).toContainEqual(w.map(step)); expect(slip(p, w.map(step))).toBe(-1); }
		}
	});
	test('줄인 가중치로 낸 점수와 1등 조각만 쓴 풀이가 PyTorch 와 같다', () => {
		for (const r of rows) for (const who of WHO) {
			const z = gpt[who].forward(r.ids, { last: true, attn: false }).logits[0];
			r.score[who].forEach((v, i) => expect(Math.abs(z[NUM + i] - v)).toBeLessThan(2e-3));
			expect(writer(gpt[who], r.ids)(null)).toEqual(r.greedy[who]);
		}
	});
	test('새로 만든 문제는 걸음 수가 맞고, 어떻게 풀어도 답이 하나이며, 배우지 않은 것이다', () => {
		for (let i = 0; i < 200; i++) {
			const steps = (i % 5) + 1, p = problem(rng(i), steps), q = distract(p, rng(i));
			expect(p.right[0].length).toBe(steps);
			for (const w of p.right) { let last: number | undefined; for (const s of w) { expect(s.c).toBe(s.op === MUL ? s.a * s.b : s.op === ADD ? s.a + s.b : s.a - s.b); last = s.c; } expect(last).toBe(p.answer); }
			expect([q.answer, q.right, held(p.ids), held(q.ids)]).toEqual([p.answer, p.right, true, true]);
			expect(q.ids.length).toBeGreaterThan(p.ids.length);
		}
	});
	test('글로 옮기면 띄어쓰기가 맞는다', () => {
		const p = make([['boxes', 0, [3, 4]], ['share', 0, [2, 3]], ['bags', 0, [2, 5]]], '감자');
		expect(sentence(p.ids).map((x) => x[0]).join('')).toBe('상자 3개에 감자가 4개씩 들어 있다. 친구 2명에게 3개씩 주었다. 5개씩 든 봉지를 2개 더 샀다. 이제 감자는 몇 개일까?');
		expect(sentence(p.ids).filter((x) => x[1]).map((x) => x[0])).toEqual(['3', '4', '2', '3', '5', '2']);
	});
	test('풀이를 읽고 처음 틀린 줄을 찾는다', () => {
		const p = make([['boxes', 0, [3, 4]], ['less', 0, [5]]], '사과'), n = (...v: number[]) => v.map((x) => (x < 0 ? -x : NUM + x)), eq = 7;
		const good = read([...n(3), MUL, ...n(4), eq, ...n(12), ...n(12), SUB, ...n(5), eq, ...n(7), ANS, ...n(7), EOS]);
		expect([good.answer, slip(p, good.steps)]).toEqual([7, -1]);
		expect(slip(p, [step([4, ADD, 4, 8]), step([8, ADD, 4, 12]), step([12, SUB, 5, 7])])).toBe(-1);      // 곱하지 않고 여러 번 더해도 맞다
		expect(slip(p, [step([4, MUL, 3, 12]), step([12, SUB, 5, 7])])).toBe(-1);                               // 앞뒤를 바꾸어 곱해도 맞다
		expect(slip(p, [step([3, MUL, 4, 12]), step([12, SUB, 5, 8])])).toBe(1);
		expect(slip(p, [step([3, MUL, 4, 12])])).toBe(1);                                                       // 걸음을 빼먹었다
		expect([miscount(step([12, SUB, 5, 8])), miscount(step([12, ADD, 5, 17]))]).toEqual([true, false]);
		expect([[[3, MUL, 4, 12], [12, SUB, 5, 8]], [[3, MUL, 4, 12], [13, SUB, 5, 7]], [[3, MUL, 4, 12], [12, SUB, 4, 8]], [[3, MUL, 4, 12], [12, ADD, 5, 17]], [[4, MUL, 3, 14]], [[3, MUL, 4, 12], [12, SUB, 5, 7]]].map((w) => amiss(p, w.map(step)))).toEqual([[4], [0], [2, 4], [0, 2, 4], [4], []]);   // 어긋난 숫자만 짚는다
		expect(votes([7, 8, 7, null, 8, 7])).toEqual([[7, 3], [8, 2], [null, 1]]);
	});
});

describe('화면에 나오는 숫자', () => {
	const poll = (runs: readonly (readonly number[])[], n = 30) => votes(runs.slice(0, n).map((x) => read(x).answer)), home = at(HOME), runs = { chain: draw('chain', home, HOME.seed), direct: draw('direct', home, HOME.seed) };
	/** 풀이의 at 번째 조각을 v 로 고치고 나머지는 1등 조각으로 이어 쓴 것 */
	const mend = (p: Problem, text: readonly number[], i: number, v: number) => read(writer(gpt.chain, p.ids)(null, [...text.slice(0, i), NUM + v]));
	test('첫 화면에 담아 둔 풀이는 모델이 낸 것과 같다', () => expect(runs).toEqual(HOME_RUNS));
	test('해 보기 1, 2: 처음 뽑은 풀이는 틀리지만 서른 번 뽑아 투표하면 맞는다', () => {
		const one = read(runs.chain[0]);
		expect([home.answer, one.answer, one.steps[3].c, one.steps[4], read(runs.direct[0]).answer]).toEqual([21, 26, 21, { a: 21, op: ADD, b: 5, c: 26 }, 22]);
		expect(poll(runs.chain)).toEqual([[21, 15], [26, 6], [19, 4], [17, 2], [14, 1], [23, 1], [27, 1]]);
		expect([poll(runs.direct)[0], poll(runs.chain, 20)[0], poll(runs.direct, 20)[0]]).toEqual([[22, 12], [21, 9], [23, 8]]);
	});
	test('해 보기 3: 첫 줄의 14를 고치면 답도 그만큼 달라진다', () => {
		expect(value(runs.chain[19][4])).toBe(14);
		for (const v of [11, 12, 15, 16, 17, 18, 19]) expect(mend(home, runs.chain[19], 4, v).answer).toBe(21 + v - 14);
	});
	test('해 보기 4: 상관없는 숫자를 끼우면 스물여덟 번이 같은 답으로 틀리고, 빼면 모두 맞는다', () => {
		const q = at(TRICK, true);
		expect(sentence(q.ids).map((x) => x[0]).join('')).toContain('그중 2개는 아주 크다.');
		expect([q.answer, poll(draw('chain', q, TRICK.seed)), poll(draw('chain', at(TRICK), TRICK.seed))]).toEqual([20, [[22, 28], [18, 2]], [[20, 30]]]);
	});
	test('셈하는 횟수마다 처음 내는 문제는 풀이를 적어야만 투표로 맞는다', () => {
		for (const steps of [2, 3, 4, 5] as const) {
			const o = { steps, seed: FIRST[steps] }, p = at(o);
			for (const n of [20, 30]) expect([steps, n, poll(draw('chain', p, o.seed), n)[0][0] === p.answer, poll(draw('direct', p, o.seed), n)[0][0] === p.answer]).toEqual([steps, n, true, false]);
		}
	});
	test('예상하기: 첫 줄의 결과를 고치면 거의 언제나 고친 숫자를 이어 써서 답까지 틀린다', () => {
		let all = 0, used = 0, wrong = 0;
		for (let i = 0; i < 90; i++) {
			const steps = 2 + (i % 3), p = at({ steps, seed: 300 + i }), text = writer(gpt.chain, p.ids)(null), w = read(text), c = w.steps[0].c + (i % 2 ? 2 : 3);
			if (slip(p, w.steps) >= 0 || w.steps[1].a !== w.steps[0].c) continue;      // 맞게 적은 풀이 가운데 다음 줄이 바로 이어 쓰는 것만
			const again = mend(p, text, 4, c);
			all++; used += +(again.steps[1]?.a === c); wrong += +(again.answer !== p.answer);
		}
		expect(all).toBeGreaterThan(30);
		expect([used / all > 0.9, wrong / all > 0.9]).toEqual([true, true]);
	});
	test('답만 적는 모델은 맞는 답 둘레를 어림한다', () => {
		let all = 0, near = 0, hit = 0;
		for (let i = 0; i < 24; i++) { const p = at({ steps: 2 + (i % 4), seed: 500 + i }); for (const x of draw('direct', p, i, 10)) { const d = Math.abs((read(x).answer ?? 999) - p.answer); all++; near += +(d <= 3); hit += +(d === 0); } }
		expect([near / all > 0.85, hit / all < 0.45]).toEqual([true, true]);
	});
	test('미리 센 비율은 이 가중치로 센 것이고, 투표를 하면 오르되 함정에서는 오르지 않는다', () => {
		expect([RATES.problems, ...(['chain', 'direct', 'trap'] as const).map((k) => RATES[k].map((v) => v.length))]).toEqual([400, ...Array(3).fill([30, 30, 30, 30, 30])]);
		for (let k = 1; k < 5; k++) {
			const [c, d, t] = [RATES.chain[k], RATES.direct[k], RATES.trap[k]];
			expect(c[29]).toBeGreaterThan(c[0] + 5);
			for (let n = 0; n < 30; n++) { expect(c[n]).toBeGreaterThan(d[n]); expect(t[n]).toBeLessThan(15); }
			if (k) expect(c[29]).toBeLessThan(RATES.chain[k - 1][29]);
		}
		const won = { one: 0, many: 0 }, N = 24;
		for (let i = 0; i < N; i++) { const p = problem(rng(4 * 100000 + i), 4), a = draw('chain', p, i); won.one += a.filter((x) => read(x).answer === p.answer).length / 30 / N; won.many += +(poll(a)[0][0] === p.answer) / N; }
		expect(Math.abs(won.one * 100 - RATES.chain[3][0])).toBeLessThan(12);
		expect(Math.abs(won.many * 100 - RATES.chain[3][29])).toBeLessThan(15);
	});
});
