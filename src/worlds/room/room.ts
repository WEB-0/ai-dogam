/* 로봇 방의 규칙. 가치 반복, TD 학습, Q-러닝, 월드 모델, 다중 에이전트가 같은 방을 쓴다.
   칸 번호는 왼쪽 위에서부터 r·cols + c, 방향 번호는 위 0, 오른쪽 1, 아래 2, 왼쪽 3. */
import type { Rng } from '../../kit/rng.ts';

export const FLOOR = 0, WALL = 1, GOAL = 2, PIT = 3, SNACK = 4;
export type Kind = 0 | 1 | 2 | 3 | 4;
export const KIND_NAME = ['바닥', '벽', '목표', '웅덩이', '작은 목표'] as const;

export type Move = 0 | 1 | 2 | 3;
export const MOVES: readonly Move[] = [0, 1, 2, 3];
/** 방향마다 [행, 열]이 얼마나 바뀌는지 */
export const DIR = [[-1, 0], [0, 1], [1, 0], [0, -1]] as const;
export const MOVE_NAME = ['위', '오른쪽', '아래', '왼쪽'] as const;

export interface Rules {
	/** 목표, 작은 목표, 웅덩이에 들어갈 때 받는 점수. 셋 다 들어가면 그 판이 끝난다 */
	goal: number; snack: number; pit: number;
	/** 어디로 가든 한 걸음마다 받는 점수 */
	step: number;
	/** 고른 방향이 아니라 그 옆으로 미끄러질 확률. 왼쪽과 오른쪽으로 반씩 나뉜다 */
	slip: number;
}
export interface Room { rows: number; cols: number; cell: readonly Kind[]; start: number; rules: Rules }
export const RULES: Rules = { goal: 100, snack: 30, pit: -100, step: 0, slip: 0 };

/** 글자로 그린 방.  . 바닥  # 벽  G 목표  g 작은 목표  x 웅덩이  S 출발 */
export function parse(map: readonly string[], rules: Partial<Rules> = {}): Room {
	const all = map.join(''), kind: Record<string, Kind> = { '#': WALL, G: GOAL, g: SNACK, x: PIT };
	return { rows: map.length, cols: map[0].length, cell: [...all].map((c) => kind[c] ?? FLOOR), start: Math.max(0, all.indexOf('S')), rules: { ...RULES, ...rules } };
}

/** 들어가면 판이 끝나는 칸인가 */
export const ends = (room: Room, i: number) => room.cell[i] === GOAL || room.cell[i] === SNACK || room.cell[i] === PIT;
/** 로봇이 서서 다음 걸음을 고를 수 있는 칸인가 */
export const open = (room: Room, i: number) => room.cell[i] === FLOOR;
/** 칸 i 로 들어갈 때 받는 점수 */
export function pay(room: Room, i: number): number {
	const { goal, snack, pit, step } = room.rules, k = room.cell[i];
	return step + (k === GOAL ? goal : k === SNACK ? snack : k === PIT ? pit : 0);
}
/** 미끄러지지 않고 a 쪽으로 한 걸음 갔을 때 서게 되는 칸. 벽이나 방 바깥이면 제자리다 */
export function next(room: Room, i: number, a: number): number {
	const r = Math.floor(i / room.cols) + DIR[a][0], c = (i % room.cols) + DIR[a][1];
	if (r < 0 || c < 0 || r >= room.rows || c >= room.cols) return i;
	const j = r * room.cols + c;
	return room.cell[j] === WALL ? i : j;
}

export interface Outcome { to: number; p: number; pay: number; end: boolean }
/** a 쪽으로 가려 할 때 일어날 수 있는 일을 확률과 함께 모두 늘어놓는다. 지도를 아는 방법만 이것을 볼 수 있다 */
export function outcomes(room: Room, i: number, a: number): Outcome[] {
	const { slip } = room.rules, ways: [number, number][] = slip ? [[a, 1 - slip], [(a + 3) % 4, slip / 2], [(a + 1) % 4, slip / 2]] : [[a, 1]];
	return ways.map(([b, p]) => { const to = next(room, i, b); return { to, p, pay: pay(room, to), end: ends(room, to) }; });
}
/** 실제로 한 걸음. 부딪혀 보며 배우는 방법은 이 결과만 안다 */
export function walk(room: Room, i: number, a: number, r?: Rng): Outcome {
	const all = outcomes(room, i, a);
	return all.length > 1 && r ? all[r.weighted(all.map((o) => o.p))] : all[0];
}

/** 화살표(칸마다 방향 하나, 없으면 −1)를 따라갔을 때 지나는 칸. 끝나는 칸에 닿으면 done */
export function follow(room: Room, arrow: ArrayLike<number>, from: number): { path: number[]; done: boolean } {
	const path = [from], seen = new Set([from]);
	let i = from;
	while (!ends(room, i) && arrow[i] >= 0) {
		const j = next(room, i, arrow[i]);
		if (seen.has(j)) return { path, done: false };
		path.push(j); seen.add(j); i = j;
	}
	return { path, done: ends(room, i) };
}
