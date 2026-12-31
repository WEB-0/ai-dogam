import { expect, test } from 'vitest';
import { ASIDE, CROSS, FIRST, fix, GAP, HOME, INTRUDER, misses, room, run, scatter, seat, shuffled, type Line, type Seat } from '../src/sims/perceptron/algo';

const at = (s: readonly Seat[], gap: number) => s.map((q) => seat(q, gap));
const deg = (w: Line) => (Math.atan2(w.b, w.a) * 180) / Math.PI;

/* scikit-learn 1.10 Perceptron(shuffle=False, tol=None, eta0=1) 에 같은 점을 같은 차례로 넣어 얻은 가중치와 편향,
   SciPy SLSQP 로 푼 가장 넉넉한 선의 γ */
const REF = [
	[HOME, 0.6, 220, false, [3.1, 1.13, 0], 0.306399],
	[HOME, 0.2, 5, false, [3.79, 2.17, 0], 0.110758],
	[HOME, 1.4, 7, false, [3.28, 1.95, 0], 0.711756],
	[HOME, 0.6, 220, true, [3.26, 1.41, 0], 0.312137],
	[ASIDE, 1, 9, true, [4.05, 1.71, -3], 0.426797]
] as const;
test('멈춘 선이 scikit-learn 의 퍼셉트론과 같고, γ 가 SciPy 로 푼 값과 같다', () => {
	for (const [s, gap, seed, slide, w, g] of REF) {
		const r = run(at(s, gap), shuffled(20, seed), slide);
		expect(r.done).toBe(true);
		[r.w.a, r.w.b, r.w.c].forEach((v, i) => expect(v).toBeCloseTo(w[i], 5));
		expect(room(at(s, gap), slide).g).toBeCloseTo(g, 5);
	}
});
test('다 맞히는 선이 있으면 언제나 (R/γ)² 번 안에 멈춘다', () => {
	let n = 0, worst = 0;
	for (let seed = 1; seed <= 40; seed++) for (const gap of [0.1, 0.3, 0.6, 1.2, 2]) for (const slide of [false, true]) {
		const d = at(scatter(seed), gap), { R, g } = room(d, slide);
		for (let o = 1; o <= 10; o++) { const r = run(d, shuffled(20, o), slide, 20000); expect(r.done).toBe(true); expect(misses(r.w, d)).toBe(0); expect(r.fixes).toBeLessThanOrEqual((R / g) ** 2); worst = Math.max(worst, r.fixes / (R / g) ** 2); n++; }
	}
	console.log(`${n}번 모두 한계 안. 한계에 가장 가까웠던 때 ${(100 * worst).toFixed(0)}%`);
});
test('섞인 자리에서는 멈추지 않는다', () => {
	for (const s of [INTRUDER, CROSS]) for (const slide of [false, true]) {
		const d = at(s, GAP); expect(room(d, slide).g).toBeLessThan(1e-3);
		for (let o = 1; o <= 20; o++) expect(run(d, shuffled(d.length, o), slide, 3000).done).toBe(false);
	}
	/* 엇갈린 네 점: 방향과 자리를 촘촘히 바꾼 모든 선을 대 보아도 하나는 틀린다 */
	const d = at(CROSS, GAP); let best = 4;
	for (let a = 0; a < 720; a++) for (let c = -4; c <= 4; c += 0.02) best = Math.min(best, misses({ a: Math.cos((a * Math.PI) / 360), b: Math.sin((a * Math.PI) / 360), c }, d));
	expect(best).toBe(1);
	expect(Math.min(...run(d, shuffled(4, 2), true, 40).rest)).toBe(1);
	/* 한쪽으로 몰린 두 무리: 가운데를 지나는 선으로는 안 되고, 밀 수 있으면 된다 */
	expect(room(at(ASIDE, 1), false).g).toBeLessThan(1e-3);
	expect(run(at(ASIDE, 1), shuffled(20, 9), true).done).toBe(true);
});
test('해 보기에 쓰는 점은 모두 그림 테두리 안에 들어온다', () => {
	/* 그림은 가로 ±4.3칸, 세로 ±3.25칸이고 점의 반지름은 휴대전화에서 0.17칸쯤이다 */
	for (const [s, gap] of [[HOME, GAP], [HOME, 1.4], [INTRUDER, GAP], [CROSS, GAP], [ASIDE, 1]] as const) for (const p of at(s, gap)) { expect(Math.abs(p.x)).toBeLessThan(4.3 - 0.17); expect(Math.abs(p.y)).toBeLessThan(3.25 - 0.17); }
});
test('소수 둘째 자리까지 적은 식의 덧셈이 어긋나지 않는다', () => {
	const cents = (v: number) => Math.round(v * 100), d = at(ASIDE, 1); let w: Line = { a: 0, b: 0, c: 0 };
	for (let i = 0; i < 400; i++) { const p = d[i % 20], q = fix(w, p, true); expect(cents(w.a) + p.t * cents(p.x)).toBe(cents(q.a)); expect(cents(w.b) + p.t * cents(p.y)).toBe(cents(q.b)); w = q; }
});
test('글에 적은 숫자', () => {
	const r = run(at(HOME, GAP), shuffled(20, FIRST), false);
	expect(r.rest).toEqual([9, 1, 7, 1, 4, 1, 2, 0]);
	const { R, g } = room(at(HOME, GAP), false); expect(Math.floor((R / g) ** 2)).toBe(93);
	/* 보는 순서만 바꿔 열 번 */
	const ten = Array.from({ length: 10 }, (_, i) => run(at(HOME, 1.4), shuffled(20, i + 1), false));
	expect(ten.every((t) => t.done && misses(t.w, at(HOME, 1.4)) === 0)).toBe(true);
	const a = ten.map((t) => deg(t.w)); expect(Math.round(Math.max(...a) - Math.min(...a))).toBe(33);
	/* 세모 하나를 동그라미 속에: 나머지를 거의 다 틀리게 할 때가 있다 */
	const m = run(at(INTRUDER, GAP), shuffled(20, FIRST), false, 60).rest; expect(Math.max(...m)).toBeGreaterThanOrEqual(18); expect(Math.min(...m)).toBe(1);
	/* 틈이 좁을수록 많이 고친다 */
	const avg = (gap: number) => Array.from({ length: 100 }, (_, k) => run(at(HOME, gap), shuffled(20, k + 1), false, 1000).fixes - 1).reduce((x, y) => x + y) / 100;
	const [n1, n6, n20] = [avg(0.1), avg(0.6), avg(2)]; console.log('틈마다 평균 고친 횟수', n1, n6, n20); expect(n1).toBeGreaterThan(3 * n6); expect(n6).toBeGreaterThan(3 * n20);
});
