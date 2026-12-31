/* 지도와 규칙을 다 아는 방에서 칸마다의 값을 세는 두 방법. 되풀이할 때마다의 모습을 모두 적어 둔다. */
import { best, evaluate, gap, improve, sweep } from '../../worlds/room/plan.ts';
import { FLOOR, GOAL, MOVES, next, open, parse, PIT, SNACK, type Kind, type Room } from '../../worlds/room/room.ts';

export const HOME = parse([
	'..........',
	'.........G',
	'#g....xxx#',
	'..#...#...',
	'..S.......',
	'#...##....'
]);
export const SLIP = 0.2;
/** 칸이 이보다 적게 바뀌면 바뀌지 않은 것으로 본다. 값은 정수로 적으므로 눈에 보이지 않는 차이다 */
export const SAME = 0.05;

export interface Frame { V: number[]; /** 칸마다 화살표 방향. −1 은 아직 모름 */ arrow: number[]; /** 이번에 바뀐 칸 */ hot: boolean[]; phase: 'start' | 'sweep' | 'evaluate' | 'improve' }

/** 값만 보고 그린 화살표. 아직 아무것도 번지지 않은 칸은 어느 쪽이 좋은지 모르므로 비워 둔다 */
const known = (room: Room, V: number[], gamma: number) => improve(room, V, gamma).map((a, i) => (V[i] > 1e-9 ? a : -1));

/** 가치 반복: 모든 칸을 이웃의 값으로 고치기를 바뀌는 칸이 없을 때까지 되풀이한다 */
export function byValue(room: Room, gamma: number): Frame[] {
	let V: number[] = room.cell.map(() => 0);
	const out: Frame[] = [{ V, arrow: V.map(() => -1), hot: V.map(() => false), phase: 'start' }];
	for (let k = 0; k < 400; k++) {
		const W = sweep(room, V, gamma), hot = W.map((v, i) => Math.abs(v - V[i]) >= SAME);
		out.push({ V: W, arrow: known(room, W, gamma), hot, phase: 'sweep' });
		V = W;
		if (!hot.includes(true)) break;
	}
	return out;
}
/** 정책 반복: 화살표를 정해 놓고 값을 매기고, 매긴 값을 보고 화살표를 고친다. 처음에는 모두 오른쪽 */
export function byPolicy(room: Room, gamma: number): Frame[] {
	let arrow: number[] = room.cell.map((_, i) => (open(room, i) ? 1 : -1)), V: number[] = room.cell.map(() => 0);
	const none = V.map(() => false), out: Frame[] = [{ V, arrow, hot: none, phase: 'start' }];
	for (let k = 0; k < 100; k++) {
		V = settle(room, arrow, gamma);
		out.push({ V, arrow, hot: none, phase: 'evaluate' });
		const to = improve(room, V, gamma, arrow), hot = to.map((a, i) => a !== arrow[i]);
		arrow = to;
		out.push({ V, arrow, hot, phase: 'improve' });
		if (!hot.includes(true)) break;
	}
	return out;
}
/** 화살표대로 걸을 때의 값. 할인율이 1이면 같은 자리를 도는 칸 때문에 연립방정식이 하나로 풀리지 않는다. 1보다 아주 조금 작은 수로 풀면 그런 칸은 0이 된다 */
const settle = (room: Room, arrow: number[], gamma: number) => evaluate(room, arrow, Math.min(gamma, 1 - 1e-10)).map((v) => Math.round(v * 1e5) / 1e5);
/** 되풀이할 때마다 정답과 가장 많이 다른 칸의 차이 */
export function errors(room: Room, gamma: number, frames: readonly Frame[]): number[] {
	const V = best(room, gamma);
	return frames.filter((f) => f.phase !== 'improve').map((f) => gap(f.V, V));
}
/** 목표 하나만 남겼을 때 칸마다의 값. 두 목표를 따로 견주어 보려고 쓴다 */
export const only = (room: Room, kind: typeof GOAL | typeof SNACK, gamma: number) => best({ ...room, rules: { ...room.rules, ...(kind === GOAL ? { snack: 0 } : { goal: 0 }) } }, gamma, 1e-4, 600);
/** 웅덩이와 벽을 피해 그 종류의 칸까지 가는 가장 적은 걸음 수. 갈 수 없으면 null */
export function steps(room: Room, from: number, kind: Kind): number | null {
	const far = new Map([[from, 0]]), todo = [from];
	for (let h = 0; h < todo.length; h++) {
		const i = todo[h];
		if (room.cell[i] === kind) return far.get(i)!;
		if (room.cell[i] === FLOOR) for (const a of MOVES) { const j = next(room, i, a); if (!far.has(j) && room.cell[j] !== PIT) { far.set(j, far.get(i)! + 1); todo.push(j); } }
	}
	return null;
}
