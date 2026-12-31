/* 계층적 군집. 가장 가까운 두 무리를 하나씩 합치고, 합친 차례와 그때의 거리를 모두 적어 둔다.
   번호 붙이는 법은 SciPy 와 같다: 0…n−1 은 점, n+t 는 t번째로 합쳐 생긴 무리. */
export type Pt = readonly [number, number];
export type Link = 'single' | 'complete' | 'average';
export interface Merge {
	/** 합친 두 무리의 번호 (a < b) */
	a: number; b: number;
	/** 합칠 때 두 무리 사이의 거리. 나무 그림의 높이 */
	h: number;
	/** 합친 뒤의 점 수 */
	n: number;
	/** 거리를 잴 때 쓴 두 점. 평균이면 모든 짝을 쓰므로 null */
	pair: readonly [number, number] | null;
}
export const dist = (p: Pt, q: Pt) => Math.hypot(p[0] - q[0], p[1] - q[1]);

/** 두 무리 사이의 거리: 가장 가까운 둘, 가장 먼 둘, 모든 짝의 평균 */
export function between(pts: readonly Pt[], A: readonly number[], B: readonly number[], link: Link): { h: number; pair: [number, number] | null } {
	let h = link === 'single' ? Infinity : 0, pair: [number, number] | null = null;
	for (const i of A) for (const j of B) {
		const d = dist(pts[i], pts[j]);
		if (link === 'average') h += d / (A.length * B.length);
		else if (link === 'single' ? d < h : d > h) { h = d; pair = [i, j]; }
	}
	return { h, pair };
}
/** 하나가 될 때까지 가장 가까운 두 무리를 합친 기록. 점이 n개면 n−1줄 */
export function agglomerate(pts: readonly Pt[], link: Link): Merge[] {
	const out: Merge[] = [];
	let live = pts.map((_, i) => ({ id: i, set: [i] }));
	while (live.length > 1) {
		let best = { h: Infinity, pair: null as [number, number] | null }, bi = 0, bj = 1;
		for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
			const d = between(pts, live[i].set, live[j].set, link);
			if (d.h < best.h) { best = d; bi = i; bj = j; }
		}
		const p = live[bi], q = live[bj], set = [...p.set, ...q.set];
		out.push({ a: Math.min(p.id, q.id), b: Math.max(p.id, q.id), h: best.h, n: set.length, pair: best.pair });
		live = [...live.filter((_, i) => i !== bi && i !== bj), { id: pts.length + out.length - 1, set }];
	}
	return out;
}

export interface Tree {
	n: number; merges: Merge[];
	/** 마디의 가로 자리(잎은 0…n−1)와 높이 */
	x: number[]; y: number[];
	/** 왼쪽부터 놓인 점의 번호 */
	leaves: number[];
	/** 마디 아래에 달린 점들 */
	set: number[][];
	/** 위에 있는 마디. 꼭대기는 −1 */
	up: number[];
	/** 마디의 색 번호. 합쳐질 때 큰 쪽의 색을 이어받고, 어느 높이에서 잘라도 함께 보이는 무리끼리는 번호가 다르다 */
	hue: number[];
}
/** 나무 그림의 자리. 가지의 왼쪽과 오른쪽은 어떻게 두어도 같은 나무다. 여기서는 (세로값 − 가로값)의 평균이 작은 쪽을 왼쪽에 둔다.
    flip 이면 맨 위 가지만 왼쪽과 오른쪽을 바꿔 그린다 */
export function grow(pts: readonly Pt[], link: Link, flip = false): Tree {
	const n = pts.length, merges = agglomerate(pts, link), N = 2 * n - 1;
	const set: number[][] = pts.map((_, i) => [i]), y = new Array<number>(N).fill(0), x = new Array<number>(N).fill(0), up = new Array<number>(N).fill(-1), hue = new Array<number>(N).fill(0);
	merges.forEach((m, t) => { set.push([...set[m.a], ...set[m.b]]); y[n + t] = m.h; up[m.a] = up[m.b] = n + t; });
	const at = set.map((s) => s.reduce((v, i) => v + pts[i][1] - pts[i][0], 0) / s.length);
	const leaves: number[] = [];
	const walk = (k: number) => { if (k < n) { x[k] = leaves.length; leaves.push(k); return; } const { a, b } = merges[k - n], [l, r] = at[a] <= at[b] !== (flip && k === N - 1) ? [a, b] : [b, a]; walk(l); walk(r); x[k] = (x[l] + x[r]) / 2; };
	walk(N - 1);
	/* 색: 큰 쪽을 따라 내려가는 줄기마다 색 하나. 줄기가 나무에 보이는 동안(합친 차례 low 부터 end 앞까지)이 겹치지 않으면 같은 색을 다시 쓴다 */
	const stems: { hue: number; low: number }[] = [];
	const color = (k: number, end: number) => {
		const path = [k];
		for (let q = k; q >= n;) { const { a, b } = merges[q - n]; q = set[a].length >= set[b].length ? a : b; if (q >= n) path.push(q); }
		const used = new Set(stems.filter((v) => v.low < end).map((v) => v.hue)); let c = 0; while (used.has(c)) c++;
		stems.push({ hue: c, low: path[path.length - 1] - n });
		for (const q of path) hue[q] = c;
	};
	color(N - 1, n);
	for (let t = n - 2; t >= 0; t--) { const { a, b } = merges[t], small = set[a].length >= set[b].length ? b : a; if (small >= n) color(small, t); }
	return { n, merges, x, y, leaves, set, up, hue };
}
/** 높이 h 에서 자르기: 그 아래에서 합친 횟수 */
export const mergedBelow = (t: Tree, h: number) => t.merges.reduce((c, m) => c + (m.h <= h ? 1 : 0), 0);
/** m번 합친 상태의 무리들(마디 번호). 큰 무리부터 */
export function groupsAfter(t: Tree, m: number): number[] {
	const out: number[] = [];
	for (let k = 0; k < t.n + m; k++) if (t.up[k] < 0 || t.up[k] >= t.n + m) out.push(k);
	return out.sort((a, b) => t.set[b].length - t.set[a].length);
}
/** 무리가 k개가 되는 높이의 구간 [합쳐서 k개가 된 높이, 다음에 합칠 높이] */
export function span(t: Tree, k: number): [number, number] {
	const m = t.n - k;
	return [m > 0 ? t.merges[m - 1].h : 0, m < t.n - 1 ? t.merges[m].h : t.merges[t.n - 2].h * 1.08];
}
/** 두 점이 나무에서 만나는 마디 */
export function meet(t: Tree, i: number, j: number): number {
	const seen = new Set<number>();
	for (let k = i; k >= 0; k = t.up[k]) seen.add(k);
	for (let k = j; k >= 0; k = t.up[k]) if (seen.has(k)) return k;
	return -1;
}
/** 점들을 둘러싸는 볼록한 테두리 */
export function hull(p: readonly Pt[]): Pt[] {
	const s = [...p].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
	if (s.length < 3) return s;
	const turn = (a: Pt, b: Pt, c: Pt) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
	const half = (q: Pt[]) => { const h: Pt[] = []; for (const v of q) { while (h.length > 1 && turn(h[h.length - 2], h[h.length - 1], v) <= 0) h.pop(); h.push(v); } h.pop(); return h; };
	return [...half(s), ...half([...s].reverse())];
}
