import { expect, test } from 'vitest';
import { above, belief, betaCdf, centre, fits, height, total, update, type Belief } from '../src/sims/bayes/algo';
import { rng } from '../src/kit/rng';

/* 바깥 기준: scipy.stats.beta (SciPy 1.18.1) 의 pdf 와 sf.  [a, b, x, 높이, x 오른쪽 넓이] */
const SCIPY: [number, number, number, number, number][] = [
	[2, 6, 0.3, 2.117681999999998, 0.3294172], [2, 6, 0.5, 0.6562500000000002, 0.0625], [2, 6, 0.8, 0.010751999999999994, 0.00037119999999999954],
	[6, 2, 0.5, 0.6562500000000002, 0.9375], [6, 2, 0.8, 2.7525120000000003, 0.42328319999999986], [1, 3, 0.3, 1.47, 0.343], [1, 3, 0.65, 0.3675, 0.042875],
	[9, 9, 0.5, 3.338470458984372, 0.5], [9, 9, 0.65, 1.5699241717059194, 0.0993788586722768], [13, 5, 0.5, 0.47210693359375, 0.9754791259765625], [13, 5, 0.65, 2.640904924939939, 0.7651645734201643],
	[67, 41, 0.5, 0.34038930663798256, 0.9942008989781069], [67, 41, 0.65, 7.180567367072257, 0.2662532247331342], [675, 425, 0.65, 1.2134422909930944, 0.006128839589494447],
	[50, 150, 0.3, 3.38455103991949, 0.05533016548578227], [652, 356, 0.65, 26.01614363259356, 0.4189181358401175]
];
test('높이와 넓이가 SciPy 의 베타 분포와 같다', () => {
	for (const [a, b, x, pdf, sf] of SCIPY) {
		const m: Belief = { a, b, cap: 1 };
		expect(Math.abs(height(m, x) / pdf - 1)).toBeLessThan(1e-8);
		expect(Math.abs(above(m, x) - sf)).toBeLessThan(1e-9);
	}
	expect(betaCdf(0.5, 652, 356) / 2.825754751804451e-21).toBeCloseTo(1, 7);
});
test('못 박은 믿음의 높이, 넓이, 평균이 SciPy 로 센 값과 같다', () => {
	const REF: [number, number, number, number, number][] = [[2, 6, 0.7573994309951995, 0.10253909333333328, 0.228125], [9, 9, 6.655604595808368, 0.6021270206480384, 0.40726470947265636], [67, 41, 34.1619851894082, 0.99966459099605, 0.48449789516507946], [652, 356, 1.3134639260992937, 1, 0.49834764782909485]];
	for (const [a, b, h49, up, mid] of REF) {
		const m: Belief = { a, b, cap: 0.5 };
		expect(height(m, 0.49) / h49).toBeCloseTo(1, 7);
		expect(above(m, 0.4)).toBeCloseTo(up, 8);
		expect(centre(m)).toBeCloseTo(mid, 8);
		expect(above(m, 0.5)).toBe(0);
		expect(height(m, 0.5001)).toBe(0);
	}
});

const N = 4000, grid = Array.from({ length: N }, (_, i) => (i + 0.5) / N);
const norm = (w: number[]) => { const s = w.reduce((p, q) => p + q, 0); return w.map((v) => v / s); };
test('한 번 던질 때마다 곱해서 고친 것과 한꺼번에 센 것이 같다', () => {
	const r = rng(3);
	for (const cap of [1, 0.5]) {
		const m = belief(8, 0.25, cap);
		let w = norm(grid.map((p) => height(m, p))), h = 0, t = 0;
		for (let i = 0; i < 60; i++) {
			const head = r.next() < 0.65;
			if (head) h++; else t++;
			w = norm(w.map((v, k) => v * (head ? grid[k] : 1 - grid[k])));
		}
		const q = update(m, h, t);
		expect(w.reduce((s, v, k) => s + (grid[k] > 0.4 ? v : 0), 0)).toBeCloseTo(above(q, 0.4), 4);
		expect(w.reduce((s, v, k) => s + v * grid[k], 0)).toBeCloseTo(centre(q), 5);
		/* 화면의 식: 처음 믿음 × 들어맞는 정도 ÷ 맞추는 수 = 새 믿음 */
		for (const p of [0.2, 0.45, 0.7]) expect((height(m, p) * fits(p, h, t)) / total(m, h, t)).toBeCloseTo(height(q, p), 8);
	}
});
test('같은 결과를 많이 볼수록 두 사람의 어림이 가까워진다', () => {
	const at = [0, 10, 50, 100, 300, 1000];
	const after100: number[] = [];
	for (let seed = 1; seed <= 200; seed++) {
		const r = rng(seed); let h = 0; const gap: number[] = [], judge: number[] = [];
		for (let n = 0; n <= 1000; n++) {
			if (at.includes(n)) { const A = update(belief(8, 0.25), h, n - h), B = update(belief(8, 0.75), h, n - h); gap.push(centre(B) - centre(A)); judge.push(above(B, 0.5) - above(A, 0.5)); }
			h += r.next() < 0.65 ? 1 : 0;
		}
		for (let i = 1; i < gap.length; i++) expect(gap[i]).toBeLessThan(gap[i - 1]);
		expect(gap[5]).toBeLessThan(0.005);
		expect(judge[0]).toBeCloseTo(0.875, 9);
		expect(judge[4]).toBeLessThan(0.05); // 300번이면 200판 모두 5%p 안
		after100.push(judge[3]);
	}
	after100.sort((a, b) => a - b);
	expect(after100[100]).toBeLessThan(0.01); // 100번에서는 절반이 1%p 안, 열에 아홉이 10%p 안
	expect(after100[180]).toBeLessThan(0.1);
});
test('처음에 0으로 둔 값은 증거가 아무리 쌓여도 0이다', () => {
	for (let seed = 1; seed <= 30; seed++) {
		const r = rng(seed); let h = 0;
		for (let n = 0; n < 1000; n++) h += r.next() < 0.65 ? 1 : 0;
		const m = update(belief(8, 0.25, 0.5), h, 1000 - h);
		expect(above(m, 0.5)).toBe(0);
		expect(centre(m)).toBeGreaterThan(0.49);
		expect(centre(m)).toBeLessThan(0.5);
	}
});
