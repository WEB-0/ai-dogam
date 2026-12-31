import { describe, expect, test } from 'vitest';
import { COUNTS, DAYS, from, LINED, REST } from '../src/sims/gradient-boosting/days';
import { answer, boost, errors, lineUp, tips } from '../src/worlds/trees/regress';

const learn = (rate: number) => boost(LINED, COUNTS, 100, rate, { leaves: 4 });
const temps = DAYS.map((d) => d.temp), T = REST.map((d) => d.temp), Y = REST.map((d) => d.count);

describe('그래디언트 부스팅', () => {
	/* scikit-learn 1.10 GradientBoostingRegressor(n_estimators=100, max_leaf_nodes=4, max_depth=None) 에 같은 50일을 준 값.
	   기준값에 딱 걸리지 않는 기온 열 곳에서 여섯 그루와 백 그루의 답을 견준다 */
	const at = [-14.03, -5.03, 3.97, 9.47, 14.23, 17.03, 22.03, 26.03, 31.03, 33.7];
	const REF: [number, number[], number[], number[]][] = [
		[0.05, [9486.8388, 8073.912, 3681.8891], [14552.571, 14552.571, 14552.571, 17610.55, 17610.55, 15446.986, 19550.044, 19550.044, 18411.994, 18411.994], [4495.416, 5847.322, 7718.845, 19980.796, 10546.267, 12390.294, 28538.001, 26461.794, 19867.008, 19774.59]],
		[0.3, [7876.4937, 4581.1879, 1843.6446], [7190.428, 7190.428, 8257.426, 18850.419, 13958.273, 11492.164, 26418.209, 25184.025, 20872.425, 20872.425], [3186.215, 6212.717, 7641.58, 22559.698, 3524.424, 4970.454, 33784.94, 26302.234, 20096.615, 18451.107]],
		[1, [5368.8848, 2956.4525, 1812.2], [5173.069, 5173.069, 7570.319, 20168.774, 3268.742, 5784.621, 31396.651, 26374.891, 19139.859, 19139.859], [3113, 6453, 7711, 22707, 3034, 4522, 34360, 26398, 20009, 18363]]
	];
	test('비율 셋에서 답과 틀린 정도가 scikit-learn 과 같다', () => {
		for (const [rate, seen, six, all] of REF) {
			const b = learn(rate), e = errors(b, rate, temps, COUNTS);
			[1, 6, 100].forEach((m, k) => expect(e[m]).toBeCloseTo(seen[k], 1));
			at.forEach((t, k) => { expect(answer(b, 6, rate, t)).toBeCloseTo(six[k], 2); expect(answer(b, 100, rate, t)).toBeCloseTo(all[k], 2); });
		}
	});
	test('나무마다 네 구간이고, 구간의 답은 거기 든 날들의 남은 오차의 평균이다', () => {
		const b = learn(0.3);
		for (const m of [0, 1, 5, 40]) {
			const leaf = tips(b.roots[m]); expect(leaf.length).toBe(4);
			for (const l of leaf) { let s = 0; for (let i = l.a; i < l.b; i++) s += b.left[m][i]; expect(l.v).toBeCloseTo(s / (l.b - l.a), 6); }
			LINED.who.forEach((i, k) => expect(b.left[m][k]).toBeCloseTo(COUNTS[i] - answer(b, m, 0.3, temps[i]), 6));
		}
	});
	test('글에 적은 숫자', () => {
		const say = (rate: number) => { const f = errors(learn(rate), rate, T, Y), low = f.indexOf(Math.min(...f)); return { low, best: Math.round(f[low] / 100) * 100, end: Math.round(f[100] / 100) * 100 }; };
		expect(say(0.3)).toEqual({ low: 6, best: 6300, end: 7900 });
		expect(say(1)).toMatchObject({ low: 2, best: 6800 });
		expect(say(0.05)).toMatchObject({ low: 46, best: 6300 });
		const wet = DAYS.find((d) => d.date === '2018-05-12')!; expect([wet.rain, wet.temp]).toEqual([31.5, 14.2]);
		expect(Math.round(answer(learn(0.3), 100, 0.3, 14.2) / 100)).toBe(35);
		expect(Math.max(...temps)).toBe(31.2);
		for (const m of [1, 6, 100]) expect(answer(learn(0.3), m, 0.3, 31.3)).toBe(answer(learn(0.3), m, 0.3, 40));
	});
	test('한 주에 하루씩 고르는 일곱 가지 모두에서 틀린 정도는 줄었다가 다시 늘고, 일곱째 날부터 고른 것이 평균에 가장 가깝다', () => {
		const all = Array.from({ length: 7 }, (_, s) => { const { days, rest } = from(s), b = boost(lineUp(days.map((d) => d.temp)), days.map((d) => d.count), 100, 0.3, { leaves: 4 }); return errors(b, 0.3, rest.map((d) => d.temp), rest.map((d) => d.count)); });
		for (const f of all) { const low = Math.min(...f); expect(f.indexOf(low)).toBeGreaterThan(2); expect(f.indexOf(low)).toBeLessThan(11); expect(f[100] / low).toBeGreaterThan(1.1); }
		const mid = all[0].map((_, m) => all.reduce((s, f) => s + f[m], 0) / 7), gap = all.map((f) => f.reduce((s, v, m) => s + (v - mid[m]) ** 2, 0));
		expect(gap.indexOf(Math.min(...gap))).toBe(6);
	});
});
