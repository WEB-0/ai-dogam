/* 둘 가운데 하나로 답하는 질문 나무.
   질문은 모두 “특징 f 의 값이 t 보다 큰가?” 꼴이다. t 이하이면 왼쪽(아니요), 크면 오른쪽(예)으로 보낸다. */
export interface Data {
	/** 특징마다 한 줄. x[f][i] 는 i번째 자료의 특징 f */
	x: readonly Float64Array[];
	/** 정답 0 또는 1 */
	y: Uint8Array;
}
export interface Cut {
	f: number; t: number;
	/** 자른 뒤 두 쪽이 섞인 정도. 마릿수만큼 무게를 두어 평균한 지니 불순도 */
	mix: number;
}
export type Box = readonly [x0: number, x1: number, y0: number, y1: number];
export interface Node {
	/** 뿌리 1, 왼쪽 아이 2k, 오른쪽 아이 2k+1. 깊은 나무도 있어 글자로 적는다 */
	id: string;
	depth: number;
	rows: Int32Array;
	/** 이 마디에 온 자료 가운데 정답이 0인 수, 1인 수 */
	n0: number; n1: number;
	box: Box;
	cut: Cut | null;
	/** 위층부터, 같은 층에서는 왼쪽부터 붙인 질문 번호 (1부터). 잎은 0 */
	q: number;
	L: Node | null; R: Node | null;
}

/** 섞인 정도(지니 불순도). 한쪽만 있으면 0, 반반이면 0.5 */
export const gini = (a: number, b: number) => (a + b ? (2 * a * b) / (a + b) ** 2 : 0);
export const allRows = (d: Data) => Int32Array.from(d.y, (_, i) => i);

/** 특징 f 의 값 차례로 줄 세운 번호 */
function sorted(d: Data, rows: ArrayLike<number>, f: number): Int32Array {
	const x = d.x[f];
	return Int32Array.from(rows as ArrayLike<number>).sort((i, j) => x[i] - x[j]);
}
/** 특징 f 로 자를 수 있는 모든 자리와 그때의 섞인 정도. 자리는 이웃한 두 값의 한가운데 */
export function sweep(d: Data, rows: ArrayLike<number>, f: number): Cut[] {
	const o = sorted(d, rows, f), x = d.x[f], n = o.length, out: Cut[] = [];
	let one = 0; for (let i = 0; i < n; i++) one += d.y[o[i]];
	let l1 = 0;
	for (let i = 1; i < n; i++) {
		l1 += d.y[o[i - 1]];
		if (x[o[i]] === x[o[i - 1]]) continue;
		const r1 = one - l1;
		out.push({ f, t: (x[o[i]] + x[o[i - 1]]) / 2, mix: (i * gini(i - l1, l1) + (n - i) * gini(n - i - r1, r1)) / n });
	}
	return out;
}
/** 기준값 t 로 잘랐을 때 양쪽의 수와 섞인 정도 */
export function split(d: Data, rows: ArrayLike<number>, f: number, t: number) {
	const x = d.x[f], c = [0, 0, 0, 0];
	for (let k = 0; k < rows.length; k++) { const i = rows[k]; c[(x[i] > t ? 2 : 0) + d.y[i]]++; }
	const nl = c[0] + c[1], nr = c[2] + c[3];
	return { l0: c[0], l1: c[1], r0: c[2], r1: c[3], mix: (nl * gini(c[0], c[1]) + nr * gini(c[2], c[3])) / (nl + nr || 1) };
}
/** 두 쪽이 가장 덜 섞이는 질문. 같으면 앞의 특징, 더 작은 기준값을 고른다 */
export function best(d: Data, rows: ArrayLike<number>, feats: readonly number[]): Cut | null {
	let b: Cut | null = null;
	for (const f of feats) for (const c of sweep(d, rows, f)) if (!b || c.mix < b.mix - 1e-12) b = c;
	return b;
}

export interface GrowOptions {
	/** 첫 질문을 정해 두고 그 아래만 기른다 */
	first?: { f: number; t: number };
	depth?: number;
	/** 마디마다 살펴볼 특징을 고른다 (랜덤 포레스트) */
	feats?: () => readonly number[];
	box: Box;
}
const cutBox = (b: Box, f: number, t: number, right: boolean): Box => (f === 0 ? (right ? [t, b[1], b[2], b[3]] : [b[0], t, b[2], b[3]]) : right ? [b[0], b[1], t, b[3]] : [b[0], b[1], b[2], t]);

/** 더 가를 것이 없을 때까지(또는 depth 까지) 눈앞에서 가장 덜 섞이는 질문을 골라 이어 붙인다 */
export function grow(d: Data, rows: ArrayLike<number>, o: GrowOptions): Node {
	const all = d.x.map((_, f) => f), limit = o.depth ?? Infinity;
	const make = (r: Int32Array, id: string, depth: number, box: Box): Node => {
		let n1 = 0; for (let k = 0; k < r.length; k++) n1 += d.y[r[k]];
		return { id, depth, rows: r, n0: r.length - n1, n1, box, cut: null, q: 0, L: null, R: null };
	};
	const root = make(Int32Array.from(rows as ArrayLike<number>), '1', 0, o.box), line = [root];
	let q = 0;
	for (let k = 0; k < line.length; k++) {
		const a = line[k];
		if (a.depth >= limit) continue;
		let c: Cut | null = null;
		if (k === 0 && o.first) c = { ...o.first, mix: split(d, a.rows, o.first.f, o.first.t).mix };
		else if (a.n0 && a.n1) { const pick = o.feats?.() ?? all; c = best(d, a.rows, pick) ?? (pick.length < all.length ? best(d, a.rows, all.filter((f) => !pick.includes(f))) : null); }
		if (!c) continue;
		const x = d.x[c.f], t = c.t, l = a.rows.filter((i) => x[i] <= t), r = a.rows.filter((i) => x[i] > t);
		a.cut = c; a.q = ++q;
		const twice = (s: string) => (BigInt(s) * 2n).toString(), next = twice(a.id);
		a.L = make(l, next, a.depth + 1, cutBox(a.box, c.f, t, false));
		a.R = make(r, (BigInt(next) + 1n).toString(), a.depth + 1, cutBox(a.box, c.f, t, true));
		line.push(a.L, a.R);
	}
	return root;
}
/** 뿌리부터 위층, 왼쪽 차례로 훑은 마디. upto 를 주면 그 번호까지의 질문만 있는 것으로 친다 */
export function nodes(root: Node, upto = Infinity): Node[] {
	const line = [root];
	for (let k = 0; k < line.length; k++) { const a = line[k]; if (a.cut && a.q <= upto) line.push(a.L!, a.R!); }
	return line;
}
export const isLeaf = (a: Node, upto = Infinity) => !a.cut || a.q > upto;
export const leaves = (root: Node, upto = Infinity) => nodes(root, upto).filter((a) => isLeaf(a, upto));
/** 자료 하나가 내려가 닿는 잎 */
export function leafOf(root: Node, x: (f: number) => number, upto = Infinity): Node {
	let a = root;
	while (a.cut && a.q <= upto) a = x(a.cut.f) > a.cut.t ? a.R! : a.L!;
	return a;
}
/** 잎의 답. 더 많은 쪽. 빈 잎과 반반인 잎은 부모 쪽을 따르지 않고 0으로 친다 */
export const says = (a: { n0: number; n1: number }) => (a.n1 > a.n0 ? 1 : 0);
/** 이 나무가 틀리는 자료의 수 */
export function wrong(root: Node, d: Data, rows: ArrayLike<number>, upto = Infinity): number {
	let e = 0;
	for (let k = 0; k < rows.length; k++) { const i = rows[k]; if (says(leafOf(root, (f) => d.x[f][i], upto)) !== d.y[i]) e++; }
	return e;
}
