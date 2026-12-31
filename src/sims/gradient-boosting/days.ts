/* 기온으로 하루 대여 수 맞히기. 한 주에 하루씩 50일로 배우고 나머지 302일은 점수를 잴 때만 쓴다.
   한 주에 하루씩 고르는 방법은 시작하는 날에 따라 일곱 가지다. 모두 돌려 보고 나무 수에 따른 틀린 정도가
   일곱 가지의 평균과 가장 비슷한 것(일곱째 날부터)을 골랐다 (tests/gradient-boosting.test.ts) */
import { BIKE_OPEN } from '../../worlds/bike/days.ts';
import { lineUp } from '../../worlds/trees/regress.ts';

export const from = (s: number) => ({ days: BIKE_OPEN.filter((_, k) => k % 7 === s), rest: BIKE_OPEN.filter((_, k) => k % 7 !== s) });
export const { days: DAYS, rest: REST } = from(6);
export const LINED = lineUp(DAYS.map((d) => d.temp));
export const COUNTS = DAYS.map((d) => d.count);
