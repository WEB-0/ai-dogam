/* 언덕 오르기. 250 m 간격의 자리를 디디며, 둘레 여덟 방향 가운데 가장 높은 쪽으로만 한 걸음씩 간다. */
import { AROUND, HEIGHT, PEAK_SPOTS } from '../../worlds/mountain/mountain.ts';

/** 다음에 디딜 자리. 둘레에 지금보다 높은 곳이 없으면 지금 자리를 그대로 돌려준다 */
export function climb(at: number): number {
	let best = at;
	for (const j of AROUND[at]) if (HEIGHT[j] > HEIGHT[best]) best = j;
	return best;
}
/** 출발한 자리부터 멈출 때까지 디딘 자리 */
export function ascent(start: number): number[] {
	const path = [start];
	for (;;) { const at = path[path.length - 1], next = climb(at); if (next === at) return path; path.push(next); }
}
/** 자리마다, 거기서 출발하면 닿는 봉우리의 번호 (PEAKS 의 차례) */
export const REACH = Int8Array.from(HEIGHT, (_, i) => PEAK_SPOTS.indexOf(ascent(i).pop()!));
/** 아무 데서나 한 번 출발했을 때 가장 높은 봉우리에 닿을 확률 */
export const LUCK = REACH.reduce((n, k) => n + (k === 0 ? 1 : 0), 0) / REACH.length;
/** n 번 출발해 한 번이라도 가장 높은 봉우리에 닿을 확률 */
export const atLeastOnce = (n: number, p = LUCK) => 1 - (1 - p) ** n;
