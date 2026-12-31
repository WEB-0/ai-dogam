/* 100번 맘바. 바깥 기준은 셋이다: tools/train/memory.py 의 식이 같은 가중치로 낸 값(tests/memory.json), 상태 공간 방정식을 잘게 나누어 푼 값, 하나씩 세어 본 짝의 수 */
import { expect, test } from 'vitest';
import type { Packed } from '../src/kit/nn';
import { left, LONG, longer, Mamba, merge, pairs, rounds, type Word } from '../src/sims/mamba/algo';
import { best, Machine, type Reads } from '../src/worlds/memory/cells';
import { LENGTH, move, PLACES, tale, truth, type Line } from '../src/worlds/memory/tale';
import measured from '../src/worlds/memory/measured.json';
import packed from '../src/worlds/memory/mamba.json';
import plain from '../src/worlds/memory/still.json';
import lstm from '../src/worlds/memory/lstm.json';
import ref from './memory.json';

const A = new Mamba(packed as Packed), Z = new Mamba(plain as Packed, 8), G = new Machine('lstm', lstm as Packed);
const S = tale(16), FAR = longer(S, 16), LOST = longer(S.with(0, move(0, 6)), 16), N = measured.blocks.mamba, from = [0, N[0], N[0] + N[1]];
const said = (m: Reads, lines: readonly Line[], at = lines.length - 1) => m.answer(m.read(lines)[3 * at + 2]).map((p) => PLACES[best(p)]);
const right = (lines: readonly Line[], at = lines.length - 1) => truth(lines, at).map((to) => PLACES[to]);
/** 사람 p 를 맡은 칸에 써넣는 비율의 평균 */
const into = (w: Word, p: number) => w.write.slice(from[p], from[p] + N[p]).reduce((a, b) => a + b) / N[p];

test('기억과 답이 파이썬의 식과 같다', () => {
	let far = 0;
	for (const [m, list] of [[A, ref.mamba], [Z, ref.still]] as const) for (const s of list) {
		const lines = Array.from({ length: LENGTH }, (_, t) => ({ words: s.words.slice(3 * t, 3 * t + 3) as unknown as Line['words'], who: -1, to: -1 })), last = m.read(lines).at(-1)!;
		s.h.forEach((v, j) => { far = Math.max(far, Math.abs(last.out[j] - v)); });
		m.answer(last).forEach((row, i) => { const q = s.z.slice(8 * i, 8 * i + 8).map((v) => Math.exp(v)), sum = q.reduce((a, b) => a + b); row.forEach((v, k) => expect(Math.abs(v - q[k] / sum)).toBeLessThan(5e-3)); });
	}
	console.log('파이썬과의 가장 큰 차', far.toExponential(1)); expect(far).toBeLessThan(5e-5);
});
test('한꺼번에 읽은 기억이 차례로 읽은 기억과 같다', () => {
	let far = 0;
	for (const lines of [S, tale(3), FAR, LOST]) {
		const plan = A.plan(lines), steps = A.run(plan), all = merge(plan); expect(all.length - 1).toBe(rounds(plan.length));
		all.at(-1)!.forEach((h, i) => h.forEach((v, j) => { far = Math.max(far, Math.abs(v - steps[i].out[j])); }));
		/* r번 합치면 자기까지 2^r 낱말만 읽은 기억이다 */
		all.forEach((h, r) => { for (const i of [0, 5, 17, plan.length - 1]) A.run(plan.slice(Math.max(0, i + 1 - 2 ** r), i + 1)).at(-1)!.out.forEach((v, j) => expect(Math.abs(v - h[i][j])).toBeLessThan(1e-9)); });
	}
	console.log('차례로 읽은 것과의 가장 큰 차', far.toExponential(1)); expect(far).toBeLessThan(1e-12); expect([18, 36, 360].map(rounds)).toEqual([5, 6, 9]);
});
test('할 일의 수', () => {
	const count = (n: number) => { let c = 0; for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) c++; return c; };
	for (const n of [1, 18, 36, 360]) expect(pairs(n)).toBe(count(n));
	expect([18, 36, 360].map(pairs)).toEqual([171, 666, 64980]); expect((666 / 171).toFixed(1)).toBe('3.9');
});
test('써넣는 비율 g 는 dh/ds = v − h 를 Δ = softplus(z) 만큼 푼 것과 같다', () => {
	const plan = A.plan(S), run = A.run(plan);
	for (const i of [4, 7, 16, 19, 34]) for (let j = 0; j < A.n; j++) {
		const g = plan[i].write[j], v = plan[i].fresh[j], d = Math.log1p(g / (1 - g)) / 400, f = (x: number) => v - x; let h = run[i - 1].out[j];
		for (let k = 0; k < 400; k++) { const a = f(h), b = f(h + (d * a) / 2), c = f(h + (d * b) / 2), e = f(h + d * c); h += (d / 6) * (a + 2 * b + 2 * c + e); }
		expect(Math.abs(h - run[i].out[j])).toBeLessThan(1e-6);
	}
});
test('무엇을 써넣는가: 이름과 곳은 많이, 풍경은 거의 안', () => {
	const sum = { name: 0, place: 0, view: 0 }, num = { name: 0, place: 0, view: 0 };
	for (let s = 1; s <= 200; s++) { const lines = tale(s), plan = A.plan(lines); lines.forEach((l, t) => [0, 1, 2].forEach((w) => {
		if (l.who < 0) { sum.view += Math.max(...[0, 1, 2].map((p) => into(plan[3 * t + w], p))); num.view++; } else if (w < 2) { const k = w ? 'place' : 'name'; sum[k] += into(plan[3 * t + w], l.who); num[k]++; }
	})); }
	const by = { name: sum.name / num.name, place: sum.place / num.place, view: sum.view / num.view }; console.log('써넣는 비율', by);
	expect(by.name).toBeGreaterThan(0.4); expect(by.place).toBeGreaterThan(0.5); expect(by.view).toBeLessThan(0.03);
	/* 고르지 않는 기계는 어느 낱말이나 같다 */
	const z = Z.plan(S); for (let j = 0; j < 24; j++) { const v = z.map((w) => w.write[j]); expect(Math.max(...v) - Math.min(...v)).toBeLessThan(1e-12); }
	expect(Math.round((z[0].write.reduce((a, b) => a + b) / 24) * 100)).toBe(9);
});
test('해 보기에 적은 말', () => {
	S.forEach((_, at) => truth(S, at).forEach((to, p) => { if (to >= 0) expect(said(A, S, at)[p]).toBe(PLACES[to]); }));
	expect(right(S)).toEqual(['시장', '병원', '공원']); expect(said(Z, S)).toEqual(['공원', '병원', '공원']); expect(S.some((l) => l.words[0] === '바람이')).toBe(true);
	expect(FAR.length).toBe(LONG); for (const m of [A, G]) expect(said(m, FAR)).toEqual(right(FAR));
	expect(said(A, LOST)[0]).toBe('놀이터'); expect(said(A, LOST).slice(1)).toEqual(right(LOST).slice(1)); expect(said(G, LOST)).toEqual(right(LOST)); expect(right(LOST)[0]).toBe('빵집');
	/* 민수 칸은 뒤로 갈수록 옅어지기만 한다 */
	const plan = A.plan(LOST), stay = [11, 29, 59, 119].map((t) => left(plan, t, 0, N[0])); console.log('첫 문장의 몫', stay.map((v) => v.toFixed(2)).join(' ')); for (let i = 1; i < 4; i++) expect(stay[i]).toBeLessThan(stay[i - 1]);
});
test('여기까지만 된다에 적은 말', () => {
	for (const c of measured.mamba) expect(Math.min(...c)).toBeGreaterThan(0.999);
	const p = (v: number) => Math.round(v * 100), { fade, long, mamba36 } = measured;
	for (const k of ['mamba', 'lstm', 'rnn', 'still'] as const) expect(fade[k].at(-1)).toBe(long[k]);
	expect([long.mamba, long.lstm, mamba36.long].map(p)).toEqual([77, 99, 73]); expect(Math.abs(mamba36.weights / 5124 - 1)).toBeLessThan(0.02);
	/* 싣는 기계도 열 대의 평균만큼 맞힌다 */
	let ok = 0; for (let s = 1; s <= 300; s++) { const l = longer(tale(s), s); if (said(A, l)[0] === PLACES[l[0].to]) ok++; } console.log('싣는 맘바가 120문장 뒤에 맞힌 이야기', ok, '/ 300'); expect(Math.abs(ok / 300 - long.mamba)).toBeLessThan(0.08);
	/* 민수가 가만히 있는 동안, 민수 칸에서 빠져나간 만큼에 견주어 같은 부호로 다시 들어온 양. LSTM 은 1을 넘고 맘바는 0에 가깝다 */
	const back = (m: Reads, n: number) => { let out = 0, add = 0; for (let s = 1; s <= 30; s++) { const st = m.read(longer(tale(s), s, 60)); for (let i = 3; i < st.length; i++) for (let j = 0; j < n; j++) { const old = (st[i - 1].line ?? st[i - 1].out)[j]; out += (1 - st[i].keep![j]) * Math.abs(old); add += st[i].write![j] * st[i].fresh![j] * Math.sign(old); } } return add / out; };
	const [l, m] = [back(G, measured.blocks.lstm[0]), back(A, N[0])]; console.log('다시 채운 비율  LSTM', l.toFixed(2), ' 맘바', m.toFixed(2)); expect(l).toBeGreaterThan(1); expect(Math.abs(m)).toBeLessThan(0.4);
}, 60000);
