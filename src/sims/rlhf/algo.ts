/*
  RLHF 편의 그래프와 견줄 짝. 문제와 답, 두 모델의 셈은 worlds/align 에 있다.
*/
import { argmax, dot } from '#kit/math.ts';
import { COMMON, PAIRS } from '../../worlds/align/answers.ts';
import { chase, correct, grade, learn, type Pick } from '../../worlds/align/model.ts';

/** 세기 슬라이더의 오른쪽 끝 */
export const MOST = 4;
export interface Sweep {
	/** [세기, 평균 점수] */
	score: (readonly [number, number])[];
	/** [세기, 맞는 답이 나올 확률] */
	good: (readonly [number, number])[];
	/** 맞는 답이 가장 많이 나오는 세기의 번호. score 와 good 에서 함께 찾는다 */
	best: number;
}
/** 세기를 0부터 끝까지 슬라이더와 같은 눈금(0.1)으로 바꾸어 가며 잰다 */
export function sweep(r: readonly number[]): Sweep {
	const at = Array.from({ length: MOST * 10 + 1 }, (_, i) => i / 10), all = at.map((s) => chase(r, s)), good = all.map(correct);
	return { score: all.map((p, i) => [at[i], dot(p, r)] as const), good: good.map((v, i) => [at[i], v] as const), best: argmax(good) };
}
/** 답 i 와 나란히 놓을 답: 처음부터 자주 나오던 답 가운데 지금 모델이 가장 자주 하는 것 */
export const versus = (i: number, p: readonly number[]): readonly [number, number] => [i, argmax(p.map((v, j) => (j < COMMON && j !== i ? v : -1)))];
/** 견줄 두 답. 열다섯 쌍을 차례로 보이고, 다 보면 지금 모델이 가장 자주 하는 답을 보인다. 표에서 누른 답(called)이 있으면 그것이 먼저다 */
export const next = (turn: number, called: number | null, p: readonly number[]): readonly [number, number] => (called !== null ? versus(called, p) : turn < PAIRS.length ? PAIRS[turn] : versus(argmax(p), p));
/** 답 i 를 사람에게 보여 준 적이 있는가 */
export const shown = (picks: readonly Pick[], i: number): boolean => picks.some((q) => q.win === i || q.lose === i);
/** 고른 횟수마다 맞는 답이 나올 확률 [고른 횟수, %] */
export const grown = (picks: readonly Pick[], strength: number): (readonly [number, number])[] => Array.from({ length: picks.length + 1 }, (_, n) => [n, 100 * correct(chase(grade(learn(picks.slice(0, n))), strength))] as const);
