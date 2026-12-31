/*
  t-SNE 와 UMAP. 숫자 여러 개로 적은 자료에서 이웃이던 점을 평면에서도 이웃에 둔다.
  t-SNE 는 scikit-learn 의 TSNE(method='exact') 와 같은 셈이다 (이웃 수 = perplexity). 다만 처음에 당기는 힘과 걸음의 크기, 옮기는 횟수를 점 몇백 개에 맞게 줄였다.
  UMAP 은 umap-learn 이 처음부터 쓰던 방식(compatibility_layout)을 옮겼다. 거기서는 자기 자신도 이웃으로 세므로 이웃 수 k 는 n_neighbors = k + 1 이다.
*/
import { rng } from '../../kit/rng.ts';

/** 서로 사이의 거리 제곱. n×n 을 한 줄로 */
export function pairs(X: ArrayLike<number>, n: number, dim: number): Float64Array {
	const D = new Float64Array(n * n);
	for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) {
		let s = 0;
		for (let k = 0; k < dim; k++) { const d = X[i * dim + k] - X[j * dim + k]; s += d * d; }
		D[i * n + j] = D[j * n + i] = s;
	}
	return D;
}
/** 점마다 가까운 차례로 k 개 (자기는 빼고). n×k 를 한 줄로 */
export function nearest(D: Float64Array, n: number, k: number): Int32Array {
	const out = new Int32Array(n * k), best = new Float64Array(k);
	for (let i = 0; i < n; i++) {
		best.fill(Infinity);
		for (let j = 0; j < n; j++) {
			const d = D[i * n + j];
			if (j === i || d >= best[k - 1]) continue;
			let p = k - 1;
			for (; p > 0 && best[p - 1] > d; p--) { best[p] = best[p - 1]; out[i * k + p] = out[i * k + p - 1]; }
			best[p] = d; out[i * k + p] = j;
		}
	}
	return out;
}
/** 지도에서 점 i 에 가장 가까운 k 개 */
export function around(at: ArrayLike<number>, i: number, k: number): number[] {
	const far = (j: number) => (at[2 * j] - at[2 * i]) ** 2 + (at[2 * j + 1] - at[2 * i + 1]) ** 2;
	return Array.from({ length: at.length / 2 }, (_, j) => j).filter((j) => j !== i).sort((a, b) => far(a) - far(b)).slice(0, k);
}
/** 점마다, 본디 가까운 k 개(near) 가운데 지도에서도 가장 가까운 k 개 안에 드는 것의 수 */
export function kept(near: Int32Array, at: ArrayLike<number>, k: number): number[] {
	const n = at.length / 2, map = nearest(pairs(at, n, 2), n, k);
	return Array.from({ length: n }, (_, i) => { const s = new Set(map.subarray(i * k, i * k + k)); let c = 0; for (let q = 0; q < k; q++) if (s.has(near[i * k + q])) c++; return c; });
}

/** 점 i 가 나머지를 이웃으로 보는 정도 p(j|i) 를 out 에 적는다. ‘이웃 count 개를 고르게 보는 것과 같은 만큼’ 퍼지게 폭을 맞추고 1/(2σ²) 을 돌려준다 */
export function regard(D: Float64Array, n: number, i: number, count: number, out: Float64Array): number {
	const want = Math.log(count);
	let b = 1, lo = -Infinity, hi = Infinity;
	for (let t = 0; t < 100; t++) {
		let sum = 0, far = 0;
		for (let j = 0; j < n; j++) { const p = j === i ? 0 : Math.exp(-D[i * n + j] * b); out[j] = p; sum += p; }
		if (sum === 0) sum = 1e-8;
		for (let j = 0; j < n; j++) { out[j] /= sum; far += D[i * n + j] * out[j]; }
		const gap = Math.log(sum) + b * far - want;
		if (Math.abs(gap) <= 1e-5) break;
		if (gap > 0) { lo = b; b = hi === Infinity ? b * 2 : (b + hi) / 2; } else { hi = b; b = lo === -Infinity ? b / 2 : (b + lo) / 2; }
	}
	return b;
}
/** 모든 점에 대해. n×n 을 한 줄로 */
export function affinity(D: Float64Array, n: number, count: number): Float64Array {
	const P = new Float64Array(n * n);
	for (let i = 0; i < n; i++) regard(D, n, i, count, P.subarray(i * n, (i + 1) * n));
	return P;
}

/** 시작 자리를 가로로 퍼진 정도(표준편차)가 size 가 되게 맞춘다. 한가운데는 0 */
export function shrink(at: ArrayLike<number>, size: number): Float64Array {
	const n = at.length / 2, out = Float64Array.from(at);
	let mx = 0, my = 0, v = 0;
	for (let i = 0; i < n; i++) { mx += at[2 * i] / n; my += at[2 * i + 1] / n; }
	for (let i = 0; i < n; i++) v += (at[2 * i] - mx) ** 2 / n;
	const s = size / Math.sqrt(v);
	for (let i = 0; i < n; i++) { out[2 * i] = (at[2 * i] - mx) * s; out[2 * i + 1] = (at[2 * i + 1] - my) * s; }
	return out;
}

/** 두 방법 모두 500번 옮긴다 */
export const END = 500, EARLY = 50;
export interface Layout {
	/** [x0, y0, x1, y1, …] */
	at: Float64Array;
	/** 지금까지 옮긴 횟수 */
	it: number;
	/** 점을 모두 한 번 옮긴다. 다 끝났으면 false */
	step(): boolean;
}

const EPS = 2 ** -52;
export class Tsne implements Layout {
	at: Float64Array; it = 0; n: number;
	/** 두 점을 이웃으로 보는 정도 p_ij. i > j 인 짝만 한 줄로 두니 모두 더하면 0.5 */
	p: Float64Array;
	#num: Float64Array; #g: Float64Array; #u: Float64Array; #gain: Float64Array;
	constructor(P: Float64Array, start: ArrayLike<number>) {
		const n = (this.n = start.length / 2);
		this.at = shrink(start, 1e-4);
		this.p = new Float64Array((n * (n - 1)) / 2);
		/* 지수 함수의 마지막 자리는 브라우저마다 다를 수 있다. 여기서 한 번 반올림해 두면 그 뒤로는 사칙연산뿐이라 어디서나 같은 지도가 나온다 */
		for (let i = 0, q = 0; i < n; i++) for (let j = 0; j < i; j++, q++) this.p[q] = Math.max(Math.fround((P[i * n + j] + P[j * n + i]) / (2 * n)), EPS);
		this.#num = new Float64Array(this.p.length); this.#g = new Float64Array(2 * n); this.#u = new Float64Array(2 * n); this.#gain = new Float64Array(2 * n).fill(1);
	}
	/** 지도에서 이웃으로 보는 정도(나누기 전)를 채우고 모두 더한 값을 돌려준다 */
	#near(): number {
		const { at, n } = this, num = this.#num;
		let sum = 0;
		for (let i = 0, q = 0; i < n; i++) { const x = at[2 * i], y = at[2 * i + 1]; for (let j = 0; j < i; j++, q++) { const dx = x - at[2 * j], dy = y - at[2 * j + 1]; sum += num[q] = 1 / (1 + dx * dx + dy * dy); } }
		return 2 * sum;
	}
	/** 틀린 정도가 가장 빨리 늘어나는 쪽 */
	slope(pull = 1): Float64Array {
		const { at, n, p } = this, num = this.#num, g = this.#g, sum = this.#near();
		g.fill(0);
		for (let i = 0, q = 0; i < n; i++) {
			const x = at[2 * i], y = at[2 * i + 1];
			let gx = 0, gy = 0;
			for (let j = 0; j < i; j++, q++) {
				const f = 4 * (pull * p[q] - Math.max(num[q] / sum, EPS)) * num[q], fx = f * (x - at[2 * j]), fy = f * (y - at[2 * j + 1]);
				gx += fx; gy += fy; g[2 * j] -= fx; g[2 * j + 1] -= fy;
			}
			g[2 * i] += gx; g[2 * i + 1] += gy;
		}
		return g;
	}
	step(): boolean {
		if (this.it >= END) return false;
		/* 처음 50번은 당기는 힘을 네 배로 해서 무리가 먼저 모이게 한다. scikit-learn 의 기본값(열두 배로 250번)은 점 몇백 개에는 너무 세서 모두 한 점으로 오그라든다 */
		const { at, n } = this, u = this.#u, gain = this.#gain, early = this.it < EARLY, keep = early ? 0.5 : 0.8, rate = early ? n / 16 : 50, g = this.slope(early ? 4 : 1);
		if (this.it === EARLY) { u.fill(0); gain.fill(1); }
		for (let k = 0; k < 2 * n; k++) {
			gain[k] = Math.max(0.01, u[k] * g[k] < 0 ? gain[k] + 0.2 : gain[k] * 0.8);
			u[k] = keep * u[k] - rate * gain[k] * g[k];
		}
		for (let k = 0; k < 2 * n; k++) at[k] += u[k];
		return ++this.it < END;
	}
	/** 틀린 정도. 이웃으로 보는 정도가 64칸에서와 지도에서 어긋난 만큼 (쿨백-라이블러 발산) */
	loss(): number {
		const sum = this.#near(), num = this.#num;
		let s = 0;
		for (let q = 0; q < num.length; q++) s += this.p[q] * Math.log(this.p[q] / Math.max(num[q] / sum, EPS));
		return 2 * s;
	}
}

/** 가까운 차례로 적은 거리 d 에 선의 세기를 매긴다. 가장 가까운 것이 1이고, 모두 더하면 log₂(수 + 1) 이 되게 폭 s 를 맞춘다 */
export function tie(d: readonly number[]): { rho: number; s: number; w: number[] } {
	const want = Math.log2(d.length + 1), rho = d.find((v) => v > 0) ?? 0;
	let lo = 0, hi = Infinity, s = 1;
	for (let t = 0; t < 64; t++) {
		let sum = 0;
		for (const v of d) sum += v > rho ? Math.exp(-(v - rho) / s) : 1;
		if (Math.abs(sum - want) < 1e-5) break;
		if (sum > want) { hi = s; s = (lo + hi) / 2; } else { lo = s; s = hi === Infinity ? s * 2 : (lo + hi) / 2; }
	}
	s = Math.max(s, (1e-3 * d.reduce((q, v) => q + v, 0)) / (d.length + 1));
	/* 여기서도 한 번 반올림해 브라우저마다 같은 값이 되게 한다 */
	return { rho, s, w: d.map((v) => (v > rho ? Math.fround(Math.exp(-(v - rho) / s)) : 1)) };
}
export interface Web { a: Int32Array; b: Int32Array; w: Float64Array }
/** 점마다 이웃 count 개를 선으로 잇는다. 양쪽에서 매긴 세기 v, w 는 v + w − vw 로 합친다. 선마다 양쪽 방향이 하나씩 들어 있다 */
export function web(D: Float64Array, n: number, count: number): Web {
	const near = nearest(D, n, count), W = new Float64Array(n * n), a: number[] = [], b: number[] = [], w: number[] = [];
	for (let i = 0; i < n; i++) { const to = near.subarray(i * count, (i + 1) * count); tie(Array.from(to, (j) => Math.sqrt(D[i * n + j]))).w.forEach((v, q) => (W[i * n + to[q]] = v)); }
	for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const v = W[i * n + j] + W[j * n + i] - W[i * n + j] * W[j * n + i]; if (v > 0) { a.push(i); b.push(j); w.push(v); } }
	return { a: Int32Array.from(a), b: Int32Array.from(b), w: Float64Array.from(w) };
}
/** UMAP 이 지도에서 쓰는 곡선 1/(1 + A·d^(2B)). min_dist = 0.1 일 때의 값 */
export const A = 1.576943460405378, B = 0.8950608781227859;
const clip = (v: number) => (v > 4 ? 4 : v < -4 ? -4 : v);
export class Umap implements Layout {
	at: Float64Array; it = 0; n: number; e: Web;
	#gap: Float64Array; #next: Float64Array; #push: Float64Array; #draw: () => number;
	constructor(e: Web, start: ArrayLike<number>, seed = 1) {
		const n = (this.n = start.length / 2), lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
		/* 시작 자리는 가로와 세로를 모두 0…10 에 맞춘다 */
		for (let k = 0; k < 2 * n; k++) { lo[k % 2] = Math.min(lo[k % 2], start[k]); hi[k % 2] = Math.max(hi[k % 2], start[k]); }
		this.at = Float64Array.from({ length: 2 * n }, (_, k) => (10 * (start[k] - lo[k % 2])) / (hi[k % 2] - lo[k % 2]));
		/* 아주 약한 선은 버린다. 센 선일수록 자주 당긴다 */
		const top = e.w.reduce((s, v) => Math.max(s, v), 0), use = Array.from(e.w.keys()).filter((q) => e.w[q] >= top / END);
		this.e = { a: Int32Array.from(use, (q) => e.a[q]), b: Int32Array.from(use, (q) => e.b[q]), w: Float64Array.from(use, (q) => e.w[q]) };
		this.#gap = this.e.w.map((v) => top / v); this.#next = this.#gap.slice(); this.#push = this.#gap.map((v) => v / 5); this.#draw = rng(seed).next;
	}
	step(): boolean {
		if (this.it >= END) return false;
		const { at, n, e, it } = this, gap = this.#gap, next = this.#next, push = this.#push, draw = this.#draw, size = 1 - it / END;
		for (let q = 0; q < gap.length; q++) {
			if (next[q] > it) continue;
			const i = 2 * e.a[q], j = 2 * e.b[q];
			/* 선으로 이은 두 점은 서로 당긴다 */
			let dx = at[i] - at[j], dy = at[i + 1] - at[j + 1], d = dx * dx + dy * dy;
			if (d > 0) {
				const t = Math.fround(d ** B), f = (-2 * A * B * t) / d / (A * t + 1), gx = clip(f * dx) * size, gy = clip(f * dy) * size;
				at[i] += gx; at[i + 1] += gy; at[j] -= gx; at[j + 1] -= gy;
			}
			next[q] += gap[q];
			/* 제비로 뽑은 점 다섯은 밀어낸다 */
			const m = Math.trunc((it - push[q]) / (gap[q] / 5));
			for (let k = 0; k < m; k++) {
				const o = 2 * Math.floor(draw() * n);
				if (o === i) continue;
				dx = at[i] - at[o]; dy = at[i + 1] - at[o + 1]; d = dx * dx + dy * dy;
				if (d <= 0) continue;
				const f = (2 * B) / ((0.001 + d) * (A * Math.fround(d ** B) + 1));
				at[i] += clip(f * dx) * size; at[i + 1] += clip(f * dy) * size;
			}
			push[q] += (m * gap[q]) / 5;
		}
		return ++this.it < END;
	}
}

/** 틈으로 갈라진 덩어리의 수. 지도의 긴 쪽 폭의 8%보다 가까운 점끼리는 이어진 것으로 보고, 점이 셋보다 적은 덩어리는 세지 않는다 */
export function lumps(at: ArrayLike<number>, gap = 0.08): number {
	const n = at.length / 2, seen = new Uint8Array(n);
	let wide = 0, count = 0;
	for (const o of [0, 1]) { let a = Infinity, b = -Infinity; for (let i = 0; i < n; i++) { a = Math.min(a, at[2 * i + o]); b = Math.max(b, at[2 * i + o]); } wide = Math.max(wide, b - a); }
	for (let i = 0; i < n; i++) {
		if (seen[i]) continue;
		const all = [i];
		seen[i] = 1;
		for (const a of all) for (let j = 0; j < n; j++) if (!seen[j] && (at[2 * a] - at[2 * j]) ** 2 + (at[2 * a + 1] - at[2 * j + 1]) ** 2 < (gap * wide) ** 2) { seen[j] = 1; all.push(j); }
		if (all.length > 2) count++;
	}
	return count;
}
/** 같은 수씩 든 세 무리의 한가운데(mid), 첫째와 둘째 사이를 1로 본 첫째와 셋째 사이(far), 첫째의 폭을 1로 본 둘째의 폭(wide) */
export function trio(at: ArrayLike<number>): { mid: [number, number][]; far: number; wide: number } {
	const m = at.length / 6, mid: [number, number][] = [], width: number[] = [];
	for (let k = 0; k < 3; k++) {
		let x = 0, y = 0, s = 0;
		for (let i = k * m; i < k * m + m; i++) { x += at[2 * i] / m; y += at[2 * i + 1] / m; }
		for (let i = k * m; i < k * m + m; i++) s += ((at[2 * i] - x) ** 2 + (at[2 * i + 1] - y) ** 2) / m;
		mid.push([x, y]); width.push(Math.sqrt(s));
	}
	const gap = (k: number) => Math.hypot(mid[k][0] - mid[0][0], mid[k][1] - mid[0][1]);
	return { mid, far: gap(2) / gap(1), wide: width[1] / width[0] };
}
