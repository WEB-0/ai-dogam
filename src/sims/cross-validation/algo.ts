/* K겹 교차 검증. 화면 없이 쓰는 순수 함수.
   날들을 섞은 차례(order)대로 늘어놓고 K조각으로 자른 다음, 한 조각씩 빼고 배워 뺀 조각으로 시험한다. */
import { BIKE_OPEN, every, type Ride } from '../../worlds/bike/days.ts';
import { errors, fitCurves, type Curves } from '../../worlds/bike/fit.ts';

/** 가진 기록 30일(열이틀에 하루씩)과, 마지막에 답을 맞춰 볼 때만 쓰는 나머지 322일 */
export const MINE = every(12).slice(0, 30);
export const HIDDEN = BIKE_OPEN.filter((d) => !MINE.includes(d));
/** 겨울(12월–2월) 90일에서 사흘에 하루씩 뽑은 30일. 가진 날이 한쪽으로 치우친 경우 */
export const WINTER = BIKE_OPEN.filter((d) => /-(12|01|02)-/.test(d.date)).filter((_, k) => k % 3 === 0);
export const REST_OF_YEAR = BIKE_OPEN.filter((d) => !WINTER.includes(d));
/** 표에 올리는 차수와, 계산하는 가장 높은 차수 */
export const DEGREES = [1, 2, 3, 5, 8] as const;
export const TOP = 8;

/** 0…n−1 자리를 K조각으로 자른다. 나누어떨어지지 않으면 앞 조각이 하나씩 더 갖는다 */
export function cut(n: number, K: number): number[][] {
	const out: number[][] = [];
	for (let k = 0, at = 0; k < K; k++) { const size = Math.floor(n / K) + (k < n % K ? 1 : 0); out.push(Array.from({ length: size }, (_, i) => at + i)); at += size; }
	return out;
}
export interface Exam { learn: Ride[]; test: Ride[]; fit: Curves; /** 차수마다 뺀 조각에서 틀린 정도(회). score[d] */ score: number[] }
/** 조각 k 를 빼고 배운 다음 조각 k 로 시험한다 */
export function exam(days: readonly Ride[], order: readonly number[], K: number, k: number): Exam {
	const out = new Set(cut(days.length, K)[k]);
	const learn: Ride[] = [], test: Ride[] = [];
	order.forEach((d, at) => (out.has(at) ? test : learn).push(days[d]));
	const fit = fitCurves(learn, TOP);
	return { learn, test, fit, score: errors(fit, test) };
}
/** 돌아가며 모두 시험한다 */
export const exams = (days: readonly Ride[], order: readonly number[], K: number) => Array.from({ length: K }, (_, k) => exam(days, order, K, k));
/** 여러 시험의 차수별 평균 */
export const average = (rows: readonly (readonly number[])[]) => rows[0].map((_, d) => rows.reduce((s, r) => s + r[d], 0) / rows.length);
/** 표에 올린 차수 가운데 가장 덜 틀린 것 */
export const bestOf = (score: readonly number[]) => DEGREES.reduce((b, d) => (score[d] < score[b] ? d : b), DEGREES[0] as number);
