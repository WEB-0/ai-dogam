/* 평균 이동. 원 안에 있는 사람들의 평균 자리로 원을 옮기는 일을 되풀이한다. */
export type Pt = readonly [number, number];
const d2 = (a: Pt, b: Pt) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;

/** 한 사람을 얼마나 크게 칠지. u 는 (거리 ÷ 보는 범위)²이고 0에서 1까지 */
export type Weight = (u: number) => number;
/** 원 한가운데에 가까울수록 크게 친다. 원 둘레에서는 0 */
export const closer: Weight = (u) => 1 - u;

/** 원 안에 있는 사람들의 평균 자리와 사람 수. 아무도 없으면 제자리 */
export function average(pts: readonly Pt[], at: Pt, r: number, weight: Weight = closer): { at: Pt; n: number } {
	let x = 0, y = 0, w = 0, n = 0;
	for (const p of pts) { const u = d2(p, at) / (r * r); if (u <= 1) { const v = weight(u); x += p[0] * v; y += p[1] * v; w += v; n++; } }
	return { at: w > 0 ? [x / w, y / w] : at, n };
}
/** 한 자리에서 출발해 더 움직이지 않을 때까지 지나는 자리들. 첫 자리가 출발점, 마지막 자리가 멈춘 곳 */
export function walk(pts: readonly Pt[], start: Pt, r: number, weight: Weight = closer, still = 1e-6): Pt[] {
	const path: Pt[] = [start];
	while (path.length <= 2000) {
		const a = path[path.length - 1], b = average(pts, a, r, weight).at;
		path.push(b);
		if (d2(a, b) <= (still * r) ** 2) break;
	}
	return path;
}
export interface Settled {
	/** 사람마다 지나온 길 */
	paths: Pt[][];
	/** 멈춘 곳. 원 안의 사람이 많은 차례로. who 는 여기에 닿은 사람 수 */
	peaks: { at: Pt; near: number; who: number }[];
	/** 사람마다 닿은 곳의 번호 */
	to: number[];
}
/** 모든 사람이 저마다 출발한다. 멈춘 자리 사이가 same 보다 가까우면 같은 곳으로 친다 */
export function settle(pts: readonly Pt[], r: number, weight: Weight = closer, same = 0.05 * r, still?: number): Settled {
	const paths = pts.map((p) => walk(pts, p, r, weight, still)), stop = paths.map((p) => p[p.length - 1]);
	const near = paths.map((p) => average(pts, p[p.length - 2], r, weight).n);
	const order = stop.map((_, i) => i).sort((a, b) => near[b] - near[a] || stop[b][0] - stop[a][0] || stop[b][1] - stop[a][1]);
	const peaks: Settled['peaks'] = [];
	for (const i of order) if (peaks.every((q) => d2(q.at, stop[i]) > same * same)) peaks.push({ at: stop[i], near: near[i], who: 0 });
	const to = stop.map((s) => { let k = 0; for (let j = 1; j < peaks.length; j++) if (d2(peaks[j].at, s) < d2(peaks[k].at, s)) k = j; peaks[k].who++; return k; });
	return { paths, peaks, to };
}
/** 붐비는 정도. 가까운 사람은 1에 가깝게, r 보다 먼 사람은 0으로 센다. 평균 자리로 옮길 때 이 값은 줄지 않는다 */
export function crowd(pts: readonly Pt[], x: number, y: number, r: number): number {
	let s = 0;
	for (const p of pts) { const v = 1 - ((p[0] - x) ** 2 + (p[1] - y) ** 2) / (r * r); if (v > 0) s += v * v; }
	return s;
}
