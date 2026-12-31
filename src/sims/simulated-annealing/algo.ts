/* 담금질 기법. 둘레에서 아무 데나 한 곳을 골라 높으면 그리로 가고, 낮으면 온도에 따라 가끔만 간다. */
import { rng } from '../../kit/rng.ts';
import { AROUND, HEIGHT, PEAK_SPOTS } from '../../worlds/mountain/mountain.ts';

/** 처음 온도와 다 식었다고 보는 온도 (m) */
export const HOT = 300, COLD = 3;
/** 한 걸음마다 식는 비율. 0 은 식히지 않는 것이고, 오른쪽일수록 빨리 식는다 */
export const SPEEDS = [0, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1] as const;
/** 식히지 않을 때 돌아다니는 걸음 수 */
export const LONG = 1500;
/** 다 식을 때까지의 걸음 수 */
export const cooling = (c: number) => (c ? Math.ceil(Math.log(COLD / HOT) / Math.log(1 - c)) : LONG);

export interface Try { from: number; to: number; /** 내려가는 높이. 오르막이면 음수 */ drop: number; T: number; /** 받아들일 확률 */ p: number; ok: boolean }
interface Dice { next(): number; int(n: number): number }

/** drop 만큼 내려가는 걸음을 온도 T 에서 받아들일 확률 */
export const chance = (drop: number, T: number) => (drop <= 0 ? 1 : Math.exp(-drop / T));
/** 둘레에서 한 곳을 골라 갈지 말지 정한다. 높이를 한 번 잰다 */
export function look(from: number, T: number, r: Dice): Try {
	const near = AROUND[from], to = near[r.int(near.length)], drop = HEIGHT[from] - HEIGHT[to], p = chance(drop, T);
	return { from, to, drop, T, p, ok: p === 1 || r.next() < p };
}
/** 다 식었고 둘레에 더 높은 곳이 없으면 끝 */
export const over = (at: number, T: number) => T < COLD && AROUND[at].every((j) => HEIGHT[j] <= HEIGHT[at]);
/** 처음부터 끝까지. 끝난 자리와 걸음 수 */
export function anneal(start: number, c: number, r: Dice): { end: number; steps: number } {
	let at = start, T = HOT, steps = 0;
	while (c ? !over(at, T) : steps < LONG) { const t = look(at, T, r); if (t.ok) at = t.to; T *= 1 - c; steps++; }
	return { end: at, steps };
}
/** 속도마다 100번씩 세는 실험의 i 번째. 끝난 봉우리의 번호, 봉우리가 아니면 −1. 씨앗을 정해 두어 같은 곳에서 출발하면 늘 같은 횟수가 나오고, 처음 출발점에서는 그 횟수가 정확한 확률과 1–2번 안에서 맞는다 */
export const trial = (start: number, speed: number, i: number) => PEAK_SPOTS.indexOf(anneal(start, SPEEDS[speed], rng(1813 + (speed * 100 + i) * 7919)).end);
