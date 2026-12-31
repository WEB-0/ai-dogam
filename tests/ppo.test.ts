import { describe, expect, it } from 'vitest';
import { again, ALPHA, broke, nameOf, Ppo, RATES, SIZE, sweep, TOTAL, trace, TIMES, WIDTHS, type Batch, type Rule, type Shot } from '../src/sims/ppo/algo.ts';
import { CARTS, FAST, LOOSE, ONCE, TIED, WIDE, WILD } from '../src/sims/ppo/measured.ts';
import { RECORDS } from '../src/sims/ppo/records.ts';
import { learned } from '../src/sims/reinforce/algo.ts';
import { unpack } from '../src/worlds/cartpole/crew.ts';
import { chance, KNOTS } from '../src/worlds/cartpole/curve.ts';
/* 바깥 기준: PyTorch 의 자동 미분과 SGD 로 min(r A, clip(r) A) 를 되풀이해 키운 값(tools/train/pole_ppo_ref.py). 판마다 이 쪽이 달린 걸음과 배우기 직전의 θ, 예상을 받아 배우기만 다시 한 것이다 */
import REF from './ppo.ref.json';

const HOME = 14, TIE: Rule = { eps: 0.2, times: 30 }, FREE: Rule = { eps: Infinity, times: 30 };
const far = (a: ArrayLike<number>, b: ArrayLike<number>) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };
const teach = (seed: number, rule: Rule, n = 150) => { const p = new Ppo(seed, rule), at: Shot[] = [p.save()]; while (at.length <= n) if (p.go()) at.push(p.save()); return { at, out: [...p.out] }; };
const crews = new Map<string, number[][]>(), crew = (rule: Rule) => { const key = nameOf(rule); let c = crews.get(key); if (!c) crews.set(key, (c = Array.from({ length: SIZE }, (_, i) => teach(i + 1, rule).out))); return c; };
const tally = (all: number[][]) => { const w = all.map((o) => learned(o)).filter((x) => x > 0); return { learned: w.length, first: Math.min(...w), last: Math.max(...w), broke: all.filter((o) => broke(o)).length }; };
const span = (b: Batch, h: ArrayLike<number>) => { let low = Infinity, high = 0; for (let k = 0; k < b.n; k++) { const r = b.ratio(h, k); low = Math.min(low, r); high = Math.max(high, r); } return { low, high }; };
const at = (h: ArrayLike<number>, u: number) => 100 * chance(h, u);

describe('한 판을 되풀이해 배우기', () => {
	it('PyTorch 로 따로 배운 것과 판마다 θ, 짝의 예상, 확률이 바뀐 배수가 같다', () => {
		for (const q of REF) {
			const rule: Rule = { eps: q.eps ?? Infinity, times: q.times, alpha: q.alpha }, { at: shots } = teach(q.seed, rule, q.theta.length);
			q.theta.forEach((h, k) => {
				const s = shots[k + 1], t = trace(shots[k], s.round!, rule), r = span(t.b, s.h);
				expect(t.b.n).toBe(q.n[k]); expect(far(s.h, h)).toBeLessThan(1e-9); expect(far(s.v, q.guess[k])).toBeLessThan(1e-9);
				expect(Math.abs(r.low - q.ratio[k][0]) + Math.abs(r.high - q.ratio[k][1])).toBeLessThan(1e-9);
			});
		}
	});
	it('한 번 훑어 옮긴 만큼은 목적함수 min(r A, clip(r) A)의 합을 수치로 미분한 기울기 × α 와 같다', () => {
		for (const eps of [0.05, 0.2, 1, Infinity]) {
			const { at: shots } = teach(HOME, TIE, 12), t = trace(shots[11], shots[12].round!, { eps, times: 30 }), h = t.h[8], e = 1e-6;
			const L = (q: Float64Array) => { let s = 0; for (let k = 0; k < t.b.n; k++) { const r = t.b.ratio(q, k), A = t.b.d[k]; s += Math.min(r * A, Math.max(1 - eps, Math.min(1 + eps, r)) * A); } return s; };
			const slope = KNOTS.map((_, j) => { const a = h.slice(), b = h.slice(); a[j] += e; b[j] -= e; return (L(a) - L(b)) / (2 * e); }), next = h.slice(); sweep(next, t.b, eps, ALPHA);
			expect(far(slope.map((x) => x * ALPHA), next.map((x, j) => x - h[j]))).toBeLessThan(1e-6); expect(far(next, t.h[9])).toBe(0);
		}
	});
	it('적어 둔 판을 다시 배우면 끝자리까지 같고, 칭찬과 꾸중은 평균 0, 표준편차 1이다', () => {
		for (const [seed, rule] of [[HOME, TIE], [HOME, FREE], [3, { eps: 0.05, times: 10 }]] as [number, Rule][]) {
			const { at: shots } = teach(seed, rule, 60);
			for (let n = 1; n <= 60; n++) {
				const t = trace(shots[n - 1], shots[n].round!, rule), d = Array.from(t.b.d.subarray(0, t.b.n)), m = d.reduce((a, b) => a + b, 0) / t.b.n;
				expect(t.h.length).toBe(rule.times + 1); expect(far(t.h[rule.times], shots[n].h)).toBe(0); expect(far(again(t.b, shots[n - 1].h, rule)[rule.times], shots[n].h)).toBe(0);
				expect(Math.abs(m)).toBeLessThan(1e-9); expect(d.reduce((a, b) => a + (b - m) ** 2, 0) / t.b.n).toBeCloseTo(1, 4);
				const one = span(t.b, t.h[0]); expect(Math.max(one.high - 1, 1 - one.low)).toBeLessThan(1e-9);
			}
		}
	});
	it('첫 번째로 훑을 때는 폭에 걸리는 걸음이 없다. 한 번만 배우면 폭이 얼마든 결과가 똑같다', () => {
		const free = teach(HOME, { eps: Infinity, times: 1 }).at;
		for (const eps of WIDTHS) { const tied = teach(HOME, { eps, times: 1 }).at; for (let n = 0; n <= 150; n++) expect(far(tied[n].h, free[n].h)).toBe(0); }
	});
});

describe('화면의 글에 적은 사실', () => {
	const free = teach(HOME, FREE), tied = teach(HOME, TIE);
	it('14번 수레의 첫 판: 묶으면 덜, 묶지 않으면 더 크게 바뀐다', () => {
		const t = trace(tied.at[0], tied.at[1].round!, TIE), f = span(t.b, again(t.b, tied.at[0].h, FREE)[30]), m = span(t.b, t.h[30]);
		expect(t.b.n).toBe(33); expect([m.low, m.high, f.low, f.high].map((x) => +x.toFixed(2))).toEqual([0.73, 1.28, 0.38, 1.62]);
	});
	it('묶지 않은 14번 수레는 44판째에 배우고, 55판째 한 판에 곡선이 뒤집혀 56판째부터 102판째까지 2초도 못 버틴다', () => {
		expect(learned(free.out)).toBe(44); expect(broke(free.out)).toBe(60); expect(free.out[54]).toBeCloseTo(10, 9); expect(free.out[55].toFixed(1)).toBe('0.2');
		expect(Math.max(...free.out.slice(55, 102))).toBeLessThan(2); expect(free.out[102]).toBeGreaterThan(2);
		const b = free.at[54], t = trace(b, free.at[55].round!, FREE); expect(at(b.h, -8).toFixed(0)).toBe('5'); expect(at(t.h[30], -8)).toBeGreaterThan(99.5); expect(at(again(t.b, b.h, TIE)[30], -8).toFixed(0)).toBe('6');
	});
	it('스무 대씩: 0.2로 묶으면 모두 배우고 무너지지 않으며, 묶지 않으면 열여섯 대가 배우고 열한 대가 무너진다. 한 번만 배우면 느리다', () => {
		expect(tally(crew(TIE))).toEqual({ learned: 20, first: 13, last: 74, broke: 0 });
		expect(tally(crew(FREE))).toMatchObject({ learned: 16, broke: 11 });
		expect(tally(crew({ eps: 0.2, times: TIMES[0] }))).toEqual({ learned: 20, first: 100, last: 141, broke: 0 });
	});
	it('학습률을 천 배로 하면 묶어도 여섯 대가 배우지 못한다. 1번 수레는 첫 판에 폭을 훌쩍 넘고 끝까지 0.4초를 못 버틴다', () => {
		const wild: Rule = { eps: 0.2, times: 30, alpha: RATES[4] }; expect(RATES[4] / ALPHA).toBeCloseTo(1000, 6); expect(tally(crew(wild)).learned).toBe(14);
		const one = teach(1, wild), t = trace(one.at[0], one.at[1].round!, wild); for (const k of [1, 30]) { const r = span(t.b, t.h[k]); expect(r.high).toBeGreaterThan(1.9); expect(r.low).toBeLessThan(0.1); } expect(Math.max(...one.out)).toBeLessThan(0.4); expect(Math.min(...[-12, -8, -4].map((u) => at(one.at[1].h, u)))).toBeGreaterThan(97);
	});
	it('실어 둔 스무 대의 기록은 그 자리에서 가르친 것과 끝자리까지 같고, 막대로 고를 수 있는 설정이 모두 들어 있다', () => {
		for (const rule of [TIE, FREE, { eps: 0.2, times: 1 }, { eps: 0.2, times: 30, alpha: RATES[4] }]) expect(unpack(RECORDS[nameOf(rule)], SIZE)).toEqual(crew(rule));
		TIMES.forEach((times, k) => WIDTHS.forEach((eps, w) => { const kept = RECORDS[nameOf({ eps, times })], i = (5 * k + w) % SIZE; expect(kept).toHaveLength(2 * SIZE * TOTAL); expect(unpack(kept, SIZE)[i]).toEqual(teach(i + 1, { eps, times }).out); }));
	});
	it('예상보다 오래 버틴 걸음도 그 판의 평균에 못 미치면 꾸중을 듣는다: 14번 수레의 첫 판은 33걸음 가운데 32걸음이 예상보다 길었지만 칭찬은 16걸음이다', () => {
		const t = trace(tied.at[0], tied.at[1].round!, TIE); let longer = 0, praised = 0;
		for (let k = 0; k < t.b.n; k++) { if (t.real[k] > t.b.now[k]) longer++; if (t.b.d[k] > 0) praised++; } expect([t.b.n, longer, praised]).toEqual([33, 32, 16]);
	});
	it('백 대씩 미리 센 값도 같은 말을 한다', () => {
		const eps = (e: number) => WIDE.find((m) => m.eps === e)!, tie = eps(0.2), open = eps(Infinity);
		expect(CARTS).toBe(100); expect(tie.learned).toBe(100); expect(tie.broke).toBeLessThanOrEqual(2); expect(open.broke).toBeGreaterThan(40); expect(open.learned).toBeLessThan(95); expect(tie.when[1]).toBeLessThan(open.when[1]); expect(tie.when[1]).toBeLessThan(ONCE.when[1]);
		expect(TIED[0].when[1]).toBe(LOOSE[0].when[1]); expect(TIED[0].when[1]).toBeGreaterThan(3 * tie.when[1]); expect(FAST[4].learned).toBeLessThan(80); expect(WILD[0].broke).toBeLessThan(open.broke / 2);
	});
});
