import { describe, expect, it } from 'vitest';
import { AROUND, HEIGHT, PEAKS, PEAK_SPOTS, spotOf, START } from '../src/worlds/mountain/mountain';
import { ascent, LUCK } from '../src/sims/hill-climbing/algo';
import { anneal, chance, COLD, cooling, HOT, LONG, look, over, SPEEDS, trial } from '../src/sims/simulated-annealing/algo';
import { rng } from '../src/kit/rng';

const home = spotOf(START), low = PEAK_SPOTS[3];
/* 바깥 기준: 걸음마다 온도에 맞는 이동 확률을 NumPy 로 모두 곱해 얻은, 표본을 뽑지 않은 정확한 확률(%).
   [식는 비율, 걸음, 980 m, 660 m, 640 m, 620 m 에서 끝날 확률] */
const FROM_START = [[0.002, 2301, 94.48, 4.96, 0.56, 0.01], [0.005, 919, 73.69, 20.51, 5.64, 0.16], [0.01, 459, 48.07, 36.28, 15.12, 0.53], [0.02, 228, 25.96, 46.57, 26.97, 0.49], [0.05, 90, 9.39, 50.65, 39.9, 0.05], [0.1, 44, 4.85, 50.07, 45.09, 0]];
const FROM_LOW = [[0.005, 919, 91.57, 6.06, 2.25, 0.12], [0.05, 90, 62.99, 0.21, 4.04, 32.76]];

describe('담금질 기법', () => {
	it('걸음 수와 받아들일 확률', () => {
		for (const [c, n] of FROM_START) expect(cooling(c)).toBe(n);
		expect(SPEEDS.map(cooling)).toEqual([LONG, 2301, 919, 459, 228, 90, 44]);
		expect(chance(50, HOT)).toBeCloseTo(0.84648172, 8); // e^(−1/6)
		expect(chance(-30, 5)).toBe(1);
		for (const t of [3, 40, 300]) expect(chance(t, t)).toBeCloseTo(0.36787944, 8); // 글: 온도와 같은 높이면 37%
	});
	it('둘레를 고르게 고르고, 내리막은 e^(−Δ/T) 의 비율로 받아들인다', () => {
		const r = rng(5), at = PEAK_SPOTS[2], T = 40, N = 80000, near = AROUND[at], tried = new Map<number, number>(), took = new Map<number, number>();
		for (let i = 0; i < N; i++) { const t = look(at, T, r); tried.set(t.to, (tried.get(t.to) ?? 0) + 1); if (t.ok) took.set(t.to, (took.get(t.to) ?? 0) + 1); }
		expect(tried.size).toBe(near.length);
		for (const j of near) {
			expect(Math.abs(tried.get(j)! / N - 1 / near.length)).toBeLessThan(0.006);
			expect(Math.abs((took.get(j) ?? 0) / tried.get(j)! - Math.exp(-(HEIGHT[at] - HEIGHT[j]) / T))).toBeLessThan(0.02);
		}
	});
	it('끝나는 봉우리의 비율이 NumPy 로 구한 정확한 확률과 맞는다', () => {
		for (const [from, table] of [[home, FROM_START], [low, FROM_LOW]] as const) for (const [c, , ...want] of table) {
			const N = c < 0.01 ? 1500 : 4000, got = [0, 0, 0, 0];
			for (let i = 0; i < N; i++) got[PEAK_SPOTS.indexOf(anneal(from, c, rng(77 + i * 7919)).end)]++;
			/* 네 봉우리 가운데 하나에서 끝나고, 비율은 표준오차의 네 배 안 */
			expect(got.reduce((a, b) => a + b)).toBe(N);
			want.forEach((w, k) => { const p = w / 100; expect(Math.abs(got[k] / N - p), `${c} ${PEAKS[k].z} m`).toBeLessThan(4 * Math.sqrt((p * (1 - p)) / N) + 0.002); });
		}
	});
	it('다 식고 둘레에 더 높은 곳이 없을 때 끝난다', () => {
		expect(over(home, 1)).toBe(false); expect(over(low, COLD + 0.1)).toBe(false); expect(over(low, COLD - 0.1)).toBe(true);
		for (let i = 0; i < 300; i++) { const { end, steps } = anneal(home, 0.05, rng(i * 7919 + 3)); expect(PEAK_SPOTS).toContain(end); expect(steps).toBeGreaterThanOrEqual(90); }
	});
	it('글과 해 보기에 적은 숫자', () => {
		const hundred = (from: number, k: number) => { const t = [0, 0, 0, 0]; for (let i = 0; i < 100; i++) { const p = trial(from, k, i); if (p >= 0) t[p]++; } return t; };
		expect(SPEEDS.map((_, k) => hundred(home, k)[0])).toEqual([0, 95, 74, 47, 24, 9, 5]);
		/* 100번의 결과가 정확한 확률에서 두 번 넘게 벗어나지 않는, 흔한 표본이다 */
		FROM_START.forEach(([, , p], i) => expect(Math.abs(hundred(home, i + 1)[0] - p)).toBeLessThan(2));
		expect(hundred(low, 2)[0]).toBe(90);
		/* 화면이 쓰는 씨앗 638 */
		const walk = (from: number, c: number) => { const { end, steps } = anneal(from, c, rng(638)); return [Math.round(HEIGHT[end]), steps]; };
		expect(walk(home, 0.1)).toEqual([660, 44]); expect(walk(home, 0.002)).toEqual([980, 2301]); expect(walk(low, 0.005)).toEqual([980, 919]);
		let at = home, tops = 0; const r = rng(638);
		for (let i = 0; i < LONG; i++) { const t = look(at, HOT, r), to = t.ok ? t.to : at; if (to === PEAK_SPOTS[0] && at !== to) tops++; at = to; }
		expect(tops).toBe(10); expect(PEAK_SPOTS).not.toContain(at);
		/* 언덕 오르기: 여기서는 언제나 660 m, 7걸음. 한 번 오르는 데 높이를 평균 46.8번 잰다 */
		const p = ascent(home); expect([p.length - 1, Math.round(HEIGHT[p[p.length - 1]])]).toEqual([7, 660]); expect(ascent(low).length).toBe(1);
		const cost = [...HEIGHT.keys()].reduce((n, i) => n + ascent(i).reduce((m, j) => m + AROUND[j].length, 0), 0) / HEIGHT.length, again = Math.floor(2301 / cost);
		expect(again).toBe(49); expect(1 - (1 - LUCK) ** again).toBeGreaterThan(0.999999);
	});
});
