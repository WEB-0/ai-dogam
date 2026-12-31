import { describe, expect, it } from 'vitest';
import { ALL, blend, degrees, hard, HIGH, hour, LOW, shape, soft, swayOf } from '../src/sims/fuzzy/algo.ts';

/* scikit-fuzzy 0.5 의 trapmf 와 NumPy 의 average(weights=…)로 구한 값. 온도 16, 16.5, …, 34 */
const REF: Record<number, { mu: number[]; speed: number[] }> = {
	1: { mu: [0, 1, 0], speed: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 15, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 65, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100] },
	4: { mu: [0, 0.625, 0.375], speed: [0, 0, 0, 0, 0, 0, 0, 0, 0, 3.75, 7.5, 11.25, 15, 18.75, 22.5, 26.25, 30, 30, 30, 30, 30, 38.75, 47.5, 56.25, 65, 73.75, 82.5, 91.25, 100, 100, 100, 100, 100, 100, 100, 100, 100] },
	6: { mu: [0, 0.583333, 0.416667], speed: [0, 0, 0, 0, 0, 0, 0, 2.5, 5, 7.5, 10, 12.5, 15, 17.5, 20, 22.5, 25, 27.5, 30, 35.8333, 41.6667, 47.5, 53.3333, 59.1667, 65, 70.8333, 76.6667, 82.5, 88.3333, 94.1667, 100, 100, 100, 100, 100, 100, 100] }
};
const TEMPS = Array.from({ length: 361 }, (_, i) => 16 + i / 20);

describe('퍼지 논리', () => {
	it('들어맞는 정도와 섞은 세기가 scikit-fuzzy, NumPy 와 같다', () => {
		for (const [w, ref] of Object.entries(REF)) {
			degrees(27.5, +w).forEach((v, i) => expect(v).toBeCloseTo(ref.mu[i], 5));
			ref.speed.forEach((v, i) => expect(soft(16 + i / 2, +w)).toBeCloseTo(v, 3));
		}
	});
	it('어느 온도에서나 세 정도를 더하면 1이고 두 말 이상 0보다 크면 이웃한 말이다', () => {
		for (const w of [0, 0.5, 1, 2.5, 4, 6]) for (const t of TEMPS) {
			const mu = degrees(t, w);
			expect(mu[0] + mu[1] + mu[2]).toBeCloseTo(1, 12);
			expect(Math.min(...mu)).toBeGreaterThanOrEqual(0);
			expect(Math.min(mu[0], mu[2])).toBe(0);
		}
	});
	it('겹치는 폭이 0이면 딱 자른 계단과 똑같다', () => {
		for (const t of TEMPS) { expect(soft(t, 0)).toBe(hard(t)); expect(hard(t)).toBe(t < LOW ? 0 : t < HIGH ? 30 : 100); }
	});
	it('0.2도 오를 때 정도로 정한 세기는 3.5% 넘게 바뀌지 않고, 딱 자른 세기는 28도에서 70% 뛴다', () => {
		let most = 0, stair = 0;
		for (const t of TEMPS) { most = Math.max(most, Math.abs(soft(t + 0.2, 4)! - soft(t, 4)!)); stair = Math.max(stair, hard(t + 0.2)! - hard(t)!); }
		expect(most).toBeCloseTo(3.5, 6);
		expect(stair).toBe(70);
	});
	it('‘알맞으면’ 규칙을 빼면 24–26도에서 답이 없고 26도를 넘자마자 100%가 된다', () => {
		const on = [true, false, true];
		expect(soft(25, 4, on)).toBeNull();
		expect(hard(25, on)).toBeNull();
		expect(soft(26.1, 4, on)).toBeCloseTo(100, 9);
		expect(soft(23.9, 4, on)).toBe(0);
		expect(blend([0, 1, 0], ALL)).toBe(30);
	});
	it('그림에 칠한 도형의 옆선은 그 높이에서 정도와 만난다', () => {
		for (const w of [1, 4, 6]) for (const h of [0.25, 0.5, 0.75, 1]) for (let i = 0; i < 3; i++) {
			const p = shape(i, h, w, [16, 34]);
			if (i > 0) expect(degrees(p[1][0], w)[i]).toBeCloseTo(h, 9);
			if (i < 2) expect(degrees(p[2][0], w)[i]).toBeCloseTo(h, 9);
		}
	});
	it('28도에 두면 딱 자른 쪽은 한 시간에 열 번 넘게 오가고, 정도로 정한 쪽은 6초에 3%도 안 바뀐다 (흔들림 30가지)', () => {
		for (let seed = 1; seed <= 30; seed++) {
			const h = hour(28, 4, ALL, 60, swayOf(seed));
			expect(h.flips).toBeGreaterThan(10);
			expect(h.jump).toBeLessThan(3);
			expect(h.lo).toBeGreaterThan(35);
			expect(h.hi).toBeLessThan(95);
			// 따로 센 값: 흔들림이 0을 지나는 횟수와 같아야 한다
			let cross = 0; const w = swayOf(seed);
			for (let k = 1; k <= 600; k++) if (w(k / 10) >= 0 !== w((k - 1) / 10) >= 0) cross++;
			expect(h.flips).toBe(cross);
		}
	});
	it('흔들림은 60분마다 되풀이되어 이어 돌려도 끊기지 않는다', () => {
		const w = swayOf(4);
		for (const m of [0, 7.3, 31, 59.9]) expect(w(m + 60)).toBeCloseTo(w(m), 9);
	});
});
