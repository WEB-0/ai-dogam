/* 사진을 찍은 자리들. 앞에서부터 n 장을 쓴다: 2장이면 앞과 뒤, 4장이면 네 방향, 8장이면 여덟 방향. 그 뒤로는 사이사이를 낮고 높게 채운다. */
import { apart, wrap, type Pose } from './camera.ts';

const ring = (n: number, from: number, el: (k: number) => number): Pose[] => Array.from({ length: n }, (_, k) => ({ az: wrap(from + (360 / n) * k), el: el(k) }));
export const SPOTS: readonly Pose[] = [
	{ az: 0, el: 25 }, { az: 180, el: 25 }, { az: 90, el: 25 }, { az: 270, el: 25 },
	...ring(4, 45, () => 25),
	...ring(8, 22.5, (k) => (k % 2 ? 45 : 10)),
	...ring(16, 11.25, (k) => [10, 45, 25, 60][k % 4])
];
/** 집 앞쪽에서만 찍은 열여섯 장. 집 뒤의 자동차는 한 장에도 나오지 않는다 */
export const FRONT: readonly Pose[] = Array.from({ length: 16 }, (_, k) => ({ az: wrap(-32 + (64 * k) / 15), el: [10, 25, 32][k % 3] }));

export const COUNTS = [2, 4, 8, 16, 32] as const;
export type Shots = (typeof COUNTS)[number] | 'front';
export const spots = (s: Shots): readonly Pose[] => (s === 'front' ? FRONT : SPOTS.slice(0, s));
/** 시험용: 어느 묶음에도 없는 자리 */
export const UNSEEN: readonly Pose[] = Array.from({ length: 24 }, (_, k) => ({ az: wrap(5.6 + 15 * k), el: [17, 33, 25][k % 3] }));
/** 가장 가까운 사진까지 몇 도 떨어져 있나 */
export const off = (p: Pose, from: readonly Pose[]) => Math.min(...from.map((q) => apart(p, q)));
