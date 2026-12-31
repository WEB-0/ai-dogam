/* 안개 낀 산. 언덕 다섯 개를 더해 만든 땅으로, 봉우리가 넷이다.
   언덕 오르기, 담금질 기법, 입자 군집, 유전 알고리즘, 베이지안 최적화가 같은 산을 오른다. */

/** 가로 0–8 km, 세로 0–4 km */
export const WIDTH = 8, DEPTH = 4;
export interface Spot { x: number; y: number }
export interface Peak extends Spot { z: number }

/* [높이 m, 한가운데 가로, 세로, 가로로 퍼진 정도, 세로로 퍼진 정도] */
const HILLS = [
	[481.2517, 6.32, 2.831, 0.62, 0.58],
	[353.9746, 2.1106, 3.0721, 0.65, 0.5],
	[275.7473, 3.3925, 0.8345, 0.6, 0.48],
	[283.0123, 6.3155, 0.6135, 0.55, 0.42],
	[560, 5, 2.2, 2.6, 1.5]
] as const;
/** 가로 x km, 세로 y km 인 곳의 높이 (m) */
export function height(x: number, y: number): number {
	let z = 40;
	for (const [a, cx, cy, sx, sy] of HILLS) { const u = (x - cx) / sx, v = (y - cy) / sy; z += a * Math.exp(-(u * u + v * v) / 2); }
	return z;
}
/** 봉우리. 높은 차례 */
export const PEAKS: readonly Peak[] = [{ x: 6.25, y: 2.75, z: 980 }, { x: 2.25, y: 3, z: 660 }, { x: 3.5, y: 1, z: 640 }, { x: 6.25, y: 0.75, z: 620 }];
export const TOP = PEAKS[0];
/** 네 방법이 함께 쓰는 처음 출발점. 가까운 봉우리는 660 m 다 */
export const START: Spot = { x: 1.5, y: 1.25 };

/* 한 걸음씩 걷는 방법(언덕 오르기, 담금질)은 250 m 간격의 자리만 디딘다 */
export const PACE = 0.25, COLS = WIDTH / PACE + 1, ROWS = DEPTH / PACE + 1;
export const spotAt = (i: number): Spot => ({ x: (i % COLS) * PACE, y: Math.floor(i / COLS) * PACE });
export const spotOf = (p: Spot): number => Math.round(p.y / PACE) * COLS + Math.round(p.x / PACE);
/** 자리마다의 높이 */
export const HEIGHT = Float64Array.from({ length: COLS * ROWS }, (_, i) => { const p = spotAt(i); return height(p.x, p.y); });
/** 자리마다 둘레 여덟 방향에 있는 자리. 가장자리에서는 여덟보다 적다 */
export const AROUND: readonly (readonly number[])[] = Array.from({ length: COLS * ROWS }, (_, i) => {
	const c = i % COLS, r = Math.floor(i / COLS), out: number[] = [];
	for (let dr = 1; dr >= -1; dr--) for (let dc = -1; dc <= 1; dc++) if ((dr || dc) && c + dc >= 0 && c + dc < COLS && r + dr >= 0 && r + dr < ROWS) out.push((r + dr) * COLS + c + dc);
	return out;
});
/** 봉우리 번호(PEAKS 의 차례) → 자리 번호 */
export const PEAK_SPOTS = PEAKS.map(spotOf);

/** 가장 가까운 봉우리의 번호. 멀리(기본 0.5 km 밖) 있으면 −1 */
export function peakNear(p: Spot, far = 0.5): number {
	let k = -1, d = far;
	PEAKS.forEach((q, i) => { const e = Math.hypot(p.x - q.x, p.y - q.y); if (e <= d) { d = e; k = i; } });
	return k;
}
/** 이 높이를 넘으면 가장 높은 봉우리를 찾은 것으로 친다. 다른 봉우리에는 이만한 곳이 없다 */
export const FOUND = 950;
