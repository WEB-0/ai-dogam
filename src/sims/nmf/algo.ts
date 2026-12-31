/*
  글씨 n장을 조각 r개로 나누기.  X ≈ A·P   (X: 글씨마다 한 줄, A: 글씨마다 조각을 쓴 양, P: 조각마다 한 줄)
  조각을 그대로 두고 양을 가장 잘 맞게 고치고, 양을 그대로 두고 조각을 고친다. 고치는 차례는 scikit-learn 의 NMF(solver='cd')와 같다.
  ‘더하기만’이면 고친 값이 0보다 작을 때 0으로 바꾼다. ‘빼기도’면 그대로 둔다. 두 방법이 다른 곳은 그 한 줄(fix)뿐이다.
*/

/** 글씨 여러 장. 빈 칸은 셈에서 건너뛰려고 잉크가 있는 칸만 모아 둔다 */
export interface Sheets {
	n: number;
	/** 한 장의 칸 수 */
	m: number;
	/** i번째 글씨의 잉크는 at[i] 부터 at[i+1] 앞까지. cell 이 칸의 번호, ink 가 진하기 */
	at: Int32Array; cell: Int32Array; ink: Float64Array;
	/** 진하기를 제곱해 모두 더한 값 */
	sq: number;
}
export function gather(X: ArrayLike<number>, n: number, m: number): Sheets {
	const at = [0], cell: number[] = [], ink: number[] = [];
	let sq = 0;
	for (let i = 0; i < n; i++) {
		for (let j = 0; j < m; j++) { const v = X[i * m + j]; if (v) { cell.push(j); ink.push(v); sq += v * v; } }
		at.push(cell.length);
	}
	return { n, m, at: Int32Array.from(at), cell: Int32Array.from(cell), ink: Float64Array.from(ink), sq };
}

export interface Parts {
	r: number;
	/** n×r 쓴 양 */
	A: Float64Array;
	/** m×r 조각. 칸마다 한 줄이라, 조각 k 의 칸 j 는 Q[j*r + k] */
	Q: Float64Array;
}
/** 처음 값: 0보다 큰 아무 수 (|정규분포| × 크기). scikit-learn 의 init='random' 과 같은 꼴 */
export function begin(S: Sheets, r: number, normal: () => number): Parts {
	const size = Math.sqrt(S.ink.reduce((s, v) => s + v, 0) / (S.n * S.m) / r), some = (k: number) => Float64Array.from({ length: k }, () => size * Math.abs(normal()));
	const Q = some(S.m * r);
	return { r, A: some(S.n * r), Q };
}
/** r열짜리 표의 열끼리 곱한 r×r */
function gram(W: Float64Array, r: number): Float64Array {
	const G = new Float64Array(r * r);
	for (let o = 0; o < W.length; o += r) for (let a = 0; a < r; a++) { const x = W[o + a]; if (x) for (let b = 0; b < r; b++) G[a * r + b] += x * W[o + b]; }
	return G;
}
/** W 의 열을 하나씩, 다른 열은 그대로 두고 가장 잘 맞는 값으로 고친다. G 는 상대편 표의 gram, B 는 자료와 상대편을 곱한 표 */
function fix(W: Float64Array, r: number, G: Float64Array, B: Float64Array, plus: boolean) {
	for (let k = 0; k < r; k++) {
		const h = G[k * r + k];
		if (h === 0) continue;
		for (let o = 0; o < W.length; o += r) {
			let g = -B[o + k];
			for (let q = 0; q < r; q++) g += G[k * r + q] * W[o + q];
			const v = W[o + k] - g / h;
			W[o + k] = plus && v < 0 ? 0 : v;
		}
	}
}
/** 한 번 고치기: 양을 고치고, 이어서 조각을 고친다. 받은 것은 그대로 두고 새것을 돌려준다 */
export function improve(S: Sheets, s: Parts, plus: boolean): Parts {
	const { n, m, at, cell, ink } = S, { r } = s, A = s.A.slice(), Q = s.Q.slice(), XQ = new Float64Array(n * r), XA = new Float64Array(m * r);
	for (let i = 0; i < n; i++) for (let e = at[i]; e < at[i + 1]; e++) { const x = ink[e], q = cell[e] * r, o = i * r; for (let k = 0; k < r; k++) XQ[o + k] += x * Q[q + k]; }
	fix(A, r, gram(Q, r), XQ, plus);
	for (let i = 0; i < n; i++) for (let e = at[i]; e < at[i + 1]; e++) { const x = ink[e], q = cell[e] * r, o = i * r; for (let k = 0; k < r; k++) XA[q + k] += x * A[o + k]; }
	fix(Q, r, gram(A, r), XA, plus);
	return { r, A, Q };
}
/** 칸마다 진하기가 어긋난 정도 (차이를 제곱해 평균 내고 제곱근). 0…1 */
export function miss(S: Sheets, s: Parts): number {
	const { r, A, Q } = s, GA = gram(A, r), GQ = gram(Q, r);
	let both = 0, made = 0;
	for (let i = 0; i < S.n; i++) for (let e = S.at[i]; e < S.at[i + 1]; e++) { const q = S.cell[e] * r; let v = 0; for (let k = 0; k < r; k++) v += A[i * r + k] * Q[q + k]; both += S.ink[e] * v; }
	for (let i = 0; i < r * r; i++) made += GA[i] * GQ[i];
	return Math.sqrt(Math.max(0, S.sq - 2 * both + made) / (S.n * S.m));
}

/** 보여 줄 조각. 가장 진한 칸이 1이 되게 맞춘다. 그래야 ‘조각 × 0.8’이 가장 진한 칸에 잉크를 0.8만큼 칠한다는 뜻이 된다. 미리 셈해 둔 조각(1바이트)과 똑같아지도록 255단계로 맞춘다 */
export function pieces(s: Parts): Float64Array[] {
	const { r, Q } = s, m = Q.length / r;
	return Array.from({ length: r }, (_, k) => {
		let top = 0;
		for (let j = 0; j < m; j++) { const v = Q[j * r + k]; if (Math.abs(v) > Math.abs(top)) top = v; }
		return Float64Array.from({ length: m }, (_, j) => (top ? Math.round((Q[j * r + k] / top) * 255) / 255 : 0));
	});
}
/** 글씨 한 장에 조각마다 쓸 양. 조각은 그대로 두고 양만 더 고칠 것이 없을 때까지 고친다 */
export function amounts(x: ArrayLike<number>, P: readonly Float64Array[], plus: boolean): Float64Array {
	const r = P.length, G = new Float64Array(r * r), b = new Float64Array(r), a = new Float64Array(r);
	for (let k = 0; k < r; k++) {
		for (let q = 0; q <= k; q++) { let t = 0; for (let j = 0; j < P[k].length; j++) t += P[k][j] * P[q][j]; G[k * r + q] = G[q * r + k] = t; }
		for (let j = 0; j < P[k].length; j++) b[k] += P[k][j] * x[j];
	}
	for (let t = 0; t < 2000; t++) {
		let move = 0;
		for (let k = 0; k < r; k++) {
			const h = G[k * r + k];
			if (!h) continue;
			let g = -b[k];
			for (let q = 0; q < r; q++) g += G[k * r + q] * a[q];
			const v = a[k] - g / h, w = plus && v < 0 ? 0 : v;
			move = Math.max(move, Math.abs(w - a[k]));
			a[k] = w;
		}
		if (move < 1e-7) break;
	}
	return a;
}
/** 조각 몇 개를 양만큼 더한 그림 */
export function pile(P: readonly Float64Array[], a: ArrayLike<number>, ids: readonly number[], m: number): Float64Array {
	const out = new Float64Array(m);
	for (const k of ids) for (let j = 0; j < m; j++) out[j] += a[k] * P[k][j];
	return out;
}
/** 조각 몇 개로 칠한 잉크와 지운 잉크. 새까만 칸 하나가 1이다 */
export function ink(P: readonly Float64Array[], a: ArrayLike<number>, ids: readonly number[]): { laid: number; wiped: number } {
	let laid = 0, wiped = 0;
	for (const k of ids) for (const p of P[k]) { const v = a[k] * p; if (v > 0) laid += v; else wiped -= v; }
	return { laid, wiped };
}
/** 두 그림이 칸마다 어긋난 정도. 0…1 */
export const gap = (x: ArrayLike<number>, y: ArrayLike<number>): number => { let t = 0; for (let j = 0; j < x.length; j++) t += (x[j] - y[j]) ** 2; return Math.sqrt(t / x.length); };
