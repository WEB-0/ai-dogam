/* 숨은 칸 K개짜리 신경망. 숨은 칸 하나가 평면에 선 하나를 긋고, 마지막 칸이 그 결과를 더한다.
   입력 2 → tanh 칸 K → 확률 1.  전체 점을 한꺼번에 써서 Adam 으로 배운다. */
import { rng } from '../../kit/rng.ts';
export type Pt = readonly [x: number, y: number, label: 0 | 1];
export interface Net { K: number; /** 칸마다 w₁, w₂, b */ h: Float64Array; /** 칸마다 v, 마지막에 c */ o: Float64Array; m: Float64Array; s: Float64Array; t: number }

export function make(K: number, seed: number): Net {
	const r = rng(seed), h = new Float64Array(3 * K), o = new Float64Array(K + 1);
	for (let k = 0; k < K; k++) { const a = r.next() * Math.PI * 2; h[3 * k] = Math.cos(a) * 1.2; h[3 * k + 1] = Math.sin(a) * 1.2; h[3 * k + 2] = (r.next() - 0.5) * 2; o[k] = (r.next() - 0.5) * 1.2; }
	return { K, h, o, m: new Float64Array(4 * K + 1), s: new Float64Array(4 * K + 1), t: 0 };
}
/** 숨은 칸 k 가 (x, y) 에 내는 값 −1…1 */
export const cell = (n: Net, k: number, x: number, y: number) => Math.tanh(n.h[3 * k] * x + n.h[3 * k + 1] * y + n.h[3 * k + 2]);
export const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));
/** 초록일 확률. off 에 든 칸은 끈 것으로 친다 */
export function prob(n: Net, x: number, y: number, off?: ReadonlySet<number>): number {
	let z = n.o[n.K];
	for (let k = 0; k < n.K; k++) if (!off?.has(k)) z += n.o[k] * cell(n, k, x, y);
	return sigmoid(z);
}
export function loss(n: Net, pts: readonly Pt[]): number {
	let L = 0;
	for (const [x, y, t] of pts) { const p = Math.min(1 - 1e-9, Math.max(1e-9, prob(n, x, y))); L -= t ? Math.log(p) : Math.log(1 - p); }
	return L / pts.length;
}
/** 기울기. 순서는 숨은 칸 가중치 3K 개, 마지막 칸 K+1 개 */
export function grad(n: Net, pts: readonly Pt[]): Float64Array {
	const { K, o } = n, g = new Float64Array(4 * K + 1), a = new Float64Array(K);
	for (const [x, y, t] of pts) {
		let z = o[K];
		for (let k = 0; k < K; k++) { a[k] = cell(n, k, x, y); z += o[k] * a[k]; }
		const d = (sigmoid(z) - t) / pts.length;
		for (let k = 0; k < K; k++) { const e = d * o[k] * (1 - a[k] * a[k]); g[3 * k] += e * x; g[3 * k + 1] += e * y; g[3 * k + 2] += e; g[3 * K + k] += d * a[k]; }
		g[4 * K] += d;
	}
	return g;
}
export function learn(n: Net, pts: readonly Pt[], lr = 0.06): Net {
	const g = grad(n, pts), { K } = n, N = 4 * K + 1, h = n.h.slice(), o = n.o.slice(), m = new Float64Array(N), s = new Float64Array(N), t = n.t + 1;
	for (let i = 0; i < N; i++) {
		const w = i < 3 * K ? h[i] : o[i - 3 * K], gi = g[i] + 0.0004 * w;
		m[i] = 0.9 * n.m[i] + 0.1 * gi; s[i] = 0.999 * n.s[i] + 0.001 * gi * gi;
		const d = (lr * (m[i] / (1 - 0.9 ** t))) / (Math.sqrt(s[i] / (1 - 0.999 ** t)) + 1e-8);
		if (i < 3 * K) h[i] -= d; else o[i - 3 * K] -= d;
	}
	return { K, h, o, m, s, t };
}
export const right = (n: Net, pts: readonly Pt[], off?: ReadonlySet<number>) => pts.filter(([x, y, t]) => prob(n, x, y, off) > 0.5 === (t === 1)).length;

/* 자료 */
function ring(): Pt[] { const r = rng(4), out: Pt[] = []; for (let i = 0; i < 46; i++) { const a = r.next() * 6.283, d = 1.15 * Math.sqrt(r.next()); out.push([d * Math.cos(a), d * Math.sin(a), 1]); } for (let i = 0; i < 74; i++) { const a = (i / 74) * 6.283 + r.normal(0, 0.05), d = 2.35 + r.normal(0, 0.22); out.push([d * Math.cos(a), d * Math.sin(a), 0]); } return out; }
function cross(): Pt[] { const r = rng(7), out: Pt[] = []; for (const [cx, cy, t] of [[-1.5, 1.4, 1], [1.5, -1.4, 1], [1.5, 1.4, 0], [-1.5, -1.4, 0]] as const) for (let i = 0; i < 28; i++) out.push([cx + r.normal(0, 0.45), cy + r.normal(0, 0.45), t]); return out; }
function moons(): Pt[] { const r = rng(9), out: Pt[] = []; for (let i = 0; i < 56; i++) { const a = (i / 55) * Math.PI; out.push([-0.75 + 1.75 * Math.cos(a) + r.normal(0, 0.16), -0.45 + 1.9 * Math.sin(a) + r.normal(0, 0.16), 1]); out.push([0.85 - 1.75 * Math.cos(a) + r.normal(0, 0.16), 0.45 - 1.9 * Math.sin(a) + r.normal(0, 0.16), 0]); } return out; }
export const DATA = { ring: { name: '둘러싸인 무리', pts: ring() }, cross: { name: '엇갈린 네 무리', pts: cross() }, moons: { name: '맞물린 초승달', pts: moons() } } as const;
export type DataKey = keyof typeof DATA;
