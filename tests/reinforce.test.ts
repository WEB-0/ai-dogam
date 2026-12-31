import { describe, expect, it } from 'vitest';
import { against, ALPHAS, learned, Reinforce } from '../src/sims/reinforce/algo.ts';
import { CARTS, SIZES } from '../src/sims/reinforce/measured.ts';
import { Crew } from '../src/worlds/cartpole/crew.ts';
import { chance, Curve, KNOTS, logit, theta, walk } from '../src/worlds/cartpole/curve.ts';
import { tipped } from '../src/worlds/cartpole/physics.ts';
/* 바깥 기준: log π 의 기울기를 PyTorch 의 자동 미분으로 얻어 따로 짠 REINFORCE(tools/train/pole_curve_ref.py) */
import REF from './reinforce.ref.json';

const HOME = 14, TOTAL = 400;
const mean = (a: readonly number[]) => a.reduce((x, y) => x + y, 0) / a.length;
const far = (a: ArrayLike<number>, b: ArrayLike<number>) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };
const round = (p: Reinforce) => { while (!p.go()); return p; };
const teach = (p: Reinforce, n = TOTAL) => { while (p.out.length < n) p.go(); return p; };
const crew = (alpha: number, from?: number[]) => { const c = new Crew(20, TOTAL, (i) => new Reinforce(i + 1, alpha, from)); c.work(Infinity); const f = c.look(TOTAL).map((x) => x.fate); return [f.filter((x) => x === 'up').length, f.filter((x) => x === 'stuck').length]; };

describe('확률 곡선', () => {
	it('매듭 사이를 곧은 선으로 잇고, 모으는 값이 log 확률을 수치로 미분한 값과 같다', () => {
		const h = [-2, 0.5, 1, -0.3, 2, 0.1, -1], c = new Curve(h), d = 1e-5;
		for (let u = -14; u <= 14; u += 0.37) for (const a of [0, 1]) {
			const v = Math.max(-12, Math.min(12, u)), i = Math.min(5, Math.floor((v + 12) / 4)), t = h[i] + ((h[i + 1] - h[i]) * (v - KNOTS[i])) / 4;
			const p = c.at(u); expect(p).toBeCloseTo(1 / (1 + Math.exp(-t)), 12); expect(chance(h, u)).toBe(p); expect(theta(h, u)).toBeCloseTo(t, 12);
			c.g.fill(0); c.pull(a - p);
			const say = (q: number[]) => { const p = 1 / (1 + Math.exp(-theta(q, u))); return Math.log(a ? p : 1 - p); };
			expect(far(c.g, h.map((_, k) => (say(h.map((x, j) => (j === k ? x + d : x))) - say(h.map((x, j) => (j === k ? x - d : x)))) / (2 * d)))).toBeLessThan(1e-8);
		}
		for (const p of [0.01, 0.3, 0.8]) expect(chance(KNOTS.map(() => logit(p)), 3)).toBeCloseTo(p, 12);
	});
	it('적어 둔 판을 되살리면 걸음 수가 같고 마지막 걸음에서만 넘어져 있다', () => {
		const p = new Reinforce(3, 0.1);
		for (let i = 0; i < 200; i++) { const r = round(p).save().round!, { u, s } = walk(r), t = p.out[p.out.length - 1]; expect(u.length).toBe(r.push.length); expect(u.length * 0.02).toBeCloseTo(t, 9); expect(s.findIndex(tipped)).toBe(t > 9.99 && !tipped(s[u.length]) ? -1 : u.length); }
	});
});

describe('정책 경사', () => {
	it('PyTorch 로 따로 짠 REINFORCE 와 같은 판을 겪고 같은 θ 에 이른다', () => {
		for (const q of REF) { const p = new Reinforce(q.seed, q.alpha); q.theta.forEach((h) => expect(far(round(p).curve.h, h)).toBeLessThan(1e-6)); expect(far(p.out, q.out)).toBeLessThan(1e-9); }
	});
	it('점수 × Σ(a − p) 를 여러 판 평균하면, 버틴 시간의 평균을 θ 로 수치 미분한 값이 된다', () => {
		const N = 8000, run = (h: number[]) => { const p = new Reinforce(9, 0, h), g = new Float64Array(7); while (p.out.length < N) if (p.go()) { const t = p.out[p.out.length - 1]; p.save().sum.forEach((v, k) => (g[k] += (t * v) / N)); } return { g, G: mean(p.out) }; };
		const { g } = run(KNOTS.map(() => 0)), to = (k: number, d: number) => run(KNOTS.map((_, j) => (j === k ? d : 0))).G;
		KNOTS.forEach((_, k) => expect(Math.abs(g[k] - (to(k, 0.5) - to(k, -0.5)))).toBeLessThan(0.03));
		for (const k of [1, 2]) expect(g[k]).toBeLessThan(-0.05);
		for (const k of [4, 5]) expect(g[k]).toBeGreaterThan(0.05);
	}, 120000);
	it('반반으로 밀 때, 일찍 넘어진 판에는 기우는 쪽의 반대로 민 걸음이 60%, 1초 넘게 버틴 판에는 41%쯤 섞여 있다', () => {
		const p = new Reinforce(1, 0), short: number[] = [], long: number[] = [];
		while (p.out.length < 20000) { const r = round(p).save().round!, t = p.out[p.out.length - 1], bad = against(walk(r).u, r.push) / r.push.length; if (t < 0.4) short.push(bad); else if (t > 1) long.push(bad); }
		expect(mean(short)).toBeCloseTo(0.6, 2); expect(Math.abs(mean(long) - 0.41)).toBeLessThan(0.005); expect(Math.abs(mean(p.out) - 0.44)).toBeLessThan(0.01);
	}, 60000);
	it('14번 수레는 0.03에서 156판째에 처음 10초를 버티고, 그 500걸음 가운데 157걸음은 반대로 민 것이다', () => {
		const p = teach(new Reinforce(HOME, 0.03), 156), r = p.save().round!;
		expect(p.out.findIndex((x) => x > 9.99)).toBe(155); expect(r.push.length).toBe(500); expect(against(walk(r).u, r.push)).toBe(157);
		teach(p); expect(learned(p.out)).toBe(210);
		const c = p.curve.h; for (const u of [-8, -4]) expect(chance(c, u)).toBeLessThan(0.02); for (const u of [0, 4, 8, 12]) expect(chance(c, u)).toBeGreaterThan(0.85);
	});
	it('14번 수레는 1에서 다섯째 판의 5.3초를 크게 칭찬받고 굳어, 347판까지 한 번도 1초를 버티지 못한다', () => {
		const p = teach(new Reinforce(HOME, 1), 4), before = Float64Array.from(p.curve.h); round(p);
		expect(p.out[4]).toBeCloseTo(5.32, 9); expect(chance(before, 4)).toBeGreaterThan(0.85); for (const u of [-8, -4, 0]) expect(chance(p.curve.h, u)).toBeLessThan(0.01); expect(chance(p.curve.h, 4)).toBeLessThan(0.3);
		teach(p); expect(Math.max(...p.out.slice(5, 347))).toBeLessThan(1); expect(Math.max(...p.out.slice(347, 355))).toBeGreaterThan(9.99); expect(mean(p.out.slice(-10))).toBeLessThan(0.3);
	});
	it('수레 20대가 0.03에서는 16대 서고 굳지 않으며, 1에서는 12대 굳고 6대 서고, 모두 80%에서 시작하면 한 대도 서지 못한다', () => {
		expect(crew(0.03)).toEqual([16, 0]); expect(crew(1)).toEqual([6, 12]); expect(crew(0.03, KNOTS.map(() => logit(0.8)))[0]).toBe(0);
	}, 120000);
	it('미리 센 값: 크게 고칠수록 굳는 수레가 늘고, 가장 많이 서는 크기는 0.03이다', () => {
		expect(CARTS).toBe(100); expect(SIZES.map((q) => q.alpha)).toEqual(ALPHAS);
		for (let i = 1; i < SIZES.length; i++) expect(SIZES[i].stuck).toBeGreaterThanOrEqual(SIZES[i - 1].stuck);
		expect(SIZES.reduce((a, b) => (b.up > a.up ? b : a)).alpha).toBe(0.03); expect(SIZES[1].stuck).toBe(0); expect(SIZES[4].stuck).toBeGreaterThan(50);
	});
});
