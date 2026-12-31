/* 값과 칸을 화면에 적는 말 */
import type { Known } from './algo';
const sign = (v: number) => (v > 0 ? '+1' : v < 0 ? '−1' : '0');
/** 가지 그림에 적는 짧은 꼴: +1, 0, −1, 아직 정확히 모르면 0↓ 처럼 부등호 */
export const word = (k: Known): string => (k.lo === k.hi ? sign(k.lo) : k.lo > -1 ? '≥' + sign(k.lo) : k.hi < 1 ? '≤' + sign(k.hi) : '?');
export const num = sign;
const NAME = { '1': '이김', '0': '비김', '-1': '짐' } as Record<string, string>;
export const verdict = (k: Known): string => (k.lo === k.hi ? NAME[k.lo] : k.lo > -1 ? NAME[k.lo] + ' 이상' : k.hi < 1 ? NAME[k.hi] + ' 이하' : '안 봄');
export const PLACE = ['왼쪽 위', '가운데 위', '오른쪽 위', '왼쪽 가운데', '한가운데', '오른쪽 가운데', '왼쪽 아래', '가운데 아래', '오른쪽 아래'] as const;
