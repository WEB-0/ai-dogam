/*
  여러 층의 이웃 그물에서 가까운 점 찾기 (HNSW). 말코프와 야슈닌의 논문에 적힌 알고리즘 1(넣기), 2(한 층에서 찾기), 4(이웃 고르기), 5(찾기) 그대로다.
  점은 [개수 × 차원] 한 줄 배열에 담고, 거리는 언제나 제곱한 유클리드 거리로 견준다(순서는 거리와 같다).
*/
import type { Rng } from '../../kit/rng.ts';

export interface Points { n: number; dim: number; x: ArrayLike<number> }
export interface Net {
	pts: Points; M: number;
	/** 점마다 가장 높이 올라간 층 */
	level: number[];
	/** links[층][점] = 그 층에서 이어진 점들. 그 층에 없는 점의 자리는 비어 있다 */
	links: number[][][];
	/** 찾기를 시작하는 점과 맨 위층 */
	entry: number; top: number;
}
/** 점 i 와 q 사이 거리의 제곱 */
export function gap(p: Points, i: number, q: ArrayLike<number>): number {
	let s = 0;
	for (let k = 0, o = i * p.dim; k < p.dim; k++) { const d = p.x[o + k] - q[k]; s += d * d; }
	return s;
}
export const row = (p: Points, i: number) => Array.from({ length: p.dim }, (_, k) => p.x[i * p.dim + k]);

/** 찾는 동안 일어난 일 하나: 후보 at 을 펼쳐, 이웃 가운데 처음 보는 look 의 거리를 쟀다 */
export interface Hop {
	layer: number; at: number;
	/** 이번에 거리를 새로 잰 점들 */
	look: number[];
	/** 이 걸음이 끝났을 때 가장 가까운 점 */
	best: number;
	/** 들고 있는 후보. 가까운 차례 */
	pool: number[];
}
type Near = [d: number, i: number];
/** 가까운 차례로 놓인 목록에 끼워 넣는다 */
function put(list: Near[], v: Near) { let a = 0, b = list.length; while (a < b) { const m = (a + b) >> 1; if (list[m][0] <= v[0]) a = m + 1; else b = m; } list.splice(a, 0, v); }

/** 알고리즘 2. 한 층에서 ef 개의 후보를 들고 더 가까운 점이 없을 때까지 이웃을 펼친다 */
function searchLayer(net: Net, dist: (i: number) => number, start: Near[], ef: number, layer: number, hops?: Hop[]): Near[] {
	const seen = new Set(start.map((s) => s[1])), C: Near[] = [], W: Near[] = [];
	for (const s of start) { put(C, s); put(W, s); }
	while (C.length) {
		const [d, c] = C.shift()!;
		if (d > W[W.length - 1][0]) break;             // 남은 후보가 모두, 들고 있는 것 가운데 가장 먼 것보다 멀다
		const look: number[] = [];
		for (const e of net.links[layer][c]) {
			if (seen.has(e)) continue;
			seen.add(e); look.push(e);
			const v: Near = [dist(e), e];
			if (W.length < ef || v[0] < W[W.length - 1][0]) { put(C, v); put(W, v); if (W.length > ef) W.pop(); }
		}
		hops?.push({ layer, at: c, look, best: W[0][1], pool: W.map((w) => w[1]) });
	}
	return W;
}
/** 알고리즘 4. 이미 고른 이웃보다 새 점에 더 가까운 것만 고른다. 한쪽에 몰린 이웃 대신 여러 방향의 이웃이 남는다 */
function choose(p: Points, from: Near[], m: number): Near[] {
	const out: Near[] = [];
	for (const v of from) {
		if (out.length >= m) break;
		const q = row(p, v[1]);
		if (out.every((r) => gap(p, r[1], q) > v[0])) out.push(v);
	}
	return out;
}
/** 알고리즘 1. 점을 하나씩 넣으며 그물을 만든다. M 은 한 층에서 이을 이웃 수, ef 는 넣을 때 들고 다닐 후보 수 */
export function build(pts: Points, r: Rng, M = 8, ef = 60): Net {
	const net: Net = { pts, M, level: [], links: [[]], entry: 0, top: 0 }, mL = 1 / Math.log(M);
	for (let q = 0; q < pts.n; q++) {
		const l = Math.floor(-Math.log(1 - r.next()) * mL), v = row(pts, q), dist = (i: number) => gap(pts, i, v);
		net.level.push(l);
		for (let c = 0; c <= l; c++) (net.links[c] ??= [])[q] = [];
		if (!q) { net.top = l; continue; }
		let W: Near[] = [[dist(net.entry), net.entry]];
		for (let c = net.top; c > l; c--) W = searchLayer(net, dist, [W[0]], 1, c);
		for (let c = Math.min(net.top, l); c >= 0; c--) {
			W = searchLayer(net, dist, W, ef, c);
			const most = c ? M : 2 * M, near = choose(pts, W, M);
			net.links[c][q] = near.map((e) => e[1]);
			for (const [, e] of near) {
				const list = net.links[c][e];
				list.push(q);
				if (list.length > most) { const u = row(pts, e); net.links[c][e] = choose(pts, list.map((i): Near => [gap(pts, i, u), i]).sort((a, b) => a[0] - b[0]), most).map((w) => w[1]); }
			}
		}
		if (l > net.top) { net.top = l; net.entry = q; }
	}
	return net;
}
export interface Found {
	hops: Hop[];
	/** 찾은 점들. 가까운 차례 */
	near: number[];
	/** 거리를 재 본 점. 처음 잰 차례. 맨 앞은 출발점 */
	seen: number[];
}
/** 알고리즘 5. 위층에서는 후보 하나로 건너뛰고, 맨 아래층에서만 후보 ef 개를 들고 찾는다. 한 번 잰 거리는 적어 두고 다시 재지 않는다.
    flat 이면 위층을 쓰지 않고 맨 아래층에서만 찾는다 */
export function find(net: Net, q: ArrayLike<number>, ef: number, flat = false): Found {
	const memo = new Map<number, number>(), dist = (i: number) => { let d = memo.get(i); if (d === undefined) memo.set(i, (d = gap(net.pts, i, q))); return d; };
	const hops: Hop[] = [];
	let W: Near[] = [[dist(net.entry), net.entry]];
	for (let c = flat ? 0 : net.top; c > 0; c--) W = searchLayer(net, dist, [W[0]], 1, c, hops);
	W = searchLayer(net, dist, [W[0]], ef, 0, hops);
	return { hops, near: W.map((w) => w[1]), seen: [...memo.keys()] };
}
/** 층마다, 들어온 점에서 지금까지 가장 가까운 점까지 이어지는 길. hops 의 앞부분만 주면 거기까지의 길이 나온다 */
export function trail(hops: readonly Hop[]): { layer: number; path: number[] }[] {
	const out: { layer: number; path: number[] }[] = [];
	for (let a = 0; a < hops.length; ) {
		const layer = hops[a].layer, from = new Map<number, number>();
		let b = a;
		for (; b < hops.length && hops[b].layer === layer; b++) for (const e of hops[b].look) if (!from.has(e)) from.set(e, hops[b].at);
		const start = hops[a].at, path = [hops[b - 1].best];
		while (path[0] !== start) { const p = from.get(path[0]); if (p === undefined) break; path.unshift(p); }
		out.push({ layer, path }); a = b;
	}
	return out;
}
/** 모든 점의 거리를 재어 가장 가까운 점을 찾는다 (완전 탐색) */
export function scan(p: Points, q: ArrayLike<number>): { i: number; d: number } {
	let i = 0, d = Infinity;
	for (let k = 0; k < p.n; k++) { const g = gap(p, k, q); if (g < d) { d = g; i = k; } }
	return { i, d };
}
export interface Score { ef: number; /** 물음마다 찾았으면 '.', 놓쳤으면 'x' */ miss: string; /** 가장 가까운 점을 찾은 비율 */ hit: number; /** 물음 하나에 거리를 잰 점의 평균 */ cost: number }
/** 물음 여러 개로 잰 맞힌 비율과 재 본 수. 거리가 같은 점이 둘이면 어느 쪽이든 맞은 것으로 친다 */
export function measure(net: Net, asks: readonly ArrayLike<number>[], efs: readonly number[], flat = false): Score[] {
	const best = asks.map((q) => scan(net.pts, q).d);
	return efs.map((ef) => {
		let miss = '', cost = 0;
		asks.forEach((q, k) => { const f = find(net, q, ef, flat); cost += f.seen.length; miss += gap(net.pts, f.near[0], q) <= best[k] ? '.' : 'x'; });
		return { ef, miss, hit: 1 - miss.split('x').length / asks.length + 1 / asks.length, cost: cost / asks.length };
	});
}
