import { expect, test } from 'vitest';
import { BEST, belief, beta, bonus, choose, count, LAST, machines, missed, more, play, span, tally, type How } from '../src/sims/bandit/algo';
import { rng } from '../src/kit/rng';

const near = (a: number, b: number, tol: number) => expect(Math.abs(a - b), `${a} 와 ${b}`).toBeLessThan(tol);

/* SciPy 1.18 의 beta.ppf, beta.pdf 로 얻은 값 */
const BETA: [number, number, number[], number[]][] = [
	[1, 1, [0.1, 0.5, 0.9], [1, 1, 1]], [1, 4, [0.026, 0.1591, 0.43766], [0.512, 0.125, 0.027]], [3, 2, [0.32046, 0.61427, 0.85744], [0.216, 0.84375, 0.99225]],
	[13, 9, [0.45584, 0.59371, 0.72221], [0.000482, 0.668506, 0.636578]], [160, 120, [0.53344, 0.5716, 0.6092], [0, 0.055704, 0.000038]]
];
test('베타 분포에서 뽑은 값과 믿는 범위가 SciPy 와 같다', () => {
	const r = rng(11), N = 40000;
	for (const [a, b, q, h] of BETA) {
		const x = Array.from({ length: N }, () => beta(r, a, b));
		[0.1, 0.5, 0.9].forEach((p, i) => near(x.filter((v) => v < q[i]).length / N, p, 0.01));
		[0.2, 0.5, 0.7].forEach((v, i) => near(belief(a - 1, a + b - 2, v), h[i], 1e-3));
		const [lo, hi] = span(a - 1, a + b - 2, 0.8);
		near(lo, q[0], 1.5e-3); near(hi, q[2], 1.5e-3);
	}
	expect(belief(0, 0, 0.3)).toBe(1); expect(belief(0, 1, 0)).toBe(1); expect(belief(0, 1, 1)).toBe(0); expect(belief(2, 2, 1)).toBe(1);
});

test('덤은 덜 뽑은 기계일수록 크고, 고르기는 손으로 센 것과 같다', () => {
	near(bonus(4, 100, 0.5), 0.5 * Math.sqrt(4.605170186 / 4), 1e-9);
	const r = rng(3), n = [10, 4, 6, 5, 5], w = [6, 2, 1, 1, 2];
	/* 당첨률은 1번(0.6)이 가장 높지만 덤을 더하면 0.6+0.5·√(ln30/10)=0.892 < 0.5+0.5·√(ln30/4)=0.961 */
	expect(choose('eps', 0, n, w, r).k).toBe(0);
	expect(choose('ucb', 0.5, n, w, r).k).toBe(1);
	expect(choose('eps', 0, [3, 0, 2, 1, 0], [3, 0, 0, 0, 0], r)).toMatchObject({ k: 1, why: 'first' });
	const c = [0, 0, 0, 0, 0]; for (let i = 0; i < 20000; i++) c[choose('eps', 0.5, n, w, r).k]++;
	near(c[0] / 20000, 0.6, 0.015); near(c[3] / 20000, 0.1, 0.01);
});

/* numpy 로 따로 짠 프로그램을 방법마다 4만 판 돌린 평균: [방법, 값, 100번 뒤, 300번 뒤, 가장 좋은 기계를 못 찾은 비율] */
const REF: [How, number, number, number, number][] = [
	['eps', 0, 11.531, 30.955, 0.4215], ['eps', 0.1, 10.665, 21.793, 0.2141], ['eps', 0.5, 16.125, 42.363, 0.0817], ['eps', 1, 24.995, 75, 0.7964],
	['ucb', 0.5, 9.504, 14.692, 0.0349], ['ucb', 1.5, 17.993, 42.25, 0.0167], ['ts', 0, 12.037, 19.349, 0.0401]
];
test('방법마다 놓친 당첨의 평균이 numpy 로 따로 짠 결과와 같다', () => {
	for (const [how, dial, a, b, wrong] of REF) {
		const N = how === 'ts' ? 2500 : 6000, g = more(tally(how, dial), N);
		near(g.lost[100] / N, a, 0.6); near(g.lost[LAST] / N, b, how === 'eps' && dial < 0.2 ? 1.6 : 0.6); near(g.wrong / N, wrong, 0.025);
	}
}, 60000);

test('빠른 셈과 기록하는 셈이 똑같이 뽑는다', () => {
	for (const [how, dial] of REF) {
		const N = 25, g = more(tally(how, dial), N), sum = new Array(LAST + 1).fill(0); let wrong = 0;
		for (let s = 1000; s < 1000 + N; s++) {
			const m = machines(s), p = play(m, [], how, dial, s), { n } = count(p, LAST);
			missed(m, p).forEach((v, i) => (sum[i] += v));
			if (m.p[n.indexOf(Math.max(...n))] !== BEST) wrong++;
		}
		for (const t of [1, 7, 60, LAST]) near(g.lost[t], sum[t], 1e-6);
		expect(g.wrong).toBe(wrong);
	}
});

test('첫 화면의 기계에서 글에 적은 일이 일어난다', () => {
	const m = machines(2410), see = (how: How, dial: number) => { const p = play(m, [], how, dial, 2410); return { ...count(p, LAST), lost: missed(m, p)[LAST] }; };
	expect(m.p).toEqual([0.15, 0.45, 0.6, 0.3, 0.25]);
	expect(see('eps', 0).n).toEqual([1, 1, 1, 296, 1]);
	expect(see('ucb', 0.5).n[2]).toBe(257);
	near(see('ucb', 1.5).lost, 43.7, 0.051); near(see('eps', 0.1).lost, 22.9, 0.051);
	expect(Math.min(...see('eps', 1).n)).toBeGreaterThan(50);
	/* 손으로 뽑은 것 다음부터 방법이 이어서 뽑는다 */
	const p = play(m, [3, 3, 2], 'eps', 0, 2410);
	expect(p.slice(0, 6).map((q) => q.why)).toEqual(['mine', 'mine', 'mine', 'first', 'first', 'first']);
	expect(p.slice(0, 6).map((q) => q.k)).toEqual([3, 3, 2, 0, 1, 4]);
});
