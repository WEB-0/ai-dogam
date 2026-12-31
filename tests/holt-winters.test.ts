/* 지수평활. 기준값은 NumPy 에서 다른 꼴(오차 고침 꼴: 높이 += αe, 기울기 += αβe, 무늬 += γe)로 따로 짜서 얻었고,
   추세와 무늬가 없는 경우는 scipy.signal.lfilter 로 얻었다(SciPy 1.18.1). */
import { describe, expect, it } from 'vitest';
import { ahead, memory, smooth, update, type State } from '../src/sims/holt-winters/algo.ts';
import { DAY, HOURS, WEEK, Y, dayText, lastWeek, miss, stamp, truth } from '../src/worlds/seasons/series.ts';

const at = 24 * DAY + 18; // 8월 9일 18시
const run = (alpha: number, m = WEEK) => smooth(Y, m, { alpha, beta: 0.001, gamma: 0.3 });
const week = (alpha: number, now: number, m = WEEK) => miss(ahead(run(alpha, m), now, WEEK), truth(now));

describe('함께 쓰는 자료', () => {
	it('7월 16일 월요일 0시부터 6주', () => {
		expect(HOURS).toBe(1008);
		expect(stamp(0)).toBe('7월 16일 0시');
		expect(dayText(at)).toBe('8월 9일 목요일');
		expect(stamp(at)).toBe('8월 9일 18시');
		expect(dayText(30 * DAY)).toBe('8월 15일 수요일');
		expect(Y[at - 1]).toBe(740);
	});
});

describe('홀트-윈터스', () => {
	it('무늬와 기울기를 끄면 SciPy lfilter 의 지수평활과 같다', () => {
		const st: State = { level: 0, slope: 0, season: new Float64Array(1) };
		for (let t = 0; t < WEEK; t++) st.level += Y[t] / WEEK;
		const out: number[] = [];
		for (let t = WEEK; t < HOURS; t++) { update(st, Y[t], 0, { alpha: 0.3, beta: 0, gamma: 0 }); out.push(st.level); }
		expect(out[0]).toBeCloseTo(977.2625, 6);
		expect(out[99]).toBeCloseTo(805.991559035197, 6);
		expect(out.at(-1)).toBeCloseTo(928.3841724335533, 6);
	});

	const REF: [number, number, number, number, number[], number[], number, number][] = [
		[WEEK, 0.3025, 667.331, -0.331055, [732.0, 664.511, 1214.924], [2082.191, 1773.624, 1001.8, 1476.041, 873.165], 285.9608, 92.6072],
		[DAY, 0.04, 949.1921, -0.066026, [1009.429, 580.999, 1205.802], [2027.262, 1763.695, 1045.845, 1524.861, 1036.337], 156.5876, 120.0226],
		[WEEK, 1, 312.66, -0.685246, [732.0, 650.93, 1073.856], [1777.217, 1528.432, 614.983, 1150.363, 524.722], 538.1161, 72.4312]
	];
	it.each(REF)('되풀이 %i시간, α=%d 의 높이·기울기·예측이 NumPy 와 같다', (m, a, level, slope, said, far, e7, e1) => {
		const r = run(a, m), f = ahead(r, at, WEEK);
		expect(r.level[at - 1]).toBeCloseTo(level, 3);
		expect(r.slope[at - 1]).toBeCloseTo(slope, 5);
		[168, 300, 593].forEach((t, k) => expect(r.said[t]).toBeCloseTo(said[k], 2));
		[0, 1, 23, 100, 167].forEach((h, k) => expect(f[h]).toBeCloseTo(far[k], 2));
		expect(miss(f, truth(at))).toBeCloseTo(e7, 3);
		expect(miss(r.said.subarray(WEEK, at), Y.slice(WEEK, at))).toBeCloseTo(e1, 3);
	});

	it('높이는 지난 값에 α, α(1−α), α(1−α)² … 를 곱해 더한 것이다', () => {
		const a = 0.3, r = smooth(Y, WEEK, { alpha: a, beta: 0, gamma: 0.3 }), t = at - 1;
		let s = 0, w = 0;
		for (let k = 0; k <= t - WEEK; k++) { s += a * (1 - a) ** k * r.bare[t - k]; w += a * (1 - a) ** k; }
		expect(s + (1 - w) * r.level[WEEK - 1]).toBeCloseTo(r.level[t], 6);
		// 최근 memory(α) 개의 몫이 90%를 넘고, 하나 적으면 못 넘는다
		for (const q of [0.01, 0.1, 0.3025, 0.81]) { const n = memory(q); expect(1 - (1 - q) ** n).toBeGreaterThanOrEqual(0.9); expect(1 - (1 - q) ** (n - 1)).toBeLessThan(0.9); }
	});
});

describe('쪽에 적은 말이 맞는가', () => {
	const nows = Array.from({ length: 85 }, (_, k) => (16 * 3 + k) * 8).filter((n) => n <= 35 * DAY && n >= 16 * DAY);
	it('α를 키우면 한 시간 앞은 늘 좋아지고, 일주일 앞은 대개 나빠진다', () => {
		const small = run(0.01), big = run(0.9025);
		let worse = 0;
		for (const n of nows) {
			expect(miss(big.said.subarray(WEEK, n), Y.slice(WEEK, n))).toBeLessThan(miss(small.said.subarray(WEEK, n), Y.slice(WEEK, n)));
			if (miss(ahead(big, n, WEEK), truth(n)) > miss(ahead(small, n, WEEK), truth(n))) worse++;
		}
		expect(nows.length).toBe(58);
		expect(worse).toBeGreaterThan(nows.length * 0.75); // 58번 가운데 45번
	});
	it('처음 화면(8월 9일 18시)에서는 α를 올릴수록 일주일 예측이 나빠진다', () => {
		const e = [0.09, 0.3025, 0.49, 0.81, 1].map((a) => week(a, at));
		for (let i = 1; i < e.length; i++) expect(e[i]).toBeGreaterThan(e[i - 1]);
		expect(e[4]).toBeGreaterThan(3.5 * miss(lastWeek(at), truth(at)));
	});
	it('해 보기에 적은 결과', () => {
		expect(week(0, 16 * DAY)).toBeGreaterThan(1.3 * week(0.01, 16 * DAY)); // 한발 늦음
		expect(week(0.04, 21 * DAY)).toBeLessThan(week(0.04, 21 * DAY, DAY) / 2); // 하루 무늬로는 두 배 넘게 빗나감
		const storm = [0, 0.01, 0.09, 0.3025, 1].map((a) => week(a, 35 * DAY)); // 태풍 주는 어떤 α 로도
		expect(Math.min(...storm, miss(lastWeek(35 * DAY), truth(35 * DAY)))).toBeGreaterThan(250);
	});
	it('일주일 앞은 α를 가장 잘 골라도 지난주 값 그대로와 비슷하다', () => {
		const all = Array.from({ length: 225 }, (_, k) => WEEK + 3 * k);
		const copy = all.reduce((s, n) => s + miss(lastWeek(n), truth(n)), 0) / all.length;
		const best = Math.min(...[0, 0.0025, 0.01, 0.0225, 0.04].map((a) => { const r = run(a); return all.reduce((s, n) => s + miss(ahead(r, n, WEEK), truth(n)), 0) / all.length; }));
		expect(Math.abs(best / copy - 1)).toBeLessThan(0.03);
	});
});
