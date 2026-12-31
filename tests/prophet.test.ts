/* 추세 + 무늬 + 휴일. 바깥 기준 넷과 견준다.
   - scikit-learn 1.10 의 Lasso: 벌점 없는 값들을 특잇값 분해로 걷어 낸 뒤 꺾임만 푼 답(tol 1e-13). 여기 적은 값은 소수 셋째 자리까지다.
   - 최적 조건(KKT): 풀이 코드를 거치지 않고 남은 값에서 바로 잰다. 볼록한 문제라 이 조건이 맞으면 가장 좋은 답이다.
   - 원래 프로그램 Prophet 1.6.0: 같은 무늬를 회귀 열로 넣고 changepoints 를 자정마다 앞 80%에 둔 답. 확률을 키우며 조금 일찍 멈추어서 아주 같지는 않다.
   - NumPy 로 40만 번 그려 본 앞날의 폭 */
import { describe, expect, it } from 'vitest';
import { band, bare, fit, futures, gaps, lastSlope, noon, parts, roughness, table, trend, type Fit, type Table } from '../src/sims/prophet/algo.ts';
import { DAY, HOLIDAY, Y, lastWeek, miss, truth } from '../src/worlds/seasons/series.ts';

const kind = (d: number) => (d === HOLIDAY ? 6 : d % 7);
const EASY = [0.001, 0.0015, 0.002, 0.003, 0.005, 0.007, 0.01, 0.015, 0.02, 0.03, 0.05, 0.07, 0.1, 0.15, 0.2, 0.3, 0.5];
const T: Table[] = [], made = new Map<string, Fit>();
const learn = (D: number, easy: number) => { const k = `${D}/${easy}`; if (!made.has(k)) made.set(k, fit((T[D] ??= table(Y, D, kind)), easy)); return made.get(k)!; };
const NOWS = Array.from({ length: 19 }, (_, k) => 17 + k); // 8월 2일부터 20일까지
const full = (f: Fit, h: number, holiday = true) => { const p = parts(f, h, kind); return Math.max(0, p.trend + p.day + p.week + (holiday ? p.holiday : 0)); };
const err = (f: Fit, a: number, b: number, holiday = true) => { let s = 0; for (let h = a * DAY; h < b * DAY; h++) s += Math.abs(full(f, h, holiday) - Y[h]); return s / (b - a) / DAY; };
const mean = (v: ArrayLike<number>) => Array.from(v).reduce((a, b) => a + b, 0) / v.length;
const near = (a: ArrayLike<number>, b: ArrayLike<number>, tol: number) => { expect(a.length).toBe(b.length); for (let i = 0; i < a.length; i++) expect(Math.abs(a[i] - b[i])).toBeLessThan(tol); };

/* [본 날수, 꺾이기 쉬운 정도, 첫 높이, 첫 기울기, 남은 출렁임, 마지막 기울기, 꺾임 {자정: 크기}, 8시, 18시, 수요일 18시, 일요일 8시] */
const LASSO: [number, number, number, number, number, number, Record<number, number>, number[]][] = [
	[24, 0.05, 1105.799, -12.0746, 108.2399, 11.0475, { 3: -4.425, 17: 6.016, 18: 21.531 }, [436.388, 1027.711, 353.318, -852.609]],
	[21, 0.05, 1054.973, 12.1166, 103.215, 2.4827, { 3: -34.972, 7: 6.451, 16: 18.887 }, [471.3, 1033.551, 342.826, -889.731]],
	[23, 0.5, 1024.293, 137.6705, 99.7, 32.3077, { 1: -148.16, 2: -0.11, 3: -64.814, 4: -1.709, 6: 135.215, 8: -54.477, 10: -93.487, 11: -13.13, 13: 340.313, 14: -229.79, 15: -89.583, 17: 24.058, 18: 90.313 }, [437.74, 1024.797, 296.026, -804.757]],
	[22, 0.5, 859.148, 261.9509, 96.5739, -48.6925, { 1: -168.77, 2: -82.765, 3: -75.265, 4: -92.396, 6: 142.568, 7: 165.69, 8: -51.528, 9: -52.28, 10: -140.834, 11: -83.188, 13: 316.58, 14: -12.781, 15: -117.591, 16: -58.082 }, [437.212, 1027.089, 216.28, -713.547]],
	[35, 0.01, 1107.456, -15.2911, 122.9698, 33.1658, { 18: 24.321, 19: 1.299, 28: 22.837 }, [434.828, 1060.889, 326.49, -874.313]]
];

describe('조각 나누기', () => {
	it.each(LASSO)('%i일을 보고 %d로 맞춘 답이 scikit-learn 의 Lasso 와 같다', (D, easy, base, slope, sigma, last, bend, at) => {
		const f = learn(D, easy);
		near([f.base, f.sigma, ...Array.from(f.bend)], [base, sigma, ...Array.from(f.bend, (_, j) => bend[j + 1] ?? 0)], 0.01);
		near([f.slope, lastSlope(f)], [slope, last], 0.002);
		near([f.day[8], f.day[18], f.week[2 * DAY + 18], f.week[6 * DAY + 8]], at, 0.01);
	});
	it('어떤 날, 어떤 정도에서도 가장 좋은 답의 조건을 채운다', () => {
		for (const D of [17, 20, 24, 31, 35]) for (const easy of [0.001, 0.007, 0.05, 0.15, 0.5]) {
			const f = learn(D, easy), n = D * DAY, r = Array.from({ length: n }, (_, h) => { const p = parts(f, h, kind); return Y[h] - p.trend - p.day - p.week - p.holiday; });
			const top = Math.max(...Y.slice(0, n)), lambda = f.sigma ** 2 / ((easy * top) / D);
			expect(Math.sqrt(mean(r.map((v) => v * v)))).toBeCloseTo(f.sigma, 2);
			for (let j = 0; j < f.bend.length; j++) {
				let g = 0; for (let h = (j + 1) * DAY; h < n; h++) g += r[h] * (h / DAY - j - 1);
				if (Math.abs(f.bend[j]) > 1e-6) expect(Math.abs(g / lambda - Math.sign(f.bend[j]))).toBeLessThan(2e-3); else expect(Math.abs(g) / lambda).toBeLessThan(1.002);
			}
			expect(Math.abs(mean(r))).toBeLessThan(1e-3); // 벌점이 없는 높이, 기울기, 시각과 요일의 값은 남은 것과 직각이다
			expect(Math.abs(mean(r.map((v, h) => (v * h) / n)))).toBeLessThan(1e-2);
			for (let q = 0; q < DAY; q++) expect(Math.abs(mean(r.filter((_, h) => h % DAY === q)))).toBeLessThan(1e-2);
		}
	});
	it('하루 무늬는 더해서 0, 요일 무늬는 시각마다 이레를 더해서 0, 휴일의 몫은 8월 15일에만 있다', () => {
		const f = learn(24, 0.05);
		expect(mean(f.day)).toBeCloseTo(0, 8);
		for (let q = 0; q < DAY; q++) expect(mean(Array.from({ length: 7 }, (_, k) => f.week[k * DAY + q]))).toBeCloseTo(0, 8);
		for (let h = 0; h < 42 * DAY; h++) if (Math.floor(h / DAY) !== HOLIDAY) expect(parts(f, h, kind).holiday).toBe(0);
		expect(parts(f, HOLIDAY * DAY + 8, kind).holiday).toBeLessThan(-1000);
	});
	/* [본 날수, 정도, 원래 프로그램의 마지막 기울기, 일주일을 맞힌 오차] */
	it.each([[24, 0.05, 9.07, 81.04], [23, 0.5, 31.09, 129.28], [22, 0.5, -48.19, 395.87], [21, 0.05, 1.56, 103.44], [35, 0.01, 28.28, 383.33]])('%i일, %d: 원래 프로그램과 거의 같다', (D, easy, last, next) => {
		const f = learn(D, easy);
		expect(Math.abs(lastSlope(f) - last)).toBeLessThan(5);
		expect(Math.abs(err(f, D, D + 7) / next - 1)).toBeLessThan(0.07);
	});
});

describe('앞날의 폭', () => {
	const F = futures(7, 2000);
	it('NumPy 로 40만 번 그려 본 값과 가깝다', () => {
		const REF: [number, number, number[]][] = [[1, 0, [0, 0.577, 2.095, 4.148, 6.625, 9.444, 12.596, 16.052]], [0, 1, [1.285, 1.28, 1.28, 1.282, 1.277, 1.278, 1.28, 1.281]], [1, 5, [6.418, 6.476, 6.88, 7.838, 9.347, 11.49, 14.161, 17.312]]];
		for (const [rough, s, ref] of REF) { const big = band(futures(7, 40000, 11), rough, s), used = band(F, rough, s); ref.forEach((v, i) => { expect(Math.abs(big[i] - v)).toBeLessThan(0.03 * v + 1e-9); expect(Math.abs(used[i] - v)).toBeLessThan(0.09 * v + 0.02); }); } // 화면은 2,000번만 그려 본다. 하루 뒤 값의 표본오차가 0.03쯤이다
	});
	it('원래 프로그램이 낸 추세의 폭과 가깝다 (8월 9일, 0.5)', () => {
		const f = learn(24, 0.5), w = band(futures(7, 40000, 11), roughness(f), 0);
		[162.8, 320.4, 507.7, 730.9, 977.1].forEach((v, i) => expect(Math.abs(w[i + 2] / v - 1)).toBeLessThan(0.03));
	});
	it('쉽게 꺾이게 할수록 일주일 뒤의 폭이 넓어진다', () => {
		const w = [0.01, 0.05, 0.1, 0.2, 0.5].map((e) => mean(NOWS.map((D) => { const f = learn(D, e); return band(F, roughness(f), Math.sqrt(mean(gaps(f, Y, kind).map((v) => v * v))))[7]; })));
		for (let i = 1; i < w.length; i++) expect(w[i]).toBeGreaterThan(w[i - 1]);
		expect(w[4]).toBeGreaterThan(10 * w[1]);
	});
	it('기본값에서 폭 안에 든 실제 하루 값은 열에 여덟이 아니라 셋에 하나꼴', () => {
		let hit = 0;
		for (const D of NOWS) { const f = learn(D, 0.05), w = band(F, roughness(f), Math.sqrt(mean(gaps(f, Y, kind).map((v) => v * v)))); for (let k = 0; k < 7; k++) if (Math.abs(bare(f, Y, D + k, kind) - trend(f, noon(D + k))) <= (w[k] + w[k + 1]) / 2) hit++; }
		expect(hit / (7 * NOWS.length)).toBeGreaterThan(0.3); expect(hit / (7 * NOWS.length)).toBeLessThan(0.38); // 133개 가운데 46개
	});
});

describe('쪽에 적은 말이 맞는가', () => {
	const past = (D: number, e: number) => mean(gaps(learn(D, e), Y, kind).map(Math.abs));
	const next = (D: number, e: number) => { const f = learn(D, e); return mean([0, 1, 2, 3, 4, 5, 6].map((k) => Math.abs(bare(f, Y, D + k, kind) - trend(f, noon(D + k))))); };
	const shake = (D: number, e: number) => Math.abs(trend(learn(D, e), noon(D + 6)) - trend(learn(D - 1, e), noon(D + 6)));
	it('식 옆 그래프의 값', () => {
		const CURVE = {
			past: [49.7, 49.7, 46.2, 42, 38.9, 37.4, 36.4, 35.6, 35.2, 34.8, 33.8, 32.5, 30.8, 27.4, 24.7, 22.3, 20.6],
			next: [203.1, 203.1, 198.9, 185, 168.4, 159.4, 154.5, 156.4, 156.3, 157.5, 159.4, 161, 168.5, 182.9, 186.8, 202.5, 232],
			shake: [25.6, 25.6, 31.3, 33.6, 34.9, 38, 46.4, 67.4, 78.7, 90.3, 98.8, 108.6, 111.7, 149.9, 150.2, 149.8, 171]
		};
		const say = (g: (D: number, e: number) => number) => EASY.map((e) => mean(NOWS.map((D) => g(D, e))));
		near(say(past), CURVE.past, 0.051); near(say(next), CURVE.next, 0.051); near(say(shake), CURVE.shake, 0.051);
		for (let i = 1; i < EASY.length; i++) expect(CURVE.past[i]).toBeLessThanOrEqual(CURVE.past[i - 1]);
		expect(CURVE.next.indexOf(Math.min(...CURVE.next))).toBe(EASY.indexOf(0.01));
	});
	it('끝까지 올리면 지난 점에는 늘 더 가까워지고, 하루마다 바뀌는 만큼은 대개 커진다', () => {
		expect(NOWS.filter((D) => past(D, 0.5) < past(D, 0.05)).length).toBe(19);
		expect(NOWS.filter((D) => shake(D, 0.5) > shake(D, 0.01)).length).toBeGreaterThanOrEqual(15);
		expect(NOWS.filter((D) => err(learn(D, 0.5), D, D + 7) > err(learn(D, 0.05), D, D + 7)).length).toBeGreaterThanOrEqual(15);
	});
	it('8월 7일 하루를 더 보면 내리막이 오르막으로 뒤집힌다', () => {
		expect(Math.round(lastSlope(learn(22, 0.5)))).toBe(-49);
		expect(Math.round(lastSlope(learn(23, 0.5)))).toBe(32);
		expect([22, 23].map((D) => Math.round(trend(learn(D, 0.5), noon(29))))).toEqual([301, 1132]);
		for (const D of [20, 21, 22]) expect(lastSlope(learn(D, 0.5))).toBeLessThan(-30);
		const spread = (e: number) => { const v = [23, 22, 21, 20].map((D) => trend(learn(D, e), noon(29))); return Math.max(...v) - Math.min(...v); };
		expect(spread(0.5)).toBeGreaterThan(800); expect(spread(0.01)).toBeLessThan(100);
	});
	it('7월 19일의 꺾임은 자료가 늘면 사라지고 8월 2일과 3일이 남는다', () => {
		const big = (D: number) => Array.from(learn(D, 0.05).bend, (v, j) => [j + 1, Math.abs(v)]).filter(([, v]) => v >= 1).sort((a, b) => b[1] - a[1]).map(([d]) => d);
		expect(big(20)[0]).toBe(3); expect(big(21)[0]).toBe(3); // 3번째 자정 = 7월 19일
		expect(big(29).sort()).toEqual([17, 18]); // 8월 2일과 3일
	});
	it('광복절 조각을 빼면 그날만 크게 빗나간다', () => {
		const f = learn(24, 0.05);
		expect([err(f, 30, 31), err(f, 30, 31, false)].map(Math.round)).toEqual([50, 327]);
		for (let d = 24; d < 30; d++) { expect(err(f, d, d + 1, false)).toBe(err(f, d, d + 1)); expect(err(f, d, d + 1)).toBeLessThan(150); }
		for (let D = 24; D <= 30; D++) expect(err(learn(D, 0.05), 30, 31, false)).toBeGreaterThan(4 * err(learn(D, 0.05), 30, 31));
	});
	it('지난주 값을 그대로 쓴 예측과 견주면', () => {
		const copy = (D: number) => miss(lastWeek(D * DAY), truth(D * DAY)), mine = (D: number) => err(learn(D, 0.05), D, D + 7);
		expect([mine(24), copy(24), mine(35), copy(35)].map(Math.round)).toEqual([81, 136, 490, 323]);
		expect([mean(NOWS.map(mine)), mean(NOWS.map(copy))].map(Math.round)).toEqual([195, 193]);
	});
});
