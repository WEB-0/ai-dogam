/* 랜덤 포레스트. 나무마다 자료를 다시 뽑고, 질문마다 살펴볼 특징도 제비로 뽑아 끝까지 기른다. */
import { rng, type Rng } from '../../kit/rng.ts';
import type { Box, Data } from '../../worlds/trees/tree.ts';

/** 빨리 읽으려고 배열로 편 나무. f<0 이면 잎이고 v 가 답(0 또는 1)이다 */
export interface Flat { f: Int8Array; t: Float64Array; l: Int16Array; r: Int16Array; v: Uint8Array; size: number }
export interface Habit {
	/** 나무마다 자료를 다시 뽑는가 (같은 것이 여러 번 뽑힐 수 있다) */
	redraw: boolean;
	/** 질문마다 특징 하나만 제비로 뽑아 살펴보는가 */
	lottery: boolean;
}

export function plant(d: Data, rows: readonly number[], r: Rng, h: Habit): Flat {
	const F = d.x.length, n = rows.length, times = new Float64Array(d.y.length);
	if (h.redraw) for (let i = 0; i < n; i++) times[rows[r.int(n)]]++;
	else for (const i of rows) times[i]++;
	const used = rows.filter((i) => times[i] > 0), m = used.length;
	/* 특징마다 값 차례로 줄 세워 두고, 나눌 때 차례를 지키며 가른다 */
	const line = d.x.map((x) => Int32Array.from(used).sort((a, b) => x[a] - x[b])), spare = new Int32Array(m);
	const cap = 2 * m, f = new Int8Array(cap).fill(-1), t = new Float64Array(cap), L = new Int16Array(cap), R = new Int16Array(cap), v = new Uint8Array(cap);
	let size = 0;
	const build = (a: number, b: number): number => {
		const me = size++; let w = 0, w1 = 0;
		for (let k = a; k < b; k++) { const i = line[0][k]; w += times[i]; w1 += times[i] * d.y[i]; }
		v[me] = 2 * w1 > w ? 1 : 0;
		if (w1 === 0 || w1 === w) return me;
		const first = h.lottery ? r.int(F) : -1;
		let bf = -1, bt = 0, bk = 0, low = Infinity;
		const look = (g: number) => {
			const o = line[g], x = d.x[g]; let l = 0, l1 = 0;
			for (let k = a; k < b - 1; k++) {
				const i = o[k]; l += times[i]; l1 += times[i] * d.y[i];
				if (x[o[k + 1]] === x[i]) continue;
				const q = w - l, q1 = w1 - l1, s = (l1 * (l - l1)) / l + (q1 * (q - q1)) / q;
				if (s < low - 1e-12) { low = s; bf = g; bt = (x[i] + x[o[k + 1]]) / 2; bk = k + 1; }
			}
		};
		if (first >= 0) { look(first); if (bf < 0) for (let g = 0; g < F; g++) if (g !== first) look(g); } else for (let g = 0; g < F; g++) look(g);
		if (bf < 0) return me;
		const x = d.x[bf];
		for (let g = 0; g < F; g++) if (g !== bf) { const o = line[g]; let p = a, q = 0; for (let k = a; k < b; k++) { const i = o[k]; if (x[i] <= bt) o[p++] = i; else spare[q++] = i; } for (let k = 0; k < q; k++) o[p + k] = spare[k]; }
		f[me] = bf; t[me] = bt;
		L[me] = build(a, bk); R[me] = build(bk, b);
		return me;
	};
	build(0, m);
	return { f: f.slice(0, size), t: t.slice(0, size), l: L.slice(0, size), r: R.slice(0, size), v: v.slice(0, size), size };
}
/** 나무 한 그루의 답 */
export function ask(a: Flat, x: ArrayLike<number>): number {
	let k = 0;
	while (a.f[k] >= 0) k = x[a.f[k]] > a.t[k] ? a.r[k] : a.l[k];
	return a.v[k];
}
/** 나무가 나눈 네모들 */
export function tiles(a: Flat, world: Box): { box: Box; v: number }[] {
	const out: { box: Box; v: number }[] = [];
	const go = (k: number, x0: number, x1: number, y0: number, y1: number) => {
		if (a.f[k] < 0) out.push({ box: [x0, x1, y0, y1], v: a.v[k] });
		else if (a.f[k] === 0) { go(a.l[k], x0, Math.min(x1, a.t[k]), y0, y1); go(a.r[k], Math.max(x0, a.t[k]), x1, y0, y1); }
		else { go(a.l[k], x0, x1, y0, Math.min(y1, a.t[k])); go(a.r[k], x0, x1, Math.max(y0, a.t[k]), y1); }
	};
	go(0, world[0], world[1], world[2], world[3]);
	return out;
}
/** 평면을 NX×NY 칸으로 나누어 칸마다 나무의 답을 적는다. 아래줄부터 */
export function stamp(a: Flat, world: Box, NX: number, NY: number): Uint8Array {
	const g = new Uint8Array(NX * NY), w = (world[1] - world[0]) / NX, h = (world[3] - world[2]) / NY;
	for (const { box, v } of tiles(a, world)) {
		if (!v) continue;
		/* 칸의 한가운데가 네모 안에 있으면 칠한다. 경계 값은 왼쪽(아래쪽)에 든다 */
		const i0 = Math.max(0, Math.floor((box[0] - world[0]) / w - 0.5) + 1), i1 = Math.min(NX - 1, Math.floor((box[1] - world[0]) / w - 0.5));
		const j0 = Math.max(0, Math.floor((box[2] - world[2]) / h - 0.5) + 1), j1 = Math.min(NY - 1, Math.floor((box[3] - world[2]) / h - 0.5));
		for (let j = j0; j <= j1; j++) g.fill(1, j * NX + i0, j * NX + i1 + 1);
	}
	return g;
}
/** 숲을 한꺼번에 심는다. 씨앗이 같으면 언제나 같은 숲이다 */
export const forest = (d: Data, rows: readonly number[], count: number, seed: number, h: Habit): Flat[] => Array.from({ length: count }, (_, k) => plant(d, rows, rng(seed * 1000 + k), h));
/** 앞에서부터 1, 2, … 그루가 투표했을 때 맞힌 비율. 동점이면 0으로 답한다 */
export function growth(trees: readonly Flat[], d: Data, rows: readonly number[]): number[] {
	const yes = new Int32Array(rows.length);
	return trees.map((a, k) => { let ok = 0; rows.forEach((i, j) => { yes[j] += ask(a, [d.x[0][i], d.x[1][i]]); if ((2 * yes[j] > k + 1 ? 1 : 0) === d.y[i]) ok++; }); return ok / rows.length; });
}

export interface GroveOptions { d: Data; learn: readonly number[]; fresh: readonly number[]; world: Box; seed: number; habit: Habit; NX: number; NY: number }
/** 한 그루씩 심어 가는 숲. 심은 나무와 그 지도, 점수를 모아 두고 다시 계산하지 않는다 */
export class Grove {
	trees: Flat[] = [];
	tiles: { box: Box; v: number }[][] = [];
	/** 칸마다 0 또는 1을 적은 나무별 지도 */
	maps: Uint8Array[] = [];
	/** 새 자료마다 나무가 한 답 */
	said: Uint8Array[] = [];
	/** 나무 한 그루씩 따로 잰 점수, 앞에서부터 모아 투표한 점수 */
	solo: number[] = [];
	voted: number[] = [];
	#yes: Int32Array;
	#sum: Uint8Array;
	#held = 0;
	#o: GroveOptions;
	constructor(o: GroveOptions) { this.#o = o; this.#yes = new Int32Array(o.fresh.length); this.#sum = new Uint8Array(o.NX * o.NY); }
	/** 나무가 n그루가 되도록 심는다 */
	upTo(n: number): this {
		const { d, learn, fresh, world, seed, habit, NX, NY } = this.#o, alike = !habit.redraw && !habit.lottery;
		for (let k = this.trees.length; k < n; k++) {
			const a = alike && k ? this.trees[0] : plant(d, learn, rng(seed * 1000 + k), habit), says = Uint8Array.from(fresh, (i) => ask(a, [d.x[0][i], d.x[1][i]]));
			this.trees.push(a); this.said.push(says);
			this.tiles.push(alike && k ? this.tiles[0] : tiles(a, world)); this.maps.push(alike && k ? this.maps[0] : stamp(a, world, NX, NY));
			let one = 0, all = 0;
			fresh.forEach((i, j) => { this.#yes[j] += says[j]; if (says[j] === d.y[i]) one++; if ((2 * this.#yes[j] > k + 1 ? 1 : 0) === d.y[i]) all++; });
			this.solo.push(one / fresh.length); this.voted.push(all / fresh.length);
		}
		return this;
	}
	/** 앞의 n그루가 칸마다 1에 던진 표. 돌려준 배열은 다음에 부를 때 바뀐다 */
	votes(n: number): Uint8Array {
		this.upTo(n);
		while (this.#held < n) { const m = this.maps[this.#held++]; for (let q = 0; q < m.length; q++) this.#sum[q] += m[q]; }
		while (this.#held > n) { const m = this.maps[--this.#held]; for (let q = 0; q < m.length; q++) this.#sum[q] -= m[q]; }
		return this.#sum;
	}
	/** 한 자리에 대해 앞의 n그루가 차례로 한 답 */
	answers(n: number, x: ArrayLike<number>): number[] { this.upTo(n); return this.trees.slice(0, n).map((a) => ask(a, x)); }
}
