/* 별점표를 작은 숫자표 두 개로 나눈다.
   별점 ≈ 기본 점수(전체 평균 + 독자의 버릇 + 책의 인기) + 독자의 숫자 K개와 책의 숫자 K개를 차례대로 곱해 더한 값
   보이는 칸에서 틀린 만큼을 제곱해 더한 값이 줄어드는 쪽으로 모든 숫자를 한꺼번에 조금씩 고친다(경사하강). */
import { rng } from '../../kit/rng.ts';
import { miss, N_BOOKS as M, READERS as N, SEEN } from '../../worlds/taste/table.ts';

/** 보이는 칸 230개 [독자, 책, 별점] */
export const KNOWN: readonly (readonly [u: number, i: number, r: number])[] = SEEN.flatMap((row, u) => row.flatMap((r, i) => (r ? [[u, i, r] as const] : [])));
export const MEAN = KNOWN.reduce((s, k) => s + k[2], 0) / KNOWN.length;

/** 어느 한때의 숫자들. p[u * K + k] 는 독자 u 의 k번째 숫자, q[i * K + k] 는 책 i 의 k번째 숫자 */
export interface State { p: Float64Array; q: Float64Array; /** 독자의 버릇, 책의 인기 */ bu: Float64Array; bi: Float64Array }
export interface Learned { K: number; /** states[t] 는 t걸음 뒤 */ states: readonly State[]; /** 보이는 칸과 가린 칸에서 틀린 정도 */ shown: readonly number[]; hidden: readonly number[] }

/** 숫자가 커지면 매기는 벌점의 세기: 취향 숫자 2, 버릇과 인기 3 */
export const PENALTY = { taste: 2, base: 3 } as const;
export const RATE = 0.04;
export const STEPS = 160;

/** 취향 숫자 없이 기본 점수만 맞춘다. 번갈아 푼다 */
function base(): Pick<State, 'bu' | 'bi'> {
	const bu = new Float64Array(N), bi = new Float64Array(M);
	for (let t = 0; t < 60; t++) for (const side of [0, 1] as const) {
		const to = side ? bi : bu, from = side ? bu : bi, sum = new Float64Array(to.length), n = new Float64Array(to.length);
		for (const [u, i, r] of KNOWN) { const a = side ? i : u, b = side ? u : i; sum[a] += r - MEAN - from[b]; n[a]++; }
		for (let a = 0; a < to.length; a++) to[a] = sum[a] / (n[a] + PENALTY.base);
	}
	return { bu, bi };
}
export function score(s: State, K: number, u: number, i: number): number {
	let v = MEAN + s.bu[u] + s.bi[i];
	for (let k = 0; k < K; k++) v += s.p[u * K + k] * s.q[i * K + k];
	return v;
}
/** 줄이려는 값: 틀린 만큼의 제곱을 모두 더하고 벌점을 보탠 것 */
export function loss(s: State, K: number, penalty: boolean): number {
	const sq = (a: Float64Array) => a.reduce((t, v) => t + v * v, 0);
	return KNOWN.reduce((t, [u, i, r]) => t + (score(s, K, u, i) - r) ** 2, 0) + (penalty ? PENALTY.taste * (sq(s.p) + sq(s.q)) + PENALTY.base * (sq(s.bu) + sq(s.bi)) : 0);
}
/** loss 의 기울기의 절반. 어느 쪽으로 얼마나 고칠지 */
export function slope(s: State, K: number, penalty: boolean): State {
	const l = penalty ? PENALTY.taste : 0, b = penalty ? PENALTY.base : 0;
	const p = s.p.map((v) => l * v), q = s.q.map((v) => l * v), bu = s.bu.map((v) => b * v), bi = s.bi.map((v) => b * v);
	for (const [u, i, r] of KNOWN) {
		const e = score(s, K, u, i) - r;
		bu[u] += e; bi[i] += e;
		for (let k = 0; k < K; k++) { p[u * K + k] += e * s.q[i * K + k]; q[i * K + k] += e * s.p[u * K + k]; }
	}
	return { p, q, bu, bi };
}
/** 아주 작은 난수에서 시작해 steps 걸음을 배우고, 걸음마다의 숫자와 틀린 정도를 모두 돌려준다 */
export function learn(K: number, penalty = true, seed = 12, steps = STEPS): Learned {
	const r = rng(seed), small = (n: number) => Float64Array.from({ length: n }, () => r.normal(0, 0.3));
	let s: State = { p: small(N * K), q: small(M * K), ...base() };
	const states = [s], shown: number[] = [], hidden: number[] = [];
	const note = () => { shown.push(Math.sqrt(KNOWN.reduce((t, [u, i, v]) => t + (score(s, K, u, i) - v) ** 2, 0) / KNOWN.length)); hidden.push(miss((u, i) => score(s, K, u, i))); };
	note();
	for (let t = 0; t < steps; t++) {
		const g = slope(s, K, penalty), go = (a: Float64Array, d: Float64Array) => a.map((v, j) => v - RATE * d[j]);
		s = { p: go(s.p, g.p), q: go(s.q, g.q), bu: go(s.bu, g.bu), bi: go(s.bi, g.bi) };
		states.push(s); note();
	}
	return { K, states, shown, hidden };
}

/** 대칭 행렬의 고유벡터를 고윳값이 큰 차례로. 야코비 회전 */
function axes(a: number[][]): number[][] {
	const n = a.length, m = a.map((r) => r.slice()), v: number[][] = m.map((_, i) => m.map((_, j) => (i === j ? 1 : 0)));
	for (let round = 0; round < 60; round++) for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
		if (Math.abs(m[i][j]) < 1e-14) continue;
		const w = 0.5 * Math.atan2(2 * m[i][j], m[i][i] - m[j][j]), c = Math.cos(w), s = Math.sin(w);
		for (let k = 0; k < n; k++) { const x = m[k][i], y = m[k][j]; m[k][i] = c * x + s * y; m[k][j] = c * y - s * x; }
		for (let k = 0; k < n; k++) { const x = m[i][k], y = m[j][k]; m[i][k] = c * x + s * y; m[j][k] = c * y - s * x; }
		for (let k = 0; k < n; k++) { const x = v[k][i], y = v[k][j]; v[k][i] = c * x + s * y; v[k][j] = c * y - s * x; }
	}
	return m.map((_, i) => i).sort((i, j) => m[j][j] - m[i][i]).map((i) => v.map((r) => r[i]));
}
/** 모든 숫자 묶음을 함께 돌린다. 곱해서 더한 값은 어떻게 돌려도 그대로다. to[k] 는 새 축 k 의 방향 */
export function turn(s: State, K: number, to: readonly (readonly number[])[]): State {
	const go = (a: Float64Array) => a.map((_, j) => { const n = Math.floor(j / K) * K, d = to[j % K]; let t = 0; for (let k = 0; k < K; k++) t += a[n + k] * d[k]; return t; });
	return { p: go(s.p), q: go(s.q), bu: s.bu, bi: s.bi };
}
/** 배운 결과를 보기 좋게 돌려 놓는다. 책들이 가장 넓게 퍼진 쪽이 첫째 숫자가 되고, right 와 up 에 적은 책들이 오른쪽과 위로 온다 */
export function settle(m: Learned, right: readonly number[], up: readonly number[]): Learned {
	const { K } = m, q = m.states[m.states.length - 1].q;
	const to = axes(Array.from({ length: K }, (_, a) => Array.from({ length: K }, (_, b) => { let t = 0; for (let i = 0; i < M; i++) t += q[i * K + a] * q[i * K + b]; return t; })));
	[right, up].forEach((books, k) => { if (to[k] && books.reduce((t, i) => t + to[k].reduce((x, d, a) => x + d * q[i * K + a], 0), 0) < 0) to[k] = to[k].map((d) => -d); });
	return { ...m, states: m.states.map((s) => turn(s, K, to)) };
}
