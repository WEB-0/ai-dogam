import { expect, test } from 'vitest';
import { rng } from '../src/kit/rng';
import { ask, binomial, crowd, epsilon, guess, missBy, MOST, reach, restore, sayYes, surveys, times } from '../src/sims/differential-privacy/algo';

const mean = (v: readonly number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const bold = (g: number) => g > 0.99 || g < 0.01;

/* 바깥 기준 1: SciPy 의 binom.ppf */
test('이항분포에서 뽑는 수가 SciPy 의 분위수와 같다', () => {
	const u = [0.001, 0.1, 0.37, 0.5, 0.81, 0.999];
	const ref: [number, number, number[]][] = [[30, 0.75, [15, 19, 22, 23, 25, 29]], [70, 0.25, [7, 13, 16, 17, 21, 29]], [70, 0.05, [0, 1, 3, 3, 5, 10]], [600, 0.6, [323, 345, 356, 360, 371, 397]], [1920, 0.6, [1085, 1124, 1145, 1152, 1171, 1218]], [4480, 0.4, [1691, 1750, 1781, 1792, 1821, 1894]], [38400, 0.6, [22743, 22917, 23008, 23040, 23124, 23336]], [89600, 0.4, [35387, 35652, 35791, 35840, 35969, 36293]]];
	for (const [n, p, out] of ref) { const f = binomial(n, p); expect(u.map(f)).toEqual(out); }
	expect([binomial(0, 0.5)(0.4), binomial(9, 0)(0.4), binomial(9, 1)(0.4)]).toEqual([0, 0, 9]);
});

/* 바깥 기준 2: SciPy 로 두 이항분포를 정확히 합쳐 구한 평균 틀림 [n, q, m, 값] */
const EXACT: [number, number, number, number][] = [[100, 0.2, 1, 0.02959], [100, 0.5, 1, 0.068813], [100, 0.8, 1, 0.182038], [400, 0.5, 1, 0.034514], [1600, 0.5, 1, 0.01727], [6400, 0.5, 1, 0.008637], [6400, 0.8, 1, 0.024429], [100, 0.5, 20, 0.015448], [100, 0.5, 4, 0.034514]];
test('조사를 되풀이해 잰 평균 틀림이 정확한 값과 2% 안에서 같다', () => {
	for (const [n, q, m, want] of EXACT) expect(Math.abs(missBy(surveys(n, 0.3 * n, q, m, 40000, 5), 0.3) / want - 1)).toBeLessThan(0.02);
	/* 화면에서 쓰는 200번(씨앗 1)도 7% 안쪽이다 */
	for (const [n, q, m, want] of EXACT) expect(Math.abs(missBy(surveys(n, 0.3 * n, q, m, 200, 1), 0.3) / want - 1)).toBeLessThan(0.07);
});
test('사람을 네 배로 늘리는 것과 네 번 묻는 것은 똑같이 틀림을 반으로 줄인다', () => {
	const at = (n: number, m: number) => missBy(surveys(n, 0.3 * n, 0.5, m, 20000, 9), 0.3);
	expect(at(400, 1) / at(100, 1)).toBeCloseTo(0.5, 1); expect(at(100, 4) / at(100, 1)).toBeCloseTo(0.5, 1);
});

/* 바깥 기준 3: 동전을 하나하나 던지는 조사 자체. 되살린 비율은 치우치지 않고, 화면의 짐작은 실제 비율과 맞는다 */
test('동전을 하나씩 던져 되풀이해도 되살린 비율의 평균은 진짜 비율이다', () => {
	for (const q of [0.2, 0.5, 0.7]) { const raw: number[] = []; for (let s = 1; s <= 250; s++) { const a = ask(crowd(400, s), 120, q, 1); raw.push((a.total / 400 - q / 2) / (1 - q)); } expect(Math.abs(mean(raw) - 0.3)).toBeLessThan(0.01); }
});
test('짐작한 확률만큼 정말 ‘예’이다', () => {
	for (const [q, m] of [[0.5, 1], [0.5, 3], [0.8, 5]]) {
		const all = new Map<number, [number, number]>();
		for (let s = 1; s <= 160; s++) { const a = ask(crowd(400, s), 120, q, m); a.yes.forEach((y, i) => { const o = all.get(y) ?? [0, 0]; o[0]++; o[1] += a.truth[i]; all.set(y, o); }); }
		for (const [y, [n, t]] of all) if (n > 2500) expect(Math.abs(t / n - guess(0.3, q, 2 * y - m))).toBeLessThan(0.03);
	}
});
test('차분 프라이버시의 정의: 답을 어떤 차례로 듣든 두 사실이 그 답을 낼 확률의 비는 e^(mε) 를 넘지 않는다', () => {
	for (const q of [0.1, 0.5, 0.85]) for (const m of [1, 3, 6]) {
		let most = 0;
		for (let bits = 0; bits < 2 ** m; bits++) { let a = 1, b = 1; for (let j = 0; j < m; j++) { const y = (bits >> j) & 1; a *= y ? sayYes(true, q) : 1 - sayYes(true, q); b *= y ? sayYes(false, q) : 1 - sayYes(false, q); } most = Math.max(most, a / b, b / a); }
		expect(most / Math.exp(m * epsilon(q))).toBeCloseTo(1, 9);
		/* 짐작은 띠를 벗어나지 않고, 띠의 끝에 닿을 수 있다 */
		const [lo, hi] = reach(0.3, q, m), g = Array.from({ length: m + 1 }, (_, y) => guess(0.3, q, 2 * y - m));
		expect(Math.min(...g)).toBeCloseTo(lo, 12); expect(Math.max(...g)).toBeCloseTo(hi, 12);
		/* 베이즈 정리로 바로 구한 값 */
		expect(guess(0.3, q, m)).toBeCloseTo((0.3 * sayYes(true, q) ** m) / (0.3 * sayYes(true, q) ** m + 0.7 * sayYes(false, q) ** m), 12);
	}
	expect(times(0.5)).toBe(3); expect(epsilon(0.5)).toBeCloseTo(1.0986, 4); expect(epsilon(1)).toBe(0);
	expect([guess(0.3, 0, 1), guess(0.3, 0, -1), guess(0.3, 1, 1), guess(0.3, 0.05, 20)].map((v) => +v.toFixed(6))).toEqual([1, 0, 0.3, 1]);
});

/* 바깥 기준 4: SciPy 로 구한, 99% 넘게 드러나는 사람 수의 기댓값 */
test('여러 번 물으면 사실이 드러난다. 한 번 물어서는 아무도 드러나지 않는다', () => {
	const open = (q: number, m: number) => mean(Array.from({ length: 300 }, (_, s) => { const a = ask(crowd(100, s + 1), 30, q, m); return a.yes.reduce((t, y) => t + (bold(guess(0.3, q, 2 * y - m)) ? 1 : 0), 0); }));
	for (const [q, m, want] of [[0.5, 1, 0], [0.5, 3, 0], [0.5, 5, 23.83], [0.5, 10, 70.21], [0.5, 20, 94.12], [0.8, 20, 9.32]]) expect(Math.abs(open(q, m) - want)).toBeLessThan(1);
});

/* 화면의 글에 적힌 숫자 */
test('처음 화면과 해 보기의 숫자', () => {
	const c = crowd(100, 1704), a = ask(c, 30, 0.5, 1), z = ask(c, 30, 0.5, MOST), h = ask(c, 30, 0.8, 1);
	expect([a.now, Math.round(100 * restore(a.now / 100, 0.5)!), a.truth[44], a.last[44]]).toEqual([43, 36, 0, 1]);
	expect(z.yes.reduce((t, y) => t + (bold(guess(0.3, 0.5, 2 * y - 20)) ? 1 : 0), 0)).toBe(94);
	/* 드러난 사람 가운데 거꾸로 드러난 사람은 없다 */
	z.yes.forEach((y, i) => { const g = guess(0.3, 0.5, 2 * y - 20); if (bold(g)) expect(g > 0.5).toBe(z.truth[i] === 1); });
	expect(Math.round(100 * restore(h.now / 100, 0.8)!)).toBe(50);
	const wide = surveys(100, 30, 0.8, 1, 200, 1), tight = surveys(6400, 1920, 0.8, 1, 200, 1);
	expect([Math.round(100 * Math.min(...wide)), Math.round(100 * Math.max(...wide))]).toEqual([0, 90]);
	expect(missBy(wide, 0.3)).toBeCloseTo(0.179, 2); expect(missBy(tight, 0.3)).toBeCloseTo(0.024, 3);
	/* 한계: 100명 가운데 5명뿐이면 세 번에 한 번꼴로 0% */
	expect(surveys(100, 5, 0.5, 1, 40000, 3).filter((v) => v <= 0).length / 40000).toBeCloseTo(0.335, 1);
	/* 한계: 합계에만 라플라스 잡음을 한 번 더하면 100명일 때 평균 1/ε 명, 곧 0.9%포인트쯤 틀린다. 한 사람이 바뀔 때 합계는 많아야 1명 달라진다 */
	const r = rng(3), lap = Array.from({ length: 60000 }, () => { const u = r.next() - 0.5; return (-Math.sign(u) * Math.log(1 - 2 * Math.abs(u))) / epsilon(0.5) / 100; });
	expect(mean(lap.map(Math.abs))).toBeCloseTo(0.0091, 3); expect(EXACT[1][3] / 0.0091).toBeGreaterThan(7);
	expect(surveys(100, 30, 1, 1, 200, 1)).toEqual([]); expect(restore(0.5, 1)).toBeNull();
});
