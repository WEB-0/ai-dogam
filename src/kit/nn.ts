/*
  작은 신경망을 브라우저에서 직접 계산하고 학습시키는 부품.
  텐서(T)끼리 셈을 하면 계산 순서가 기록되고, loss.backward() 를 부르면 기울기(grad)가 거꾸로 채워진다.
  크기가 작은 모델(수만 개 가중치까지)을 위한 것이라 빠르기보다 읽기 쉬움을 앞에 두었다.
*/
import type { Rng } from './rng';

export type Shape = readonly number[];
const size = (s: Shape) => s.reduce((a, b) => a * b, 1);

export class T {
	data: Float32Array;
	shape: Shape;
	grad: Float32Array | null = null;
	/** 기울기를 구해야 하는 값인가 */
	need: boolean;
	prev: T[] = [];
	back: (() => void) | null = null;

	constructor(data: ArrayLike<number> | Float32Array, shape: Shape, need = false) {
		this.data = data instanceof Float32Array ? data : Float32Array.from(data);
		this.shape = shape;
		this.need = need;
		if (this.data.length !== size(shape)) throw new Error(`크기가 맞지 않습니다: ${this.data.length} ≠ ${shape.join('×')}`);
	}
	get n() { return this.data.length; }
	/** 숫자 하나짜리 텐서의 값 */
	get item() { return this.data[0]; }
	g() { return (this.grad ??= new Float32Array(this.n)); }

	/** 이 값(손실)에서 거슬러 올라가며 모든 기울기를 채운다 */
	backward() {
		const order: T[] = [], seen = new Set<T>();
		const stack: [T, number][] = [[this, 0]];
		seen.add(this);
		while (stack.length) {
			const top = stack[stack.length - 1];
			if (top[1] < top[0].prev.length) { const p = top[0].prev[top[1]++]; if (!seen.has(p) && p.need) { seen.add(p); stack.push([p, 0]); } }
			else { order.push(top[0]); stack.pop(); }
		}
		this.g().fill(1);
		for (let i = order.length - 1; i >= 0; i--) order[i].back?.();
	}
}

/** 상수 텐서 (배우지 않는 값) */
export const tensor = (data: ArrayLike<number>, shape: Shape) => new T(data, shape);
/** 배우는 값 */
export const param = (data: ArrayLike<number>, shape: Shape) => new T(data, shape, true);
/** 정규분포로 채운 가중치. std 를 주지 않으면 Xavier 방식 */
export function randn(r: Rng, shape: Shape, std?: number): T {
	const s = std ?? Math.sqrt(2 / (shape[0] + shape[shape.length - 1]));
	return param(Float32Array.from({ length: size(shape) }, () => r.normal(0, s)), shape);
}

function out(data: Float32Array, shape: Shape, prev: T[], back: (o: T) => void): T {
	const o = new T(data, shape, prev.some((p) => p.need));
	if (o.need) { o.prev = prev; o.back = () => back(o); }
	return o;
}

/* ---------- 원소끼리 셈. b 는 a 와 모양이 같거나, a 의 뒤쪽 축과 모양이 같거나(행마다 되풀이), 숫자 하나 ---------- */
function pairwise(a: T, b: T, f: (x: number, y: number) => number, da: (x: number, y: number) => number, db: (x: number, y: number) => number): T {
	if (a.n % b.n) throw new Error(`모양이 맞지 않습니다: ${a.shape.join('×')} 와 ${b.shape.join('×')}`);
	const n = a.n, m = b.n, d = new Float32Array(n), x = a.data, y = b.data;
	for (let i = 0; i < n; i++) d[i] = f(x[i], y[i % m]);
	return out(d, a.shape, [a, b], (o) => {
		const g = o.grad!;
		if (a.need) { const ga = a.g(); for (let i = 0; i < n; i++) ga[i] += g[i] * da(x[i], y[i % m]); }
		if (b.need) { const gb = b.g(); for (let i = 0; i < n; i++) gb[i % m] += g[i] * db(x[i], y[i % m]); }
	});
}
export const add = (a: T, b: T) => pairwise(a, b, (x, y) => x + y, () => 1, () => 1);
export const sub = (a: T, b: T) => pairwise(a, b, (x, y) => x - y, () => 1, () => -1);
export const mul = (a: T, b: T) => pairwise(a, b, (x, y) => x * y, (_, y) => y, (x) => x);

function each(a: T, f: (x: number) => number, df: (x: number, y: number) => number): T {
	const n = a.n, d = new Float32Array(n), x = a.data;
	for (let i = 0; i < n; i++) d[i] = f(x[i]);
	return out(d, a.shape, [a], (o) => { const g = o.grad!, ga = a.g(); for (let i = 0; i < n; i++) ga[i] += g[i] * df(x[i], d[i]); });
}
export const scale = (a: T, k: number) => each(a, (x) => x * k, () => k);
export const shift = (a: T, k: number) => each(a, (x) => x + k, () => 1);
/* 넘쳐서 NaN 이 된 값을 0으로 숨기지 않는다 (PyTorch 와 같다) */
export const relu = (a: T) => each(a, (x) => (x <= 0 ? 0 : x), (x) => (x > 0 ? 1 : 0));
export const leaky = (a: T, k = 0.2) => each(a, (x) => (x > 0 ? x : k * x), (x) => (x > 0 ? 1 : k));
export const tanh = (a: T) => each(a, Math.tanh, (_, y) => 1 - y * y);
export const sigmoid = (a: T) => each(a, (x) => 1 / (1 + Math.exp(-x)), (_, y) => y * (1 - y));
export const exp = (a: T) => each(a, Math.exp, (_, y) => y);
export const log = (a: T) => each(a, (x) => Math.log(Math.max(x, 1e-12)), (x) => 1 / Math.max(x, 1e-12));
export const square = (a: T) => each(a, (x) => x * x, (x) => 2 * x);
export const silu = (a: T) => each(a, (x) => x / (1 + Math.exp(-x)), (x) => { const s = 1 / (1 + Math.exp(-x)); return s + x * s * (1 - s); });
/** GELU (tanh 근사. PyTorch 의 approximate='tanh' 와 같다) */
export const gelu = (a: T) => each(a, (x) => 0.5 * x * (1 + Math.tanh(0.7978845608 * (x + 0.044715 * x * x * x))), (x) => {
	const u = 0.7978845608 * (x + 0.044715 * x * x * x), t = Math.tanh(u);
	return 0.5 * (1 + t) + 0.5 * x * (1 - t * t) * 0.7978845608 * (1 + 0.134145 * x * x);
});

/* ---------- 모양 바꾸기 ---------- */
export function reshape(a: T, shape: Shape): T {
	return out(a.data, shape, [a], (o) => { const g = o.grad!, ga = a.g(); for (let i = 0; i < g.length; i++) ga[i] += g[i]; });
}
/** 축 순서 바꾸기. 예: permute(x, [0, 2, 1]) */
export function permute(a: T, order: readonly number[]): T {
	const sh = order.map((k) => a.shape[k]), n = a.n, st = a.shape.map((_, i) => size(a.shape.slice(i + 1))), idx = new Int32Array(n);
	const c = new Array(sh.length).fill(0);
	for (let i = 0; i < n; i++) {
		let j = 0;
		for (let k = 0; k < c.length; k++) j += c[k] * st[order[k]];
		idx[i] = j;
		for (let k = c.length - 1; k >= 0; k--) { if (++c[k] < sh[k]) break; c[k] = 0; }
	}
	const d = new Float32Array(n);
	for (let i = 0; i < n; i++) d[i] = a.data[idx[i]];
	return out(d, sh, [a], (o) => { const g = o.grad!, ga = a.g(); for (let i = 0; i < n; i++) ga[idx[i]] += g[i]; });
}
/** 첫째 축에서 행을 골라 온다 (임베딩). a: [V, …], 결과: [ids.length, …] */
export function rows(a: T, ids: ArrayLike<number>): T {
	const w = a.n / a.shape[0], m = ids.length, d = new Float32Array(m * w);
	for (let i = 0; i < m; i++) d.set(a.data.subarray(ids[i] * w, (ids[i] + 1) * w), i * w);
	return out(d, [m, ...a.shape.slice(1)], [a], (o) => { const g = o.grad!, ga = a.g(); for (let i = 0; i < m; i++) for (let j = 0; j < w; j++) ga[ids[i] * w + j] += g[i * w + j]; });
}
/** 마지막 축으로 이어 붙이기 */
export function concat(list: T[]): T {
	const head = list[0].shape.slice(0, -1), h = size(head), ws = list.map((t) => t.shape[t.shape.length - 1]), W = ws.reduce((a, b) => a + b, 0), d = new Float32Array(h * W);
	let off = 0;
	list.forEach((t, k) => { for (let i = 0; i < h; i++) d.set(t.data.subarray(i * ws[k], (i + 1) * ws[k]), i * W + off); off += ws[k]; });
	return out(d, [...head, W], list, (o) => {
		let q = 0;
		list.forEach((t, k) => { if (t.need) { const g = t.g(); for (let i = 0; i < h; i++) for (let j = 0; j < ws[k]; j++) g[i * ws[k] + j] += o.grad![i * W + q + j]; } q += ws[k]; });
	});
}

/* ---------- 행렬 곱 ---------- */
/** [..., n, k] × [k, m] 또는 [B, n, k] × [B, k, m] */
export function matmul(a: T, b: T): T {
	const k = a.shape[a.shape.length - 1], batched = b.shape.length === 3, m = b.shape[b.shape.length - 1], B = batched ? b.shape[0] : 1, n = a.n / k / B;
	if (b.shape[b.shape.length - 2] !== k) throw new Error(`행렬 곱의 크기가 맞지 않습니다: ${a.shape.join('×')} · ${b.shape.join('×')}`);
	const d = new Float32Array(B * n * m), x = a.data, y = b.data;
	for (let q = 0; q < B; q++) {
		const ao = q * n * k, bo = q * k * m, oo = q * n * m;
		for (let i = 0; i < n; i++) for (let l = 0; l < k; l++) {
			const v = x[ao + i * k + l];
			if (v === 0) continue;
			for (let j = 0, p = bo + l * m, r = oo + i * m; j < m; j++) d[r + j] += v * y[p + j];
		}
	}
	return out(d, [...a.shape.slice(0, -1), m], [a, b], (o) => {
		const g = o.grad!, ga = a.need ? a.g() : null, gb = b.need ? b.g() : null;
		for (let q = 0; q < B; q++) {
			const ao = q * n * k, bo = q * k * m, oo = q * n * m;
			for (let i = 0; i < n; i++) for (let l = 0; l < k; l++) {
				const v = x[ao + i * k + l], p = bo + l * m, r = oo + i * m;
				let s = 0;
				for (let j = 0; j < m; j++) { const e = g[r + j]; s += e * y[p + j]; if (gb) gb[p + j] += e * v; }
				if (ga) ga[ao + i * k + l] += s;
			}
		}
	});
}

/* ---------- 줄이기 ---------- */
export function sum(a: T): T { let s = 0; for (const v of a.data) s += v; return out(Float32Array.of(s), [1], [a], (o) => { const g = o.grad![0], ga = a.g(); for (let i = 0; i < ga.length; i++) ga[i] += g; }); }
export const mean = (a: T) => scale(sum(a), 1 / a.n);
/** 평균 제곱 오차 */
export const mse = (a: T, b: T) => mean(square(sub(a, b)));

/** 마지막 축의 소프트맥스 */
export function softmax(a: T): T {
	const m = a.shape[a.shape.length - 1], h = a.n / m, d = new Float32Array(a.n);
	for (let i = 0; i < h; i++) {
		let mx = -Infinity, s = 0;
		for (let j = 0; j < m; j++) mx = Math.max(mx, a.data[i * m + j]);
		for (let j = 0; j < m; j++) s += d[i * m + j] = Math.exp(a.data[i * m + j] - mx);
		for (let j = 0; j < m; j++) d[i * m + j] /= s;
	}
	return out(d, a.shape, [a], (o) => {
		const g = o.grad!, ga = a.g();
		for (let i = 0; i < h; i++) { let s = 0; for (let j = 0; j < m; j++) s += g[i * m + j] * d[i * m + j]; for (let j = 0; j < m; j++) ga[i * m + j] += d[i * m + j] * (g[i * m + j] - s); }
	});
}
/** 정답 번호와 비교한 교차 엔트로피의 평균. target 이 -1 이면 그 줄은 셈에서 뺀다 */
export function crossEntropy(logits: T, target: ArrayLike<number>): T {
	const m = logits.shape[logits.shape.length - 1], h = logits.n / m, p = new Float32Array(logits.n);
	let L = 0, cnt = 0;
	for (let i = 0; i < h; i++) {
		if (target[i] < 0) continue;
		let mx = -Infinity, s = 0;
		for (let j = 0; j < m; j++) mx = Math.max(mx, logits.data[i * m + j]);
		for (let j = 0; j < m; j++) s += p[i * m + j] = Math.exp(logits.data[i * m + j] - mx);
		for (let j = 0; j < m; j++) p[i * m + j] /= s;
		L -= Math.log(Math.max(p[i * m + target[i]], 1e-12)); cnt++;
	}
	return out(Float32Array.of(L / Math.max(1, cnt)), [1], [logits], (o) => {
		const g = o.grad![0] / Math.max(1, cnt), gl = logits.g();
		for (let i = 0; i < h; i++) if (target[i] >= 0) for (let j = 0; j < m; j++) gl[i * m + j] += g * (p[i * m + j] - (j === target[i] ? 1 : 0));
	});
}
/** 0…1 정답과 비교한 이진 교차 엔트로피의 평균 (시그모이드 전의 값을 넣는다) */
export function bce(logits: T, target: ArrayLike<number>): T {
	let L = 0;
	for (let i = 0; i < logits.n; i++) { const z = logits.data[i], t = target[i]; L += Math.max(z, 0) - z * t + Math.log1p(Math.exp(-Math.abs(z))); }
	return out(Float32Array.of(L / logits.n), [1], [logits], (o) => { const g = o.grad![0] / logits.n, gl = logits.g(); for (let i = 0; i < logits.n; i++) gl[i] += g * (1 / (1 + Math.exp(-logits.data[i])) - target[i]); });
}

/** 마지막 축을 평균 0·분산 1로 맞춘 뒤 gain 을 곱하고 bias 를 더한다 */
export function layerNorm(a: T, gain: T, bias: T, eps = 1e-5): T {
	const m = a.shape[a.shape.length - 1], h = a.n / m, z = new Float32Array(a.n), sd = new Float32Array(h), d = new Float32Array(a.n);
	for (let i = 0; i < h; i++) {
		let u = 0, v = 0;
		for (let j = 0; j < m; j++) u += a.data[i * m + j];
		u /= m;
		for (let j = 0; j < m; j++) v += (a.data[i * m + j] - u) ** 2;
		sd[i] = Math.sqrt(v / m + eps);
		for (let j = 0; j < m; j++) { z[i * m + j] = (a.data[i * m + j] - u) / sd[i]; d[i * m + j] = z[i * m + j] * gain.data[j] + bias.data[j]; }
	}
	return out(d, a.shape, [a, gain, bias], (o) => {
		const g = o.grad!, ga = a.need ? a.g() : null, gg = gain.need ? gain.g() : null, gb = bias.need ? bias.g() : null;
		for (let i = 0; i < h; i++) {
			let s = 0, sz = 0;
			for (let j = 0; j < m; j++) { const e = g[i * m + j], w = e * gain.data[j]; s += w; sz += w * z[i * m + j]; if (gg) gg[j] += e * z[i * m + j]; if (gb) gb[j] += e; }
			if (ga) for (let j = 0; j < m; j++) ga[i * m + j] += (g[i * m + j] * gain.data[j] - s / m - (z[i * m + j] * sz) / m) / sd[i];
		}
	});
}

/* ---------- 그림 다루기. 모양은 [장 수, 채널, 세로, 가로] (PyTorch 와 같다) ---------- */
/** 합성곱. w: [나가는 채널, 들어오는 채널/groups, k, k], b: [나가는 채널] */
export function conv2d(x: T, w: T, b: T | null, { stride = 1, pad = 0, groups = 1 } = {}): T {
	const [N, C, H, W] = x.shape, [O, Ci, K, K2] = w.shape, Ho = Math.floor((H + 2 * pad - K) / stride) + 1, Wo = Math.floor((W + 2 * pad - K2) / stride) + 1;
	if (Ci !== C / groups) throw new Error(`합성곱 채널이 맞지 않습니다: ${C}/${groups} ≠ ${Ci}`);
	const d = new Float32Array(N * O * Ho * Wo), xd = x.data, wd = w.data, og = O / groups;
	const visit = (fn: (xi: number, wi: number, oi: number, len: number) => void) => {
		for (let n = 0; n < N; n++) for (let o = 0; o < O; o++) {
			const base = Math.floor(o / og) * Ci;
			for (let c = 0; c < Ci; c++) for (let p = 0; p < K; p++) for (let q = 0; q < K2; q++) {
				const wi = ((o * Ci + c) * K + p) * K2 + q, xo = Math.max(0, Math.ceil((pad - q) / stride)), x1 = Math.min(Wo - 1, Math.floor((W - 1 + pad - q) / stride));
				if (x1 < xo) continue;
				for (let y = 0; y < Ho; y++) {
					const yy = y * stride + p - pad;
					if (yy < 0 || yy >= H) continue;
					fn(((n * C + base + c) * H + yy) * W + xo * stride + q - pad, wi, ((n * O + o) * Ho + y) * Wo + xo, x1 - xo + 1);
				}
			}
		}
	};
	visit((xi, wi, oi, len) => { const v = wd[wi]; for (let i = 0; i < len; i++) d[oi + i] += v * xd[xi + i * stride]; });
	if (b) for (let n = 0; n < N; n++) for (let o = 0; o < O; o++) { const s = (n * O + o) * Ho * Wo; for (let i = 0; i < Ho * Wo; i++) d[s + i] += b.data[o]; }
	return out(d, [N, O, Ho, Wo], b ? [x, w, b] : [x, w], (r) => {
		const g = r.grad!, gx = x.need ? x.g() : null, gw = w.need ? w.g() : null;
		visit((xi, wi, oi, len) => { const v = wd[wi]; let s = 0; for (let i = 0; i < len; i++) { const e = g[oi + i]; s += e * xd[xi + i * stride]; if (gx) gx[xi + i * stride] += e * v; } if (gw) gw[wi] += s; });
		if (b?.need) { const gb = b.g(); for (let n = 0; n < N; n++) for (let o = 0; o < O; o++) { const s = (n * O + o) * Ho * Wo; for (let i = 0; i < Ho * Wo; i++) gb[o] += g[s + i]; } }
	});
}
/** k×k 칸마다 가장 큰 값만 남긴다 */
export function maxPool(x: T, k = 2): T {
	const [N, C, H, W] = x.shape, Ho = Math.floor(H / k), Wo = Math.floor(W / k), d = new Float32Array(N * C * Ho * Wo), at = new Int32Array(d.length);
	for (let c = 0; c < N * C; c++) for (let y = 0; y < Ho; y++) for (let q = 0; q < Wo; q++) {
		let b = -1, v = -Infinity;
		for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) { const p = (c * H + y * k + i) * W + q * k + j; if (x.data[p] > v) { v = x.data[p]; b = p; } }
		const o = (c * Ho + y) * Wo + q; d[o] = v; at[o] = b;
	}
	return out(d, [N, C, Ho, Wo], [x], (o) => { const g = o.grad!, gx = x.g(); for (let i = 0; i < g.length; i++) gx[at[i]] += g[i]; });
}
/** 채널마다 온 그림의 평균 하나로 줄인다. 결과 [N, C] */
export function globalPool(x: T): T {
	const [N, C, H, W] = x.shape, m = H * W, d = new Float32Array(N * C);
	for (let c = 0; c < N * C; c++) { let s = 0; for (let i = 0; i < m; i++) s += x.data[c * m + i]; d[c] = s / m; }
	return out(d, [N, C], [x], (o) => { const gx = x.g(); for (let c = 0; c < N * C; c++) for (let i = 0; i < m; i++) gx[c * m + i] += o.grad![c] / m; });
}
/** 칸을 k배로 늘린다 (가장 가까운 값 되풀이) */
export function upsample(x: T, k = 2): T {
	const [N, C, H, W] = x.shape, Ho = H * k, Wo = W * k, d = new Float32Array(N * C * Ho * Wo), src = (c: number, y: number, q: number) => (c * H + Math.floor(y / k)) * W + Math.floor(q / k);
	for (let c = 0; c < N * C; c++) for (let y = 0; y < Ho; y++) for (let q = 0; q < Wo; q++) d[(c * Ho + y) * Wo + q] = x.data[src(c, y, q)];
	return out(d, [N, C, Ho, Wo], [x], (o) => { const gx = x.g(); for (let c = 0; c < N * C; c++) for (let y = 0; y < Ho; y++) for (let q = 0; q < Wo; q++) gx[src(c, y, q)] += o.grad![(c * Ho + y) * Wo + q]; });
}
/** 채널 축으로 이어 붙이기 (U-Net 의 건너뛰기 연결) */
export function concatChannels(a: T, b: T): T {
	const [N, Ca, H, W] = a.shape, Cb = b.shape[1], sa = Ca * H * W, sb = Cb * H * W, d = new Float32Array(N * (sa + sb));
	for (let n = 0; n < N; n++) { d.set(a.data.subarray(n * sa, (n + 1) * sa), n * (sa + sb)); d.set(b.data.subarray(n * sb, (n + 1) * sb), n * (sa + sb) + sa); }
	return out(d, [N, Ca + Cb, H, W], [a, b], (o) => {
		const g = o.grad!;
		if (a.need) { const q = a.g(); for (let n = 0; n < N; n++) for (let i = 0; i < sa; i++) q[n * sa + i] += g[n * (sa + sb) + i]; }
		if (b.need) { const q = b.g(); for (let n = 0; n < N; n++) for (let i = 0; i < sb; i++) q[n * sb + i] += g[n * (sa + sb) + sa + i]; }
	});
}

/* ---------- 학습 ---------- */
export class SGD {
	private v: Float32Array[];
	constructor(public params: T[], public lr = 0.1, public momentum = 0) { this.v = params.map((p) => new Float32Array(p.n)); }
	step() { this.params.forEach((p, k) => { const g = p.grad, v = this.v[k]; if (!g) return; for (let i = 0; i < p.n; i++) { v[i] = this.momentum * v[i] + g[i]; p.data[i] -= this.lr * v[i]; } g.fill(0); }); }
}
export class Adam {
	private m: Float32Array[]; private v: Float32Array[]; private t = 0;
	constructor(public params: T[], public lr = 0.01, public b1 = 0.9, public b2 = 0.999, public decay = 0) { this.m = params.map((p) => new Float32Array(p.n)); this.v = params.map((p) => new Float32Array(p.n)); }
	step() {
		this.t++;
		const c1 = 1 - this.b1 ** this.t, c2 = 1 - this.b2 ** this.t;
		this.params.forEach((p, k) => {
			const g = p.grad, m = this.m[k], v = this.v[k];
			if (!g) return;
			for (let i = 0; i < p.n; i++) {
				m[i] = this.b1 * m[i] + (1 - this.b1) * g[i]; v[i] = this.b2 * v[i] + (1 - this.b2) * g[i] * g[i];
				p.data[i] -= this.lr * (m[i] / c1 / (Math.sqrt(v[i] / c2) + 1e-8) + this.decay * p.data[i]);
			}
			g.fill(0);
		});
	}
}

/* ---------- 자주 쓰는 모델 ---------- */
export type Act = 'relu' | 'tanh' | 'sigmoid' | 'none';
const ACT: Record<Act, (a: T) => T> = { relu, tanh, sigmoid, none: (a) => a };
/** 여러 층 신경망. sizes = [입력, 숨은 층…, 출력] */
export class MLP {
	W: T[]; b: T[];
	constructor(r: Rng, public sizes: readonly number[], public act: Act = 'tanh', public last: Act = 'none') {
		this.W = sizes.slice(1).map((n, i) => randn(r, [sizes[i], n], act === 'relu' ? Math.sqrt(2 / sizes[i]) : undefined));
		this.b = sizes.slice(1).map((n) => param(new Float32Array(n), [n]));
	}
	get params() { return [...this.W, ...this.b]; }
	get count() { return this.params.reduce((s, p) => s + p.n, 0); }
	/** 층마다의 값을 모두 돌려준다. 마지막이 출력 */
	layers(x: T): T[] { const all = [x]; this.W.forEach((w, i) => all.push(ACT[i < this.W.length - 1 ? this.act : this.last](add(matmul(all[i], w), this.b[i])))); return all; }
	forward(x: T): T { return this.layers(x).at(-1)!; }
}

/* ---------- 미리 학습한 가중치 읽기 ---------- */
/** tools/export_weights.py 가 만든 파일. 값은 8비트(또는 16비트)로 줄여 담고, 읽을 때 원래 크기로 되돌린다 */
export interface Packed { [name: string]: { shape: number[]; bits: 8 | 16 | 32; scale: number; data: string } }
export function unpack(p: Packed): Record<string, T> {
	const res: Record<string, T> = {};
	for (const k in p) {
		const { shape, bits, scale: s, data } = p[k], bin = atob(data), u = new Uint8Array(bin.length);
		for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
		const src = bits === 8 ? new Int8Array(u.buffer) : bits === 16 ? new Int16Array(u.buffer) : new Float32Array(u.buffer);
		res[k] = new T(Float32Array.from(src, (v) => v * s), shape);
	}
	return res;
}
