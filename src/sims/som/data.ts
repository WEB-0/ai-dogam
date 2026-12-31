/* 그물을 덮을 자료 두 가지. PCA, t-SNE·UMAP 편과 같은 손글씨 400장을 한 장마다 숫자 두 개로 적은 것과 64개로 적은 것이다. */
import { DIM, first } from '../../worlds/dimension/digits.ts';

export type Key = 'two' | 'all';
export const SHEETS = first(400), TEN = 10;
/** 위쪽 네 줄과 아래쪽 네 줄에 묻은 잉크. 꽉 찬 칸으로 치면 몇 칸인지. [위0, 아래0, 위1, 아래1, …] */
export const INK = new Float64Array(2 * SHEETS.n);
for (let i = 0; i < SHEETS.n; i++) for (let k = 0; k < DIM; k++) INK[2 * i + (k < DIM / 2 ? 0 : 1)] += SHEETS.X[i * DIM + k];

/** 출발 자리를 정하는 씨앗. two 는 범위가 2칸이면 한 번만 꼬이고 3칸부터 펴지는 것, all 은 두 지도가 좌우로 뒤집혀 나오는 짝을 골랐다 */
export const FIELD: Record<Key, { X: Float64Array; dim: number; seed: number; other: number }> = {
	two: { X: INK, dim: 2, seed: 11, other: 12 },
	all: { X: SHEETS.X, dim: DIM, seed: 5, other: 10 }
};
/** 64칸이 가장 비슷한 글씨 열 장. 가까운 것부터 */
export function similar(i: number): number[] {
	const d = Array.from({ length: SHEETS.n }, (_, j) => { let s = 0; for (let k = 0; k < DIM; k++) { const e = SHEETS.X[i * DIM + k] - SHEETS.X[j * DIM + k]; s += e * e; } return s; });
	return Array.from(d.keys()).filter((j) => j !== i).sort((a, b) => d[a] - d[b]).slice(0, TEN);
}

/* 처음 범위를 0…5칸으로 두고 출발 자리를 바꾸어 되풀이한 결과. 화면에서 그때그때 셈하기에는 오래 걸려서 미리 세어 두었다 (tests/som.test.ts 가 다시 세어 본다) */
/** 평면에서 100번씩 해 본 가운데 그물이 꼬이지 않고 펴진 횟수 */
export const NEAT = [0, 0, 15, 69, 73, 97] as const;
/** 지도를 20번씩 만들어 보았을 때, 맞닿은 180쌍 가운데 같은 숫자끼리 만난 쌍의 평균 */
export const MET = [17.9, 87.9, 104.3, 109.9, 112.5, 114.8] as const;
