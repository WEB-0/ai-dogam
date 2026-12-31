import { describe, expect, test } from 'vitest';
import { clock, cuts, gainOf, gains, leaves, lineUp, lookAll, lookEdges, number, off, part, plant, pour, raise, residue, ridge, spreadOut, upNext, type Field, type Limb } from '../src/sims/xgboost/algo';
import { BIKE_OPEN } from '../src/worlds/bike/days';
import REF from './xgboost.ref.json';

/* tests/xgboost.ref.json 은 진짜 라이브러리가 낸 값이다. 우리가 만든 줄(spreadOut)과 352일을 그대로 넘겨 구했다.
   exact  XGBoost 3.5.0 tree_method=exact, max_depth=1, λ=1     hist  LightGBM 4.7.0 num_leaves=2, 칸 번호를 특징으로
   level  XGBoost exact, 층별(depthwise)로 2, 3, 4, 5 층         leaf  LightGBM, 이득이 큰 잎부터(XGBoost lossguide 도 같은 답) */
const DAYS = BIKE_OPEN.length, all = spreadOut(BIKE_OPEN), rel = (a: number, b: number) => Math.abs(a - b) / Math.abs(b);
const small = residue(all, DAYS), whole = residue(all, DAYS * 1000), queue = lineUp(whole), full = lookAll(whole, queue);
const bins = (d: typeof whole, who: Int32Array, B: number) => { const e = cuts(d, who, B), b = number(d, e); return { e, b, p: pour(d, b, e.length + 1) }; };
const usual = BIKE_OPEN.reduce((s, d) => s + d.count, 0) / DAYS;
const F: Field = { x: [Float64Array.from(BIKE_OPEN, (d) => d.temp), Float64Array.from(BIKE_OPEN, (d) => d.rain)], r: Float64Array.from(BIKE_OPEN, (d) => d.count - usual) };
const START = raise(F, plant(F), 'leaf', 4), tree = (o: 'leaf' | 'level', n: number) => raise(F, START, o, n), hundred = (v: number) => Math.round(v / 100) * 100;
const box = (t: Limb) => leaves(t).map((a) => [a.G / (a.H + 1), a.H]).sort((p, q) => p[0] - q[0]);

describe('가를 자리 찾기', { timeout: 60000 }, () => {
	test('줄 세우기는 값의 차례이고 모든 줄이 한 번씩 들어 있다', () => {
		for (let i = 1; i < queue.length; i++) if (whole.x[queue[i]] < whole.x[queue[i - 1]]) throw new Error('차례가 어긋났다');
		expect(new Set(queue).size).toBe(352000);
	});
	test('모두 보고 고른 자리와 이득이 XGBoost(exact)와 같다', () => {
		for (const r of REF.exact) { const d = residue(all, DAYS * r.S), p = lookAll(d, lineUp(d)); expect(p.at).toBeCloseTo(r.at, 4); expect(p.HL).toBe(r.left); expect(rel(p.gain, r.gain)).toBeLessThan(1e-6); }
	});
	test('칸으로 묶고 고른 경계와 이득이 LightGBM 과 같다', () => {
		for (const r of REF.hist) { const d = residue(all, DAYS * r.S), q = bins(d, lineUp(d), r.B), g = gains(q.p).gain; expect(g.indexOf(Math.max(...g))).toBe(r.k); expect(rel(lookEdges(q.p, q.e).gain, r.gain)).toBeLessThan(5e-6); }
	});
	test('칸마다 더한 값은 경계 왼쪽의 줄을 하나하나 세어 구한 것과 같다', () => {
		const { e, b, p } = bins(small, lineUp(small), 16), g = gains(p); expect(e.length).toBe(15);
		b.forEach((k, i) => { if (k > 0) expect(small.x[i]).toBeGreaterThanOrEqual(e[k - 1]); if (k < e.length) expect(small.x[i]).toBeLessThan(e[k]); });
		e.forEach((t, k) => { let G = 0, H = 0, all = 0; small.r.forEach((r, i) => { all += r; if (small.x[i] < t) { G += r; H++; } }); expect(g.HL[k]).toBe(H); expect(g.gain[k]).toBeCloseTo(gainOf(G, H, all, 352), 3); });
	});
	test('칸마다 줄의 수가 고르다', () => { for (const B of [4, 32, 256]) { const H = bins(whole, queue, B).p.H; expect(Math.max(...H) - Math.min(...H)).toBeLessThan(12); } });
	test('산의 꼭대기는 모두 보고 고른 자리다', () => { const top = ridge(whole, queue, 0.1).reduce((a, b) => (b[1] > a[1] ? b : a)); expect(top[0]).toBeCloseTo(full.at, 6); expect(top[1]).toBeCloseTo(full.gain, 2); });
	test('글에 적은 숫자', () => {
		const at = (d: typeof whole, B: number) => { const who = lineUp(d), q = bins(d, who, B), p = lookEdges(q.p, q.e), a = lookAll(d, who); return [p.at.toFixed(1), a.at.toFixed(1), ((100 * p.gain) / a.gain).toFixed(1)]; };
		expect(full.seen).toBeGreaterThan(349000);
		expect(at(whole, 4)).toEqual(['13.6', '10.2', '85.0']); expect(at(whole, 32)).toEqual(['9.7', '10.2', '99.6']); expect(at(whole, 256)).toEqual(['10.1', '10.2', '100.0']);
		expect(at(small, 32)[2]).toBe('95.4');
		expect(hundred(whole.x.filter((v) => v >= 10 && v < 10.1).length)).toBe(600);
	});
	test('다른 씨앗 다섯 개로 만든 줄에서도 32칸이면 99%, 256칸이면 99.8%를 넘고 고른 자리가 1℃ 안에 있다', () => {
		for (const seed of [1, 2, 3, 4, 5]) { const d = residue(spreadOut(BIKE_OPEN, 1000, seed), DAYS * 1000), who = lineUp(d), a = lookAll(d, who), f = (B: number) => { const q = bins(d, who, B); return lookEdges(q.p, q.e); };
			expect(f(4).gain / a.gain).toBeLessThan(0.9); expect(f(32).gain / a.gain).toBeGreaterThan(0.99); expect(f(256).gain / a.gain).toBeGreaterThan(0.998); expect(Math.abs(f(256).at - a.at)).toBeLessThan(1); expect(Math.abs(f(32).at - a.at)).toBeLessThan(1); }
	});
	test('큰 자료에서 칸으로 묶는 쪽이 다섯 배 넘게 빠르다', async () => { const { e, b } = bins(whole, queue, 256); expect((await clock(() => lookAll(whole, lineUp(whole)))) / (await clock(() => lookEdges(pour(whole, b, 256), e)))).toBeGreaterThan(5); });
	test('시계는 짧은 일을 되풀이해 재고 한 번 걸린 시간으로 나눈다', async () => { let t = 0; expect(await clock(() => (t += 0.01), { now: () => t })).toBeCloseTo(0.01, 6); });
});

describe('나무를 키우는 차례', { timeout: 60000 }, () => {
	const same = (t: Limb, r: { rmse: number; leaves: number[][] }) => { const b = box(t); expect(b.map((v) => v[1])).toEqual(r.leaves.map((v) => v[1])); b.forEach((v, i) => expect(v[0]).toBeCloseTo(r.leaves[i][0], 1)); expect(off(F, t)).toBeCloseTo(r.rmse, 1); };
	test('층별로 층을 다 채운 나무가 XGBoost(depthwise)와 같다', () => { for (const [n, r] of Object.entries(REF.level)) same(tree('level', Number(n)), r); });
	test('이득이 큰 잎부터 키운 나무가 LightGBM 과 같다', () => { for (const [n, r] of Object.entries(REF.leaf)) same(tree('leaf', Number(n)), r); });
	test('잎이 5개부터 18개까지 언제나 이득이 큰 잎부터 키운 쪽이 덜 틀린다', () => { for (let n = 5; n <= 18; n++) expect(off(F, tree('leaf', n))).toBeLessThan(off(F, tree('level', n))); });
	test('한 번 가르면 잎의 이득만큼 줄고, 층별은 위층의 맨 왼쪽부터 가른다', () => {
		expect(upNext(START, 'level')!.id).toBe(4); expect(upNext(START, 'leaf')!.id).toBe(7); expect(upNext(START, 'leaf')!.gain).toBe(Math.max(...leaves(START).map((a) => a.gain)));
		const score = (t: Limb) => leaves(t).reduce((s, a) => s + a.G ** 2 / (a.H + 1), 0), a = upNext(START, 'leaf')!; expect(score(part(F, START, a.id)) - score(START)).toBeCloseTo(a.gain, 0);
		for (const t of [tree('level', 18), tree('leaf', 18)]) expect(leaves(t).reduce((s, q) => s + q.H, 0)).toBe(352);
	});
	test('글에 적은 숫자', () => {
		expect([off(F, tree('level', 18)), off(F, tree('leaf', 18))].map(hundred)).toEqual([3500, 3300]);
		expect(Math.min(...leaves(tree('leaf', 18)).map((a) => a.H))).toBe(1); expect(leaves(tree('leaf', 18)).filter((a) => a.H === 1).length).toBe(2); expect(Math.min(...leaves(tree('level', 18)).map((a) => a.H))).toBe(3);
		let t = START; while (leaves(t).length < 10) t = part(F, t, leaves(t).filter((q) => q.f >= 0).reduce((b, q) => (q.gain < b.gain ? q : b)).id);
		expect([hundred(off(F, START)), hundred(off(F, t))]).toEqual([4900, 4700]);
	});
});
