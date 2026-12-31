export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const range = (n: number) => Array.from({ length: n }, (_, i) => i);
export const linspace = (a: number, b: number, n: number) => range(n).map((i) => a + ((b - a) * i) / (n - 1));
export const sum = (a: ArrayLike<number>) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return s; };
export const mean = (a: ArrayLike<number>) => (a.length ? sum(a) / a.length : 0);
export const variance = (a: ArrayLike<number>) => { const m = mean(a); let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - m) ** 2; return a.length ? s / a.length : 0; };
export const std = (a: ArrayLike<number>) => Math.sqrt(variance(a));
export const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
export const norm = (a: ArrayLike<number>) => Math.sqrt(dot(a, a));
export const dist2 = (a: ArrayLike<number>, b: ArrayLike<number>) => { let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2; return s; };
export const cosine = (a: ArrayLike<number>, b: ArrayLike<number>) => dot(a, b) / (norm(a) * norm(b) || 1);
export const argmax = (a: ArrayLike<number>) => { let k = 0; for (let i = 1; i < a.length; i++) if (a[i] > a[k]) k = i; return k; };
export const argmin = (a: ArrayLike<number>) => { let k = 0; for (let i = 1; i < a.length; i++) if (a[i] < a[k]) k = i; return k; };
export const extent = (a: ArrayLike<number>): [number, number] => { let lo = Infinity, hi = -Infinity; for (let i = 0; i < a.length; i++) { if (a[i] < lo) lo = a[i]; if (a[i] > hi) hi = a[i]; } return [lo, hi]; };
export const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));
export function softmax(z: ArrayLike<number>, T = 1): number[] {
	let m = -Infinity;
	for (let i = 0; i < z.length; i++) if (z[i] > m) m = z[i];
	const e = Array.from(z, (v) => Math.exp((v - m) / T)), s = sum(e);
	return e.map((v) => v / s);
}
export const gauss = (x: number, m = 0, s = 1) => Math.exp(-0.5 * ((x - m) / s) ** 2) / (s * Math.sqrt(2 * Math.PI));
export function erf(x: number): number {
	const t = 1 / (1 + 0.3275911 * Math.abs(x));
	const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
	return x >= 0 ? y : -y;
}
export const normCdf = (x: number, m = 0, s = 1) => 0.5 * (1 + erf((x - m) / (s * Math.SQRT2)));
export function lgamma(x: number): number {
	const g = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.001208650973866179, -0.000005395239384953];
	let y = x; const t = x + 5.5 - (x + 0.5) * Math.log(x + 5.5); let s = 1.000000000190015;
	for (const c of g) s += c / ++y;
	return -t + Math.log((2.5066282746310005 * s) / x);
}

/* ---- 작은 행렬 (행 우선 2차원 배열) ---- */
export type Mat = number[][];
export const zeros = (r: number, c: number): Mat => range(r).map(() => new Array(c).fill(0));
export const eye = (n: number): Mat => range(n).map((i) => range(n).map((j) => (i === j ? 1 : 0)));
export const transpose = (A: Mat): Mat => A[0].map((_, j) => A.map((r) => r[j]));
export const matmul = (A: Mat, B: Mat): Mat => { const T = transpose(B); return A.map((r) => T.map((c) => dot(r, c))); };
export const matvec = (A: Mat, v: ArrayLike<number>): number[] => A.map((r) => dot(r, v));
/** Ax = b 를 푼다 (피벗을 고르는 가우스 소거) */
export function solve(A: Mat, b: number[]): number[] {
	const n = b.length, M = A.map((r, i) => [...r, b[i]]);
	for (let i = 0; i < n; i++) {
		let p = i;
		for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r;
		[M[i], M[p]] = [M[p], M[i]];
		const d = M[i][i] || 1e-12;
		for (let r = i + 1; r < n; r++) { const f = M[r][i] / d; if (f) for (let c = i; c <= n; c++) M[r][c] -= f * M[i][c]; }
	}
	const x = new Array(n).fill(0);
	for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let c = i + 1; c < n; c++) s -= M[i][c] * x[c]; x[i] = s / (M[i][i] || 1e-12); }
	return x;
}
export const inverse = (A: Mat): Mat => transpose(eye(A.length).map((e) => solve(A, e)));
export function covariance(X: Mat): Mat {
	const m = X[0].map((_, j) => mean(X.map((r) => r[j]))), d = m.length, C = zeros(d, d);
	for (const r of X) for (let i = 0; i < d; i++) for (let j = 0; j < d; j++) C[i][j] += ((r[i] - m[i]) * (r[j] - m[j])) / X.length;
	return C;
}
/** 대칭행렬의 고윳값(큰 것부터)과 고유벡터(vectors[k]가 k번째). 야코비 회전 */
export function eigSym(S: Mat): { values: number[]; vectors: Mat } {
	const n = S.length, A = S.map((r) => r.slice()), V = eye(n);
	for (let sweep = 0; sweep < 60; sweep++) {
		let off = 0;
		for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off += A[p][q] ** 2;
		if (off < 1e-20) break;
		for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
			if (Math.abs(A[p][q]) < 1e-15) continue;
			const th = (A[q][q] - A[p][p]) / (2 * A[p][q]);
			const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
			for (let k = 0; k < n; k++) { const a = A[k][p], b = A[k][q]; A[k][p] = c * a - s * b; A[k][q] = s * a + c * b; }
			for (let k = 0; k < n; k++) { const a = A[p][k], b = A[q][k]; A[p][k] = c * a - s * b; A[q][k] = s * a + c * b; }
			for (let k = 0; k < n; k++) { const a = V[k][p], b = V[k][q]; V[k][p] = c * a - s * b; V[k][q] = s * a + c * b; }
		}
	}
	const idx = range(n).sort((i, j) => A[j][j] - A[i][i]);
	return { values: idx.map((i) => A[i][i]), vectors: idx.map((i) => range(n).map((k) => V[k][i])) };
}
/** A = U·diag(S)·Vᵀ. U의 열이 왼쪽 벡터이고, U[k], V[k] 로 k번째 벡터를 꺼낸다 (행으로 저장) */
export function svd(A: Mat): { U: Mat; S: number[]; V: Mat } {
	const m = A.length, n = A[0].length;
	if (m < n) { const r = svd(transpose(A)); return { U: r.V, S: r.S, V: r.U }; }
	const { values, vectors } = eigSym(matmul(transpose(A), A));
	const S = values.map((v) => Math.sqrt(Math.max(0, v)));
	const U = vectors.map((v, k) => { const u = matvec(A, v); return S[k] > 1e-10 ? u.map((x) => x / S[k]) : u.map(() => 0); });
	return { U, S, V: vectors };
}
