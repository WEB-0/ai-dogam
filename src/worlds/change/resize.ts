/*
  사진 줄이고 늘리기. 이중삼차 보간(bicubic): 새 점 하나를 옛 점들의 가중 평균으로 정한다. 가까운 점일수록 무게가 크다.
  줄일 때는 무게의 폭을 줄인 배율만큼 넓혀, 버려지는 점의 값도 골고루 섞이게 한다 (계단 무늬가 생기지 않게).
  PyTorch 의 F.interpolate(mode='bicubic', antialias=True) 와 같은 계산이다.
*/
/** 거리 x 만큼 떨어진 점의 무게 (a = −0.5) */
export function cubic(x: number): number {
	x = Math.abs(x);
	return x < 1 ? 1.5 * x * x * x - 2.5 * x * x + 1 : x < 2 ? -0.5 * x * x * x + 2.5 * x * x - 4 * x + 2 : 0;
}
interface Weights { from: Int32Array; n: number; w: Float64Array }
/** 길이 a 짜리 줄을 b 로 바꿀 때, 새 점마다 어느 옛 점을 얼마씩 섞는가 */
export function weights(a: number, b: number): Weights {
	const k = a / b, wide = Math.max(1, k), r = 2 * wide, n = Math.ceil(r) * 2 + 1, from = new Int32Array(b), w = new Float64Array(b * n);
	for (let i = 0; i < b; i++) {
		const c = (i + 0.5) * k, lo = Math.max(0, Math.trunc(c - r + 0.5)), hi = Math.min(a, Math.trunc(c + r + 0.5));
		let s = 0;
		from[i] = lo;
		for (let j = lo; j < hi; j++) s += w[i * n + j - lo] = cubic((j + 0.5 - c) / wide);
		for (let j = 0; j < hi - lo; j++) w[i * n + j] /= s;
	}
	return { from, n, w };
}
/** 회색 그림 한 장의 크기를 바꾼다 */
export function resize(x: ArrayLike<number>, w: number, h: number, w2: number, h2: number): Float32Array {
	const X = weights(w, w2), Y = weights(h, h2), mid = new Float64Array(w2 * h), out = new Float32Array(w2 * h2);
	for (let y = 0; y < h; y++) for (let i = 0; i < w2; i++) { let s = 0; for (let j = 0, p = y * w + X.from[i], q = i * X.n; j < X.n && X.from[i] + j < w; j++) s += x[p + j] * X.w[q + j]; mid[y * w2 + i] = s; }
	for (let i = 0; i < h2; i++) for (let j = 0, q = i * Y.n; j < Y.n && Y.from[i] + j < h; j++) { const v = Y.w[q + j]; if (v) for (let c = 0, p = (Y.from[i] + j) * w2; c < w2; c++) out[i * w2 + c] += v * mid[p + c]; }
	return out;
}
/** 0…1 밖을 자르고, 사진 파일처럼 256단계로 끊는다 */
export const to8 = (x: Float32Array): Float32Array => x.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255) / 255);
export const clip01 = (x: Float32Array): Float32Array => x.map((v) => Math.max(0, Math.min(1, v)));
/** 두 그림의 평균 제곱 차이. edge 만큼 가장자리를 빼고 잰다 */
export function mse(a: ArrayLike<number>, b: ArrayLike<number>, w: number, h: number, edge = 0): number {
	let s = 0, n = 0;
	for (let y = edge; y < h - edge; y++) for (let x = edge; x < w - edge; x++) { s += (a[y * w + x] - b[y * w + x]) ** 2; n++; }
	return s / n;
}
/** 최대 신호 대 잡음비(dB). 클수록 진짜와 가깝다. 값의 범위가 0…1 일 때 −10·log₁₀(평균 제곱 차이) */
export const psnr = (e: number) => -10 * Math.log10(Math.max(e, 1e-12));
