/*
  자기조직화 지도. 그물코 100개를 가로세로 10줄로 엮고, 그물코마다 자료 한 장과 같은 개수의 숫자를 적어 둔다.
  자료를 한 장 볼 때마다 가장 닮은 그물코 하나가 이기고, 그 그물코와 그물에서 이웃한 그물코가 자료 쪽으로 조금 끌려간다.
  더하기, 곱하기, 나누기, 제곱근만 써서 어느 브라우저에서나 마지막 자리까지 같은 값이 나온다 (** 와 Math.hypot 도 쓰지 않는다).
*/
import { rng, type Rng } from '../../kit/rng.ts';

export const LINE = 10, NODES = LINE * LINE;
/** 자료를 보는 횟수. 글씨 400장을 열 번씩 본다 */
export const END = 4000;
/** 이긴 그물코를 끄는 힘. 처음과 끝 */
export const POWER = [0.2, 0.02] as const;

/** 그물에서 떨어진 칸 수. 자료에서 얼마나 닮았는지와는 상관없다 */
export const APART = new Float64Array(NODES * NODES);
for (let a = 0; a < NODES; a++) for (let b = 0; b < NODES; b++) { const x = (a % LINE) - (b % LINE), y = Math.floor(a / LINE) - Math.floor(b / LINE); APART[a * NODES + b] = Math.sqrt(x * x + y * y); }
/** 그물에서 맞닿은 짝 180개 */
export const EDGES: readonly (readonly [number, number])[] = Array.from({ length: NODES }, (_, j) => j).flatMap((j) => [...(j % LINE < LINE - 1 ? [[j, j + 1] as const] : []), ...(j < NODES - LINE ? [[j, j + LINE] as const] : [])]);

/** 이긴 그물코에서 d칸 떨어진 그물코가 함께 끌려가는 정도. 이긴 그물코가 1이고, 한 칸 멀어질 때마다 똑같이 줄어 범위를 한 칸 벗어나면 0 */
export const together = (d: number, range: number) => Math.max(0, 1 - d / (range + 1));
/** 배우는 동안의 범위. 처음 범위에서 1칸까지 고르게 좁힌다. 처음부터 0이면 끝까지 0 */
export const rangeAt = (t: number, first: number) => first + (Math.min(1, first) - first) * (t / END);
export const powerAt = (t: number) => POWER[0] + (POWER[1] - POWER[0]) * (t / END);

/** x 와 가장 닮은 그물코 */
export function winner(W: Float64Array, x: ArrayLike<number>, dim: number, at = 0): number {
	let best = 0, low = Infinity;
	for (let j = 0; j < NODES; j++) {
		let d = 0;
		for (let k = 0, o = j * dim; k < dim && d < low; k++) { const e = x[at + k] - W[o + k]; d += e * e; }
		if (d < low) { low = d; best = j; }
	}
	return best;
}
/** 이긴 그물코와 이웃을 x 쪽으로 끈다 */
export function tug(W: Float64Array, x: ArrayLike<number>, dim: number, win: number, range: number, power: number, at = 0) {
	for (let j = 0; j < NODES; j++) {
		const h = power * together(APART[win * NODES + j], range);
		if (h > 0) for (let k = 0, o = j * dim; k < dim; k++) W[o + k] += h * (x[at + k] - W[o + k]);
	}
}

export class Net {
	X: Float64Array; n: number; dim: number; first: number;
	/** 그물코마다 적힌 숫자 dim 개와, 지금까지 본 자료의 수 */
	W: Float64Array; t = 0;
	/** 방금 본 자료의 번호와 이긴 그물코 */
	seen = -1; win = -1;
	#r: Rng; #order: number[] = [];
	constructor(X: Float64Array, n: number, dim: number, first: number, seed: number) {
		this.X = X; this.n = n; this.dim = dim; this.first = first;
		this.#r = rng(seed);
		this.W = new Float64Array(NODES * dim);
		/* 그물코를 아무 자료에나 하나씩 올려놓는다 */
		this.#deal().slice(0, NODES).forEach((i, j) => this.W.set(X.subarray(i * dim, (i + 1) * dim), j * dim));
	}
	#deal() { return this.#r.shuffle(Array.from({ length: this.n }, (_, i) => i)); }
	/** 자료 한 장을 본다. 다 보았으면 false */
	step(): boolean {
		if (this.t >= END) return false;
		if (this.t % this.n === 0) this.#order = this.#deal();
		this.seen = this.#order[this.t % this.n];
		const at = this.seen * this.dim;
		this.win = winner(this.W, this.X, this.dim, at);
		tug(this.W, this.X, this.dim, this.win, rangeAt(this.t, this.first), powerAt(this.t), at);
		return ++this.t < END;
	}
}

/** 자료마다 이긴 그물코 */
export const homes = (W: Float64Array, X: Float64Array, n: number, dim: number): number[] => Array.from({ length: n }, (_, i) => winner(W, X, dim, i * dim));
/** 그물코마다 가장 닮은 자료의 번호 */
export function likest(W: Float64Array, X: Float64Array, n: number, dim: number): number[] {
	return Array.from({ length: NODES }, (_, j) => {
		let best = 0, low = Infinity;
		for (let i = 0; i < n; i++) { let d = 0; for (let k = 0, a = i * dim, o = j * dim; k < dim && d < low; k++) { const e = X[a + k] - W[o + k]; d += e * e; } if (d < low) { low = d; best = i; } }
		return best;
	});
}
/** 맞닿은 짝 가운데 이름이 같은 짝의 수 */
export const alike = (name: readonly number[]) => EDGES.filter(([a, b]) => name[a] === name[b]).length;
/** 이름이 같은 칸이 least 개 넘게 이어진 땅마다, 그 땅에서 가장 위의 왼쪽 칸 */
export function lands(name: readonly number[], least = 3): number[] {
	const seen = new Set<number>(), out: number[] = [];
	for (let s = 0; s < NODES; s++) {
		if (seen.has(s)) continue;
		const land = [s]; seen.add(s);
		for (let q = 0; q < land.length; q++) {
			const j = land[q], col = j % LINE;
			for (const k of [col ? j - 1 : -1, col < LINE - 1 ? j + 1 : -1, j - LINE, j + LINE]) if (k >= 0 && k < NODES && !seen.has(k) && name[k] === name[s]) { seen.add(k); land.push(k); }
		}
		if (land.length >= least) out.push(s);
	}
	return out;
}
/** 평면에 놓인 그물에서 줄끼리 엇갈린 곳의 수 */
export function crossings(W: Float64Array): number {
	const side = (a: number, b: number, p: number) => (W[2 * b] - W[2 * a]) * (W[2 * p + 1] - W[2 * a + 1]) - (W[2 * b + 1] - W[2 * a + 1]) * (W[2 * p] - W[2 * a]);
	let n = 0;
	for (let i = 0; i < EDGES.length; i++) for (let j = i + 1; j < EDGES.length; j++) {
		const [a, b] = EDGES[i], [p, q] = EDGES[j];
		if (a !== p && a !== q && b !== p && b !== q && side(a, b, p) * side(a, b, q) < 0 && side(p, q, a) * side(p, q, b) < 0) n++;
	}
	return n;
}
/** 지도에서 같은 칸이거나 맞닿은 칸인지 (비스듬히 맞닿은 것도 센다) */
export const beside = (a: number, b: number) => APART[a * NODES + b] < 1.5;
/** 칸을 눌렀을 때 고를 자료: 그 칸이 이긴 자료 가운데 가장 닮은 것. 그 칸이 이긴 자료가 없으면 모든 자료 가운데 가장 닮은 것 */
export function resident(W: Float64Array, X: Float64Array, n: number, dim: number, cell: number): number {
	const home = homes(W, X, n, dim);
	let best = -1, low = Infinity;
	for (let i = 0; i < n; i++) if (home[i] === cell) { let d = 0; for (let k = 0; k < dim; k++) { const e = X[i * dim + k] - W[cell * dim + k]; d += e * e; } if (d < low) { low = d; best = i; } }
	return best < 0 ? likest(W, X, n, dim)[cell] : best;
}
