/* 자전거 다섯 편(선형회귀, 다항회귀, 교차 검증, 릿지·라쏘, 포아송)의 약속.
   어느 날을 뽑아 쓰는지, 그림의 가로세로 범위, 대여 수를 읽는 법.
   그림은 Rides.svelte 와 Duo.svelte, 맞추는 계산은 fit.ts, 캔버스에 그리는 것은 draw.ts. */
import { BIKE_OPEN } from '../../data/bike.ts';
import { int } from '../../kit/format.ts';

export { BIKE_OPEN, BIKE_SOURCE } from '../../data/bike.ts';

/** 그림에 찍는 점 하나. BikeDay 를 그대로 넣어도 된다 */
export interface Ride { readonly temp: number; readonly count: number }

/** 가로 기온 ℃, 세로 하루 대여 수. 다섯 편이 같은 범위를 쓴다 */
export const TEMP: [number, number] = [-16, 35];
export const COUNT: [number, number] = [-3000, 40000];

/** 종일 빌려준 352일에서 n 일마다 하루씩 */
export const every = (n: number) => BIKE_OPEN.filter((_, k) => k % n === 0);
/** every(n) 에 들지 않은 나머지 */
export const others = (n: number) => BIKE_OPEN.filter((_, k) => k % n !== 0);
/** 달마다 5일, 15일, 25일. 모두 36일이고 모두 종일 빌려준 날이다 */
export const DAYS36 = BIKE_OPEN.filter((d) => /-(05|15|25)$/.test(d.date));
/** 넉 주에 하루씩 13일(bike-fit.ts 의 FIT_FEW 와 같다)과 한 주에 하루씩 51일. 51일은 13일을 모두 품는다 */
export const FEW = every(28), WEEKLY = every(7);

/** 2만 4천 회, 6,700회. 1만이 넘으면 천에서, 그 아래는 백에서 끊는다 */
export function rides(v: number, unit = '회'): string {
	const a = Math.abs(v), hundred = Math.round(a / 100) * 100, sign = v < 0 && hundred > 0 ? '−' : '';
	if (hundred < 10000) return sign + int(hundred) + unit;
	const k = Math.round(a / 1000);
	return `${sign}${int(Math.floor(k / 10))}만${k % 10 ? ` ${k % 10}천` : ''}${unit && ' ' + unit}`;
}
/** '2017-12-05' → 12월 5일 */
export const dayName = (date: string) => `${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일`;
