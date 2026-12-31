/* LIME: 그림을 조각으로 나누고, 조각을 무작위로 가린 그림을 모델에게 여러 번 물어, 조각마다의 몫을 쉬운 식(곱하고 더하기)으로 맞춘다.
   모델은 부르기만 한다. 속(가중치, 층)은 하나도 보지 않는다. */
import type { Rng } from '../../kit/rng.ts';

/* ---------- 조각 ---------- */
export interface Cut {
	/** 조각의 수 */
	n: number;
	/** 화소마다의 조각 번호 0…n−1. 넓은 조각부터 번호를 매긴다 */
	id: Uint8Array;
	/** 조각마다의 화소 수 */
	size: number[];
}
/** 미리 나누어 적은 조각. 가장 잘게 나눈 지도와, 하나씩 합쳐 가는 차례 */
export interface Packed { top: number; runs: string; joins: readonly (readonly number[])[] }
/** 적어 둔 것을 펴서 n 조각으로 만든다 */
export function open(p: Packed, n: number): Cut {
	const to = Array.from({ length: p.top }, (_, i) => i), N = 9216, id = new Uint8Array(N);
	for (let k = 0; k < p.top - n; k++) { const [a, b] = p.joins[k]; for (let i = 0; i < to.length; i++) if (to[i] === b) to[i] = a; }
	const size: number[] = Array(p.top).fill(0), run = p.runs.split(' ');
	let at = 0;
	const raw = new Uint8Array(N);
	for (const r of run) { const v = r.charCodeAt(0) - 48, m = r.length > 1 ? parseInt(r.slice(1), 36) : 1; for (let k = 0; k < m; k++) { raw[at++] = to[v]; size[to[v]]++; } }
	/* 넓은 조각부터 0, 1, 2 … 로 다시 센다 */
	const order = size.map((_, i) => i).filter((i) => size[i]).sort((a, b) => size[b] - size[a] || a - b), no = new Map(order.map((v, i) => [v, i]));
	for (let i = 0; i < N; i++) id[i] = no.get(raw[i])!;
	return { n, id, size: order.map((v) => size[v]) };
}

/** 가린 화소의 밝기. 모델이 배운 그림의 평균 밝기라 이 모델에게는 0 으로 들어간다 */
export const BLANK = 0.75;
/** 켜 둔 조각만 남기고 나머지를 회색으로 덮은 그림 */
export function cover(img: Float32Array, cut: Cut, on: ArrayLike<number | boolean>, shade = BLANK): Float32Array {
	const x = img.slice();
	for (let i = 0; i < cut.id.length; i++) if (!on[cut.id[i]]) x[i * 3] = x[i * 3 + 1] = x[i * 3 + 2] = shade;
	return x;
}

/* ---------- 묻고 맞추기 ---------- */
/** 조각마다 동전을 던져 켤지 가릴지 정한다 */
export const toss = (n: number, r: Rng): number[] => Array.from({ length: n }, () => (r.next() < 0.5 ? 1 : 0));

/** 원래 그림과 닮을수록 무거운 무게. lime 패키지의 그림 설명과 같다: 코사인 거리, 너비 0.25 */
export function closeness(z: readonly number[]): number {
	let on = 0;
	for (const v of z) on += v;
	const d = 1 - Math.sqrt(on / z.length);
	return Math.sqrt(Math.exp(-(d * d) / 0.0625));
}

export interface Share {
	/** 조각을 모두 가렸을 때 쉬운 식이 내는 답 */
	base: number;
	/** 조각마다의 몫. 그 조각이 보이면 확률이 이만큼 오른다 */
	w: number[];
}
/** 무게를 준 최소제곱. 답이 들어올 때마다 합만 고쳐 두고, 물으면 그때 푼다. 몫의 제곱합에 λ를 곱해 더해 몫이 튀는 것을 막는다 */
export class Fit {
	n: number; count = 0;
	private sw = 0; private sy = 0; private sx: Float64Array; private sxy: Float64Array; private sxx: Float64Array;
	constructor(n: number) { this.n = n; this.sx = new Float64Array(n); this.sxy = new Float64Array(n); this.sxx = new Float64Array(n * n); }
	add(z: readonly number[], y: number, w = closeness(z)) {
		const { n } = this;
		this.count++; this.sw += w; this.sy += w * y;
		for (let i = 0; i < n; i++) if (z[i]) { const v = w * z[i]; this.sx[i] += v; this.sxy[i] += v * y; for (let j = 0; j < n; j++) this.sxx[i * n + j] += v * z[j]; }
	}
	solve(lam = 1): Share {
		const { n, sw, sy, sx, sxy, sxx } = this;
		if (!this.count) return { base: 0, w: Array(n).fill(0) };
		const A = new Float64Array(n * n), b = new Float64Array(n);
		for (let i = 0; i < n; i++) { b[i] = sxy[i] - (sx[i] * sy) / sw; for (let j = 0; j < n; j++) A[i * n + j] = sxx[i * n + j] - (sx[i] * sx[j]) / sw + (i === j ? lam : 0); }
		/* 촐레스키 분해 */
		for (let j = 0; j < n; j++) {
			for (let k = 0; k < j; k++) A[j * n + j] -= A[j * n + k] ** 2;
			const d = (A[j * n + j] = Math.sqrt(A[j * n + j]));
			for (let i = j + 1; i < n; i++) { let v = A[i * n + j]; for (let k = 0; k < j; k++) v -= A[i * n + k] * A[j * n + k]; A[i * n + j] = v / d; }
		}
		for (let i = 0; i < n; i++) { for (let k = 0; k < i; k++) b[i] -= A[i * n + k] * b[k]; b[i] /= A[i * n + i]; }
		for (let i = n - 1; i >= 0; i--) { for (let k = i + 1; k < n; k++) b[i] -= A[k * n + i] * b[k]; b[i] /= A[i * n + i]; }
		let base = sy / sw;
		for (let i = 0; i < n; i++) base -= (b[i] * sx[i]) / sw;
		return { base, w: Array.from(b) };
	}
}
/** 쉬운 식이 짐작하는 답 */
export const guess = (s: Share, on: ArrayLike<number | boolean>): number => s.w.reduce((v, w, i) => v + (on[i] ? w : 0), s.base);

/* ---------- 그림에 얹기 ---------- */
/** 조각마다 숫자를 놓을 자리: 가장자리에서 가장 먼 화소. r 은 거기서 가장자리까지의 거리(화소) */
export function spots(cut: Cut, side = 96): { x: number; y: number; r: number }[] {
	const { id, n } = cut, d = new Float32Array(id.length).fill(1e9), D = Math.SQRT2;
	const look = (x: number, y: number, dx: number, dy: number, s: number) => { const p = y * side + x, a = x + dx, b = y + dy, q = b * side + a; const v = a < 0 || b < 0 || a >= side || b >= side || id[q] !== id[p] ? s : d[q] + s; if (v < d[p]) d[p] = v; };
	for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) { look(x, y, -1, 0, 1); look(x, y, 0, -1, 1); look(x, y, -1, -1, D); look(x, y, 1, -1, D); }
	for (let y = side - 1; y >= 0; y--) for (let x = side - 1; x >= 0; x--) { look(x, y, 1, 0, 1); look(x, y, 0, 1, 1); look(x, y, 1, 1, D); look(x, y, -1, 1, D); }
	const best = Array.from({ length: n }, () => ({ x: 0, y: 0, r: -1 }));
	for (let i = 0; i < id.length; i++) if (d[i] > best[id[i]].r) best[id[i]] = { x: (i % side) + 0.5, y: Math.floor(i / side) + 0.5, r: d[i] };
	return best;
}
/** 조각마다 가장 많이 든 것의 번호 (0 하늘·먼 풍경, 1 땅, 2 사람, 4 강아지, 6 나무). 글에서 조각을 부르는 데만 쓴다 */
export function kinds(cut: Cut, seg: ArrayLike<number>): number[] {
	const c = Array.from({ length: cut.n }, () => Array<number>(8).fill(0));
	for (let i = 0; i < cut.id.length; i++) c[cut.id[i]][seg[i]]++;
	return c.map((v) => v.indexOf(Math.max(...v)));
}
