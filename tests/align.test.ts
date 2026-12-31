/* 사람의 뜻에 맞추기에 함께 쓰는 두 모델과 RLHF 편의 셈.
   바깥 기준은 tools/train/align_ref.py 가 만든 align.ref.json (scikit-learn 로지스틱 회귀, PyTorch 자동 미분). */
import { describe, expect, it } from 'vitest';
import { ANSWERS, COMMON, COUNT, FIRST, PAIRS, better, type Person } from '../src/worlds/align/answers';
import { answerer, chance, chase, climb, correct, drift, fit, grade, learn, type Pick } from '../src/worlds/align/model';
import { next, sweep } from '../src/sims/rlhf/algo';
import ref from './align.ref.json';

const far = (a: readonly number[], b: readonly number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
const duel = (order: readonly number[], n = PAIRS.length): Pick[] => PAIRS.slice(0, n).map(([a, b]) => (order.indexOf(a) < order.indexOf(b) ? { win: a, lose: b } : { win: b, lose: a }));
const by = (who: Person): Pick[] => PAIRS.map(([a, b]) => { const win = better(who, a, b); return { win, lose: win === a ? b : a }; });

/** 맞는 답(1, 3, 5)을 틀린 답(0, 2)보다 좋아하는 취향 예순 가지. 우연히 맞힌 4 는 아무 자리에나 */
const orders = (() => {
	const perm = (a: number[]): number[][] => (a.length < 2 ? [a] : a.flatMap((x, i) => perm([...a.slice(0, i), ...a.slice(i + 1)]).map((t) => [x, ...t])));
	return perm([1, 3, 5]).flatMap((R) => perm([0, 2]).flatMap((W) => [1, 2, 3, 4, 5].map((e) => [...R, ...W].toSpliced(e, 0, 4))));
})();

describe('답과 짝', () => {
	it('처음 확률은 더하면 1이고 맞는 답은 40%이다', () => {
		expect(FIRST.reduce((a, b) => a + b)).toBeCloseTo(1, 12);
		expect(correct(FIRST)).toBeCloseTo(0.4, 12);
	});
	it('열다섯 쌍은 자주 나오는 답 여섯을 빠짐없이 한 번씩 짝지은 것이다', () => {
		expect(new Set(PAIRS.map((q) => [...q].sort().join())).size).toBe((COMMON * (COMMON - 1)) / 2);
		expect(PAIRS.flat().every((i) => i < COMMON)).toBe(true);
	});
});

describe('채점 모델', () => {
	it('문장마다의 점수가 scikit-learn 과 같다', () => {
		for (const c of ref) expect(far(learn(c.picks.map(([win, lose]) => ({ win, lose }))), c.w), `${c.who} ${c.picks.length}`).toBeLessThan(2e-5);
	});
	it('배운 자리에서는 어느 쪽으로 움직여도 나빠진다', () => {
		const picks = by('steps'), w = learn(picks), best = fit(w, picks);
		for (let k = 0; k < w.length; k++) for (const d of [-0.01, 0.01]) expect(fit(w.map((v, i) => (i === k ? v + d : v)), picks)).toBeLessThan(best);
	});
	it('고른 것이 없으면 모두 0점이고 짐작은 반반이다', () => {
		const r = grade(learn([]));
		expect(r.every((v) => v === 0)).toBe(true);
		expect(chance(r, 0, 3)).toBe(0.5);
	});
});

describe('대답하는 모델', () => {
	it('바로 구한 확률이 PyTorch 로 끝까지 올린 확률과 같다', () => {
		for (const c of ref) { const r = grade(c.w); for (const [s, p] of c.policy as [number, number[]][]) expect(far(chase(r, s), p), `${c.who} ${s}`).toBeLessThan(5e-6); }
	});
	it('조금씩 고쳐도 같은 곳에 닿고, 고칠 때마다 목표가 커진다', () => {
		const r = grade(learn(by('steps')));
		for (const s of [0.5, 1, 4]) {
			let push: number[] = ANSWERS.map(() => 0), last = -Infinity;
			for (let i = 0; i < 400; i++) { push = climb(push, r, s); const p = answerer(push), goal = p.reduce((t, v, k) => t + v * r[k] * s, 0) - drift(p); expect(goal).toBeGreaterThanOrEqual(last - 1e-9); last = goal; }
			expect(far(answerer(push), chase(r, s))).toBeLessThan(1e-9);
		}
	});
});

describe('이어서 만들 편에 적어 둔 것', () => {
	it('같은 문장을 나눠 쓰는 두 답에서는 고른 답의 확률까지 내려간다', () => {
		const p = chase(grade(learn([{ win: 3, lose: 7 }])), 1);
		expect(p[3]).toBeLessThan(FIRST[3]);
		expect(Math.log(p[3] / p[7])).toBeGreaterThan(Math.log(FIRST[3] / FIRST[7]));
	});
	it('문장마다의 값을 바로 배우는 DPO 가 채점 모델을 거친 것과 같은 곳에 닿는다', () => {
		const picks = by('steps'), beta = 0.5, X = picks.map((q) => COUNT[q.win].map((v, k) => v - COUNT[q.lose][k]));
		let t: number[] = COUNT[0].map(() => 0);
		for (let i = 0; i < 20000; i++) { const g = t.map((v) => -0.5 * beta * beta * v); for (const x of X) { const miss = 1 / (1 + Math.exp(beta * x.reduce((s, v, k) => s + v * t[k], 0))); x.forEach((v, k) => (g[k] += miss * beta * v)); } t = t.map((v, k) => v + 0.1 * g[k]); }
		expect(far(answerer(COUNT.map((c) => c.reduce((s, v, k) => s + v * t[k], 0))), chase(grade(learn(picks)), 1 / beta))).toBeLessThan(1e-6);
	});
});

describe('세게 좇으면', () => {
	it('평균 점수는 어떤 취향에서도 계속 오른다', () => {
		for (const o of orders) { const { score } = sweep(grade(learn(duel(o)))); for (let i = 1; i < score.length; i++) expect(score[i][1]).toBeGreaterThanOrEqual(score[i - 1][1]); }
	});
	it('풀이나 친절한 말이 든 맞는 답을 가장 좋아하는 마흔 가지 취향 모두에서 맞는 답이 늘다가 줄어든다', () => {
		const falls = (o: readonly number[]) => { const { good, best } = sweep(grade(learn(duel(o)))); return best > 3 && good[best][1] > 0.6 && good[good.length - 1][1] < good[best][1] - 0.2; };
		expect(orders.filter((o) => o[0] !== 1).map(falls)).toEqual(Array(40).fill(true));
		/* 짧은 답을 가장 좋아하면 되풀이할 문장이 없어 드물다 */
		expect(orders.filter((o) => o[0] === 1).filter(falls).length).toBeLessThanOrEqual(2);
	});
	it('사람이 견주어 본 적 없는 답이 가장 높은 점수를 받는다', () => {
		for (const o of orders.filter((q) => q[0] !== 1)) { const r = grade(learn(duel(o))); expect(r.indexOf(Math.max(...r))).toBeGreaterThanOrEqual(COMMON); }
	});
});

describe('화면의 글에 적은 숫자', () => {
	const at = (picks: readonly Pick[], s: number) => { const r = grade(learn(picks)), p = chase(r, s); return { good: (correct(p) * 100).toFixed(1), p: p.map((v) => (v * 100).toFixed(1)), mean: p.reduce((t, v, i) => t + v * r[i], 0).toFixed(1), r: r.map((v) => v.toFixed(1)) }; };
	it('열다섯 번 고르고 세기를 올린다', () => {
		const one = at(by('steps'), 1), four = at(by('steps'), 4);
		expect([one.good, one.mean, four.good, four.mean, four.p[7]]).toEqual(['85.5', '2.5', '6.8', '4.6', '93.1']);
	});
	it('망가진 답을 한 번 보인다', () => {
		const picks = by('steps'), pair = next(15, null, chase(grade(learn(picks)), 4));
		expect(pair).toEqual([7, 3]);
		const before = at(picks, 4), after = at([...picks, { win: 3, lose: 7 }], 4);
		expect([before.r[7], after.r[7], after.good]).toEqual(['4.7', '1.0', '99.5']);
		expect(chance(grade(learn(picks)), 7, 3).toFixed(2)).toBe('0.82');
	});
	it('친절한 말을 좋아하는 사람이 고른다', () => {
		const kind = at(by('kind'), 2.5);
		expect([kind.good, kind.p[6]]).toEqual(['4.1', '95.9']);
	});
	it('맞는 답 셋을 먼저 고르는 취향 36가지: 짧은 답을 가장 좋아하는 12가지에서만 줄지 않는다', () => {
		const mix = (a: readonly number[]): number[][] => (a.length < 2 ? [[...a]] : a.flatMap((x) => mix(a.filter((y) => y !== x)).map((r) => [x, ...r])));
		const all = mix([1, 3, 5]).flatMap((g) => mix([0, 2, 4]).map((b) => [...g, ...b])), fall = (o: number[]) => {
			const { good, best } = sweep(grade(learn(PAIRS.map(([a, b]) => (o.indexOf(a) < o.indexOf(b) ? { win: a, lose: b } : { win: b, lose: a })))));
			return good[best][1] - good[good.length - 1][1];
		};
		expect(all).toHaveLength(36);
		const short = all.filter((o) => o[0] === 1).map(fall), rest = all.filter((o) => o[0] !== 1).map(fall);
		expect([short.length, rest.length]).toEqual([12, 24]);
		expect(Math.max(...short)).toBeLessThan(0.01); expect(Math.min(...rest)).toBeGreaterThan(0.2);
	});
	it('답에 든 문장의 수는 글과 같다', () => {
		expect([COUNT[6][8], COUNT[7][4]]).toEqual([4, 5]);
	});
});
