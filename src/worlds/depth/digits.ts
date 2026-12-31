/* 깊은 신경망에 넣는 손글씨 숫자 200장 (8×8 = 64칸, 숫자마다 20장). */
import { mean, std } from '#kit/math.ts';
import { train8 } from '../digits/train8.ts';

const D = train8(), mid = mean(D.images), wide = std(D.images);
/** 그림의 수 */
export const N = D.n;
/** 0…9 정답 */
export const Y: readonly number[] = D.labels;
/** 그려 보일 값 0…1 (0이 빈 종이). 그림마다 64개 */
export const INK = D.images;
/** 신경망에 넣는 값. 모든 칸을 통틀어 평균 0, 표준편차 1로 맞춘다 */
export const fit = (v: ArrayLike<number>) => Float32Array.from(v, (x) => (x - mid) / wide);
export const X = fit(D.images);
export const SOURCE = 'MNIST 손글씨 숫자에서 골라 줄임 (Yann LeCun·Corinna Cortes, CC BY-SA 3.0)';
