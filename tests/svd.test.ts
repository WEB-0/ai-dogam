import { describe, expect, it } from 'vitest';
import { cost, layer, need, off, split, stack, straighten } from '../src/sims/svd/algo.ts';
import { N, photo, SHOTS, type Shot } from '../src/sims/svd/data.ts';
import { rng } from '../src/kit/rng.ts';

/* numpy 2.5 의 numpy.linalg.svd 로 같은 사진을 나눈 값. s: 1·2·3·12·48·95·96번째 세기, e: 1·2·5·12·20·47·48겹을 남겼을 때 어긋난 정도 */
const REF: Record<Shot, { s: number[]; e: number[]; need: number[] }> = {
	cat: { s: [44.515399, 5.458509, 3.729787, 1.325443, 0.235903, 0.002372, 0.001009], e: [0.107235, 0.090919, 0.065484, 0.04153, 0.027335, 0.008195, 0.007817], need: [9, 19, 27, 43] },
	rocket: { s: [25.781127, 4.215319, 3.37933, 0.486082, 0.023087, 0.000566, 0.000314], e: [0.066369, 0.049768, 0.023137, 0.011141, 0.005396, 0.00088, 0.000847], need: [2, 4, 7, 14] },
	brick: { s: [42.089143, 2.999009, 2.643239, 1.284262, 0.143245, 0.000844, 0.000302], e: [0.078425, 0.071934, 0.057451, 0.03739, 0.023023, 0.00464, 0.004394], need: [8, 16, 23, 34] },
	wall: { s: [42.477029, 1.891835, 1.398859, 0.467455, 0.063038, 0.00018, 3.7e-5], e: [0.039156, 0.033835, 0.025338, 0.014764, 0.009775, 0.001847, 0.001726], need: [1, 4, 8, 20] }
};

describe.each(SHOTS.map((s) => s.value))('%s', (name) => {
	const { A, L } = photo(name);
	it('세기가 numpy 와 같다', () => { [0, 1, 2, 11, 47, 94, 95].forEach((j, i) => expect(L.s[j]).toBeCloseTo(REF[name].s[i], 5)); });
	it('어긋난 정도가 numpy 와 같고, 실제로 빼서 잰 것과도 같다', () => {
		[1, 2, 5, 12, 20, 47, 48].forEach((k, i) => {
			expect(off(L, 0, k)).toBeCloseTo(REF[name].e[i], 5);
			const B = stack(L, 0, k);
			expect(Math.sqrt(A.reduce((s, v, q) => s + (v - B[q]) ** 2, 0) / A.length)).toBeCloseTo(off(L, 0, k), 9);
		});
	});
	it('5·3·2·1% 까지 줄이는 데 드는 겹의 수가 numpy 와 같다', () => expect([0.05, 0.03, 0.02, 0.01].map((t) => need(L, t))).toEqual(REF[name].need));
	it('모두 더하면 원래 사진이고, 세로줄끼리 가로줄끼리 직각이다', () => {
		const B = stack(L, 0, N);
		for (let i = 0; i < B.length; i += 7) expect(Math.abs(B[i] - A[i])).toBeLessThan(1e-10);
		for (let a = 0; a < N; a += 5) for (let b = 0; b <= a; b += 5) {
			let u = 0, v = 0;
			for (let i = 0; i < N; i++) { u += L.u[a * N + i] * L.u[b * N + i]; v += L.v[a * N + i] * L.v[b * N + i]; }
			expect(u).toBeCloseTo(a === b ? 1 : 0, 8); expect(v).toBeCloseTo(a === b ? 1 : 0, 8);
		}
	});
});

it('저장할 숫자: 47겹이면 원래보다 적고 48겹이면 많다', () => {
	expect([cost(N, 1), cost(N, 2), cost(N, 12), cost(N, 47), cost(N, 48), cost(N, 96)]).toEqual([193, 386, 2316, 9071, 9264, 18528]);
	expect(cost(N, 47)).toBeLessThan(N * N); expect(cost(N, 48)).toBeGreaterThan(N * N);
});
it('약한 겹 48개를 더하면 밝기가 48% 어긋나고, 센 겹 48개면 0.8%', () => {
	const { L } = photo('cat');
	expect(Math.round(off(L, 48, 96) * 100)).toBe(48);
	expect((off(L, 0, 48) * 100).toFixed(1)).toBe('0.8');
	expect(Math.max(...stack(L, 48, 96))).toBeLessThan(0.12);
});
it('첫 겹은 다른 어떤 무늬 한 장보다 사진에 가깝다', () => {
	const { A, L } = photo('cat'), r = rng(3), best = off(L, 0, 1), sq = A.reduce((s, v) => s + v * v, 0);
	for (let t = 0; t < 200; t++) {
		/* 아무 가로줄이나 잡고 거기에 가장 잘 맞는 세로줄을 붙인 무늬 */
		const v = Array.from({ length: N }, (_, j) => L.v[j] + r.normal(0, 0.04)), vv = v.reduce((s, x) => s + x * x, 0);
		let hit = 0;
		for (let i = 0; i < N; i++) { let d = 0; for (let j = 0; j < N; j++) d += A[i * N + j] * v[j]; hit += (d * d) / vv; }
		expect(Math.sqrt((sq - hit) / A.length)).toBeGreaterThanOrEqual(best - 1e-12);
	}
});
it('작은 표에서 직접 센 답과 같다', () => {
	/* [[3,0],[4,5]] 의 세기는 √45 와 √5 */
	const L = split([3, 0, 4, 5], 2);
	expect(L.s[0]).toBeCloseTo(Math.sqrt(45), 12); expect(L.s[1]).toBeCloseTo(Math.sqrt(5), 12);
	/* 세로줄 하나 × 가로줄 하나로 된 표는 한 겹뿐이다 */
	const one = split([2, 4, 6, 1, 2, 3, 0, 0, 0], 3);
	expect(one.s[1]).toBeLessThan(1e-12);
	expect(layer(one, 0)[2]).toBeCloseTo(6, 12);
});
it('편 벽돌담은 원래 담에서 읽은 값이고 오른쪽 끝은 그대로다', () => {
	const A = photo('brick').A, B = straighten(A, N);
	for (const i of [0, 20, 54, 95]) expect(B[i * N + N - 1]).toBeCloseTo(A[i * N + N - 1], 12);
	expect(Math.min(...B)).toBeGreaterThanOrEqual(Math.min(...A)); expect(Math.max(...B)).toBeLessThanOrEqual(Math.max(...A));
});
