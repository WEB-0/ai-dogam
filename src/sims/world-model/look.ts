/* 그림에 필요한 것만 뽑아 낸, 지금 이 순간의 모습 */
import { ends, MOVES, next, WALL, type Room } from '../../worlds/room/room.ts';
import { stale, type Dyna, type Fix } from './algo.ts';

export interface Look {
	robot: number; /** 이번 판에 지나온 길의 끝부분 */ trail: number[];
	/** 방금 벽에 부딪혔으면 그 옆면(칸·4 + 방향), 아니면 −1 */ hit: number;
	walked: number; bumped: number; dreamt: number; steps: number[]; /** 그 판까지 벽에 부딪친 횟수 */ bumps: number[]; k: number;
	/** 겪어 본 칸 */ known: boolean[]; count: number;
	/** 머릿속 지도에 있는 목표 칸. 아직 모르면 −1 */ goal: number;
	top: number[]; best: number[]; /** 출발점에서 화살표를 따라 목표까지 이어진 길. 없으면 빈 배열 */ path: number[];
	/** 부딪쳐 본 벽 */ wall: number[]; /** 벽이 있다고 잘못 알고 있는 옆면 */ wrong: number[]; /** 바닥이라고 잘못 알고 있는 칸 */ gone: number[];
	dream: number[]; to: Int16Array; last: Fix | null; real: Fix | null;
}
export function look(d: Dyna): Look {
	const N = d.room.cell.length, known: boolean[] = new Array(N).fill(false), wall: number[] = [], bad = new Set(stale(d)), wrong: number[] = [];
	let goal = -1;
	for (const i of d.been) known[i] = true;
	for (let k = 0; k < 4 * N; k++) {
		if (d.to[k] < 0) continue;
		if (d.over[k]) { goal = d.to[k]; known[goal] = true; }
		if (d.to[k] !== k >> 2) continue;
		if (bad.has(k)) wrong.push(k); else if (d.room.cell[k >> 2] !== WALL) wall.push(k);
	}
	known[d.i] = true;
	const top = known.map((s, i) => (s && i !== goal ? d.top(i) : 0)), best = known.map((s, i) => (s && i !== goal ? d.best(i) : -1));
	/* 머릿속 지도 위에서 화살표를 따라간다. 실제 방이 아니라 적힌 것만 본다 */
	const path = [d.room.start], seen = new Set(path);
	for (let i = d.room.start; i !== goal; ) { const a = best[i], j = a < 0 ? -1 : d.to[4 * i + a]; if (j < 0 || seen.has(j)) { path.length = 0; break; } path.push(j); seen.add(j); i = j; }
	const back = d.trail.length - 2, was = d.trail[back], hit = d.real && back >= 0 && was === d.i && d.real.to === d.real.i ? 4 * d.real.i + d.real.a : -1;
	return {
		robot: d.i, trail: d.trail.slice(-26), hit, walked: d.walked, bumped: d.bumped, dreamt: d.dreamt, steps: d.steps.slice(), bumps: d.bumps.slice(), k: d.trail.length - 1,
		known, count: known.filter(Boolean).length, goal, top, best, path, wall, wrong,
		gone: known.map((s, i) => (s && d.room.cell[i] === WALL ? i : -1)).filter((i) => i >= 0),
		dream: d.real && d.trail.length === 1 && !d.steps.length ? [] : [...d.dream], to: d.to, last: d.last, real: d.real
	};
}
/** 이 방의 출발점에서 목표까지 가장 짧은 걸음 수. 갈 수 없으면 0 */
export function shortest(room: Room): number {
	const far = new Map([[room.start, 0]]), todo = [room.start];
	for (const i of todo) {
		if (ends(room, i)) return far.get(i)!;
		for (const a of MOVES) { const j = next(room, i, a); if (!far.has(j)) { far.set(j, far.get(i)! + 1); todo.push(j); } }
	}
	return 0;
}
