import { expect, test } from 'vitest';
import { best, flat, grad, learn, line, loss, plain, prepare, prob, right, type Fit } from '../src/sims/logistic/algo';
import { PENGUINS } from '../src/data/penguins';

const wing = PENGUINS.map((p) => p[3]), is = (k: number) => PENGUINS.map((p) => (p[0] === k ? 1 : 0));
const gentoo = prepare(wing.map((v) => [v]), is(2)), chin = prepare(wing.map((v) => [v]), is(1)), both = prepare(PENGUINS.map((p) => [p[3], p[4]]), is(2));

/* scikit-learn 1.10 LogisticRegression(C=np.inf, solver='newton-cholesky', tol=1e-14), 특징은 평균 0 표준편차 1로 맞춤 */
const REF = [
	[gentoo, [8.738919, -3.827608], 0.072153, 334],
	[chin, [-0.495103, -1.465649], 0.481584, 274],
	[both, [7.713101, 3.456025, -4.099984], 0.056747, 334]
] as const;
test('다 배운 곡선이 scikit-learn 과 같다', () => {
	for (const [task, f, L, hits] of REF) {
		const b = best(task);
		b.forEach((v, i) => expect(v).toBeCloseTo(f[i], 4));
		expect(loss(task, b)).toBeCloseTo(L, 5);
		expect(right(task, b)).toBe(hits);
	}
});
test('기울기가 수치 미분과 같다', () => {
	for (const task of [gentoo, chin, both]) for (const at of [flat(task), best(task).map((v) => v * 0.4 + 0.3)]) {
		const g = grad(task, at);
		g.forEach((v, i) => { const up = at.slice(), dn = at.slice(); up[i] += 1e-5; dn[i] -= 1e-5; expect(v).toBeCloseTo((loss(task, up) - loss(task, dn)) / 2e-5, 6); });
	}
});
test('화면과 같은 걸음으로 배우면 손실이 줄기만 하고 몇 초 안에 다 배운다', () => {
	for (const task of [gentoo, chin, both]) {
		const goal = best(task); let f: Fit = flat(task), steps = 0, frames = 0, L = loss(task, f);
		while (!f.every((v, i) => Math.abs(v - goal[i]) < 0.02)) {
			const n = 1 + Math.floor(0.3 * steps ** (2 / 3)); for (let i = 0; i < n; i++) f = learn(task, f, 2);
			steps += n; frames++; const now = loss(task, f); expect(now).toBeLessThan(L); L = now;
			if (frames > 240) break;
		}
		expect(frames).toBeLessThan(200); // 1초에 30번이므로 7초 안
	}
});
test('글에 적은 숫자', () => {
	const g = best(gentoo), P = (v: number) => prob(gentoo, g, [v]);
	const want: Record<number, number> = { 200: 0.01216, 203: 0.07378, 206: 0.34008, 209: 0.76927, 215: 0.99289, 218: 0.99889 };
	for (const v in want) expect(P(Number(v))).toBeCloseTo(want[v], 4);
	const w = plain(gentoo, g); expect(-w.b / w.w[0]).toBeCloseTo(207.065, 2);
	/* 3mm 를 늘렸을 때 가장 많이 오르는 자리에서는 확률이 50%를 가운데 두고 바뀐다 */
	let top = 172; for (let v = 172; v <= 231; v += 0.01) if (P(v + 3) - P(v) > P(top + 3) - P(top)) top = v;
	expect((P(top) + P(top + 3)) / 2).toBeCloseTo(0.5, 2);
	/* 직선: LinearRegression */
	const l = line(wing, is(2)); expect(l.slope).toBeCloseTo(0.0296831, 6); expect(l.at0).toBeCloseTo(-5.60414, 4);
	expect(Math.round(100 * (l.slope * 228 + l.at0))).toBe(116); expect(-l.at0 / l.slope).toBeCloseTo(188.8, 1);
	/* 날개로 턱끈 찾기: 아무도 50%를 넘지 못한다 */
	expect(Math.max(...wing.map((v) => prob(chin, best(chin), [v])))).toBeCloseTo(0.3903, 3);
});
test('특징이 둘이어도 확률이 같은 자리는 곧은 직선이다', () => {
	const f = best(both);
	for (const level of [0.1, 0.5, 0.9]) {
		/* 몸무게마다 확률이 level 이 되는 날개 길이를 이분법으로 찾아 세 점이 한 직선에 놓이는지 본다 */
		const find = (m: number) => { let a = 100, b = 320; for (let i = 0; i < 80; i++) { const c = (a + b) / 2; if (prob(both, f, [c, m]) < level) a = c; else b = c; } return a; };
		expect(find(3000) + find(6000)).toBeCloseTo(2 * find(4500), 6);
	}
});
