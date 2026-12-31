/* 그림을 조각으로 나눈다: 맞붙은 두 덩어리 가운데 합쳐도 색과 자리가 가장 덜 흐트러지는 것부터 합친다(워드 방법의 계층적 군집화).
   화면에서는 이 셈을 하지 않고 tools/train/lime_data.mts 가 미리 나누어 적은 cuts.json 을 편다. 시험이 둘을 견준다. */
import type { Cut, Packed } from './algo.ts';

/** 자리의 무게. 크면 조각이 둥글어지고, 작으면 색의 경계를 더 잘 따른다 */
const PLACE = 0.32;

/** 맞붙은 두 덩어리 가운데 합쳐도 색과 자리가 가장 덜 흐트러지는 것부터 합친다(워드 방법). 돌려주는 함수에 조각 수를 넣는다 */
export function slicer(img: ArrayLike<number>, side = 96): Slicer {
	const N = side * side, F = 5, sum = new Float64Array(2 * N * F), cnt = new Int32Array(2 * N), alive = new Uint8Array(2 * N), near: (Set<number> | null)[] = Array(2 * N).fill(null);
	for (let i = 0; i < N; i++) {
		for (let c = 0; c < 3; c++) sum[i * F + c] = img[i * 3 + c];
		sum[i * F + 3] = (PLACE * (i % side)) / side; sum[i * F + 4] = (PLACE * Math.floor(i / side)) / side;
		cnt[i] = 1; alive[i] = 1; near[i] = new Set();
		if (i % side) { near[i]!.add(i - 1); near[i - 1]!.add(i); }
		if (i >= side) { near[i]!.add(i - side); near[i - side]!.add(i); }
	}
	/* 합칠 때 늘어나는 흐트러짐: 두 평균 사이 거리의 제곱 × nₐnᵦ/(nₐ+nᵦ) */
	const cost = (a: number, b: number) => { let d = 0; for (let f = 0; f < F; f++) { const v = sum[a * F + f] / cnt[a] - sum[b * F + f] / cnt[b]; d += v * v; } return (d * cnt[a] * cnt[b]) / (cnt[a] + cnt[b]); };
	const heap: [number, number, number][] = [], less = (p: number, q: number) => heap[p][0] < heap[q][0] || (heap[p][0] === heap[q][0] && (heap[p][1] < heap[q][1] || (heap[p][1] === heap[q][1] && heap[p][2] < heap[q][2])));
	const swap = (p: number, q: number) => { const t = heap[p]; heap[p] = heap[q]; heap[q] = t; };
	const push = (a: number, b: number) => { heap.push([cost(a, b), a, b]); let i = heap.length - 1; while (i && less(i, (i - 1) >> 1)) { swap(i, (i - 1) >> 1); i = (i - 1) >> 1; } };
	const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && less(l, m)) m = l; if (r < heap.length && less(r, m)) m = r; if (m === i) break; swap(i, m); i = m; } } return top; };
	for (let i = 0; i < N; i++) for (const j of near[i]!) if (j < i) push(j, i);
	const joins: [number, number][] = [];
	let next = N;
	while (joins.length < N - 1) {
		const [, a, b] = pop();
		if (!alive[a] || !alive[b]) continue;
		const c = next++;
		alive[a] = alive[b] = 0; alive[c] = 1; cnt[c] = cnt[a] + cnt[b]; joins.push([a, b]);
		for (let f = 0; f < F; f++) sum[c * F + f] = sum[a * F + f] + sum[b * F + f];
		const s = new Set<number>();
		for (const o of [a, b]) { for (const j of near[o]!) if (alive[j] && j !== c) { s.add(j); near[j]!.delete(a); near[j]!.delete(b); near[j]!.add(c); } near[o] = null; }
		near[c] = s;
		for (const j of s) push(j, c);
	}
	return { n: N, joins, cnt };
}
/** 합친 차례. 화소는 0…n−1, k번째로 합쳐 생긴 덩어리는 n+k */
export interface Slicer { n: number; joins: [number, number][]; cnt: Int32Array }

/** 마지막 n−1번의 합치기를 되돌려 n 조각으로. 넓은 조각부터 번호를 매긴다 */
function tops(s: Slicer, n: number): { root: Int32Array; top: number[] } {
	const { n: N, joins, cnt } = s, root = new Int32Array(2 * N).fill(-1), top: number[] = [];
	for (let v = 2 * N - 2; v >= 0; v--) {
		const kids = v >= N ? joins[v - N] : [];
		if (v >= 2 * N - n) continue;
		if (root[v] < 0) { root[v] = v; top.push(v); }
		for (const k of kids) root[k] = root[v];
	}
	return { root, top: top.sort((a, b) => cnt[b] - cnt[a] || a - b) };
}
export function slice(s: Slicer, n: number): Cut {
	const { root, top } = tops(s, n), no = new Map(top.map((v, i) => [v, i]));
	return { n, id: Uint8Array.from({ length: s.n }, (_, i) => no.get(root[i])!), size: top.map((v) => s.cnt[v]) };
}
/** n 조각의 지도와 그 뒤로 합쳐 가는 차례만 적는다. algo.ts 의 open 이 편다 */
export function pack(s: Slicer, n: number): Packed {
	const { id } = slice(s, n), { top } = tops(s, n), name = new Map(top.map((v, i) => [v, i])), joins: [number, number][] = [], runs: string[] = [];
	for (let k = s.n - n; k < s.n - 1; k++) { const [a, b] = s.joins[k].map((v) => name.get(v)!); joins.push([a, b]); name.set(s.n + k, a); }
	for (let i = 0; i < id.length;) { let j = i; while (j < id.length && id[j] === id[i]) j++; runs.push(String.fromCharCode(48 + id[i]) + (j - i > 1 ? (j - i).toString(36) : '')); i = j; }
	return { top: n, runs: runs.join(' '), joins };
}
