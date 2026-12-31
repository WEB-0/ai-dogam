import { describe, expect, it } from 'vitest';
import { COV, FEW, HALVES, INK, MANY, MEAN, TOTAL, many } from '../src/sims/pca/data.ts';
import { along, cloud, fitted, misses, missed, shadows, split, spread, turn, whole, widest, wrap } from '../src/sims/pca/algo.ts';
import { project, rebuild } from '../src/worlds/dimension/pca.ts';
import { DIM, sheet, TONE } from '../src/worlds/dimension/digits.ts';

/* 견준 값은 모두 scikit-learn 1.10 의 PCA 와 LinearRegression 에서 얻었다 (분산은 n 으로 나눈 것으로 맞춤) */
const q = cloud(INK);
const three = FEW.y.map((d) => d === 3);

describe('평면의 점 56개', () => {
	it('가운데와 주성분이 scikit-learn PCA 와 같다', () => {
		expect(FEW.n).toBe(56);
		expect([q.mx, q.my]).toEqual([expect.closeTo(5.63571429, 6), expect.closeTo(6.96071429, 6)]);
		expect(widest(q)).toBeCloseTo(51.0797, 3);
		expect(spread(q, widest(q))).toBeCloseTo(4.42251286, 5);
		expect(spread(q, widest(q) + 90)).toBeCloseTo(1.11665239, 5);
		expect(spread(q, widest(q)) / whole(q)).toBeCloseTo(0.79840782, 6);
	});
	it('회귀 직선이 scikit-learn LinearRegression 과 같다', () => {
		expect(fitted(q)).toBeCloseTo(33.7157, 3);
		expect(missed(q, fitted(q))).toBeCloseTo(2.03946595, 5);
	});
	it('모든 각도를 재 보아도 더 넓거나 덜 벗어난 직선은 없다', () => {
		let wide = 0, near = 0;
		for (let k = 0; k < 18000; k++) { const d = k / 100; if (spread(q, d) > spread(q, wide)) wide = d; if (d !== 90 && missed(q, d) < missed(q, near)) near = d; }
		expect(Math.abs(wide - widest(q))).toBeLessThan(0.011);
		expect(Math.abs(near - fitted(q))).toBeLessThan(0.011);
	});
	it('퍼진 정도와 직선까지 거리 제곱의 평균을 더하면 늘 같다', () => {
		for (const d of [0, 17, 51, 90, 118, 141, 179]) {
			const u = [Math.cos((d * Math.PI) / 180), Math.sin((d * Math.PI) / 180)];
			const far = q.pts.reduce((s, p) => s + (-(p[0] - q.mx) * u[1] + (p[1] - q.my) * u[0]) ** 2, 0) / q.pts.length;
			expect(spread(q, d) + far).toBeCloseTo(whole(q), 9);
		}
		expect(whole(q)).toBeCloseTo(5.54, 2);
	});
	it('글에 쓴 숫자: 118도에서 29%, 가장 좁은 방향에서 51장, 가장 넓은 방향에서 31장', () => {
		expect(Math.round((spread(q, 118) / whole(q)) * 100)).toBe(29);
		expect(split(shadows(q, wrap(widest(q) + 90)), three)).toBe(51);
		expect(split(shadows(q, widest(q)), three)).toBe(31);
		/* 3은 왼쪽, 6은 오른쪽 */
		const v = shadows(q, wrap(widest(q) + 90)), avg = (on: boolean) => v.filter((_, i) => three[i] === on).reduce((s, x) => s + x, 0) / 28;
		expect(avg(true)).toBeLessThan(-0.5); expect(avg(false)).toBeGreaterThan(0.5);
	});
	it('기준을 모두 해 보는 split 이 맞다', () => {
		expect(split([1, 2, 3, 4], [true, true, false, false])).toBe(4);
		expect(split([1, 2, 3, 4], [false, true, false, true])).toBe(3);
		expect(split([1, 1, 1, 1], [true, false, true, true])).toBe(3);
		expect(misses(q, 0)[0]).toBeCloseTo(INK[0][1] - q.my, 12);
	});
});

describe('조금씩 돌리기', () => {
	it('어디서 시작해도 가장 넓은 방향에 닿는다', () => {
		for (const from of [0, 25, 70, 118, 140.5, 160]) {
			let u = [Math.cos((from * Math.PI) / 180), Math.sin((from * Math.PI) / 180)] as ArrayLike<number>;
			let last = 0;
			for (let k = 0; k < 400; k++) { [u] = turn([q.a, q.b, q.b, q.c], [u], 0.07); const now = along([q.a, q.b, q.b, q.c], u); expect(now).toBeGreaterThanOrEqual(last - 1e-9); last = now; }
			expect(wrap((Math.atan2(u[1], u[0]) * 180) / Math.PI)).toBeCloseTo(widest(q), 2);
		}
	});
});

describe('64칸을 모두 쓴 400장', () => {
	const p = many();
	it('분산이 scikit-learn PCA 와 같다', () => {
		expect(MANY.n).toBe(400);
		const ref = [0.40822357, 0.31315925, 0.29857185, 0.24259973, 0.23119439, 0.16712156];
		ref.forEach((v, k) => expect(p.values[k]).toBeCloseTo(v, 6));
		expect(TOTAL).toBeCloseTo(3.19993142, 5);
		const kept = (n: number) => p.values.slice(0, n).reduce((s, v) => s + v, 0) / p.total;
		expect([kept(2), kept(10), kept(20)]).toEqual([expect.closeTo(0.2254, 4), expect.closeTo(0.6691, 4), expect.closeTo(0.8585, 4)]);
	});
	it('처음 세 장의 자리가 scikit-learn 과 같다 (방향의 부호는 어느 쪽이든 맞다)', () => {
		const Z = project(MANY.X, MANY.n, MEAN, p.axes[0], p.axes[1]);
		[[0.29861, 0.442607], [0.828927, 0.388321], [0.483836, 0.871291]].forEach(([a, b], i) => { expect(Math.abs(Z[2 * i])).toBeCloseTo(a, 4); expect(Math.abs(Z[2 * i + 1])).toBeCloseTo(b, 4); });
	});
	it('되살린 그림의 오차가 scikit-learn 과 같고 64개면 원래대로 돌아온다', () => {
		const err = (k: number) => { let s = 0; for (let i = 0; i < MANY.n; i++) { const x = sheet(MANY, i), r = rebuild(x, MEAN, p.axes.slice(0, k)); for (let j = 0; j < DIM; j++) s += (x[j] - r[j]) ** 2 / MANY.n; } return s; };
		expect(err(2)).toBeCloseTo(2.47854860, 5);
		expect(err(10)).toBeCloseTo(1.05874162, 5);
		expect(err(25)).toBeCloseTo(0.28651470, 5);
		expect(err(64)).toBeLessThan(1e-12);
	});
	it('위쪽·아래쪽 잉크에서 시작해 돌리면 6.4%에서 22.5%까지 오르고 주성분 평면에 닿는다', () => {
		const kept = (U: readonly Float64Array[]) => (along(COV, U[0]) + along(COV, U[1])) / TOTAL;
		let U: Float64Array[] = HALVES, last = kept(U);
		expect(last).toBeCloseTo(0.064, 3);
		for (let k = 0; k < 160; k++) { U = turn(COV, U, Math.min(1000, 0.15 * 1.12 ** k)); expect(kept(U)).toBeGreaterThan(last - 1e-9); last = kept(U); }
		expect(last).toBeCloseTo(0.2254, 4);
		/* 두 방향이 만드는 평면이 같은지: 주성분을 그 평면에 내려도 길이가 1 */
		for (const a of p.axes.slice(0, 2)) expect(U.reduce((s, u) => s + u.reduce((t, v, i) => t + v * a[i], 0) ** 2, 0)).toBeGreaterThan(0.999);
	});
	it('0과 1은 지도에서 갈라지고 3과 8은 섞인다', () => {
		const Z = project(MANY.X, MANY.n, MEAN, p.axes[0], p.axes[1]);
		const right = (set: number[]) => { const ids = MANY.y.flatMap((d, i) => (set.includes(d) ? [i] : [])); return ids.filter((i) => { const near = ids.filter((j) => j !== i).sort((a, b) => Math.hypot(Z[2 * a] - Z[2 * i], Z[2 * a + 1] - Z[2 * i + 1]) - Math.hypot(Z[2 * b] - Z[2 * i], Z[2 * b + 1] - Z[2 * i + 1])).slice(0, 5); return near.filter((j) => MANY.y[j] === MANY.y[i]).length > 2; }).length / ids.length; };
		expect(right([0, 1])).toBe(1);
		expect(right([3, 8])).toBeLessThan(0.6);
	});
});

it('숫자 둘이 한 색을 나눠 쓰는 짝은 다섯 쌍이고, 열 가지가 모두 색을 받는다', () => {
	const by = new Map<string, number[]>();
	TONE.forEach((t, d) => by.set(t, [...(by.get(t) ?? []), d]));
	expect([...by.values()].map((v) => v.join('')).sort()).toEqual(['07', '18', '25', '34', '69']);
});
