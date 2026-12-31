/* 손글씨 한 장을 숫자 두 개로 적은 자료: 위쪽 반에 묻은 잉크와 아래쪽 반에 묻은 잉크. 3과 6을 28장씩 쓴다. */
import { rng } from '../../kit/rng.ts';
import { DIM, first, idsOf, pick, sheet } from '../../worlds/dimension/digits.ts';
import { covOf, meanOf, pca } from '../../worlds/dimension/pca.ts';
import type { Pt } from './algo.ts';

/** 뽑는 씨앗. 200장 전체와 모양이 비슷한 것을 골랐다 (주성분 51도·81%, 회귀 34도) */
export const SEED = 1;
export function draw36(seed = SEED, per = 28): number[] { const r = rng(seed); return [...r.shuffle(idsOf(3)).slice(0, per), ...r.shuffle(idsOf(6)).slice(0, per)]; }
const ids = draw36();
export const FEW = pick(ids);
/** 잉크가 꽉 찬 칸으로 치면 몇 칸인지. 위쪽 네 줄과 아래쪽 네 줄 */
export const inkOf = (x: ArrayLike<number>): Pt => { let a = 0, b = 0; for (let k = 0; k < DIM; k++) if (k < DIM / 2) a += x[k]; else b += x[k]; return [a, b]; };
export const INK: Pt[] = ids.map((_, i) => inkOf(sheet(FEW, i)));

/** 숫자 열 가지를 40장씩. 64칸을 모두 쓴다 */
export const MANY = first(400);
export const MEAN = meanOf(MANY.X, MANY.n, DIM);
export const COV = covOf(MANY.X, MANY.n, DIM, MEAN);
export const TOTAL = Array.from({ length: DIM }, (_, k) => COV[k * DIM + k]).reduce((s, v) => s + v, 0);
/** 처음 두 방향: 위쪽 반을 고르게 더한 것과 아래쪽 반을 고르게 더한 것 */
export const HALVES = [0, 1].map((h) => Float64Array.from({ length: DIM }, (_, k) => (Math.floor(k / (DIM / 2)) === h ? 1 / Math.sqrt(DIM / 2) : 0)));
export const many = () => pca(MANY.X, MANY.n, DIM);
