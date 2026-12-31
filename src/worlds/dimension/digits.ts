/*
  손글씨 숫자를 점으로 찍을 때 함께 쓰는 자료와 색. ‘많은 숫자를 몇 개로 줄이기’의 PCA, t-SNE·UMAP, 자기조직화 지도, NMF 가 같은 것을 쓴다.
  한 장은 8×8 칸의 잉크를 적은 숫자 64개(0…1)다.
*/
import { digits8 } from '../digits/data.ts';
import type { Tone } from '../../kit/theme.svelte.ts';
export { SOURCE } from '../digits/data.ts';

/**
 * 숫자마다의 색. 색이 다섯뿐이라 두 숫자가 한 색을 나눠 쓴다. 64칸에서 서로 이웃이 되는 일이 가장 드문 짝끼리 묶고
 * (0·7, 1·8, 2·5, 3·4, 6·9), 자주 섞이는 짝끼리는 비슷한 색을 피했다. 색만으로는 구별되지 않으니 늘 숫자 글자를 함께 쓴다.
 */
export const TONE: readonly Tone[] = ['c5', 'c2', 'c4', 'c1', 'c1', 'c4', 'c3', 'c5', 'c2', 'c3'];

/** 한 변의 칸 수와 한 장의 숫자 수 */
export const SIDE = 8, DIM = 64;
/** 그림 여러 장. X 는 n×64 를 한 줄로 이은 것, y 는 어떤 숫자인지 */
export interface Sheets { n: number; X: Float64Array; y: readonly number[] }

const D = digits8();
/** 앞에서 n장. 열 장마다 0…9 가 한 번씩 있어서 숫자마다 수가 같다 */
export const first = (n: number): Sheets => ({ n, X: Float64Array.from(D.images.subarray(0, n * DIM)), y: D.labels.slice(0, n) });
/** 고른 번호의 그림만 */
export function pick(ids: readonly number[]): Sheets {
	const X = new Float64Array(ids.length * DIM);
	ids.forEach((i, k) => X.set(D.images.subarray(i * DIM, (i + 1) * DIM), k * DIM));
	return { n: ids.length, X, y: ids.map((i) => D.labels[i]) };
}
/** 숫자 d 인 그림의 번호 100개 */
export const idsOf = (d: number): number[] => D.labels.flatMap((l, i) => (l === d ? [i] : []));
/** i번째 그림의 64칸 */
export const sheet = (s: { X: Float64Array }, i: number): Float64Array => s.X.subarray(i * DIM, (i + 1) * DIM);
