import { describe, expect, test } from 'vitest';
import { height, outside, solve, surface } from '../src/sims/one-class-svm/algo';
import { DAYS, find } from '../src/worlds/verdict/days';
import { rng } from '../src/kit/rng';
/* scikit-learn 1.10 OneClassSVM(gamma = 1/2σ²) 의 score_samples ÷ offset_. days 는 352일을 11일 걸러, free 는 새 자리 여덟 곳 */
import ref from './one-class-svm.ref.json';

const dry = DAYS.filter((q) => !q.wet), wet = DAYS.filter((q) => q.wet);
const SETS: Record<string, typeof DAYS> = { half: dry.filter((_, k) => k % 2 === 0), spring: dry.filter((q) => q.d.date < '2018-06-01') };
const fit = (v: typeof DAYS, nu: number, sigma: number) => solve(v.map((q) => q.x), v.map((q) => q.y), nu, sigma);
const out = (f: ReturnType<typeof fit>, v: typeof DAYS) => v.filter((q) => outside(height(f, q.x, q.y))).length;
const fresh = (k: string) => { const id = new Set(SETS[k].map((q) => q.i)); return dry.filter((q) => !id.has(q.i)); };

describe('원클래스 SVM', () => {
	test('두 가지 배운 날, 폭 네 가지, 비율 네 가지에서 높이와 서포트 벡터의 수가 scikit-learn 과 같다', () => {
		expect(ref.fits.length).toBe(32);
		for (const r of ref.fits) {
			const f = fit(SETS[r.set], r.nu, r.sigma);
			expect(f.sv.length).toBe(r.sv); expect(f.rho).toBeCloseTo(r.rho, 6);
			ref.free.forEach(([x, y], i) => expect(height(f, x, y)).toBeCloseTo(r.free[i], 4));
			DAYS.filter((_, i) => i % 11 === 0).forEach((q, i) => expect(Math.abs(height(f, q.x, q.y) - r.days[i])).toBeLessThan(1e-4));
		}
	});
	test('몫은 0과 한도 사이이고 모두 더하면 1이며, 밖에 남는 날은 νn 보다 많아지지 않는다', () => {
		const r = rng(4);
		for (let t = 0; t < 60; t++) {
			const v = r.shuffle([...DAYS]).slice(0, 40 + r.int(120)), nu = r.range(0.03, 0.6), f = fit(v, nu, r.range(1, 14));
			expect(f.a.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9); expect(Math.max(...f.a)).toBeLessThanOrEqual(f.cap + 1e-12); expect(Math.min(...f.a)).toBeGreaterThanOrEqual(0);
			expect(out(f, v)).toBeLessThanOrEqual(nu * v.length + 1e-9); expect(f.sv.length).toBeGreaterThanOrEqual(nu * v.length - 1e-9);
		}
	});
	test('비율을 높일수록 울타리 안의 땅이 좁아진다. 배우는 날을 스무 번 다르게 골라도 그렇다', () => {
		const area = (f: ReturnType<typeof fit>) => surface(f, 108, 82, (i) => -17.25 + i / 2, (j) => 38.25 - j / 2).filter((h) => h >= 1).length;
		for (let k = 0; k < 20; k++) { const v = rng(100 + k).shuffle([...dry]).slice(0, 152), a = [0.05, 0.15, 0.3, 0.5].map((nu) => area(fit(v, nu, 8))); for (let i = 1; i < a.length; i++) expect(a[i]).toBeLessThan(a[i - 1]); }
	});
	test('화면에 적은 수', () => {
		const count = (k: string, nu: number, sigma: number) => { const f = fit(SETS[k], nu, sigma); return [out(f, SETS[k]), out(f, fresh(k)), out(f, wet), out(f, wet.filter((q) => q.d.rain >= 20))]; };
		expect([dry.length, wet.length, SETS.half.length, SETS.spring.length, wet.filter((q) => q.d.rain >= 20).length]).toEqual([303, 49, 152, 161, 19]);
		expect(count('half', 0.1, 8)).toEqual([9, 17, 27, 16]);
		expect(count('half', 0.5, 8)).toEqual([73, 79, 37, 17]);
		expect(count('spring', 0.1, 8).slice(1, 3)).toEqual([115, 39]);
		expect(count('half', 0.1, 1).slice(0, 2)).toEqual([0, 123]);
		const g = fit(SETS.half, 0.1, 8), light = wet.filter((q) => q.d.rain < 20); expect(g.sv.length).toBe(20); expect([light.length - out(g, light), light.length]).toEqual([19, 30]); // 비가 조금 온 날은 안에 남는 일이 많다
		for (const i of g.sv) expect(height(g, SETS.half[i].x, SETS.half[i].y)).toBeLessThan(1 + 1e-5); // 서포트 벡터는 울타리 위나 밖에만 있다
		const f = fit(SETS.half, 0.1, 8), top = DAYS[find('2018-06-13')]; expect(outside(height(f, top.x, top.y))).toBe(true); expect(Math.max(...DAYS.map((q) => q.y))).toBe(top.y);
	});
});
