import { expect, test } from 'vitest';
import { AROUND, COLS, HEIGHT, height, PACE, PEAKS, PEAK_SPOTS, peakNear, ROWS, spotAt, spotOf, START } from '../src/worlds/mountain/mountain';
import { ascent, atLeastOnce, climb, LUCK, REACH } from '../src/sims/hill-climbing/algo';
import { rng } from '../src/kit/rng';

test('산의 높이와 봉우리는 SciPy 로 따로 계산한 값과 같다', () => {
	/* scipy.stats.multivariate_normal 의 밀도로 다시 쓴 높이 */
	for (const [x, y, z] of [[0, 0, 70.062214], [1.5, 1.25, 226.785868], [4.2, 2.1, 577.307547], [8, 4, 181.692474], [3.3, 2.9, 508.13897]]) expect(height(x, y)).toBeCloseTo(z, 5);
	/* scipy.optimize 로 찾은 봉우리의 높이. 아무 데서나 400번 출발한 L-BFGS-B 도 이 네 곳에서만 멈춘다 */
	[980.002, 660, 640.006, 619.995].forEach((z, i) => { expect(height(PEAKS[i].x, PEAKS[i].y)).toBeCloseTo(z, 2); expect(Math.round(z)).toBe(PEAKS[i].z); });
	/* 꼭대기에서 기울기는 0 */
	for (const p of PEAKS) for (const [dx, dy] of [[1e-4, 0], [0, 1e-4]]) expect(Math.abs(height(p.x + dx, p.y + dy) - height(p.x - dx, p.y - dy)) / 2e-4).toBeLessThan(0.5);
});
test('자리와 이웃', () => {
	expect([COLS, ROWS, HEIGHT.length]).toEqual([33, 17, 561]);
	for (let i = 0; i < 561; i++) {
		expect(spotOf(spotAt(i))).toBe(i);
		const near = [...HEIGHT.keys()].filter((j) => j !== i && Math.abs(spotAt(i).x - spotAt(j).x) < PACE * 1.01 && Math.abs(spotAt(i).y - spotAt(j).y) < PACE * 1.01);
		expect([...AROUND[i]].sort((a, b) => a - b)).toEqual(near);
	}
	/* 둘레보다 높은 자리는 네 봉우리뿐이다 */
	expect([...HEIGHT.keys()].filter((i) => AROUND[i].every((j) => HEIGHT[j] < HEIGHT[i])).sort()).toEqual([...PEAK_SPOTS].sort());
	expect([peakNear({ x: 6.3, y: 2.9 }), peakNear({ x: 2, y: 3 }), peakNear({ x: 4.5, y: 2 })]).toEqual([0, 1, -1]);
});
test('자리 561곳에서 닿는 봉우리가 NumPy 로 따로 오른 결과와 하나하나 같다', () => {
	const ref = '111122222222222222223333333333333111112222222222222223333333333333111111222222222222223333333333330111111122222222222220333333333300111111112222222222220033333333000111111111222222222200003333330000111111111122222222000000000000000111111111112222200000000000000000111111111111222000000000000000000111111111111120000000000000000000111111111111110000000000000000000111111111111110000000000000000000111111111111111000000000000000000111111111111111000000000000000000111111111111111000000000000000000111111111111111000000000000000000111111111111110000000000000000000';
	expect([...REACH].join('')).toBe(ref);
	expect([0, 1, 2, 3].map((k) => REACH.filter((v) => v === k).length)).toEqual([215, 187, 97, 62]);
	const steps = [...REACH.keys()].map((i) => ascent(i).length - 1);
	expect(steps.reduce((a, b) => a + b) / 561).toBeCloseTo(4.918, 3);
	expect(Math.max(...steps)).toBe(12);
});
test('걸음마다 둘레에서 가장 높은 곳으로 옮기고, 더 높은 곳이 없으면 멈춘다', () => {
	for (let i = 0; i < 561; i++) {
		const p = ascent(i);
		for (let k = 1; k < p.length; k++) { expect(AROUND[p[k - 1]]).toContain(p[k]); expect(HEIGHT[p[k]]).toBe(Math.max(...AROUND[p[k - 1]].map((j) => HEIGHT[j]))); expect(HEIGHT[p[k]]).toBeGreaterThan(HEIGHT[p[k - 1]]); }
		expect(climb(p[p.length - 1])).toBe(p[p.length - 1]);
	}
});
test('글에 쓴 숫자', () => {
	const from = (x: number, y: number) => { const p = ascent(spotOf({ x, y })); return [p.length - 1, Math.round(HEIGHT[p[p.length - 1]])]; };
	expect(from(START.x, START.y)).toEqual([7, 660]);
	expect(from(3.25, 2.5)[1]).toBe(660); // 해 보기 2: 한 칸 옮기면 다른 봉우리
	expect(from(3.5, 2.5)[1]).toBe(980);
	const q = rng(4), k = [0, 0, 0, 0]; for (let i = 0; i < 100; i++) k[REACH[q.int(HEIGHT.length)]]++; // 해 보기 3
	expect(k).toEqual([42, 33, 12, 13]);
	expect(LUCK).toBeCloseTo(0.383, 3);
	expect(atLeastOnce(5)).toBeGreaterThan(0.9); // ‘다섯 번이면 열에 아홉’
	expect(atLeastOnce(5)).toBeLessThan(0.92);
	/* 1−(1−p)ⁿ 과 실제로 세어 본 비율 */
	const r = rng(9); let hit = 0; for (let i = 0; i < 20000; i++) { let ok = false; for (let j = 0; j < 3; j++) if (REACH[r.int(561)] === 0) ok = true; if (ok) hit++; }
	expect(Math.abs(hit / 20000 - atLeastOnce(3))).toBeLessThan(0.012);
});
