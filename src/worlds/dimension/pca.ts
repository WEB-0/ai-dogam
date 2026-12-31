/* 64칸 그림 여러 장의 주성분 분석. PCA 편이 만들고 t-SNE·UMAP 편과 자기조직화 지도 편이 출발점으로 빌려 쓴다. */
import { eigSym } from '../../kit/math.ts';

export interface Pca {
	dim: number;
	/** 칸마다의 평균 */
	mean: Float64Array;
	/** 퍼진 정도(분산)가 큰 것부터 */
	values: number[];
	/** axes[k] 가 k번째 주성분 방향. 길이 1 이고 서로 직각이다 */
	axes: Float64Array[];
	/** 분산을 모두 더한 값 */
	total: number;
}
export function meanOf(X: Float64Array, n: number, dim: number): Float64Array {
	const m = new Float64Array(dim);
	for (let i = 0; i < n; i++) for (let k = 0; k < dim; k++) m[k] += X[i * dim + k] / n;
	return m;
}
/** 칸끼리의 공분산 (n 으로 나눈다). dim×dim 을 한 줄로 */
export function covOf(X: Float64Array, n: number, dim: number, mean = meanOf(X, n, dim)): Float64Array {
	const C = new Float64Array(dim * dim), d = new Float64Array(dim);
	for (let i = 0; i < n; i++) {
		for (let k = 0; k < dim; k++) d[k] = X[i * dim + k] - mean[k];
		for (let a = 0; a < dim; a++) if (d[a]) for (let b = a; b < dim; b++) C[a * dim + b] += (d[a] * d[b]) / n;
	}
	for (let a = 0; a < dim; a++) for (let b = 0; b < a; b++) C[a * dim + b] = C[b * dim + a];
	return C;
}
export function pca(X: Float64Array, n: number, dim: number): Pca {
	const mean = meanOf(X, n, dim), C = covOf(X, n, dim, mean);
	const { values, vectors } = eigSym(Array.from({ length: dim }, (_, a) => Array.from(C.subarray(a * dim, (a + 1) * dim))));
	/* 방향은 뒤집어도 같은 답이라, 가장 큰 값이 양수가 되게 부호를 정한다 */
	const axes = vectors.map((v) => { let k = 0; for (let i = 1; i < dim; i++) if (Math.abs(v[i]) > Math.abs(v[k]) + 1e-12) k = i; return Float64Array.from(v, (x) => (v[k] < 0 ? -x : x)); });
	return { dim, mean, values: values.map((v) => Math.max(0, v)), axes, total: values.reduce((s, v) => s + v, 0) };
}
/** 그림 하나를 방향 하나에 내린 그림자의 자리 */
export function onto(x: ArrayLike<number>, mean: Float64Array, axis: ArrayLike<number>): number {
	let s = 0;
	for (let k = 0; k < axis.length; k++) s += (x[k] - mean[k]) * axis[k];
	return s;
}
/** 모든 그림을 방향 둘에 내린 자리. [x0, y0, x1, y1, …] */
export function project(X: Float64Array, n: number, mean: Float64Array, u: ArrayLike<number>, v: ArrayLike<number>): Float64Array {
	const dim = mean.length, out = new Float64Array(2 * n);
	for (let i = 0; i < n; i++) { const x = X.subarray(i * dim, (i + 1) * dim); out[2 * i] = onto(x, mean, u); out[2 * i + 1] = onto(x, mean, v); }
	return out;
}
/** 방향 몇 개에 내린 값만 가지고 되살린 그림 */
export function rebuild(x: ArrayLike<number>, mean: Float64Array, axes: readonly ArrayLike<number>[]): Float64Array {
	const out = Float64Array.from(mean);
	for (const a of axes) { const t = onto(x, mean, a); for (let k = 0; k < out.length; k++) out[k] += t * a[k]; }
	return out;
}
