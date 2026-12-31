/* DPO 편의 셈. 바깥 기준은 tools/train/dpo_ref.py 가 만든 dpo.ref.json (논문의 손실을 PyTorch 자동 미분으로 끝까지 줄인 것)과,
   채점 모델을 거치는 RLHF 편의 셈(scikit-learn, PyTorch 와 견준 것. align.test.ts). */
import { describe, expect, it } from 'vitest';
import { rng } from '../src/kit/rng';
import { ANSWERS, COMMON, FIRST, PAIRS, better, type Person } from '../src/worlds/align/answers';
import { RIDGE, chase, correct, grade, learn, type Pick } from '../src/worlds/align/model';
import { agree, answers, big, direct, fold, frame, loss, next, nudge, roads, says, spread, summon, tick } from '../src/sims/dpo/algo';
import ref from './dpo.ref.json';

const far = (a: readonly number[], b: readonly number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
const by = (who: Person): Pick[] => PAIRS.map(([a, b]) => { const win = better(who, a, b); return { win, lose: win === a ? b : a }; });
const duel = (order: readonly number[]): Pick[] => PAIRS.map(([a, b]) => (order.indexOf(a) < order.indexOf(b) ? { win: a, lose: b } : { win: b, lose: a }));
const perm = (a: number[]): number[][] => (a.length < 2 ? [a] : a.flatMap((x, i) => perm([...a.slice(0, i), ...a.slice(i + 1)]).map((t) => [x, ...t])));
/** 맞는 답(1, 3, 5)을 틀린 답(0, 2)보다 좋아하는 취향 예순 가지 */
const orders = perm([1, 3, 5]).flatMap((R) => perm([0, 2]).flatMap((W) => [1, 2, 3, 4, 5].map((e) => [...R, ...W].toSpliced(e, 0, 4))));
/** 아무렇게나 고르는 사람 */
const random = (seed: number, n: number, pool = 8): Pick[] => { const r = rng(seed); return Array.from({ length: n }, () => { const win = r.int(pool), lose = (win + 1 + r.int(pool - 1)) % pool; return { win, lose }; }); };
const BETAS = [0.25, 0.5, 1, 2];
const whole = (theta: readonly number[], picks: readonly Pick[], beta: number) => loss(answers(theta), picks, beta) + (RIDGE / 2) * beta * beta * theta.reduce((s, v) => s + v * v, 0);

describe('고른 것에서 바로 배우기', () => {
	it('PyTorch 로 논문의 손실을 줄인 것과 확률도 손실도 같다', () => {
		expect(ref.length).toBe(44);
		for (const c of ref) {
			const picks = c.picks.map(([win, lose]) => ({ win, lose })), p = answers(direct(picks, c.beta));
			expect(far(p, c.p), `${picks.length}번, β ${c.beta}`).toBeLessThan(2e-6);
			expect(Math.abs(loss(p, picks, c.beta) - c.loss)).toBeLessThan(2e-5);
		}
	});
	it('다 배운 자리에서는 어느 쪽으로 움직여도 손실이 커진다', () => {
		for (const beta of BETAS) for (const picks of [by('steps'), random(3, 30)]) {
			const t = direct(picks, beta), low = whole(t, picks, beta);
			for (let k = 0; k < t.length; k++) for (const d of [-0.01, 0.01]) expect(whole(t.map((v, i) => (i === k ? v + d / beta : v)), picks, beta)).toBeGreaterThan(low);
		}
	});
	it('한 걸음은 수치 미분으로 구한 기울기를 따라가고, 되풀이하면 같은 곳에 닿는다', () => {
		const picks = by('steps'), beta = 0.5;
		let t: number[] = direct([], beta).map((_, k) => 0.1 * k - 0.3);
		const step = nudge(t, picks, beta, 1).map((v, k) => v - t[k]), h = 1e-5;
		for (let k = 0; k < t.length; k++) { const up = whole(t.map((v, i) => (i === k ? v + h : v)), picks, beta), down = whole(t.map((v, i) => (i === k ? v - h : v)), picks, beta); expect(step[k]).toBeCloseTo(-(up - down) / (2 * h), 5); }
		for (let i = 0; i < 4000; i++) t = nudge(t, picks, beta, 0.2);
		expect(far(answers(t), answers(direct(picks, beta)))).toBeLessThan(1e-9);
	});
	it('예순 번까지 아무렇게나 골라도 끝까지 배운다', () => {
		for (let seed = 1; seed <= 40; seed++) for (const beta of BETAS) { const picks = random(seed, 60), t = direct(picks, beta); expect(far(nudge(t, picks, beta, 1), t)).toBeLessThan(1e-9); }
	});
});

describe('드러나야 할 사실', () => {
	const grows = (picks: Pick[], beta: number) => picks.every((q, i) => spread(answers(direct(picks.slice(0, i + 1), beta)), q) > spread(answers(direct(picks.slice(0, i), beta)), q));
	it('나은 쪽을 고를 때마다 그 두 답의 차이가 바로 벌어진다', () => {
		for (const beta of [0.25, 1, 2]) for (const o of orders) expect(grows(duel(o), beta)).toBe(true);
		for (let seed = 1; seed <= 150; seed++) expect(grows(random(seed, 15), 1), `씨앗 ${seed}`).toBe(true);
	});
	it('β = 1 ÷ 세기이면 채점 모델을 거친 RLHF 와 같은 곳에 닿는다', () => {
		for (let seed = 1; seed <= 60; seed++) for (const beta of BETAS) { const picks = random(seed, 1 + (seed % 20)); expect(far(answers(direct(picks, beta)), chase(grade(learn(picks)), 1 / beta))).toBeLessThan(1e-9); }
	});
	it('첫 고르기에서 고른 답까지 처음보다 내려가는 짝은, 버린 답이 고른 답의 문장을 되풀이하는 둘뿐이다', () => {
		const down: string[] = [];
		for (let win = 0; win < 8; win++) for (let lose = 0; lose < 8; lose++) if (win !== lose && answers(direct([{ win, lose }], 1))[win] < FIRST[win]) down.push(`${win}>${lose}`);
		expect(down).toEqual(['3>7', '5>6']);
	});
	it('β 를 끝까지 낮추면, 되풀이할 문장이 든 답을 가장 좋아하는 마흔 가지 취향 모두에서 맞는 답이 반 넘게 사라진다', () => {
		for (const o of orders.filter((q) => q[0] !== 1)) { const at = (b: number) => correct(answers(direct(duel(o), b))); expect(at(0.25)).toBeLessThan(at(1) - 0.35); }
	});
});

describe('두 방법이 고쳐 가는 길', () => {
	it('RLHF 는 채점 모델을 배우는 동안 그대로이고, 둘은 같은 높이에서 만난다', () => {
		for (const beta of BETAS) for (const picks of [by('steps'), by('steps').slice(0, 1), random(5, 25)]) {
			const { dpo, rlhf, ready, end } = roads(picks, beta), goal = 100 * correct(answers(direct(picks, beta)));
			expect(rlhf.slice(0, ready + 1).every(([, v]) => Math.abs(v - 40) < 1e-9)).toBe(true);
			expect([dpo.length, rlhf.length]).toEqual([end + 1, end + 1]);
			for (const line of [dpo, rlhf]) expect(Math.abs(line[end][1] - goal), `β ${beta}, ${picks.length}번`).toBeLessThan(2.5);
			expect(Math.abs(dpo[ready][1] - goal)).toBeLessThan(2.5);
		}
	});
});

describe('짝 부르기와 적는 법', () => {
	it('차례가 끝나기 전에는 정해 둔 쌍을, 끝나면 1등과 그다음 답을 보인다', () => {
		expect(next(0, [], FIRST)).toEqual(PAIRS[0]);
		const p = answers(direct(by('steps'), 1));
		expect(next(15, [], p)).toEqual([3, 5]);
		expect(next(4, [7], p)).toEqual([7, 3]);
		expect(next(4, [7, 5], p)).toEqual([7, 5]);
	});
	it('표에서 누른 답은 둘까지 남는다', () => {
		expect([summon([], 7), summon([7], 3), summon([7, 3], 5), summon([7, 3], 7)]).toEqual([[7], [7, 3], [3, 5], [3]]);
	});
	it('배수와 눈금을 읽기 쉽게 적는다', () => {
		expect([5.01, 0.776, 0.0619, 12.4, 1, 1 / 3700, 1.6e-8].map(says)).toEqual(['5.0배', '0.78배', '1/16', '12배', '1.0배', '1/3,700', '1/6천만']);
		expect([1, 0, -2, -4, -6, -8].map(tick)).toEqual(['10배', '처음 그대로', '1/100', '1/1만', '1/100만', '1/1억']);
		expect([4.4, 53.1, 12345, 4e7, 3.4e8].map(big)).toEqual(['4.4', '53', '1.2만', '4천만', '3.4억']);
		expect(frame([2.47, 0.56])).toEqual({ low: -1, top: 1, ticks: [1, 0, -1] });
		expect(frame([0.67, 1.6e-8])).toEqual({ low: -8, top: 1, ticks: [0, -2, -4, -6, -8] });
	});
});

describe('화면의 글에 적은 숫자', () => {
	const one = (v: number) => (v * 100).toFixed(1), at = (picks: readonly Pick[], beta: number) => { const p = answers(direct(picks, beta)), m = fold(p); return { p, good: one(correct(p)), fell: picks.filter((q) => m[q.win] < 0.995).length, above: picks.filter((q) => m[q.win] > m[q.lose]).length }; };
	it('열다섯 쌍을 고른다', () => {
		const a = at(by('steps'), 1), b = at(by('steps'), 0.25);
		expect([one(correct(FIRST)), a.good, a.above, a.fell]).toEqual(['40.0', '85.5', 15, 6]);
		expect([b.good, one(b.p[7]), b.above, b.fell]).toEqual(['6.8', '93.1', 15, 15]);
		expect(by('steps').some((q) => q.win === 7 || q.lose === 7)).toBe(false);
		/* 다섯 번 고른 답 3 조차 처음보다 내려간다 */
		expect([by('steps').filter((q) => q.win === 3).length, one(FIRST[3]), one(b.p[3])]).toEqual([5, '10.0', '6.7']);
		/* β 가 1 일 때 고른 답까지 처음보다 내려간 여섯 줄은, 다른 쌍에서 버려진 답을 고른 것이다 */
		const m = fold(a.p); for (const q of by('steps').filter((v) => m[v.win] < 0.995)) expect(by('steps').some((v) => v.lose === q.win)).toBe(true);
	});
	it('닮은 두 답을 견준다', () => {
		const a = at([{ win: 5, lose: 6 }], 1);
		expect([one(FIRST[5]), one(a.p[5])]).toEqual(['15.0', '9.6']);
		expect(ANSWERS[5].lines).toContain(8);
		expect(direct([{ win: 5, lose: 6 }], 1)[8]).toBeLessThan(0);
	});
	it('차이는 β 가 작을수록 크게 벌어진다', () => {
		for (const q of by('steps')) { const g = [2, 1.5, 1, 0.5, 0.25].map((b) => spread(answers(direct(by('steps'), b)), q)); for (let i = 1; i < g.length; i++) expect(g[i]).toBeGreaterThan(g[i - 1]); }
	});
	it('자주 나오는 답끼리 견준 열다섯 쌍이다', () => { expect(PAIRS.flat().every((i) => i < COMMON)).toBe(true); expect(agree(FIRST, { win: 3, lose: 0 }, 1)).toBeCloseTo(0.5, 12); });
});
