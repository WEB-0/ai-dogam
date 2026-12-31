/* 유난히 다른 날 찾기 세 편(아이솔레이션 포레스트, LOF, 원클래스 SVM)의 약속.
   자료는 자전거를 종일 빌려준 352일, 가로는 기온, 세로는 하루 대여 수(천 회).
   그림은 DayMap.svelte, 고른 날의 기록은 DayNote.svelte. */
import { BIKE_OPEN, WEEKDAYS, type BikeDay } from '../../data/bike.ts';
import { int } from '../../kit/format.ts';

export { BIKE_SOURCE } from '../../data/bike.ts';

/** 비가 이만큼(mm) 넘게 온 날은 속이 빈 점으로 찍는다 */
export const WET = 5;
export interface Day {
	/** DAYS 에서의 번호 */
	i: number;
	/** 하루 평균 기온 ℃ */
	x: number;
	/** 하루 대여 수, 천 회 */
	y: number;
	/** 비가 WET mm 이상 온 날 */
	wet: boolean;
	d: BikeDay;
}
export const DAYS: readonly Day[] = BIKE_OPEN.map((d, i) => ({ i, x: d.temp, y: d.count / 1000, wet: d.rain >= WET, d }));

/** 그림 범위. 가로 1℃와 세로 1,000회를 같은 길이로 그리므로, 그림에서 자로 잰 거리가 세 편이 쓰는 거리와 같다 */
export const XR: [number, number] = [-17.5, 36.5], YR: [number, number] = [-2.5, 38.5];

/** 날짜로 찾기. find('2018-04-23') */
export function find(date: string): number { const i = DAYS.findIndex((q) => q.d.date === date); if (i < 0) throw new Error('없는 날: ' + date); return i; }
/** 그 자리에서 가장 가까운 날 */
export function near(x: number, y: number): number { let b = 0, best = Infinity; for (const q of DAYS) { const v = (q.x - x) ** 2 + (q.y - y) ** 2; if (v < best) { best = v; b = q.i; } } return b; }

/** 4월 23일 */
export const short = (q: Day) => `${Number(q.d.date.slice(5, 7))}월 ${Number(q.d.date.slice(8))}일`;
/** 2018년 4월 23일 월요일 */
export const long = (q: Day) => `${q.d.date.slice(0, 4)}년 ${short(q)} ${WEEKDAYS[q.d.dow]}요일`;
/* 원자료의 휴일 표시에 빠진 날 */
const OFF: Record<string, string> = { '2018-05-05': '어린이날', '2018-05-07': '대체공휴일', '2018-06-13': '지방선거일', '2018-09-26': '대체공휴일' };
/** 그날의 기록을 짧은 조각으로. 까닭을 짐작할 실마리만 넣는다 */
export function facts(q: Day): string[] {
	const { temp, rain, snow, count, holiday, date } = q.d, minus = (v: number) => String(v).replace('-', '−');
	return [`${minus(temp)}℃`, rain ? `비 ${rain}mm` : snow ? '' : '비 없음', snow ? `쌓인 눈 ${snow}cm` : '', OFF[date] ?? (holiday ? '휴일' : ''), `대여 ${int(count)}회`].filter(Boolean);
}
