/* 포아송 회귀. 화면 없이 쓰는 순수 함수.
   기온마다 평균 개수를 exp(a + b·기온) 으로 두고, 실제로 나온 개수들의 확률이 가장 커지는 a, b 를 찾는다. */
import { lgamma, normCdf } from '../../kit/math.ts';
import { rng } from '../../kit/rng.ts';
import { BIKE_OPEN, every, type Ride } from '../../worlds/bike/days.ts';
import { bestLine, rmse } from '../../worlds/bike/fit.ts';

/** 지어낸 자료: 대여소 한 곳에서 한 시간에 빌려 간 자전거 수. 기온은 실제 기록(엿새에 하루)에서 가져오고,
    개수는 평균이 exp(−0.6 + 0.085·기온) 인 포아송분포에서 하나씩 뽑는다. */
export const RULE = { a: -0.6, b: 0.085, seed: 107 } as const;
export function hours(seed: number = RULE.seed): Ride[] {
	const r = rng(seed);
	return every(6).map(({ temp }) => {
		const stop = Math.exp(-Math.exp(RULE.a + RULE.b * temp));
		let k = 0, p = r.next();
		while (p > stop) { k++; p *= r.next(); }
		return { temp, count: k };
	});
}
export const HOURS = hours();
export { BIKE_OPEN };

/** 개수의 확률을 답하는 모델. 직선은 어느 기온에서나 같은 폭으로 흩어지는 정규분포로 본다 */
export interface Counter {
	/** 기온 temp 에서의 예측(평균) */
	mean(temp: number): number;
	/** 흩어지는 폭(표준편차) */
	spread(temp: number): number;
	/** 개수가 lo 이상 hi 이하일 확률. 정규분포는 반올림해서 그 개수가 될 확률로 센다 */
	chance(temp: number, lo: number, hi?: number): number;
	a: number; b: number;
}
export function lineModel(days: readonly Ride[]): Counter {
	const { a, b } = bestLine(days), mean = (t: number) => a + b * t, sd = rmse(days, mean);
	return { a, b, mean, spread: () => sd, chance: (t, lo, hi = lo) => normCdf(hi + 0.5, mean(t), sd) - normCdf(lo - 0.5, mean(t), sd) };
}
export const poisson = (k: number, mu: number) => (k < 0 ? 0 : Math.exp(k * Math.log(mu) - mu - lgamma(k + 1)));

/** 가능도가 가장 큰 a, b 를 뉴턴의 방법으로 찾는다. 기온을 표준화해 놓고 풀고 마지막에 되돌린다 */
export function fitPoisson(days: readonly Ride[]): { a: number; b: number; rounds: number } {
	const n = days.length, m = days.reduce((s, d) => s + d.temp, 0) / n, sd = Math.sqrt(days.reduce((s, d) => s + (d.temp - m) ** 2, 0) / n);
	const x = days.map((d) => (d.temp - m) / sd), avg = days.reduce((s, d) => s + d.count, 0) / n;
	const L = (p: number, q: number) => days.reduce((s, d, i) => s + d.count * (p + q * x[i]) - Math.exp(p + q * x[i]), 0);
	let u = Math.log(avg), v = 0, now = L(u, v), rounds = 0;
	for (; rounds < 100; rounds++) {
		let g0 = 0, g1 = 0, h00 = 0, h01 = 0, h11 = 0;
		for (let i = 0; i < n; i++) { const mu = Math.exp(u + v * x[i]), e = days[i].count - mu; g0 += e; g1 += e * x[i]; h00 += mu; h01 += mu * x[i]; h11 += mu * x[i] * x[i]; }
		const det = h00 * h11 - h01 * h01, du = (h11 * g0 - h01 * g1) / det, dv = (h00 * g1 - h01 * g0) / det;
		let step = 1, next = L(u + du, v + dv);
		while (next < now - 1e-9 * Math.abs(now) && step > 1e-6) { step /= 2; next = L(u + step * du, v + step * dv); }
		u += step * du; v += step * dv; now = next;
		if (Math.abs(du) + Math.abs(dv) < 1e-12) break;
	}
	return { a: u - (v * m) / sd, b: v / sd, rounds };
}
export function poissonModel(days: readonly Ride[]): Counter {
	const { a, b } = fitPoisson(days), mean = (t: number) => Math.exp(a + b * t);
	return { a, b, mean, spread: (t) => Math.sqrt(mean(t)), chance(t, lo, hi = lo) { const mu = mean(t); let s = 0; for (let k = Math.max(0, lo); k <= hi; k++) s += poisson(k, mu); return s; } };
}
/** 실제로 나온 개수에 모델이 준 확률의 평균(모두 곱해서 n제곱근을 씌운 값). 클수록 자료를 잘 설명한다 */
export const likelihood = (model: Counter, days: readonly Ride[]) => Math.exp(days.reduce((s, d) => s + Math.log(Math.max(1e-300, model.chance(d.temp, d.count))), 0) / days.length);
