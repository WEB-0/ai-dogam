/* 동전에서 앞면이 나오는 비율에 대한 믿음. 처음 믿음은 베타 분포, 곧 ‘예전에 앞면 a번, 뒷면 b번을 본 셈’으로 적는다.
   앞면이 나오면 믿음에 p 를, 뒷면이 나오면 (1−p) 를 곱하고 넓이가 1이 되게 맞춘다. 그 결과는 다시 베타 분포다. */
import { lgamma } from '../../kit/math.ts';

export interface Belief { /** 앞면을 본 셈 */ a: number; /** 뒷면을 본 셈 */ b: number; /** 이보다 큰 비율은 아예 없다고 못 박은 값. 1이면 막은 것이 없다 */ cap: number }

export const belief = (seen: number, share: number, cap = 1): Belief => ({ a: seen * share, b: seen * (1 - share), cap });
/** 앞면 h번, 뒷면 t번을 보고 고친 믿음 */
export const update = (m: Belief, h: number, t: number): Belief => ({ a: m.a + h, b: m.b + t, cap: m.cap });

const lbeta = (a: number, b: number) => lgamma(a) + lgamma(b) - lgamma(a + b);
/** 베타 분포에서 x 왼쪽의 넓이. 연분수로 센다 */
export function betaCdf(x: number, a: number, b: number): number {
	if (x <= 0) return 0;
	if (x >= 1) return 1;
	if (x > (a + 1) / (a + b + 2)) return 1 - betaCdf(1 - x, b, a);
	const tiny = 1e-300;
	let c = 1, d = 1 - ((a + b) * x) / (a + 1);
	d = 1 / (Math.abs(d) < tiny ? tiny : d);
	let f = d;
	for (let m = 1; m < 2000; m++) {
		for (const k of [(m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m)), (-(a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1))]) {
			d = 1 + k * d; c = 1 + k / c;
			d = 1 / (Math.abs(d) < tiny ? tiny : d); if (Math.abs(c) < tiny) c = tiny;
			f *= c * d;
		}
		if (Math.abs(c * d - 1) < 1e-13) break;
	}
	return (Math.exp(a * Math.log(x) + b * Math.log(1 - x) - lbeta(a, b)) * f) / a;
}
const room = (m: Belief) => (m.cap < 1 ? betaCdf(m.cap, m.a, m.b) : 1);
/* 곡선 하나를 그리면서 같은 상수를 수백 번 다시 세지 않게 적어 둔다 */
const memo = new WeakMap<Belief, number>();
const scale = (m: Belief) => { let k = memo.get(m); if (k === undefined) { k = lbeta(m.a, m.b) + Math.log(room(m)); memo.set(m, k); } return k; };
/** 비율 p 에서 곡선의 높이. 확률이 아니라 짙기라서 1을 넘을 수 있다 */
export function height(m: Belief, p: number): number {
	if (p < 0 || p > 1 || p > m.cap) return 0;
	return Math.exp((m.a === 1 ? 0 : (m.a - 1) * Math.log(p)) + (m.b === 1 ? 0 : (m.b - 1) * Math.log(1 - p)) - scale(m));
}
/** 비율이 t 보다 클 확률. t 오른쪽의 넓이다 */
export const above = (m: Belief, t: number): number => (t >= m.cap ? 0 : m.cap < 1 ? (room(m) - betaCdf(t, m.a, m.b)) / room(m) : betaCdf(1 - t, m.b, m.a));
/** 믿음의 한가운데(평균) */
export const centre = (m: Belief): number => (m.a / (m.a + m.b)) * (m.cap < 1 ? betaCdf(m.cap, m.a + 1, m.b) / room(m) : 1);
/** 곡선이 가장 높은 자리 */
export const peak = (m: Belief): number => Math.min(m.cap, m.a <= 1 ? 0 : m.b <= 1 ? 1 : (m.a - 1) / (m.a + m.b - 2));
/** 비율이 p 인 동전에서 앞면 h번, 뒷면 t번이 나올 만한 정도. 가장 잘 들어맞는 비율을 1로 친다 */
export function fits(p: number, h: number, t: number): number {
	const l = (q: number) => (h ? h * Math.log(q) : 0) + (t ? t * Math.log(1 - q) : 0);
	return h + t ? Math.exp(l(p) - l(h / (h + t))) : 1;
}
/** 넓이를 1로 맞추려고 나누는 수: 처음 믿음 × 들어맞는 정도의 전체 넓이 */
export function total(m: Belief, h: number, t: number): number {
	const n = update(m, h, t), q = h + t ? h / (h + t) : 0.5;
	return (Math.exp(lbeta(n.a, n.b) - lbeta(m.a, m.b) - (h ? h * Math.log(q) : 0) - (t ? t * Math.log(1 - q) : 0)) * room(n)) / room(m);
}
