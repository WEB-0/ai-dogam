/* 아이솔레이션 포레스트.
   가로와 세로 가운데 하나를 아무렇게나 고르고, 남은 점들의 가장 작은 값과 가장 큰 값 사이 아무 데나 선을 긋는다.
   모든 점이 혼자 남을 때까지 되풀이한 것이 나무 하나다. 어떤 점이 혼자 남을 때까지 그은 선의 수가 그 점의 깊이다. */
import type { Rng } from '../../kit/rng.ts';

/** 나무 하나. 마디 0이 처음의 칸 전체다 */
export interface Tree {
	/** 0 세로선(가로값을 자름), 1 가로선(세로값을 자름), −1 더 나누지 않는 칸 */
	axis: Int8Array;
	/** 자른 자리. 이 값과 같거나 작으면 left 로 간다 */
	cut: Float64Array;
	left: Int32Array; right: Int32Array;
	/** 칸에 남은 점의 수 */
	size: Int32Array;
	/** 점마다 혼자 남을 때까지 그은 선의 수 */
	depth: Uint8Array;
}
export function grow(x: ArrayLike<number>, y: ArrayLike<number>, r: Rng): Tree {
	const n = x.length, m = 2 * n - 1, at = Int32Array.from({ length: n }, (_, i) => i);
	const t: Tree = { axis: new Int8Array(m).fill(-1), cut: new Float64Array(m), left: new Int32Array(m), right: new Int32Array(m), size: new Int32Array(m), depth: new Uint8Array(n) };
	let used = 1;
	const split = (node: number, from: number, to: number, deep: number) => {
		t.size[node] = to - from;
		let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
		for (let k = from; k < to; k++) { const i = at[k]; if (x[i] < x0) x0 = x[i]; if (x[i] > x1) x1 = x[i]; if (y[i] < y0) y0 = y[i]; if (y[i] > y1) y1 = y[i]; }
		/* 혼자 남았거나 똑같은 점만 남았으면 멈춘다 */
		if (x0 === x1 && y0 === y1) { for (let k = from; k < to; k++) t.depth[at[k]] = deep; return; }
		const axis = x0 === x1 ? 1 : y0 === y1 ? 0 : r.int(2), lo = axis ? y0 : x0, hi = axis ? y1 : x1, cut = lo + r.next() * (hi - lo), v = axis ? y : x;
		let mid = from;
		for (let k = from; k < to; k++) if (v[at[k]] <= cut) { const q = at[k]; at[k] = at[mid]; at[mid++] = q; }
		t.axis[node] = axis; t.cut[node] = cut;
		const a = (t.left[node] = used++), b = (t.right[node] = used++);
		split(a, from, mid, deep + 1); split(b, mid, to, deep + 1);
	};
	split(0, 0, n, 0);
	return t;
}

/** 네모난 칸 [왼쪽, 오른쪽, 아래, 위] */
export type Box = readonly [x0: number, x1: number, y0: number, y1: number];
export interface Cut { axis: number; at: number; /** 선을 긋기 전의 칸 */ box: Box; /** 점이 들어간 쪽의 칸 */ next: Box; /** 그 칸에 남은 점의 수 */ left: number }
/** 한 점이 혼자 남을 때까지 그은 선들. all 은 맨 처음 칸 */
export function path(t: Tree, px: number, py: number, all: Box): Cut[] {
	const out: Cut[] = [];
	for (let k = 0, box = all; t.axis[k] >= 0; ) {
		const axis = t.axis[k], at = t.cut[k], low = (axis ? py : px) <= at, [a, b, c, d] = box;
		k = low ? t.left[k] : t.right[k];
		const next: Box = axis ? (low ? [a, b, c, at] : [a, b, at, d]) : low ? [a, at, c, d] : [at, b, c, d];
		out.push({ axis, at, box, next, left: t.size[k] }); box = next;
	}
	return out;
}

/** 바둑판의 칸마다 그 자리의 깊이를 acc 에 더한다. x(i), y(j) 는 칸 가운데의 값이고 y 는 j 가 커질수록 작아진다 */
export function deepen(t: Tree, nx: number, ny: number, x: (i: number) => number, y: (j: number) => number, acc: Float32Array | Float64Array) {
	const dx = x(1) - x(0), dy = y(1) - y(0), x0 = x(0), y0 = y(0);
	const go = (k: number, i0: number, i1: number, j0: number, j1: number, deep: number) => {
		if (i0 >= i1 || j0 >= j1) return;
		if (t.axis[k] < 0) { for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) acc[j * nx + i] += deep; return; }
		if (t.axis[k] === 0) { const m = Math.max(i0, Math.min(i1, Math.floor((t.cut[k] - x0) / dx) + 1)); go(t.left[k], i0, m, j0, j1, deep + 1); go(t.right[k], m, i1, j0, j1, deep + 1); }
		else { const m = Math.max(j0, Math.min(j1, Math.ceil((t.cut[k] - y0) / dy))); go(t.left[k], i0, i1, m, j1, deep + 1); go(t.right[k], i0, i1, j0, m, deep + 1); }
	};
	go(0, 0, nx, 0, ny, 0);
}

/** 점 n개를 한 줄로 세우고 사이사이를 아무 데나 골라 나눌 때, 하나가 혼자 남기까지 걸리는 평균 횟수 */
export function usual(n: number): number { let h = 0; for (let i = 2; i <= n; i++) h += 1 / i; return 2 * h; }
/** 이상한 정도 0…1. 평균만큼 걸리면 0.5, 빨리 혼자 남을수록 1에 가깝다 */
export const score = (mean: number, n: number) => 2 ** (-mean / usual(n));
