/*
  배워 둔 작은 신경망으로 점을 옮긴다. 확산 모델(diffusion)과 플로 매칭(flow-matching)이 함께 쓴다.
  신경망은 (점의 자리, 시각)을 받아 화살표 하나를 낸다. 숨은 층 셋에 64칸씩이고, 층마다 시각을 다시 알려 준다.
  두 모델은 크기와 자료, 배운 횟수가 같고 정답으로 준 것만 다르다. tools/train/dots_fields.py 에서 배웠다.
*/
import { unpack, type Packed } from '../../kit/nn.ts';
import type { Dots } from './shapes.ts';
import saved from './fields.json' with { type: 'json' };

export type FieldKey = 'denoise-heart' | 'denoise-ring' | 'match-heart';
const H = 64;
interface Net { a: Float64Array[]; b: Float64Array[]; t: Float64Array[]; c: Float64Array[]; h: Float64Array[] }
const nets = new Map<FieldKey, Net>();
function load(key: FieldKey): Net {
	let net = nets.get(key);
	if (!net) {
		const w = unpack((saved as unknown as Record<FieldKey, Packed>)[key]), get = (n: string) => Float64Array.from(w[n].data);
		net = { a: [0, 1, 2, 3].map((i) => get(`a.${i}.weight`)), b: [0, 1, 2, 3].map((i) => get(`a.${i}.bias`)), t: [0, 1, 2].map((i) => get(`t.${i}.weight`)), c: [0, 1, 2].map(() => new Float64Array(H)), h: [0, 1, 2].map(() => new Float64Array(H)) };
		nets.set(key, net);
	}
	return net;
}
const silu = (v: number) => v / (1 + Math.exp(-v));
/** 점마다 화살표를 하나씩 구한다. t 는 0…1 */
export function field(key: FieldKey, xy: Dots, t: number, out: Dots = new Float64Array(xy.length)): Dots {
	const { a, b, t: T, c, h } = load(key), p = Math.PI * t, [h0, h1, h2] = h;
	const f = [2 * t - 1, Math.sin(p), Math.cos(p), Math.sin(2 * p), Math.cos(2 * p), Math.sin(4 * p), Math.cos(4 * p)];
	for (let l = 0; l < 3; l++) for (let j = 0; j < H; j++) { let z = b[l][j]; for (let k = 0; k < 7; k++) z += T[l][7 * j + k] * f[k]; c[l][j] = z; }
	const w0 = a[0], w3 = a[3];
	for (let i = 0; i < xy.length; i += 2) {
		const x = xy[i], y = xy[i + 1];
		for (let j = 0; j < H; j++) h0[j] = silu(w0[2 * j] * x + w0[2 * j + 1] * y + c[0][j]);
		layer(a[1], c[1], h0, h1); layer(a[2], c[2], h1, h2);
		let u = b[3][0], v = b[3][1];
		for (let j = 0; j < H; j++) { u += w3[j] * h2[j]; v += w3[H + j] * h2[j]; }
		out[i] = u; out[i + 1] = v;
	}
	return out;
}
function layer(w: Float64Array, c: Float64Array, x: Float64Array, y: Float64Array) {
	for (let j = 0, q = 0; j < H; j++) {
		let z = c[j], z1 = 0, z2 = 0, z3 = 0;
		for (let k = 0; k < H; k += 4, q += 4) { z += w[q] * x[k]; z1 += w[q + 1] * x[k + 1]; z2 += w[q + 2] * x[k + 2]; z3 += w[q + 3] * x[k + 3]; }
		y[j] = silu(z + z1 + z2 + z3);
	}
}

/**
 * 2020년 DDPM 의 잡음 차례. 1,000번에 나누어 섞고, 한 번에 섞는 양을 0.0001 에서 0.02 까지 고르게 키운다.
 * u 는 섞은 정도(0 = 하나도 안 섞음, 1 = 1,000번 다 섞음). 섞인 자리 = a × 원래 자리 + s × 잡음이고 a² + s² = 1 이다.
 */
export function ddpm(u: number): [a: number, s: number] { const a = Math.exp(-4.975 * u * u - 0.05 * u); return [a, Math.sqrt(1 - a * a)]; }
/** 잡음의 세기가 s 가 되는 때 u (0…1) */
export function when(s: number): number { const L = -0.5 * Math.log(Math.max(1e-12, 1 - s * s)); return Math.min(1, (Math.sqrt(0.0025 + 19.9 * L) - 0.05) / 9.95); }

/** 확산 모델에게 묻는다. 잡음이 섞이기 전 자리(from)와 섞인 잡음(eps)의 짐작 */
export function guess(key: FieldKey, xy: Dots, a: number, s: number): { from: Dots; eps: Dots } {
	const v = field(key, xy, Math.atan2(s, a) / (Math.PI / 2)), from = new Float64Array(xy.length), eps = new Float64Array(xy.length);
	for (let i = 0; i < xy.length; i++) { from[i] = a * xy[i] - s * v[i]; eps[i] = s * xy[i] + a * v[i]; }
	return { from, eps };
}

/** 점들이 n 번에 나누어 옮겨 가는 길. 물어본 데까지만 계산하고, 한 번 계산한 자리는 남겨 둔다 */
export class Trip {
	readonly start: Dots; readonly n: number; at: Dots[];
	#one: (xy: Dots, k: number) => Dots;
	constructor(start: Dots, n: number, one: (xy: Dots, k: number) => Dots) { this.start = start; this.n = n; this.#one = one; this.at = [start]; }
	get(k: number): Dots { while (this.at.length <= k) this.at.push(this.#one(this.at[this.at.length - 1], this.at.length - 1)); return this.at[k]; }
	get full() { return this.at.length > this.n; }
	/** k 번째와 k + 1 번째 사이. 한 번 옮길 때는 곧게 간다 */
	between(k: number, part: number): Dots {
		if (part <= 0) return this.get(k);
		const p = this.get(k), q = this.get(k + 1), out = new Float64Array(p.length);
		for (let i = 0; i < p.length; i++) out[i] = p[i] + (q[i] - p[i]) * part;
		return out;
	}
}
/**
 * 확산 모델로 잡음을 n 번에 나누어 걷는다. 한 번 걷을 때마다 원래 자리와 잡음을 짐작하고, 짐작한 자리에 짐작한 잡음을 조금 덜 섞는다.
 * 새 잡음을 보태지 않는 방식(DDIM)이라 시작이 같으면 결과도 같다.
 */
export const clearing = (key: FieldKey, start: Dots, n: number) => new Trip(start, n, (xy, k) => {
	const [a, s] = ddpm(1 - k / n), [a2, s2] = ddpm(1 - (k + 1) / n), g = guess(key, xy, a, s);
	return xy.map((_, i) => a2 * g.from[i] + s2 * g.eps[i]);
});
/** 플로 매칭: 화살표를 보고 1/n 만큼 가고, 다시 화살표를 본다 */
export const walking = (key: FieldKey, start: Dots, n: number) => new Trip(start, n, (xy, k) => { const v = field(key, xy, k / n); return xy.map((x, i) => x + v[i] / n); });
