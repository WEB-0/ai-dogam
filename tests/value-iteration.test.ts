import { describe, expect, it } from 'vitest';
import { best, evaluateMix, gap } from '../src/worlds/room/plan.ts';
import { DIR, follow, GOAL, MOVES, open, outcomes, PIT, SNACK, type Room } from '../src/worlds/room/room.ts';
import { byPolicy, byValue, HOME, only, SLIP, steps } from '../src/sims/value-iteration/algo.ts';

/* 바깥 기준: 같은 지도와 규칙을 파이썬으로 따로 적고 SciPy 1.18 linprog(HiGHS)로 푼 최적 값. 벽과 끝나는 칸은 0 */
const LP: { gamma: number; slip: number; V: number[] }[] = [
	{ gamma: 0.9, slip: 0, V: [38.742, 43.0467, 47.8297, 53.1441, 59.049, 65.61, 72.9, 81, 90, 100, 43.0467, 47.8297, 53.1441, 59.049, 65.61, 72.9, 81, 90, 100, 0, 0, 0, 47.8297, 53.1441, 59.049, 65.61, 0, 0, 0, 0, 28.243, 31.3811, 0, 47.8297, 53.1441, 59.049, 0, 38.742, 34.8678, 31.3811, 31.3811, 34.8678, 38.742, 43.0467, 47.8297, 53.1441, 47.8297, 43.0467, 38.742, 34.8678, 0, 31.3811, 34.8678, 38.742, 0, 0, 43.0467, 38.742, 34.8678, 31.3811] },
	{ gamma: 0.9, slip: 0.2, V: [27.22, 31.1737, 35.7438, 41.1144, 47.3433, 54.5698, 62.9611, 72.6455, 83.7817, 96.1982, 25.8347, 29.2497, 32.4951, 36.9657, 42.1345, 48.0722, 55.4431, 64.2733, 77.5404, 0, 0, 0, 29.5874, 32.5398, 36.2401, 33.0517, 0, 0, 0, 0, 25.0256, 28.8487, 0, 28.8435, 31.3211, 29.2485, 0, 16.3547, 14.3071, 12.7078, 22.2474, 24.7408, 21.8613, 25.1748, 27.1105, 25.4839, 22.0552, 18.8821, 16.2382, 14.0326, 0, 21.518, 19.6443, 21.8613, 0, 0, 19.1321, 17.005, 15.0604, 13.3038] },
	{ gamma: 0.7, slip: 0, V: [14.7, 21, 14.7, 11.7649, 16.807, 24.01, 34.3, 49, 70, 100, 21, 30, 21, 16.807, 24.01, 34.3, 49, 70, 100, 0, 0, 0, 30, 21, 16.807, 24.01, 0, 0, 0, 0, 21, 30, 0, 14.7, 11.7649, 16.807, 0, 4.0354, 2.8248, 1.9773, 14.7, 21, 14.7, 10.29, 8.2354, 11.7649, 8.2354, 5.7648, 4.0354, 2.8248, 0, 14.7, 10.29, 7.203, 0, 0, 5.7648, 4.0354, 2.8248, 1.9773] },
	{ gamma: 0.95, slip: 0.2, V: [52.1637, 55.9056, 59.9915, 64.2879, 68.9283, 73.945, 79.3704, 85.1971, 91.4387, 97.9963, 49.6831, 52.6417, 57.1953, 60.9999, 65.0732, 69.4605, 74.5302, 80.105, 87.1034, 0, 0, 0, 54.0654, 57.2311, 60.368, 57.6368, 0, 0, 0, 0, 38.379, 40.6234, 0, 53.9571, 56.1639, 54.2978, 0, 40.6928, 38.0961, 35.9528, 40.6234, 43.5765, 47.0243, 50.4428, 52.295, 50.7196, 47.213, 43.6945, 40.5457, 37.7294, 0, 41.8826, 44.4263, 47.0243, 0, 0, 44.0096, 41.5451, 39.1448, 36.8336] }
];
const room = (slip = 0): Room => ({ ...HOME, rules: { ...HOME.rules, slip } });
const last = <T>(a: T[]) => a[a.length - 1];
const beside = (path: number[]) => path.filter((i) => [-1, 1, -10, 10].some((d) => HOME.cell[i + d] === PIT && (Math.abs(d) === 10 || Math.floor(i / 10) === Math.floor((i + d) / 10)))).length;

describe('가치 반복과 정책 반복', () => {
	it('선형계획법으로 푼 최적 값과 같다', () => {
		for (const { gamma, slip, V } of LP) {
			expect(gap(best(room(slip), gamma), V)).toBeLessThan(1e-3);
			expect(gap(last(byPolicy(room(slip), gamma)).V, V)).toBeLessThan(1e-3);
			/* 화면은 0.05 넘게 바뀌는 칸이 없으면 멈춘다. 남은 차이는 0.05·γ/(1−γ) 를 넘지 않는다 */
			expect(gap(last(byValue(room(slip), gamma)).V, V)).toBeLessThan((0.05 * gamma) / (1 - gamma));
		}
	});
	it('미끄러질 확률을 모두 더하면 1이고, 미끄러지면 고른 방향의 옆으로 간다', () => {
		const R = room(SLIP);
		R.cell.forEach((_, i) => { if (open(R, i)) for (const a of MOVES) expect(outcomes(R, i, a).reduce((s, o) => s + o.p, 0)).toBeCloseTo(1, 12); });
		const i = 1 * 10 + 5, to = outcomes(R, i, 1).map((o) => o.to);
		expect(to).toEqual([i + 1, i + 10 * DIR[0][0], i + 10 * DIR[2][0]]);
	});
	it('값은 한 번에 한 칸씩 번진다', () => {
		const R = room(), far = R.cell.map((_, i) => Math.min(steps(R, i, GOAL) ?? 99, steps(R, i, SNACK) ?? 99));
		byValue(R, 0.9).slice(0, 8).forEach((f, k) => R.cell.forEach((_, i) => { if (open(R, i)) expect(f.V[i] > 0).toBe(far[i] <= k); }));
	});
	it('화살표를 정해 두고 매긴 값은 직접 되풀이해 구한 값과 같다', () => {
		const R = room(SLIP), even = evaluateMix(R, () => [0.25, 0.25, 0.25, 0.25], 0.9);
		let V = R.cell.map(() => 0);
		for (let k = 0; k < 600; k++) V = R.cell.map((_, i) => (open(R, i) ? MOVES.reduce<number>((s, a) => s + 0.25 * outcomes(R, i, a).reduce((t, o) => t + o.p * (o.pay + (o.end ? 0 : 0.9 * V[o.to])), 0), 0) : 0));
		expect(gap(V, even)).toBeLessThan(1e-9);
	});
	it('글에 적은 숫자가 맞다', () => {
		const at = (g: number, slip = 0, f = byValue) => { const frames = f(room(slip), g), end = last(frames), w = follow(HOME, end.arrow, HOME.start); return { n: frames.length, V: end.V[HOME.start], steps: w.path.length - 1, done: w.done, beside: beside(w.path) }; };
		expect(at(0.9)).toMatchObject({ n: 15, steps: 10, done: true, beside: 4 });
		expect(at(0.9).V).toBeCloseTo(100 * 0.9 ** 9, 6);
		expect(at(0.7)).toMatchObject({ steps: 3, done: true });
		expect(at(0.7).V).toBeCloseTo(30 * 0.7 ** 2, 6);
		expect(Math.round(only(HOME, GOAL, 0.7)[HOME.start])).toBe(4);
		/* 미끄러우면 두 걸음 더 걷더라도 웅덩이 옆을 지나지 않는다. 값은 28번, 화살표는 5번 고친다 */
		expect(at(0.9, SLIP)).toMatchObject({ n: 30, steps: 12, done: true, beside: 0 });
		expect(at(0.9, SLIP, byPolicy)).toMatchObject({ n: 13, steps: 12, done: true, beside: 0 });
		/* 조금도 깎지 않으면 모든 칸이 100이라 길이 나오지 않는다 */
		expect(at(1)).toMatchObject({ V: 100, done: false });
		expect(at(1, 0, byPolicy)).toMatchObject({ steps: 10, done: true });
	});
});
