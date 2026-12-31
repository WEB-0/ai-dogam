/* 방의 지도와 규칙을 다 알 때 하는 셈. 걸어 다니지 않고 앉아서 계산만 한다. */
import { solve } from '../../kit/math.ts';
import { MOVES, open, outcomes, type Outcome, type Room } from './room.ts';

/* 같은 방이면 일어날 수 있는 일의 목록을 한 번만 만든다 */
const seen = new WeakMap<Room, (readonly Outcome[])[][]>();
function table(room: Room) {
	let t = seen.get(room);
	if (!t) { t = room.cell.map((_, i) => (open(room, i) ? MOVES.map((a) => outcomes(room, i, a)) : [])); seen.set(room, t); }
	return t;
}
/** 칸 i 에서 a 쪽으로 가는 것의 값: 받을 점수 + γ × 다음 칸의 값 (미끄러지면 확률로 평균) */
export function worth(room: Room, V: ArrayLike<number>, i: number, a: number, gamma: number): number {
	let s = 0;
	for (const o of table(room)[i][a]) s += o.p * (o.pay + (o.end ? 0 : gamma * V[o.to]));
	return s;
}
/** 네 방향(위, 오른쪽, 아래, 왼쪽)의 값 */
export const four = (room: Room, V: ArrayLike<number>, i: number, gamma: number) => MOVES.map((a) => worth(room, V, i, a, gamma));

/** 가치 반복 한 번: 모든 칸을 이웃의 지금 값으로 한꺼번에 다시 매긴다 */
export function sweep(room: Room, V: ArrayLike<number>, gamma: number): number[] {
	return room.cell.map((_, i) => { if (!open(room, i)) return 0; let m = -Infinity; for (const a of MOVES) { const w = worth(room, V, i, a, gamma); if (w > m) m = w; } return m; });
}
/** 두 표에서 가장 많이 다른 칸의 차이 */
export const gap = (V: ArrayLike<number>, W: ArrayLike<number>) => { let m = 0; for (let i = 0; i < V.length; i++) m = Math.max(m, Math.abs(V[i] - W[i])); return m; };
/** 더 바뀌지 않을 때까지 되풀이한 값 */
export function best(room: Room, gamma: number, tol = 1e-7, most = 3000): number[] {
	let V: number[] = room.cell.map(() => 0);
	for (let k = 0; k < most; k++) { const W = sweep(room, V, gamma), d = gap(V, W); V = W; if (d < tol) break; }
	return V;
}

/** 값이 같은 방향이 여럿일 때 먼저 고를 차례 */
const FIRST = [1, 0, 2, 3];
/** 칸마다 값이 가장 큰 방향. 지금 화살표(old)가 이미 가장 좋으면 그대로 둔다 */
export function improve(room: Room, V: ArrayLike<number>, gamma: number, old?: ArrayLike<number>): number[] {
	return room.cell.map((_, i) => {
		if (!open(room, i)) return -1;
		const q = four(room, V, i, gamma), top = Math.max(...q), ok = (a: number) => q[a] > top - 1e-9;
		return old && old[i] >= 0 && ok(old[i]) ? old[i] : FIRST.find(ok)!;
	});
}
/** 정책 평가: 화살표를 그대로 따를 때 칸마다의 값 */
export const evaluate = (room: Room, arrow: ArrayLike<number>, gamma: number) => evaluateMix(room, (i) => MOVES.map((a) => (a === arrow[i] ? 1 : 0)), gamma);
/** 방향을 확률로 고를 때 칸마다의 값. chance(i) 는 네 방향의 확률. 연립방정식 V = r + γPV 를 푼다 */
export function evaluateMix(room: Room, chance: (i: number) => readonly number[], gamma: number): number[] {
	const id = room.cell.map((_, i) => i).filter((i) => open(room, i)), at = new Map(id.map((i, k) => [i, k]));
	const A = id.map((_, k) => id.map((_, j) => (j === k ? 1 : 0))), b = id.map(() => 0), T = table(room);
	id.forEach((i, k) => chance(i).forEach((p, a) => { if (p) for (const o of T[i][a]) { b[k] += p * o.p * o.pay; if (!o.end) A[k][at.get(o.to)!] -= p * o.p * gamma; } }));
	const x = solve(A, b), V: number[] = room.cell.map(() => 0);
	id.forEach((i, k) => (V[i] = x[k]));
	return V;
}
