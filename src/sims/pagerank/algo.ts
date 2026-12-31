/* 화살표를 아무거나 따라다니는 사람이 저마다의 자리에 머무는 비율. 모두 더하면 1이다. */
import type { Rng } from '../../kit/rng.ts';
import type { Line } from '../../worlds/karate/graph.ts';

/** 처음 보여 주는 여덟 사람. 가온은 화살표를 가장 많이(4개) 받지만 점수는 넷째, 나래는 하나만 받고 둘째다 */
export const NAMES = ['가온', '나래', '다솜', '라온', '마루', '바다', '새봄', '아람'] as const;
/** [누가, 누구를]. 이 조건을 만족하는 연결망을 무작위로 찾아 고른 것 */
export const FEW: readonly Line[] = [[0, 2], [2, 1], [1, 2], [1, 3], [3, 5], [3, 2], [4, 0], [5, 6], [5, 0], [6, 4], [6, 0], [7, 0]];
/** 새봄과 아람이 서로만 가리키게 바꾼 것 */
export const TRAP: readonly Line[] = [...FEW.filter(([a]) => a < 6), [6, 7], [7, 6]];
/** 화살표가 엇갈리지 않게 놓은 자리. Net 의 VIEW 좌표 */
export const SPOTS: readonly (readonly [number, number])[] = ([[199, 358], [537, 147], [457, 329], [380, 77], [250, 255], [148, 79], [211, 170], [360, 212]] as const).map(([x, y]) => [(x / 600) * 2.2 - 1.1, 0.79 - (y / 430) * 1.58] as const);

/**
 * out[i] 는 i 에서 나가는 화살표가 닿는 사람들. jump 는 화살표를 무시하고 아무에게나 뛸 확률.
 * 나가는 화살표가 없으면 언제나 아무에게나 뛴다.
 * 서로만 가리키는 둘처럼 점수가 오락가락하는 곳에서도 멈추도록, 지난 점수와 새 점수의 가운데로 옮긴다.
 * 멈춘 자리는 그대로이고, 아무 데서나 걷기 시작한 사람이 오래도록 머문 비율과 같다.
 */
export function pagerank(out: readonly (readonly number[])[], jump: number): number[] {
	const n = out.length;
	let p = new Array<number>(n).fill(1 / n);
	for (let t = 0; t < 5000; t++) {
		const q = pour(out, jump, p);
		let move = 0;
		for (let i = 0; i < n; i++) { q[i] = (p[i] + q[i]) / 2; move += Math.abs(q[i] - p[i]); }
		p = q;
		if (move < 1e-12) break;
	}
	return p;
}
/** 한 번 나눠 주기: 저마다 가진 점수를 화살표 수대로 똑같이 나눠 준다 */
export function pour(out: readonly (readonly number[])[], jump: number, p: readonly number[]): number[] {
	const n = out.length, q = new Array<number>(n).fill(0);
	let loose = 0;
	out.forEach((to, i) => {
		if (!to.length) { loose += p[i]; return; }
		loose += jump * p[i];
		for (const j of to) q[j] += ((1 - jump) * p[i]) / to.length;
	});
	return q.map((v) => v + loose / n);
}
export interface Hop { to: number; /** 화살표를 따르지 않고 뛰었나 */ leap: boolean }
/** 지금 at 에 있는 사람의 다음 한 걸음 */
export function hop(out: readonly (readonly number[])[], jump: number, at: number, r: Rng): Hop {
	const to = out[at], leap = !to.length || r.next() < jump;
	return leap ? { to: r.int(out.length), leap } : { to: r.pick(to), leap };
}
