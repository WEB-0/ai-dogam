import { describe, expect, it } from 'vitest';
import { ALPHAS, blank, byEnd, byStep, CELLS, LAST, learn, LINE, more, off, survey, truth, walks } from '../src/sims/td-learning/algo.ts';

const HOME = 21904;
/* 바깥 기준: NumPy 로 따로 짠 연립방정식의 답 */
const TRUTH: Record<number, number[]> = { 0.5: [-66.6667, -33.3333, 0, 33.3333, 66.6667], 0.7: [14.9983, 64.2833, 85.4054, 94.4577, 98.3373], 0.8: [50.0366, 87.5458, 96.9231, 99.2674, 99.8535], 0.9: [77.7781, 97.5312, 99.726, 99.9699, 99.997] };
/* 로봇 1000대에서 센 것 */
const count = (p: number, a: number, n: number, R = 1000) => { const T = truth(p); let m = 0, d = 0, w = 0; for (let s = 1; s <= R; s++) { const L = learn(walks(s, p, n), a), x = off(L.mc[n], T), y = off(L.td[n], T); m += x / R; d += y / R; if (y < x) w += 1 / R; } return { m, d, w }; };

describe('몬테카를로와 TD', () => {
	it('진짜 값이 NumPy 로 푼 연립방정식과 같다', () => {
		for (const p in TRUTH) TRUTH[p].forEach((v, k) => expect(truth(Number(p))[k + 1]).toBeCloseTo(v, 3));
	});
	it('같은 걸음을 파이썬으로 따로 계산한 값과 같다', () => {
		const L = learn(walks(HOME, 0.5, 12), 0.1);
		[-39.04831, -34.265341, -11.744932, 34.514659, 40.36051].forEach((v, k) => expect(L.mc[12][k + 1]).toBeCloseTo(v, 5));
		[-38.481177, -15.043708, -0.509539, 12.22684, 40.575067].forEach((v, k) => expect(L.td[12][k + 1]).toBeCloseTo(v, 5));
	});
	it('첫 판에서 몬테카를로는 지나온 칸을 모두, TD는 끝의 옆 칸만 바꾼다', () => {
		const [path] = walks(HOME, 0.5, 1), M = blank(), D = blank();
		expect(path).toEqual([3, 2, 3, 2, 3, 4, 5, 6]);
		byEnd(M, path, 0.1);
		for (let k = 1; k < path.length; k++) byStep(D, path[k - 1], path[k], 0.1);
		expect(CELLS.map((i) => M[i])).toEqual([0, 10, 10, 10, 10]);
		expect(CELLS.map((i) => D[i])).toEqual([0, 0, 0, 0, 10]);
		expect(LINE.cell.length).toBe(7);
	});
	it('여러 로봇의 평균이 NumPy 로 돌린 8000대의 평균과 맞고, 앞서는 쪽이 글과 같다', () => {
		/* [오른쪽 확률, α, 판 수, 몬테카를로 차이, TD 차이, TD 가 가까운 비율] */
		for (const [p, a, n, m, d, w] of [[0.5, 0.1, 100, 16.233, 9.777, 0.831], [0.5, 1, 100, 77.827, 60, 0.669], [0.8, 0.1, 20, 26.832, 52.049, 0], [0.7, 1, 100, 39.287, 62.592, 0.028]]) {
			const c = count(p, a, n);
			expect(Math.abs(c.m - m)).toBeLessThan(2.5); expect(Math.abs(c.d - d)).toBeLessThan(1); expect(Math.abs(c.w - w)).toBeLessThan(0.05);
		}
	});
	it('기운 길에서는 고치는 정도에 따라 앞서는 쪽이 바뀐다', () => {
		const s = survey(0.7); more(s, 300);
		const at = (a: number) => { const i = ALPHAS.indexOf(a); return s.td[i] - s.mc[i]; };
		expect(at(0.2)).toBeLessThan(0); expect(at(1)).toBeGreaterThan(0);
	});
	it('글에 적은 숫자가 맞다', () => {
		const at = (p: number, a: number, n: number) => { const L = learn(walks(HOME, p), a), T = truth(p); return { m: off(L.mc[n], T), d: off(L.td[n], T), M: L.mc[n][3], D: L.td[n][3] }; };
		const slow = at(0.5, 0.02, 50), base = at(0.5, 0.1, 50), up = at(0.8, 0.1, 20), big = at(0.7, 1, LAST);
		expect([Math.floor(slow.m), Math.floor(slow.d)]).toEqual([21, 22]);
		expect([Math.round(base.m), Math.round(base.d)]).toEqual([11, 5]);
		expect([Math.round(up.M), Math.round(up.D)]).toEqual([77, 31]);
		expect(up.m).toBeLessThan(up.d);
		expect(big.m).toBeLessThan(big.d);
	});
});
