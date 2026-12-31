/* 서울 공공자전거를 한 시간마다 몇 번 빌렸나. 2018년 7월 16일 월요일 0시부터 8월 26일 일요일 밤까지 6주.
   원자료는 7월 2일부터 8주인데, 앞의 두 주는 월요일마다 큰비가 내려 한 주의 무늬가 드러나지 않아 뺐다.
   시각은 모두 7월 16일 0시부터 센 시간 수 h 로 나타낸다. h 가 24 로 나누어떨어지면 자정이다. */
import { BIKE_HOURLY } from '../../data/bike-hourly.ts';

export const DAY = 24, WEEK = 168;
const SKIP = 2 * WEEK;
export const Y: readonly number[] = BIKE_HOURLY.slice(SKIP);
export const HOURS = Y.length;
export const DAYS = HOURS / DAY;
/** 8월 15일 광복절이 며칠째인가 (0부터) */
export const HOLIDAY = 30;

const START = Date.UTC(2018, 6, 16);
export const DOW = ['월', '화', '수', '목', '금', '토', '일'];
export interface When { month: number; day: number; /** 0 월 … 6 일 */ dow: number; hour: number }
export function when(h: number): When {
	const t = new Date(START + Math.floor(h / DAY) * 86400000);
	return { month: t.getUTCMonth() + 1, day: t.getUTCDate(), dow: Math.floor(h / DAY) % 7, hour: Math.round(h % DAY) };
}
/** 8월 9일 목요일 */
export const dayText = (h: number) => { const w = when(h); return `${w.month}월 ${w.day}일 ${DOW[w.dow]}요일`; };
/** 8월 9일 18시 */
export const stamp = (h: number) => { const w = when(h); return `${w.month}월 ${w.day}일 ${w.hour}시`; };

/** 지난주 같은 시각의 값을 그대로 쓴 예측 */
export const lastWeek = (now: number, H = WEEK): number[] => Y.slice(now - WEEK, now - WEEK + H);
/** 앞으로 맞힐 실제 값 */
export const truth = (now: number, H = WEEK): number[] => Y.slice(now, now + H);
/** 한 시간에 평균 몇 회 빗나갔나 */
export function miss(pred: ArrayLike<number>, real: ArrayLike<number>): number {
	const n = Math.min(pred.length, real.length); let s = 0;
	for (let i = 0; i < n; i++) s += Math.abs(pred[i] - real[i]);
	return n ? s / n : 0;
}
