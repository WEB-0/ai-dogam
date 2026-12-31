/*
  만드는 쪽과 가려내는 쪽이 쓰는 작은 신경망과, 겨루기 한 판. 숫자 2개 → 32칸 → 32칸 → 숫자 O개 (만드는 쪽은 자리 둘, 가려내는 쪽은 답 하나).
  한 화면에서 네 겨루기를 천오백 판씩 배우게 하려고, 실제로는 같은 셈을 하는 WebAssembly(kernel.ts, 원본은 tools/train/gan_kernel.c)가 돈다.
  이 파일은 그것이 없는 브라우저에서 대신 돌고, 시험에서 PyTorch 와 견주는 기준이 된다.
*/
export const H = 32, BATCH = 64;
/** 가려내는 쪽의 숨은 칸은 음수를 0.2배로 남긴다. 만드는 쪽은 0 으로 만든다 (ReLU) */
export const LEAK = 0.2;
/** 가중치가 놓인 자리: 가로 몫(H) 세로 몫(H) 더하는 값(H) │ 칸마다 나가는 32칸의 몫(H×H) 더하는 값(H) │ 답의 몫(O×H) 더하는 값(O) */
const B1 = 2 * H, W = 3 * H, B2 = W + H * H, U = B2 + H;
export const size = (O: number) => U + O * H + O;

export interface Pass { h1: Float64Array; h2: Float64Array; y: Float64Array }
export const pass = (O: number, n: number): Pass => ({ h1: new Float64Array(n * H), h2: new Float64Array(n * H), y: new Float64Array(n * O) });

/** 앞으로: 점 n 개(x, y 번갈아)를 넣어 답을 구한다 */
export function forward(p: Float32Array, O: number, x: ArrayLike<number>, n: number, out: Pass): Pass {
	const leak = O === 1 ? LEAK : 0, { h1, h2, y } = out;
	for (let i = 0; i < n; i++) {
		const a = i * H, x0 = x[2 * i], x1 = x[2 * i + 1];
		for (let j = 0; j < H; j++) { const v = p[j] * x0 + p[H + j] * x1 + p[B1 + j]; h1[a + j] = v > 0 ? v : leak * v; h2[a + j] = p[B2 + j]; }
		for (let k = 0; k < H; k++) { const t = h1[a + k], q = W + k * H; for (let j = 0; j < H; j++) h2[a + j] += p[q + j] * t; }
		for (let j = 0; j < H; j++) if (h2[a + j] <= 0) h2[a + j] *= leak;
		for (let o = 0; o < O; o++) { let v = p[U + O * H + o]; for (let j = 0; j < H; j++) v += p[U + o * H + j] * h2[a + j]; y[i * O + o] = v; }
	}
	return out;
}
/** 뒤로: 답을 어느 쪽으로 고칠지(dy)에서 거슬러 올라간다. g 를 주면 가중치의 기울기를 모으고, dx 를 주면 넣은 점이 갈 방향을 적는다 */
export function backward(p: Float32Array, O: number, x: ArrayLike<number>, n: number, { h1, h2 }: Pass, dy: ArrayLike<number>, g: Float64Array | null, dx: Float64Array | null): void {
	const leak = O === 1 ? LEAK : 0, s = new Float64Array(H);
	for (let i = 0; i < n; i++) {
		const a = i * H;
		s.fill(0);
		for (let o = 0; o < O; o++) { const e = dy[i * O + o], q = U + o * H; if (g) g[U + O * H + o] += e; for (let j = 0; j < H; j++) { if (g) g[q + j] += e * h2[a + j]; s[j] += e * p[q + j]; } }
		for (let j = 0; j < H; j++) { if (h2[a + j] <= 0) s[j] *= leak; if (g) g[B2 + j] += s[j]; }
		let u = 0, v = 0;
		for (let k = 0; k < H; k++) {
			const q = W + k * H, e = h1[a + k]; let t = 0;
			for (let j = 0; j < H; j++) { t += p[q + j] * s[j]; if (g) g[q + j] += e * s[j]; }
			if (e <= 0) t *= leak;
			if (g) { g[k] += t * x[2 * i]; g[H + k] += t * x[2 * i + 1]; g[B1 + k] += t; }
			u += t * p[k]; v += t * p[H + k];
		}
		if (dx) { dx[2 * i] = u; dx[2 * i + 1] = v; }
	}
}
/** 가중치와, 고칠 때 쓰는 두 평균 */
export interface Learner { p: Float32Array; m: Float64Array; v: Float64Array; b1: number; b2: number }
export const learner = (p: Float32Array): Learner => ({ p, m: new Float64Array(p.length), v: new Float64Array(p.length), b1: 1, b2: 1 });
/** 모은 기울기만큼 한 번 고친다. torch.optim.Adam(betas=(0.5, 0.99)) 과 같은 셈 */
export function adam(q: Learner, g: Float64Array, lr: number): void {
	const { p, m, v } = q, r = lr / (1 - (q.b1 *= 0.5)), c = 1 / (1 - (q.b2 *= 0.99));
	for (let i = 0; i < p.length; i++) { m[i] = 0.5 * m[i] + 0.5 * g[i]; v[i] = 0.99 * v[i] + 0.01 * g[i] * g[i]; p[i] -= (r * m[i]) / (Math.sqrt(v[i] * c) + 1e-8); g[i] = 0; }
}

export const chance = (v: number) => 1 / (1 + Math.exp(-v));
const a = pass(2, BATCH), b = pass(1, BATCH), dy = new Float64Array(BATCH), dx = new Float64Array(2 * BATCH), g = new Float64Array(size(2));
/** 겨루기 한 판: 가려내는 쪽이 한 번 배우고, 만드는 쪽이 k 번 배운다. real 은 진짜 점 64개, z 는 잡음 64개씩 (k + 1) 묶음 */
export function round(maker: Learner, judge: Learner, k: number, real: ArrayLike<number>, z: Float32Array, lr: number): void {
	const grad = (O: number) => g.subarray(0, size(O));
	/* 가려내는 쪽: 진짜에는 1, 만든 것에는 0 이라고 답하게 고친다 */
	const made = Float64Array.from(forward(maker.p, 2, z, BATCH, a).y), g1 = grad(1);
	forward(judge.p, 1, real, BATCH, b); for (let i = 0; i < BATCH; i++) dy[i] = (chance(b.y[i]) - 1) / BATCH; backward(judge.p, 1, real, BATCH, b, dy, g1, null);
	forward(judge.p, 1, made, BATCH, b); for (let i = 0; i < BATCH; i++) dy[i] = chance(b.y[i]) / BATCH; backward(judge.p, 1, made, BATCH, b, dy, g1, null);
	adam(judge, g1, lr);
	/* 만드는 쪽: 가려내는 쪽이 1 이라고 답할 자리로 점을 민다 */
	for (let t = 1; t <= k; t++) {
		const q = z.subarray(2 * BATCH * t, 2 * BATCH * (t + 1)), g2 = grad(2);
		forward(maker.p, 2, q, BATCH, a); forward(judge.p, 1, a.y, BATCH, b);
		for (let i = 0; i < BATCH; i++) dy[i] = (chance(b.y[i]) - 1) / BATCH;
		backward(judge.p, 1, a.y, BATCH, b, dy, null, dx); backward(maker.p, 2, q, BATCH, a, dx, g2, null);
		adam(maker, g2, lr);
	}
}
