import { describe, expect, it } from 'vitest';
import { ahead, back, fix, parts, shake, slope, type Case, type W } from '../src/sims/backprop/algo.ts';
import { rng } from '../src/kit/rng.ts';

/* PyTorch 2.15 autograd 로 얻은 값 (배정밀도). 같은 가중치와 점을 넣고 L.backward() */
const TORCH = [
	{ w: [0.3, -1.9, 0.2, -0.6, 1.6, -1.5], x: [0.8, -0.6], t: -1, h: [0.880951268, 0.4777000122], y: 0.5998878795, L: 1.2798206134, dy: 1.5998878795, dh: [1.6386295666, -1.5362152186], dw: [0.2935439214, -0.220157941, -0.9485240408, 0.7113930306, 0.9022204966, 0.4892333524] },
	{ w: [3, -3, 0.2, -0.6, 1.6, -1.5], x: [0.8, -0.6], t: -1, h: [0.9995503665, 0.4777000122], y: 0.7077846209, L: 1.4582641557, dy: 1.7077846209, dh: [1.3636070819, -1.2783816393], dw: [0.000980777, -0.0007355828, -0.789326719, 0.5919950392, 0.851871224, 0.4071219498] },
	{ w: [0.5, -0.5, 0.5, -0.5, 0.7, 0.7], x: [0.8, -0.6], t: -1, h: [0.6043677771, 0.6043677771], y: 0.6890343442, L: 1.4264185079, dy: 1.6890343442, dh: [0.6209940335, 0.6209940335], dw: [0.3153355986, -0.2365016989, 0.3153355986, -0.2365016989, 0.5361554052, 0.5361554052] },
	{ w: [-1.2, 0.7, 2.1, -0.4, -0.9, 1.3], x: [0.35, 1.4], t: 1, h: [0.5079774329, 0.1732351578], y: -0.2279006504, L: 0.7538700036, dy: -1.2279006504, dh: [1.0477125711, -1.5133626026], dw: [0.2720758935, 1.088303574, -0.5137810844, -2.0551243376, -0.5913492692, -0.2016673918] }
] as const;
/* torch.optim.SGD(lr=0.2) 로 서른 번 고친 동안의 틀린 정도 */
const SGD = [1.27982061, 0.72149501, 0.26139232, 0.12625371, 0.08093137, 0.0591011, 0.04637929, 0.03808545, 0.03226522, 0.02796276, 0.02465674, 0.02203919, 0.01991673, 0.01816195, 0.01668754, 0.0154317, 0.01434949, 0.01340744, 0.01258015, 0.01184798, 0.0111955, 0.01061046, 0.01008297, 0.00960499, 0.00916989, 0.00877218, 0.00840727, 0.00807128, 0.00776091, 0.00747337, 0.00720623];
const near = (a: readonly number[], b: readonly number[], d = 8) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], d));

describe('역전파', () => {
	it('PyTorch autograd 와 값, 틀린 정도, 칸과 선의 탓이 모두 같다', () => {
		for (const r of TORCH) {
			const a = ahead(r.w, r), b = back(r.w, r, a);
			near(a.h, r.h); near([a.y, a.L, b.y], [r.y, r.L, r.dy]); near(b.h, r.dh); near(b.w, r.dw);
		}
	});
	it('고치기를 되풀이하면 torch.optim.SGD 와 같은 길을 간다', () => {
		const c: Case = TORCH[0]; let w: W = TORCH[0].w; const L: number[] = [];
		for (let k = 0; k < SGD.length; k++) { const a = ahead(w, c); L.push(a.L); w = fix(w, back(w, c, a), 0.2); }
		near(L, SGD, 7);
	});
	it('아무 가중치에서나 살짝 흔들어 잰 기울기(중앙 차분)와 같고, 선의 탓은 늘 세 숫자의 곱이다', () => {
		const r = rng(5);
		for (let n = 0; n < 300; n++) {
			const w = Array.from({ length: 6 }, () => r.range(-3, 3)), c: Case = { x: [r.range(-2, 2), r.range(-2, 2)], t: r.pick([1, -1]) }, a = ahead(w, c), b = back(w, c, a);
			for (let i = 0; i < 6; i++) {
				const L = (d: number) => ahead(w.map((v, j) => (j === i ? v + d : v)), c).L;
				expect(b.w[i]).toBeCloseTo((L(1e-5) - L(-1e-5)) / 2e-5, 6);
				const p = parts(i, c, a, b); expect(p.from * p.slope * p.into).toBeCloseTo(b.w[i], 12);
			}
			for (const k of [0, 1]) expect(b.h[k]).toBeCloseTo(b.y * slope(a.y) * w[4 + k], 12);
		}
	});
	it('화면의 표: 0.01 키워 잰 값은 앞으로 7번 계산해야 나오고, 탓과 0.004 안에서 맞는다', () => {
		const c: Case = TORCH[0], w = TORCH[0].w, s = shake(w, c), b = back(w, c, ahead(w, c));
		expect(s.passes).toBe(7);
		s.g.forEach((v, i) => expect(Math.abs(v - b.w[i])).toBeLessThan(0.004));
	});
	it('해 보기에 쓴 이야기: 들어온 값 0, 꽉 눌린 칸, 똑같이 시작한 두 칸', () => {
		const run = (w: W, x: [number, number], n: number) => { const c: Case = { x, t: -1 }; for (let k = 0; k < n; k++) w = fix(w, back(w, c, ahead(w, c)), 0.2); return { w, b: back(w, c, ahead(w, c)), a: ahead(w, c) }; };
		const z = run([0.3, -1.9, 0.2, -0.6, 1.6, -1.5], [0, -0.6], 0); expect(z.b.w[0]).toBeCloseTo(0, 12); expect(z.b.w[2]).toBeCloseTo(0, 12); expect(Math.abs(z.b.w[3])).toBeGreaterThan(0.5);
		const f = run([3, -3, 0.2, -0.6, 1.6, -1.5], [0.8, -0.6], 0); expect(Math.abs(f.b.h[0])).toBeGreaterThan(1.3); expect(Math.abs(f.b.w[0])).toBeLessThan(0.002);
		const e = run([0.5, -0.5, 0.5, -0.5, 0.7, 0.7], [0.8, -0.6], 30); expect(e.w[0]).toBe(e.w[2]); expect(e.w[1]).toBe(e.w[3]); expect(e.w[4]).toBe(e.w[5]);
	});
});
