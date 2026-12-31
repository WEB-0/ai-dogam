import { expect, test } from 'vitest';
import { drive, DRIFT, far, kalman, miss, NOISE, REACH, reckon, SEED, STEPS, trustOf, type Drive } from '../src/sims/kalman/algo';
import { rng } from '../src/kit/rng';

/* 바깥 기준: 1..T 의 자리를 모두 모르는 값으로 놓고, 어림한 움직임과 GPS 를 한꺼번에 맞추는 가중 최소제곱.
   한쪽 축씩 세 줄짜리 띠 행렬을 풀면 마지막 자리와 그 분산이 칼만 필터의 답과 같아야 한다. */
function batch(d: Drive, r: number, T: number, ax: 0 | 1): { x: number; v: number } {
	/* diag 는 지금 자리의 정보량, rhs 는 그 오른쪽. 처음에는 15 m 빗나갈 수 있는 첫 신호뿐이다 */
	const a = 1 / DRIFT ** 2, b = 1 / r ** 2; let diag = 1 / NOISE ** 2, rhs = d.gps[0]![ax] * diag;
	for (let t = 1; t <= T; t++) {
		/* 앞 자리를 소거해 올라온다 */
		const m = d.moves[t][ax], z = d.gps[t], k = a / (diag + a);
		rhs = a * m + k * (rhs - a * m); diag = a - a * k;
		if (z) { diag += b; rhs += b * z[ax]; }
	}
	return { x: rhs / diag, v: 1 / diag };
}
test('모든 잰 값을 한꺼번에 푸는 최소제곱과 답이 같다', () => {
	for (const way of ['open', 'tunnel', 'towers'] as const) for (const r of [0.75, 3, 15, 80, 300]) for (const seed of [1, 7, SEED]) {
		const d = drive(rng(seed), way), f = kalman(d, r);
		for (const T of [1, 2, 9, 20, 32, STEPS]) for (const ax of [0, 1] as const) { const q = batch(d, r, T, ax); expect(f.at[T][ax]).toBeCloseTo(q.x, 6); expect(f.tight[T]).toBeCloseTo(q.v, 6); }
	}
});
test('씨앗 400개: 섞은 쪽의 오차가 가장 작고, 동그라미는 진짜 자리를 95% 담는다', () => {
	/* NumPy 로 따로 만든 난수 1만 번의 평균 */
	const REF = { gps: 18.78, dead: 30.26, mix: 9.29 };
	let g = 0, d = 0, m = 0, top = 0, inn = 0; const N = 400;
	for (let k = 1; k <= N; k++) {
		const q = drive(rng(k)), f = kalman(q, NOISE), G = miss(q.gps, q.truth, STEPS), D = miss(reckon(q), q.truth, STEPS), M = miss(f.at, q.truth, STEPS);
		g += G / N; d += D / N; m += M / N; if (M < G && M < D) top++;
		for (let t = 1; t <= STEPS; t++) if (far(f.at[t], q.truth[t]) < REACH * Math.sqrt(f.tight[t])) inn++;
	}
	console.log({ gps: g, reckon: d, kalman: m, top, inside: inn / N / STEPS });
	expect(Math.abs(g - REF.gps)).toBeLessThan(0.4); expect(Math.abs(d - REF.dead)).toBeLessThan(1); expect(Math.abs(m - REF.mix)).toBeLessThan(0.3);
	expect(top).toBeGreaterThan(385); expect(Math.abs(inn / N / STEPS - 0.95)).toBeLessThan(0.01);
});
test('믿는 정도가 진짜 떨림(15 m)과 맞을 때 오차가 가장 작다', () => {
	const mean = (r: number) => { let s = 0; for (let k = 1; k <= 200; k++) { const q = drive(rng(k)); s += miss(kalman(q, r).at, q.truth, STEPS) / 200; } return s; };
	const best = mean(15); for (const r of [0.75, 3, 7, 30, 60, 300]) expect(mean(r)).toBeGreaterThan(best);
	expect([0, 0.5, 1].map(trustOf)).toEqual([300, 15, 0.75]);
});
test('화면에 쓴 씨앗에서도 설명대로 된다', () => {
	const o = drive(rng(SEED)), end = STEPS, M = (v: number, w = o) => miss(kalman(w, trustOf(v)).at, w.truth, end);
	const g = miss(o.gps, o.truth, end), d = miss(reckon(o), o.truth, end);
	const tn = drive(rng(SEED), 'tunnel'), f = kalman(tn, 15), tw = drive(rng(SEED), 'towers'), q = kalman(tw, 15);
	const inn = (f: ReturnType<typeof kalman>, w: Drive) => { let c = 0; for (let t = 1; t <= end; t++) if (far(f.at[t], w.truth[t]) < REACH * Math.sqrt(f.tight[t])) c++; return c; };
	console.log({ gps: g, reckon: d, mid: M(0.5), only: M(1), blind: M(0), exit: f.gain[32], before: f.gain[14], miss31: far(f.at[31], tn.truth[31]), miss32: far(f.at[32], tn.truth[32]), towers: miss(q.at, tw.truth, end), inOpen: inn(kalman(o, 15), o), inTowers: inn(q, tw), reach: [f.tight[14], f.tight[31], f.tight[32]].map((v) => REACH * Math.sqrt(v)) });
	expect(M(0.5)).toBeLessThan(g / 2); expect(M(0.5)).toBeLessThan(d / 3); expect(Math.abs(M(1) - g)).toBeLessThan(1); expect(Math.abs(M(0) - d)).toBeLessThan(2);
	/* 처음 세 걸음과 터널을 나온 첫 신호에서, 당기고 나면 진짜 자리에 더 가깝다 */
	const w = kalman(o, 15); for (const t of [1, 2, 3]) expect(far(w.at[t], o.truth[t])).toBeLessThan(far(w.guess[t], o.truth[t]));
	expect(far(f.at[32], tn.truth[32])).toBeLessThan(far(f.guess[32], tn.truth[32]) / 2);
	expect(w.gain[1]).toBeCloseTo(0.517, 3);
	expect(f.gain.slice(15, 32).every((k) => k === 0)).toBe(true); expect(f.gain[32]).toBeCloseTo(0.6, 2); expect(f.gain[14]).toBeCloseTo(0.23, 2);
	expect(inn(q, tw)).toBeLessThan(33); expect(inn(kalman(o, 15), o)).toBeGreaterThan(43);
});
