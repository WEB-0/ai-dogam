/* 암수를 아는 펭귄 333마리. 몸무게와 날개 길이만 보고 수컷인지 암컷인지 맞힌다.
   이 묶음의 네 편(질문 나무, 랜덤 포레스트, 투표, 에이다부스트)이 같은 펭귄을 같은 평면에 놓고 푼다. */
import { PENGUINS } from '../../data/penguins.ts';
import { rng } from '../../kit/rng.ts';
import type { Box, Data } from './tree.ts';

export const SEXED = PENGUINS.filter((p) => p[5] >= 0);
export const MASS: [number, number] = [2600, 6400];
export const WING: [number, number] = [170, 233];
export const WORLD: Box = [MASS[0], MASS[1], WING[0], WING[1]];
export const FEATS = ['몸무게', '날개 길이'] as const;
export const UNITS = ['g', 'mm'] as const;
export const SEX = ['암컷', '수컷'] as const;

/** x[0] 몸무게 g, x[1] 날개 길이 mm, y 1 수컷 · 0 암컷 */
export const ALL: Data = { x: [Float64Array.from(SEXED, (p) => p[4]), Float64Array.from(SEXED, (p) => p[3])], y: Uint8Array.from(SEXED, (p) => p[5]) };

/** 배우는 데 쓴 200마리와, 떼어 두었다가 점수를 잴 때만 쓴 133마리 */
export const HOLD = 195;
const order = rng(HOLD).shuffle(SEXED.map((_, i) => i));
export const LEARN = order.slice(0, 200).sort((a, b) => a - b);
export const FRESH = order.slice(200).sort((a, b) => a - b);
