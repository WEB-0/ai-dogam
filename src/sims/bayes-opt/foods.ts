/* 구워 볼 반죽의 숨은 곡선. 온도(140–220도)마다 맛이 몇 점인지 정해 둔 것으로, 모두 지어낸 곡선이다. */
import { twoPeaks } from './algo.ts';
export interface Food { name: string; f: (x: number) => number; /** 이틀 동안 미리 구워 본 온도 */ start: readonly [number, number] }
const hill = (x: number, at: number, wide: number) => Math.exp(-((x - at) ** 2) / (2 * wide * wide));

/** 158도에 낮은 봉우리(71점), 202도에 높은 봉우리(92점) */
export const cookie: Food = { name: '쿠키', f: (x) => 35 + 36 * hill(x, 158, 9) + 57 * hill(x, 202, 7.5), start: [168, 152] };
/** 172도 앞뒤 2도쯤에서만 맛이 튀어 오른다 */
export const sugar: Food = { name: '설탕 과자', f: (x) => 40 + 24 * hill(x, 178, 22) + 32 * hill(x, 172, 1.1), start: [168, 152] };
/** 봉우리 두 개를 아무 데나 둔 반죽 */
export const surprise = (k: number, next: () => number): Food => ({ name: `새 반죽 ${k}`, ...twoPeaks(next) });
