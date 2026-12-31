/* 34번 SHAP: scikit-learn 의 예측, 파이썬으로 120가지 차례를 모두 센 값, shap 0.54.1 의 Exact 와 견준다 (tools/train/shap_bike.py) */
import { describe, expect, it } from 'vitest';
import { BIKE_OPEN } from '#data/bike.ts';
import { average, known, NAMES, ORDERS, place, predict, shares, tidy, WARMTH, YEAR } from '../src/sims/shap/algo.ts';
import ref from './shap.ref.json';

const at = (date: string) => BIKE_OPEN.findIndex((d) => d.date === date);
const sum = (a: ArrayLike<number>) => Array.from(a).reduce((p, q) => p + q, 0);
const gap = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.max(...Array.from(a, (v, i) => Math.abs(v - b[i])));
/** 화면에 적는 값: 예측을 1회 단위로 반올림한 뒤 나눈다 */
const page = (date: string) => {
	const v = known(YEAR[at(date)]).map(Math.round), table = ORDERS.map((o) => shares(v, o)), col = (i: number) => table.map((r) => r[i]);
	return { v, table, fair: tidy(average(table), v[31] - v[0]), lo: (i: number) => Math.min(...col(i)), hi: (i: number) => Math.max(...col(i)) };
};

describe('shap', () => {
	it('352일의 예측이 scikit-learn 과 같다', () => expect(gap(YEAR.map(predict), ref.pred)).toBeLessThan(0.03));
	it('단서의 일부만 알 때의 예측 32가지가 파이썬과 같다', () => ref.days.forEach((d, k) => expect(gap(known(YEAR[d]), ref.v[k])).toBeLessThan(0.03)));
	it('차례 120가지를 평균 낸 몫이 파이썬, shap 패키지와 같다', () => {
		expect(new Set(ORDERS.map(String)).size).toBe(120);
		ref.days.forEach((d, k) => {
			const v = known(YEAR[d]), fair = average(ORDERS.map((o) => shares(v, o)));
			expect(gap(fair, ref.share[k])).toBeLessThan(0.03);
			expect(gap(fair, ref.shap[k])).toBeLessThan(0.03);
			expect(fair[0]).toBeCloseTo(WARMTH[d], -0.5);
		});
	});
	it('어느 차례든 몫의 합은 예측과 평균의 차이다', () => {
		for (const d of [0, 50, 120, 200, 300]) {
			const v = known(YEAR[d]);
			for (const o of ORDERS) expect(sum(shares(v, o))).toBeCloseTo(v[31] - v[0], 6);
			const whole = v.map(Math.round), t = tidy(average(ORDERS.map((o) => shares(whole, o))), whole[31] - whole[0]);
			expect(sum(t)).toBe(whole[31] - whole[0]);
			expect(gap(t, average(ORDERS.map((o) => shares(v, o))))).toBeLessThan(2);
		}
	});
	it('본문에 적은 사실이 맞다', () => {
		const wet = page('2018-05-17'), dry = page('2018-06-21'), feast = page('2018-09-24'), real = (d: string) => BIKE_OPEN[at(d)].count;
		expect([wet.v[0], wet.v[31], real('2018-05-17')]).toEqual([17489, 3738, 3521]);
		expect(shares(wet.v, [0, 1, 2, 3, 4])[0]).toBe(9163);
		expect(shares(wet.v, [1, 2, 3, 4, 0])[0]).toBe(152);
		expect(wet.fair).toEqual([4774, -12235, -6339, 343, -294]);
		expect([dry.lo(0), dry.hi(0)]).toEqual([10089, 10847]);
		expect([feast.v[31], real('2018-09-24')]).toEqual([25185, 17259]);
		expect(place([0, 1, 2, 3, 4])).toBeGreaterThanOrEqual(0);
		expect([NAMES.length, YEAR.length, WARMTH.length]).toEqual([5, 352, 352]);
		/* 한계에 적은 습도와 차례의 수 */
		const mean = (a: number[]) => sum(a) / a.length, damp = (f: (rain: number) => boolean) => BIKE_OPEN.filter((d) => f(d.rain)).map((d) => d.humidity);
		expect([mean(damp((r) => r >= 5)), mean(damp((r) => !r))].map(Math.round)).toEqual([79, 52]);
		expect(Math.min(...damp((r) => r > 80))).toBeGreaterThan(80);
		expect(Math.floor(Array.from({ length: 20 }, (_, i) => i + 1).reduce((a, b) => a * b) / 1e16)).toBe(243);
		/* 그래프: 25℃쯤까지 커지다가 더 더우면 줄어든다 */
		const warm = (a: number, b: number) => mean(WARMTH.filter((_, i) => YEAR[i][0] >= a && YEAR[i][0] < b));
		const by = [warm(-20, 0), warm(0, 10), warm(10, 18), warm(18, 26)];
		expect([...by].sort((a, b) => a - b)).toEqual(by);
		expect(warm(29, 40)).toBeLessThan(warm(18, 26) / 2);
	});
});
