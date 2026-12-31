import { expect, test } from 'vitest';
import { at, best, flat, goal, grad, learn, loss, plain, prepare, ray, right, shares, tie, type Fit } from '../src/sims/softmax/algo';
import { PENGUINS } from '../src/data/penguins';
import { softmax } from '../src/kit/math';
import { rng } from '../src/kit/rng';

const task = prepare(PENGUINS.map((p) => [p[1], p[2]] as const), PENGUINS.map((p) => p[0]));
const top = best(task), raw = plain(task, top);

/* scikit-learn 1.10 LogisticRegression(C=1, solver='newton-cg', tol=1e-12), 세 종 한꺼번에. 상수는 평균을 0으로 맞춤 */
test('다 배운 가중치가 scikit-learn 과 같다', () => {
	const W = [[-3.1739, 2.43796, 0.08864], [1.08741, 0.90296, 0.63973], [2.08648, -3.34092, -0.72837]];
	top.forEach((w, k) => w.forEach((v, j) => expect(v).toBeCloseTo(W[k][j], 4)));
	expect(loss(task, top)).toBeCloseTo(0.11383, 5); expect(right(task, top)).toBe(328);
});
test('기울기가 수치 미분과 같다', () => {
	const f: Fit = [[0.4, -0.2, 0.1], [-0.3, 0.5, 0.2], [0.7, 0.1, -0.6]], g = grad(task, f);
	f.forEach((w, k) => w.forEach((_, j) => { const nudge = (d: number) => f.map((r, a) => r.map((v, b) => (a === k && b === j ? v + d : v))); expect(g[k][j]).toBeCloseTo((goal(task, nudge(1e-5)) - goal(task, nudge(-1e-5))) / 2e-5, 6); }));
});
test('화면과 같은 걸음으로 배우면 줄기만 하고 몇 초 안에 다 배운다', () => {
	let f = flat(), steps = 0, frames = 0, G = goal(task, f);
	expect(loss(task, f)).toBeCloseTo(Math.log(3), 10); // 배우기 전에는 셋 다 3분의 1
	while (!f.every((w, k) => w.every((v, j) => Math.abs(v - top[k][j]) < 0.02)) && frames < 300) {
		const n = 1 + Math.floor(0.12 * steps ** (2 / 3)); for (let i = 0; i < n; i++) f = learn(task, f);
		steps += n; frames++; const now = goal(task, f); expect(now).toBeLessThan(G); G = now;
	}
	expect(frames).toBeGreaterThan(45); expect(frames).toBeLessThan(200);
});
test('한 종의 점수만 올리면 나머지 둘은 어디서나 내려가고, 둘의 비율은 그대로다', () => {
	const r = rng(3);
	for (let i = 0; i < 500; i++) {
		const z = at(raw, r.range(31, 61), r.range(12.4, 22.2)), k = r.int(3), d = r.range(0.1, 6), p = softmax(z), q = softmax(z.map((v, j) => (j === k ? v + d : v))), [a, b] = [0, 1, 2].filter((j) => j !== k);
		expect(q[k]).toBeGreaterThan(p[k]); expect(q[a]).toBeLessThan(p[a]); expect(q[b]).toBeLessThan(p[b]);
		expect(Math.log(q[a] / q[b])).toBeCloseTo(Math.log(p[a] / p[b]), 8); expect(q[0] + q[1] + q[2]).toBeCloseTo(1, 12);
		expect(softmax(z.map((v) => v + d)).every((v, j) => Math.abs(v - p[j]) < 1e-12)).toBe(true);
	}
});
test('세 점수가 같은 자리와 거기서 뻗는 경계', () => {
	for (const add of [[0, 0, 0], [0, 3, 0], [-2, 1, 4]]) {
		const q = plain(task, top, add), o = tie(q)!, z = at(q, o[0], o[1]);
		expect(Math.max(...z) - Math.min(...z)).toBeLessThan(1e-9);
		for (const [a, b, c] of [[0, 1, 2], [1, 2, 0], [0, 2, 1]]) { const d = ray(q, a, b, c), l = 5 / Math.hypot(...d), y = at(q, o[0] + d[0] * l, o[1] + d[1] * l); expect(y[a]).toBeCloseTo(y[b], 8); expect(y[a]).toBeGreaterThan(y[c]); }
	}
});
test('글에 적은 숫자', () => {
	const z = at(raw, 41.7, 16.1), of = (add: number[]) => shares(softmax(z.map((v, k) => v + add[k])));
	expect(of([0, 0, 0])).toEqual([35, 25, 40]); expect(of([0, 3, 0])).toEqual([6, 87, 7]); expect(of([3, 3, 3])).toEqual([35, 25, 40]);
	expect(Math.exp(3)).toBeCloseTo(20, 0);
	expect(softmax(at(raw, 100, 40))[1]).toBeGreaterThan(0.9999);
	expect(Math.max(...PENGUINS.map((p) => p[1]))).toBe(59.6);
	/* 자료에서 벗어난 자리의 열에 아홉 가까이에서 99%보다 자신 있게 답한다 (scikit-learn: 0.887) */
	let sure = 0, n = 0;
	for (let i = 0; i <= 130; i++) for (let j = 0; j <= 110; j++) { const x = i, y = j / 2; if (x >= 32.1 && x <= 59.6 && y >= 13.1 && y <= 21.5) continue; n++; if (Math.max(...softmax(at(raw, x, y))) > 0.99) sure++; }
	expect(sure / n).toBeCloseTo(0.887, 2);
});
test('나누어 준 퍼센트는 언제나 더해서 100', () => {
	const r = rng(9);
	for (let i = 0; i < 2000; i++) { const p = softmax([r.normal(0, 3), r.normal(0, 3), r.normal(0, 3)]), v = shares(p); expect(v[0] + v[1] + v[2]).toBe(100); v.forEach((x, k) => expect(Math.abs(x - 100 * p[k])).toBeLessThan(1)); }
});
