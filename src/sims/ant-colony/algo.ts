/* 여러 곳을 한 바퀴 도는 차례 찾기: 개미 군집, 가까운 곳부터 들르기, 정확한 답(동적 계획법).
   개미 군집은 최대-최소 개미 시스템의 방식을 따른다. 한 세대에서 가장 짧게 돈 개미만 냄새를 남기고,
   냄새가 다 날아가도 바닥값은 남긴다. */
import type { Rng } from '../../kit/rng.ts';

export type Pt = readonly [x: number, y: number];
/** 들르는 차례. 마지막 곳에서 처음 곳으로 돌아온다 */
export type Tour = readonly number[];
/** 곳의 수와 거리표. i 와 j 사이 거리는 d[i * n + j], near 는 그 역수 */
export interface Ground { n: number; d: Float64Array; near: Float64Array }

/** 가로 10 km, 세로 5.4 km 인 동네에서 들를 열 곳 */
export const PLACES: readonly Pt[] = [[6.1, 1.2], [2.3, 2.4], [4, 1.1], [7.9, 1.6], [9.6, 2.3], [0.6, 0.8], [4.8, 3], [6.9, 3.1], [2.1, 5], [3.5, 4.9]];

/** 한 세대에 도는 개미 수 */
export const ANTS = 6;
/** 냄새가 이보다 옅어지지는 않는다. 처음에는 모든 길이 이 값이다 */
export const FLOOR = 0.05;
/** 한 바퀴를 다 돈 개미가 지나온 길마다 남기는 냄새는 Q ÷ 길이 */
export const Q = 25;

export function ground(pts: readonly Pt[]): Ground {
	const n = pts.length, d = new Float64Array(n * n);
	for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) d[i * n + j] = Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]);
	return { n, d, near: d.map((v) => 1 / Math.max(1e-6, v)) };
}
export function length({ n, d }: Ground, tour: Tour): number {
	let s = 0;
	for (let i = 0; i < tour.length; i++) s += d[tour[i] * n + tour[(i + 1) % tour.length]];
	return s;
}

/** 늘 가장 가까운 곳부터 들르기 */
export function nearest({ n, d }: Ground, start = 0): number[] {
	const out = [start], left = new Set(Array.from({ length: n }, (_, i) => i));
	left.delete(start);
	while (left.size) {
		const at = out[out.length - 1];
		let k = -1;
		for (const j of left) if (k < 0 || d[at * n + j] < d[at * n + k]) k = j;
		out.push(k); left.delete(k);
	}
	return out;
}

/** 진짜로 가장 짧은 차례. ‘0에서 떠나 S 에 든 곳을 다 들르고 j 에 서 있는 가장 짧은 길이’를 작은 S 부터 채운다 */
export function shortest({ n, d }: Ground): number[] {
	if (n < 4) return Array.from({ length: n }, (_, i) => i);
	const m = n - 1, all = 1 << m, best = new Float64Array(all * m).fill(Infinity), from = new Int8Array(all * m).fill(-1);
	for (let j = 0; j < m; j++) best[(1 << j) * m + j] = d[j + 1];
	for (let S = 1; S < all; S++) for (let j = 0; j < m; j++) {
		const b = best[S * m + j];
		if (b === Infinity) continue;
		for (let k = 0; k < m; k++) {
			if (S & (1 << k)) continue;
			const T = S | (1 << k), v = b + d[(j + 1) * n + k + 1];
			if (v < best[T * m + k]) { best[T * m + k] = v; from[T * m + k] = j; }
		}
	}
	let S = all - 1, j = 0;
	for (let k = 1; k < m; k++) if (best[S * m + k] + d[(k + 1) * n] < best[S * m + j] + d[(j + 1) * n]) j = k;
	const out: number[] = [];
	while (j >= 0) { out.push(j + 1); const p = from[S * m + j]; S &= ~(1 << j); j = p; }
	return [0, ...out.reverse()];
}

/** 처음 냄새. 모든 길이 똑같이 옅다 */
export const fresh = (n: number): Float64Array => new Float64Array(n * n).fill(FLOOR);

/** i 에 선 개미가 다음에 j 로 갈 확률. 냄새 ÷ 거리에 비례하고 이미 들른 곳은 0 */
export function odds({ n, near }: Ground, scent: Float64Array, i: number, seen: readonly number[] = [i]): number[] {
	const w = Array.from({ length: n }, (_, j) => (j === i || seen.includes(j) ? 0 : scent[i * n + j] * near[i * n + j])), sum = w.reduce((a, b) => a + b, 0);
	return w.map((v) => (sum > 0 ? v / sum : 0));
}
const been = new Uint8Array(32), w = new Float64Array(32);
/** 개미 한 마리가 한 바퀴 돌고 온 길이를 돌려준다. 차례는 tour 에 적는다. 도는 동안에는 냄새를 남기지 않는다 */
export function walk({ n, d, near }: Ground, scent: Float64Array, r: Rng, tour: { [k: number]: number }): number {
	let at = r.int(n), L = 0;
	been.fill(0); been[at] = 1; tour[0] = at;
	for (let k = 1; k < n; k++) {
		const row = at * n;
		let sum = 0, to = -1;
		for (let j = 0; j < n; j++) sum += w[j] = been[j] ? 0 : scent[row + j] * near[row + j];
		let u = r.next() * sum;
		for (let j = 0; j < n; j++) if (!been[j]) { to = j; u -= w[j]; if (u < 0) break; }
		L += d[row + to]; at = to; been[at] = 1; tour[k] = at;
	}
	return L + d[at * n + tour[0]];
}
/** 한 세대의 개미가 모두 돈다. 짧게 돈 차례로 늘어놓는다 */
export function send(G: Ground, scent: Float64Array, r: Rng): Tour[] {
	const all = Array.from({ length: ANTS }, () => { const t: number[] = []; return { L: walk(G, scent, r, t), t }; });
	return all.sort((a, b) => a.L - b.L).map((a) => a.t);
}
/** 날아가기. 모든 길의 냄새가 ρ만큼 준다 */
export const fade = (scent: Float64Array, rho: number) => scent.map((v) => Math.max(FLOOR, v * (1 - rho)));
/** 남기기. 이 차례에 든 길마다 Q ÷ 길이 만큼 더한다 */
export function mark(G: Ground, scent: Float64Array, tour: Tour): Float64Array {
	const out = scent.slice(), add = Q / Math.max(1e-6, length(G, tour)), n = G.n;
	for (let i = 0; i < tour.length; i++) { const a = tour[i], b = tour[(i + 1) % tour.length]; out[a * n + b] += add; out[b * n + a] += add; }
	return out;
}
/** 출발점과 도는 방향이 달라도 같은 차례면 같은 글자가 된다 */
export function code(tour: Tour): string {
	const n = tour.length, z = tour.indexOf(0), s = tour[(z + 1) % n] < tour[(z + n - 1) % n] ? 1 : n - 1;
	return Array.from({ length: n }, (_, i) => tour[(z + i * s) % n]).join('-');
}
/** 한 세대에서 가장 많은 개미가 돈 차례와 그 마릿수 */
export function crowd(tours: readonly Tour[]): { tour: Tour; n: number } {
	const c = new Map<string, { tour: Tour; n: number }>();
	for (const t of tours) { const k = code(t), e = c.get(k); if (e) e.n++; else c.set(k, { tour: t, n: 1 }); }
	return [...c.values()].reduce((a, b) => (b.n > a.n ? b : a));
}

/** 처음부터 gens 세대를 화면 없이 돌린다. L: 찾은 가장 짧은 길이, tours: 마지막 세대가 돈 차례 */
export function settle(G: Ground, rho: number, gens: number, r: Rng): { L: number; tours: Tour[] } {
	const n = G.n, scent = fresh(n), cur = new Uint8Array(n), best = new Uint8Array(n);
	let L = Infinity, tours: Tour[] = [];
	for (let g = 0; g < gens; g++) {
		let short = Infinity;
		if (g === gens - 1) { tours = send(G, scent, r); L = Math.min(L, length(G, tours[0])); break; }
		for (let a = 0; a < ANTS; a++) { const l = walk(G, scent, r, cur); if (l < short) { short = l; best.set(cur); } }
		if (short < L) L = short;
		for (let i = 0; i < scent.length; i++) scent[i] = Math.max(FLOOR, scent[i] * (1 - rho));
		for (let i = 0; i < n; i++) { const a = best[i], b = best[(i + 1) % n]; scent[a * n + b] += Q / short; scent[b * n + a] += Q / short; }
	}
	return { L, tours };
}
