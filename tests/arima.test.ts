/* ARIMA(1, d, 1). 기준값은 SciPy 1.18.1 로 따로 짜서 얻었다.
   - 남은 출렁임: scipy.signal.lfilter([1], [1, θ]) 로 어긋남을 거른 값
   - 예측과 폭: 자기공분산으로 공분산 행렬을 만들고 다변량 정규분포의 조건부 평균·분산을 푼 값 (ψ 가중치를 쓰지 않는다)
   - 계수: φ 는 numpy 최소제곱, θ 는 0.001 간격으로 샅샅이 찾은 값 */
import { describe, expect, it } from 'vitest';
import { ahead, alike, fit, minus, size, split } from '../src/sims/arima/algo.ts';
import { DAY, DAYS, Y, miss } from '../src/worlds/seasons/series.ts';

const X = Array.from({ length: DAYS }, (_, d) => d).filter((d) => d % 7 < 5).map((d) => Y[d * DAY + 18]);
const near = (a: number[], b: number[], tol: number) => a.forEach((v, i) => expect(Math.abs(v - b[i])).toBeLessThan(tol));
const five = (n: number, d: number, phi: number, theta: number) => { const s = X.slice(0, n), f = ahead(s, split(s, d, phi, theta), 5); return { ...f, e: miss(f.y.map((v) => Math.max(0, v)), X.slice(n, n + 5)) }; };
const DAYS16 = Array.from({ length: 16 }, (_, k) => 10 + k);

describe('ARIMA 계산', () => {
	it('평일 저녁 6시의 값 서른 개', () => {
		expect(X).toEqual([2636, 2770, 2692, 2640, 2419, 2405, 2300, 2416, 2367, 2183, 2347, 2092, 1929, 1881, 1920, 1956, 2274, 2326, 1850, 2289, 2367, 2305, 925, 2481, 2797, 2628, 2830, 2528, 1447, 916]);
	});
	it('앞 값 빼기는 다시 더하면 원래대로 돌아온다', () => {
		for (const d of [0, 1, 2]) {
			let w = minus(X, d);
			expect(w.length).toBe(30 - d);
			for (let k = d - 1; k >= 0; k--) { let s = minus(X, k)[0]; w = [s, ...w.map((v) => (s += v))]; }
			near(w, X, 1e-9);
		}
	});

	const REF: [number, number, number, number, number[], number[], number[]][] = [
		[12, 0, 0.8, -0.2, [198.846, 139.216, 135.389], [2213.2, 2258.34, 2294.46, 2323.35, 2346.46], [135.39, 157.89, 170.74, 178.48, 183.26]],
		[12, 1, -0.45, 0.1, [145.081, 133.981, 133.144], [2187.61, 2144.59, 2163.95, 2155.24, 2159.16], [133.14, 158.8, 191.77, 215.4, 238.47]],
		[22, 1, -0.25, -0.1, [196.879, 190.429, 189.855], [2322.6, 2318.2, 2319.3, 2319.02, 2319.09], [189.86, 226.44, 266.23, 298.9, 328.76]],
		[23, 1, -0.15, -0.45, [357.213, 356.141, 353.698], [1745.77, 1622.65, 1641.12, 1638.35, 1638.76], [353.7, 380.94, 418.52, 451.18, 481.88]],
		[18, 2, -0.6, -0.25, [208.306, 166.134, 161.885], [2542.79, 2660.71, 2837.95, 2979.6, 3142.6], [161.88, 246.71, 383.04, 519.08, 678.76]],
		[23, 1, 0, -0.6, [357.213, 357.213, 351.607], [1727.66, 1727.66, 1727.66, 1727.66, 1727.66], [351.61, 378.69, 403.97, 427.75, 450.28]]
	];
	it.each(REF)('n=%i d=%i φ=%d θ=%d: 남은 출렁임, 예측, 폭이 SciPy 와 같다', (n, d, phi, theta, sizes, mean, sd) => {
		const s = X.slice(0, n), p = split(s, d, phi, theta), f = ahead(s, p, 5);
		near([size(p.z), size(p.rest), size(p.e)], sizes, 0.001);
		near(f.y, mean, 0.05); // 첫 어긋남을 0으로 둔 만큼만 다르다
		near(f.sd, sd, 0.05);
	});

	// n: [φ, θ] × d=0,1,2 (θ 는 φ 를 0.05 간격으로 고른 다음의 것)
	const FIT: Record<number, [number, number][]> = {
		10: [[0.8514, 0.0247], [0.0079, 0.0846], [-0.4868, -0.8208]],
		12: [[0.7921, -0.2166], [-0.4356, 0.0969], [-0.8536, -0.665]],
		14: [[0.9316, -0.0437], [-0.0855, 0.0504], [-0.6075, -0.7581]],
		18: [[0.8162, 0.0399], [0.0158, 0.0361], [-0.6158, -0.2536]],
		22: [[0.693, -0.1776], [-0.2516, -0.0969], [-0.5187, -0.95]],
		23: [[0.6295, -0.2831], [-0.1425, -0.4588], [-0.4194, -0.95]],
		25: [[0.2406, -0.0551], [-0.3455, -0.6469], [-0.6764, -0.95]]
	};
	it('저절로 맞춘 φ와 θ가 최소제곱으로 찾은 값에서 반 칸(0.025) 안에 있다', () => {
		for (const [n, row] of Object.entries(FIT)) row.forEach(([phi, theta], d) => { const f = fit(X.slice(0, +n), d); expect(Math.abs(f.phi - phi)).toBeLessThan(0.026); expect(Math.abs(f.theta - theta)).toBeLessThan(0.026); });
	});
	it('닮은 정도는 −1에서 1 사이고, 같은 값끼리는 1이다', () => {
		expect(alike(X, 0)).toBeCloseTo(1, 12);
		expect(alike([1, -1, 1, -1, 1, -1, 1, -1], 1)).toBeCloseTo(-7 / 8, 12);
	});
});

describe('쪽에 적은 말이 맞는가', () => {
	const raw = (n: number, d: number) => size(split(X.slice(0, n), d, 0, 0).z);
	it('한 번 빼면 대개 출렁임이 줄고, 두 번 빼면 늘 다시 커진다', () => {
		expect(DAYS16.filter((n) => raw(n, 1) < raw(n, 0)).length).toBe(14);
		expect(DAYS16.filter((n) => raw(n, 2) > raw(n, 1)).length).toBe(16);
	});
	it('두 번 빼면 예측은 거의 늘 더 빗나간다', () => {
		expect(DAYS16.filter((n) => five(n, 2, 0, 0).e > five(n, 1, 0, 0).e).length).toBeGreaterThanOrEqual(12);
	});
	it('처음 화면과 해 보기의 숫자', () => {
		const e = (n: number, d: number, phi = 0, theta = 0) => Math.round(five(n, d, phi, theta).e);
		expect([raw(12, 0), raw(12, 1), raw(12, 2)].map(Math.round)).toEqual([199, 145, 229]);
		expect([e(12, 0), e(12, 0, 0.8), e(12, 1), e(12, 2)]).toEqual([447, 260, 173, 665]);
		expect(Math.round(miss(X.slice(7, 12), X.slice(12, 17)))).toBe(362);
		expect(X[22]).toBe(925); expect(X[23]).toBe(2481);
		expect(five(23, 1, 0, 0).y.map(Math.round)).toEqual([925, 925, 925, 925, 925]);
		const back = [0, -0.3, -0.5, -0.7, -0.9].map((t) => five(23, 1, 0, t).y[0]);
		for (let i = 1; i < back.length; i++) expect(back[i]).toBeGreaterThan(back[i - 1]);
	});
	it('한 번 빼고 저절로 맞춘 80% 폭에 80개 가운데 몇 개가 들어왔나', () => {
		let hit = 0;
		for (const n of DAYS16) { const { phi, theta } = fit(X.slice(0, n), 1), f = five(n, 1, phi, theta); f.y.forEach((v, h) => { if (Math.abs(X[n + h] - v) <= 1.2816 * f.sd[h]) hit++; }); }
		expect(hit).toBe(37);
	});
	it('광복절이 들어온 뒤에 계수가 가장 크게 흔들린다', () => {
		const f = DAYS16.map((n) => fit(X.slice(0, n), 1)), jump = f.slice(1).map((q, i) => Math.hypot(q.phi - f[i].phi, q.theta - f[i].theta));
		expect(DAYS16[jump.indexOf(Math.max(...jump)) + 1]).toBe(24); // 휴일 다음 날(8월 16일)까지 본 때
	});
});
