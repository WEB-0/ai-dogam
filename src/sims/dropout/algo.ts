/* 숨은 칸 H개짜리 신경망(입력 1 → tanh 칸 H → 모두 더한 값)이 흔들린 점 몇 개를 보고 곡선을 배운다.
   드롭아웃은 걸음마다 칸을 확률 p 로 끄고, 남은 칸의 값을 1/(1−p)배로 키워 배운다. 답할 때는 모두 켜고 키우지 않는다. */
import { rng, type Rng } from '../../kit/rng.ts';

export interface Pt { x: number; y: number }
export const H = 48, STEPS = 3000, RATE = 0.03, EDGE = 3;
export const DOTS = 16, NOISE = 0.4;
/** 점을 흔들기 전의 진짜 곡선 */
export const truth = (x: number) => 1.3 * Math.sin(1.1 * x);
export function scatter(seed: number, n = DOTS, noise = NOISE): Pt[] {
	const r = rng(seed);
	return Array.from({ length: n }, (_, i) => { const x = -EDGE + (2 * EDGE * (i + r.next())) / n; return { x, y: truth(x) + r.normal(0, noise) }; });
}

/** w: 칸마다 w, b 가 H 묶음, 그 뒤로 칸마다 v, 끝에 c.  m, s, t 는 Adam 이 기억하는 값 */
export interface Net { w: Float64Array; m: Float64Array; s: Float64Array; t: number }
const V = 2 * H, N = 3 * H + 1;
export function make(seed: number): Net {
	const r = rng(seed), w = new Float64Array(N);
	for (let k = 0; k < H; k++) { w[2 * k] = r.normal(0, 1.2); w[2 * k + 1] = r.normal(0, 2); w[V + k] = r.normal(0, 0.5 / Math.sqrt(H)); }
	return { w, m: new Float64Array(N), s: new Float64Array(N), t: 0 };
}
export const copy = (n: Net): Net => ({ w: n.w.slice(), m: n.m.slice(), s: n.s.slice(), t: n.t });
/** Math.tanh 와 같은 값을 더 빨리 */
export function squash(z: number): number { if (z > 18) return 1; if (z < -18) return -1; const e = Math.exp(2 * z); return (e - 1) / (e + 1); }

/** 이번 걸음에 켤 칸을 뽑는다. 1이면 켜짐. 하나도 안 남으면 다시 뽑는다 */
export function toss(r: Rng, p: number): Uint8Array {
	const on = new Uint8Array(H);
	do for (let k = 0; k < H; k++) on[k] = r.next() < p ? 0 : 1; while (!on.includes(1));
	return on;
}
/** 칸의 꼭 절반을 끈다 */
export function half(r: Rng): Uint8Array { const on = new Uint8Array(H).fill(1); for (const k of r.shuffle(Array.from({ length: H }, (_, k) => k)).slice(0, H / 2)) on[k] = 0; return on; }
/** 신경망의 답. on 을 주면 켜진 칸만 쓰고 그 값을 up 배로 키운다 */
export function answer({ w }: Net, x: number, on: Uint8Array | null = null, up = 1): number {
	let z = 0;
	for (let k = 0; k < H; k++) if (!on || on[k]) z += w[V + k] * squash(w[2 * k] * x + w[2 * k + 1]);
	return z * up + w[N - 1];
}
const g = new Float64Array(N), h = new Float64Array(H), live = new Int32Array(H);
/** 틀린 만큼을 제곱해 평균 낸 값의 기울기. 돌려준 배열은 다음 셈 때 덮어쓴다 */
export function grad({ w }: Net, pts: readonly Pt[], on: Uint8Array | null = null, up = 1): Float64Array {
	let A = 0; for (let k = 0; k < H; k++) if (!on || on[k]) live[A++] = k;
	g.fill(0);
	for (const { x, y } of pts) {
		let z = 0;
		for (let j = 0; j < A; j++) { const k = live[j]; h[j] = squash(w[2 * k] * x + w[2 * k + 1]); z += w[V + k] * h[j]; }
		const d = (2 * (z * up + w[N - 1] - y)) / pts.length, u = d * up;
		for (let j = 0; j < A; j++) { const k = live[j], a = h[j], e = u * w[V + k] * (1 - a * a); g[2 * k] += e * x; g[2 * k + 1] += e; g[V + k] += u * a; }
		g[N - 1] += d;
	}
	return g;
}
/** 한 걸음 (Adam). 걸음 폭은 끝으로 갈수록 줄여 0에서 멈춘다. n 을 제자리에서 고친다 */
export function learn(n: Net, pts: readonly Pt[], on: Uint8Array | null = null, up = 1, rate = RATE, steps = STEPS): void {
	const d = grad(n, pts, on, up), { w, m, s } = n, lr = rate * Math.max(0, 1 - n.t / steps), t = ++n.t, a = 1 - 0.9 ** t, b = 1 - 0.999 ** t;
	for (let i = 0; i < N; i++) { m[i] = 0.9 * m[i] + 0.1 * d[i]; s[i] = 0.999 * s[i] + 0.001 * d[i] * d[i]; w[i] -= ((lr * m[i]) / a) / (Math.sqrt(s[i] / b) + 1e-8); }
}
/** 배운 점에서 평균 얼마나 틀리나 */
export const seenGap = (n: Net, pts: readonly Pt[], on: Uint8Array | null = null, up = 1) => { let a = 0; for (const q of pts) a += Math.abs(answer(n, q.x, on, up) - q.y); return a / pts.length; };
/** 처음 보는 자리(고른 간격 121곳)에서 진짜 곡선과 평균 얼마나 다른가 */
export const SPOTS = Array.from({ length: 121 }, (_, i) => -EDGE + (2 * EDGE * i) / 120);
export const newGap = (n: Net, on: Uint8Array | null = null, up = 1) => { let a = 0; for (const x of SPOTS) a += Math.abs(answer(n, x, on, up) - truth(x)); return a / SPOTS.length; };
/** 점과 처음 값과 끄는 차례를 씨앗 하나로 정해 끝까지 배운다 */
export function finish(seed: number, p: number, pts: readonly Pt[] = scatter(1000 + seed), steps = STEPS): Net {
	const n = make(seed), dice = rng(77 + seed), up = 1 / (1 - p);
	while (n.t < steps) learn(n, pts, p ? toss(dice, p) : null, up);
	return n;
}
