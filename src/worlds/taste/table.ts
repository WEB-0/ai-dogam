/* 별점표. 협업 필터링과 행렬 분해가 함께 쓴다. 빈칸은 0으로 적는다. */
import { BOOKS, RATINGS, SHOWN } from '../../data/ratings.ts';

export type Row = readonly number[];
export const READERS = RATINGS.length;
export const N_BOOKS = BOOKS.length;

/** 가린 칸을 0으로 바꾼 표. 계산에는 이것만 쓴다 */
export const SEEN: readonly Row[] = RATINGS.map((r, u) => r.map((v, i) => (SHOWN[u][i] ? v : 0)));
/** 가린 칸 154개 [독자, 책, 진짜 별점]. 맞혔는지 볼 때만 쓴다 */
export const HIDDEN: readonly (readonly [u: number, i: number, truth: number])[] = RATINGS.flatMap((r, u) => r.flatMap((v, i) => (SHOWN[u][i] ? [] : [[u, i, v] as const])));

/** 빈칸을 뺀 평균 */
export function average(r: Row): number {
	let s = 0, n = 0;
	for (const v of r) if (v) { s += v; n++; }
	return n ? s / n : NaN;
}
/** 책마다 보이는 별점의 평균 */
export const BOOK_MEAN: readonly number[] = BOOKS.map((_, i) => average(SEEN.map((r) => r[i])));
export const star = (v: number): number => Math.max(1, Math.min(5, v));
/** 가린 칸을 맞힌 오차. 틀린 만큼을 제곱해 평균 내고 다시 제곱근을 씌운다 */
export function miss(guess: (u: number, i: number) => number): number {
	return Math.sqrt(HIDDEN.reduce((s, [u, i, t]) => s + (star(guess(u, i)) - t) ** 2, 0) / HIDDEN.length);
}
