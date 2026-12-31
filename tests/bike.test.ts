/* 자전거 대여 수 다섯 편의 계산. 기준값은 scikit-learn 1.10 과 NumPy 에서 얻었다. */
import { describe, expect, test } from 'vitest';
import { BIKE_OPEN, DAYS36, every, FEW, others, rides, WEEKLY, type Ride } from '../src/worlds/bike/days';
import { bestLine, errors, fitCurves, rmse, squares } from '../src/worlds/bike/fit';
import { FIT_FEW } from '../src/data/bike-fit';
import { rng } from '../src/kit/rng';
import { mean, std } from '../src/kit/math';
import { fitPoisson, HOURS, hours, likelihood, lineModel, poisson, poissonModel } from '../src/sims/poisson/algo';
import { answer, free, lasso, lassoPath, penalty, ridge, terms, misfit } from '../src/sims/ridge-lasso/algo';
import { average, bestOf, cut, exams, HIDDEN, MINE, REST_OF_YEAR, WINTER } from '../src/sims/cross-validation/algo';

const near = (a: readonly number[], b: readonly number[], tol: number) => { expect(a.length).toBe(b.length); a.forEach((v, i) => expect(Math.abs(v - b[i]), `${i}: ${v} / ${b[i]}`).toBeLessThan(tol)); };

describe('뽑은 날', () => {
	test('36일, 13일, 51일은 모두 종일 빌려준 날이고 51일이 13일을 품는다', () => {
		expect([DAYS36.length, FEW.length, WEEKLY.length]).toEqual([36, 13, 51]);
		expect(FEW.map((d) => BIKE_OPEN.indexOf(d))).toEqual(every(28).map((d) => BIKE_OPEN.indexOf(d)));
		expect(FEW.map((d) => d.i).length).toBe(FIT_FEW.days.length);
		expect(FEW.every((d) => WEEKLY.includes(d))).toBe(true);
		expect(others(28).length).toBe(339); expect(others(7).length).toBe(301);
	});
	test('대여 수를 읽기 쉽게 적는다', () => {
		expect([rides(24123), rides(6695), rides(-1600), rides(12), rides(9960), rides(30000), rides(5000, '')]).toEqual(['2만 4천 회', '6,700회', '−1,600회', '0회', '1만 회', '3만 회', '5,000']);
	});
});

describe('선형회귀', () => {
	const l = bestLine(DAYS36), f = (t: number) => l.a + l.b * t;
	test('scikit-learn 의 LinearRegression 과 같다', () => {
		expect(l.a).toBeCloseTo(8620.362593181975, 6); expect(l.b).toBeCloseTo(682.8357390790907, 6);
		expect(squares(DAYS36, f)).toBeCloseTo(1613621852.1261017, 1); expect(rmse(DAYS36, f)).toBeCloseTo(6694.985379052373, 6);
	});
	test('가까운 다른 선은 모두 더 틀린다', () => {
		const E = squares(DAYS36, f);
		for (let i = -10; i <= 10; i++) for (let j = -10; j <= 10; j++) if (i || j) expect(squares(DAYS36, (t) => l.a + i * 40 + (l.b + j * 4) * t)).toBeGreaterThan(E);
	});
	test('기울기를 바꿔 가면 줄다가 다시 커진다', () => {
		const mt = mean(DAYS36.map((d) => d.temp)), mc = mean(DAYS36.map((d) => d.count));
		const E = Array.from({ length: 200 }, (_, i) => squares(DAYS36, (t) => mc + (-600 + i * 12.8) * (t - mt)));
		const k = E.indexOf(Math.min(...E));
		for (let i = 1; i < E.length; i++) expect(E[i] < E[i - 1]).toBe(i <= k);
		expect(Math.abs(-600 + k * 12.8 - l.b)).toBeLessThan(13);
	});
	test('쪽에 적은 숫자: 1월 25일에 0을 하나 더 적으면 왼쪽 끝이 4,500회쯤 들린다', () => {
		const cold = DAYS36.reduce((m, d) => (d.temp < m.temp ? d : m));
		expect([cold.date, cold.count]).toEqual(['2018-01-25', 3113]);
		const bad = bestLine(DAYS36.map((d) => (d === cold ? { temp: d.temp, count: d.count * 10 } : d)));
		expect(Math.round((bad.a - 12 * bad.b - f(-12)) / 100) * 100).toBe(4500);
		const hot = DAYS36.filter((d) => d.temp >= 28);
		expect(hot.length).toBe(4); expect(hot.every((d) => d.count < f(d.temp))).toBe(true);
	});
});

describe('다항회귀', () => {
	const few = fitCurves(FEW, 9), week = fitCurves(WEEKLY, 9);
	test('차수마다 틀린 정도가 NumPy 의 최소제곱 답과 같다', () => {
		near(errors(few, FEW), [9265.769, 5782.398, 5360.644, 2865.491, 2603.199, 2459.655, 2083.641, 1702.163, 1342.988, 1323.2], 0.01);
		near(errors(few, others(28)), [10027.206, 6752.314, 6706.912, 6570.26, 6720.162, 6700.547, 9163.075, 16693.156, 22405.26, 15783.74], 0.01);
		near(errors(week, WEEKLY), [8868.142, 6128.086, 5710.031, 4949.544, 4937.088, 4906.375, 4905.664, 4886.211, 4886.15, 4872.09], 0.01);
		near(errors(week, others(7)), [10109.437, 6697.611, 6587.303, 6250.652, 6253.547, 6240.201, 6243.883, 6341.149, 6330.745, 6226.31], 0.01);
	});
	test('펼친 계수로 셈해도 같은 곡선이다', () => {
		for (const d of [1, 3, 9]) { const w = few.weights(d); for (const t of [-14, 0, 12.5, 30]) { const z = (t - 10) / 25; expect(Math.abs(w.reduce((s, c, i) => s + c * z ** i, 0) - few.at(t, d))).toBeLessThan(0.01); } }
	});
	test('배운 날은 차수를 올릴수록 덜 틀리고, 13일로는 9차가 늘 곧은 선 무리보다 나쁘다', () => {
		const e = errors(few, FEW); for (let d = 1; d <= 9; d++) expect(e[d]).toBeLessThanOrEqual(e[d - 1]);
		const r = rng(11);
		let worse = 0;
		for (let k = 0; k < 120; k++) {
			const mix = r.shuffle([...BIKE_OPEN]) as Ride[], u = errors(fitCurves(mix.slice(0, 13), 9), mix.slice(13));
			if (u[9] > Math.min(u[1], u[2], u[3])) worse++;
		}
		expect(worse).toBe(120);
	});
	test('하루를 3천 회 옮기면 9차는 크게, 1차는 거의 움직이지 않는다', () => {
		const m = fitCurves(FEW.map((d) => (d.date === '2018-04-21' ? { temp: d.temp, count: d.count + 3000 } : d)), 9);
		const most = (k: number) => Math.max(...Array.from({ length: 400 }, (_, i) => Math.abs(m.at(-14.7 + (45.4 * i) / 399, k) - few.at(-14.7 + (45.4 * i) / 399, k))));
		expect(most(9)).toBeGreaterThan(200000); expect(most(1)).toBeLessThan(500);
	});
});

describe('교차 검증', () => {
	const plain = MINE.map((_, i) => i), first = rng(4).shuffle(plain);
	test('조각을 빠짐없이 겹치지 않게 자른다', () => {
		for (const [n, K] of [[30, 3], [30, 5], [30, 10], [31, 4]]) { const c = cut(n, K); expect(c.length).toBe(K); expect(c.flat()).toEqual(Array.from({ length: n }, (_, i) => i)); expect(Math.max(...c.map((v) => v.length)) - Math.min(...c.map((v) => v.length))).toBeLessThanOrEqual(1); }
		const E = exams(MINE, first, 5);
		expect(new Set(E.flatMap((e) => e.test)).size).toBe(30);
		for (const e of E) { expect(e.learn.length).toBe(24); expect(e.learn.some((d) => e.test.includes(d))).toBe(false); }
		expect(HIDDEN.length).toBe(322); expect(HIDDEN.some((d) => MINE.includes(d))).toBe(false);
	});
	test('scikit-learn 의 cross_val_score 와 같다', () => {
		/* 섞지 않은 30일, KFold(K), PolynomialFeatures(d) + LinearRegression, neg_root_mean_squared_error */
		const REF: [number, number, number[]][] = [
			[5, 1, [4331.994, 5013.996, 9816.129, 13534.674, 8970.263]], [5, 3, [2898.186, 4925.225, 7446.969, 12202.693, 10101.758]], [5, 8, [215041.113, 5717.862, 10540.221, 131022.218, 11715.333]],
			[3, 3, [33685.966, 8055.992, 10873.261]], [10, 3, [3436.889, 1669.212, 3671.438, 4454.497, 3549.958, 7824.148, 5410.914, 12137.811, 13090.727, 6682.762]]
		];
		for (const [K, d, want] of REF) near(exams(MINE, plain, K).map((e) => e.score[d]), want, 0.01);
	});
	test('쪽에 적은 숫자: 첫 섞기에서는 조각마다 1등이 다르고 평균은 3차를 고른다', () => {
		const S = exams(MINE, first, 5).map((e) => e.score), m = average(S), t = errors(fitCurves(MINE, 8), HIDDEN);
		expect(S.map(bestOf)).toEqual([8, 3, 3, 1, 2]); expect(bestOf(m)).toBe(3);
		expect([rides(S[0][8]), rides(S[1][3]), rides(S[3][3]), rides(m[3]), rides(t[3]), rides(t[8])]).toEqual(['4,700회', '2,900회', '1만 회', '6,400회', '6,000회', '2만 8천 회']);
	});
	test('다시 섞을 때마다 조각 하나의 점수는 크게, 평균은 적게 흔들린다', () => {
		const r = rng(4), one: number[] = [], all: number[] = []; let same = 0;
		for (let i = 0; i < 200; i++) { const S = exams(MINE, r.shuffle(plain), 5).map((e) => e.score), m = average(S); one.push(S[0][3]); all.push(m[3]); if (bestOf(m) === 3) same++; }
		expect(std(one)).toBeGreaterThan(8 * std(all)); expect(same).toBeGreaterThan(195);
	});
	test('겨울 30일만으로 재면 나머지 날의 실력을 크게 잘못 짐작한다', () => {
		expect([WINTER.length, REST_OF_YEAR.length]).toEqual([30, 322]);
		const m = average(exams(WINTER, first, 5).map((e) => e.score)), t = errors(fitCurves(WINTER, 8), REST_OF_YEAR);
		expect([rides(m[1]), rides(t[1])]).toEqual(['1,600회', '1만 2천 회']);
	});
});

describe('릿지·라쏘', () => {
	const t = terms(FEW), path = lassoPath(t), rest = others(28);
	/* sklearn: Ridge(alpha=λ, solver='svd') 와 Lasso(alpha=λ/(2n), tol=1e-13). 표준화한 z…z⁹, 대여 수는 만 회 */
	const RIDGE: [number, number[], number][] = [
		[0.0001, [1.815079, -2.73867, 0.024487, 12.35035, -7.160797, -11.506634, -4.041141, 2.525636, 10.369636], 15637.01],
		[0.01, [1.842324, -0.361323, -1.945721, 1.467219, -0.679137, -0.562067, 0.281607, -0.974477, 0.853572], 7611.39],
		[1, [1.027301, -0.090186, -0.124537, -0.185257, -0.244925, -0.170222, -0.206594, -0.117298, -0.156836], 6559.28],
		[100, [0.069178, -0.017167, 0.034301, -0.025549, 0.026436, -0.028603, 0.0255, -0.029407, 0.025941], 9410.87]
	];
	const LASSO: [number, number[], number][] = [
		[0.001, [2.043724, -3.658279, -2.780428, 21.856833, 0, -40.554325, 0, 23.302121, 2.499751], 7928.39],
		[0.01, [1.944712, -1.320693, -1.826113, 5.757542, -2.544625, -4.672912, 0, 0, 2.83428], 9927.17],
		[0.65, [1.351706, 0, -0.864436, -0.39292, 0, 0, 0, 0, 0], 6306.5],
		[0.96, [1.07579, -0.035379, 0, -0.396325, -0.633603, 0, 0, 0, 0], 6308.84],
		[5, [0.518574, 0, 0, -0.047294, 0, 0, 0, 0, 0], 7183.41], [20, [0, 0, 0, 0, 0, 0, 0, 0, 0], 10027.21]
	];
	test('scikit-learn 의 Ridge 와 계수가 같다', () => {
		for (const [l, w, e] of RIDGE) { const v = ridge(t, l); near(v, w, 2e-6); expect(rmse(rest, answer(t, v))).toBeCloseTo(e, 1); }
	});
	test('scikit-learn 의 Lasso 와 계수가 같고, 0인 자리도 같다', () => {
		for (const [l, w, e] of LASSO) { const v = lasso(t, path, l); near(v, w, 2e-6); expect(v.map((x) => x === 0)).toEqual(w.map((x) => x === 0)); expect(rmse(rest, answer(t, v))).toBeCloseTo(e, 1); }
		/* lars_path 의 꺾이는 자리 */
		near(path.slice(0, 12).map((p) => p.from), [18.824133, 6.570866, 4.492192, 3.990882, 2.636945, 2.027323, 0.958484, 0.773414, 0.652321, 0.360216, 0.255328, 0.250098], 2e-6);
	});
	test('벌점이 없으면 9차 곡선 그대로다', () => {
		const f = answer(t, free(t)), g = fitCurves(FEW, 9);
		for (const x of [-14.7, -10, 0, 12, 25, 32]) expect(Math.abs(f(x) - g.at(x, 9))).toBeLessThan(0.05);
	});
	test('가까운 다른 계수는 모두 벌점을 더한 값이 더 크다', () => {
		const r = rng(3);
		for (const l of [0.05, 0.5, 1, 4]) for (const kind of ['ridge', 'lasso'] as const) {
			const w = kind === 'ridge' ? ridge(t, l) : lasso(t, path, l), J = (v: number[]) => misfit(t, v) + l * penalty(kind, v), best = J(w);
			for (let i = 0; i < 300; i++) expect(J(w.map((v) => v + r.normal(0, 0.03)))).toBeGreaterThan(best);
		}
	});
	test('13일을 어떻게 뽑아도 릿지는 0을 만들지 않고 라쏘는 만든다. 벌점 1이 벌점 없음보다 낫다', () => {
		const r = rng(21);
		for (let i = 0; i < 60; i++) {
			const m = r.shuffle(BIKE_OPEN), T = terms(m.slice(0, 13)), P = lassoPath(T), a = ridge(T, 1), b = lasso(T, P, 1);
			expect(a.some((v) => Math.abs(v) < 1e-9)).toBe(false); expect(b.filter((v) => v === 0).length).toBeGreaterThanOrEqual(3);
			expect(rmse(m.slice(13), answer(T, a))).toBeLessThan(rmse(m.slice(13), answer(T, free(T))));
		}
	});
});

describe('포아송 회귀', () => {
	const P = poissonModel(HOURS), L = lineModel(HOURS);
	test('scikit-learn 의 PoissonRegressor(alpha=0) 와 a, b 가 같다', () => {
		near([P.a, P.b], [-0.616587917863, 0.085841463761], 1e-10);
		const day = fitPoisson(BIKE_OPEN);
		near([day.a + 10 * day.b, 25 * day.b], [9.557296778599, 0.990748824607], 1e-10); // z = (기온 − 10) / 25 로 바꾼 값
	});
	test('SciPy 와 개수의 확률이 같다', () => {
		near([0, 1, 7, 30].map((k) => poisson(k, 7.1)), [0.0008251049232659046, 0.005858244955187921, 0.14889738929332122, 1.0729996125181234e-10], 1e-11);
		near([L.a, L.b, L.spread(0)], [0.487978481514, 0.159230090464, 1.794149931435], 1e-10);
		near([-12, -8, 0, 20].map((t) => L.chance(t, -60, -1)), [0.6965, 0.5633, 0.2909, 0.01], 1e-4);
		expect(likelihood(P, HOURS)).toBeCloseTo(0.2082209, 6); expect(likelihood(L, HOURS)).toBeCloseTo(0.1348429, 6);
	});
	test('가까운 다른 곡선은 모두 가능도가 더 작다', () => {
		const J = (a: number, b: number) => HOURS.reduce((s, d) => s + d.count * (a + b * d.temp) - Math.exp(a + b * d.temp), 0), r = rng(8), best = J(P.a, P.b);
		for (let i = 0; i < 400; i++) expect(J(P.a + r.normal(0, 0.05), P.b + r.normal(0, 0.005))).toBeLessThan(best);
	});
	test('어떻게 뽑아도 직선은 자료 안에서 0 아래로 내려가고 포아송은 내려가지 않는다. 가능도도 포아송이 크다', () => {
		for (let s = 1; s <= 80; s++) {
			const d = hours(s), a = lineModel(d), b = poissonModel(d), cold = Math.min(...d.map((v) => v.temp));
			expect(a.mean(cold)).toBeLessThan(0); expect(b.mean(cold)).toBeGreaterThan(0); expect(b.mean(-200)).toBeGreaterThan(0);
			expect(b.chance(cold, -60, -1)).toBe(0); expect(b.spread(30)).toBeGreaterThan(3 * b.spread(-12)); expect(a.spread(30)).toBe(a.spread(-12));
			expect(likelihood(b, d)).toBeGreaterThan(likelihood(a, d));
		}
	});
	test('화면에 적은 숫자', () => {
		const r = (v: number) => Math.round(v * 100);
		expect([r(P.chance(-12, 0)), r(P.chance(-12, 1)), r(P.chance(30, 7)), r(poisson(7, 7)), r([0, 1, 2, 3, 4].reduce((s, k) => s + poisson(k, 7), 0))]).toEqual([82, 16, 15, 15, 17]);
		expect(L.mean(-12)).toBeCloseTo(-1.4, 1);
		expect(HOURS.filter((d) => d.temp < 0 && d.count === 0).length).toBe(9);
		/* 서울 전체의 하루: 포아송이 정한 폭은 실제로 흩어진 폭의 수십 분의 1 이다 */
		const D = poissonModel(BIKE_OPEN), off = Math.sqrt(mean(BIKE_OPEN.map((d) => (d.count - D.mean(d.temp)) ** 2)));
		expect(Math.round(D.spread(20) / 10) * 10).toBe(150); expect(off / D.spread(20)).toBeGreaterThan(30);
	});
});
