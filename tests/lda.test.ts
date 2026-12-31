import { expect, test } from 'vitest';
import { across, aim, along, hump, misses, pair, rounded, shadow, widest } from '../src/sims/lda/algo';
import { PENGUINS } from '../src/data/penguins';

const two = pair(PENGUINS.filter((b) => b[0] > 0).map((b) => [b[1], b[2], b[0] === 2 ? 0 : 1] as const)); // 젠투 0, 턱끈 1
const rest = pair(PENGUINS.map((b) => [b[1], b[2], b[0] === 1 ? 1 : 0] as const)); // 나머지 0, 턱끈 1
const wrong = (p: typeof two, d: number) => misses(p, d).filter(Boolean).length;

/* scikit-learn 1.10 LinearDiscriminantAnalysis(priors=[.5,.5]) 의 coef_ 방향과 틀린 수, PCA 의 첫 방향, NumPy 로 셈한 거리와 퍼진 정도 */
test('고른 방향과 숫자가 scikit-learn 과 같다', () => {
	expect(aim(two).deg).toBeCloseTo(100.508, 3); expect(across(two)).toBeCloseTo(68.869, 3); expect(widest(two)).toBeCloseTo(21.866, 3);
	expect(aim(rest).deg).toBeCloseTo(66.015, 3); expect(across(rest)).toBeCloseTo(14.49, 2); expect(widest(rest)).toBeCloseTo(174.465, 3);
	for (const [p, d, gap, wide, score, err] of [[two, 100.508, 3.138, 0.779, 4.031, 5], [two, 68.869, 3.686, 1.909, 1.931, 35], [two, 21.866, 2.514, 3.194, 0.787, 71], [rest, 66.015, 3.94, 1.951, 2.019, 59]] as const) {
		const s = shadow(p, d);
		expect(s.gap).toBeCloseTo(gap, 2); expect(s.wide).toBeCloseTo(wide, 2); expect(s.score).toBeCloseTo(score, 2); expect(wrong(p, d)).toBe(err);
	}
});
test('0.01°씩 모든 방향을 다 비추어 보아도 식이 고른 방향보다 잘 갈라지는 곳이 없다', () => {
	for (const p of [two, rest]) {
		const top = aim(p).deg; let best = 0, at = 0;
		for (let d = 0; d < 180; d += 0.01) { const s = shadow(p, d).score; if (s > best) { best = s; at = d; } }
		expect(Math.abs(at - top)).toBeLessThan(0.011); expect(best).toBeLessThanOrEqual(shadow(p, top).score + 1e-12);
	}
});
test('중심 사이가 가장 먼 방향, 가장 좁게 모이는 방향은 따로 있다', () => {
	const all = Array.from({ length: 1800 }, (_, i) => ({ d: i / 10, ...shadow(two, i / 10) }));
	const far = all.reduce((a, b) => (b.gap > a.gap ? b : a)), thin = all.reduce((a, b) => (b.wide < a.wide ? b : a));
	expect(far.d).toBeCloseTo(68.9, 1); expect(far.gap).toBeCloseTo(3.69, 2); expect(thin.d).toBeCloseTo(102.7, 0); expect(thin.wide).toBeCloseTo(0.77, 2);
});
test('그림자의 거리와 퍼진 정도는 점을 하나씩 비추어 잰 것과 같다', () => {
	for (const d of [0, 40, 100.5, 137]) {
		const [u, v] = along(d), z = [0, 1].map((k) => [...two.x].flatMap((x, i) => (two.g[i] === k ? [u * x + v * two.y[i]] : []))), m = z.map((a) => a.reduce((s, t) => s + t, 0) / a.length), s = shadow(two, d);
		expect(Math.abs(m[0] - m[1])).toBeCloseTo(s.gap, 10); expect(Math.sqrt(z.reduce((t, a, k) => t + a.reduce((q, x) => q + (x - m[k]) ** 2, 0), 0) / two.n)).toBeCloseTo(s.wide, 10); expect((m[0] + m[1]) / 2).toBeCloseTo(s.cut, 10);
		const at = Array.from({ length: 4001 }, (_, i) => m[0] - 20 + i / 100), h = hump(z[0], at);
		expect(h.reduce((a, b) => a + b, 0) / 100).toBeCloseTo(1, 3);
	}
});
test('둥근 무리에서는 두 중심을 잇는 방향이 곧 답이다', () => {
	for (let seed = 1; seed <= 20; seed++) { const p = pair(rounded(two, 1.25, seed)); expect(aim(p).deg).toBeCloseTo(across(two), 6); expect(shadow(p, 10).wide).toBeCloseTo(1.25, 6); expect(p.m[1][0]).toBeCloseTo(two.m[1][0], 8); }
});
