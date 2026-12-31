import { describe, expect, it } from 'vitest';
import { rng } from '../src/kit/rng';
import { grow, path, score, usual, type Box } from '../src/sims/isolation-forest/algo';
import { DAYS, find } from '../src/worlds/verdict/days';

const N = DAYS.length, X = Float64Array.from(DAYS, (q) => q.x), Y = Float64Array.from(DAYS, (q) => q.y);
const LONE = find('2018-04-23'), CROWD = find('2018-09-10'), MOST = find('2018-06-13');
const WIDE: Box = [-99, 99, -99, 99];

describe('아이솔레이션 포레스트', () => {
	it('선을 따라 내려간 횟수가 깊이와 같고, 마지막 칸에는 그날만 남는다', () => {
		const r = rng(3);
		for (let k = 0; k < 20; k++) {
			const t = grow(X, Y, r);
			for (let i = 0; i < N; i++) {
				const p = path(t, X[i], Y[i], WIDE), [x0, x1, y0, y1] = p[p.length - 1].next;
				expect(p.length).toBe(t.depth[i]);
				expect(DAYS.filter((q) => q.x > x0 && q.x <= x1 && q.y > y0 && q.y <= y1).length).toBe(p[p.length - 1].left);
			}
		}
	});

	/* 견준 값: scikit-learn 1.10 의 ExtraTreeRegressor(max_features=1) 3,000그루를 끝까지 길러 잰 평균 깊이 */
	it('평균 깊이가 scikit-learn 과 같고, 글에 적은 숫자와 맞는다', () => {
		const T = 4000, r = rng(1), sum = new Float64Array(N);
		let odd = 0;
		for (let k = 0; k < T; k++) { const { depth } = grow(X, Y, r); for (let i = 0; i < N; i++) sum[i] += depth[i]; if (depth[CROWD] < depth[LONE]) odd++; }
		const mean = (i: number) => sum[i] / T;
		expect(Math.abs(mean(LONE) - 7.32)).toBeLessThan(0.2);
		expect(Math.abs(mean(CROWD) - 13.5)).toBeLessThan(0.2);
		expect(Math.abs(mean(MOST) - 7.94)).toBeLessThan(0.3);
		expect(Math.abs(sum.reduce((a, b) => a + b, 0) / T / N - 11.61)).toBeLessThan(0.05);
		// 9월 10일이 먼저 혼자 남은 적은 100번에 7번꼴 (2만 그루로 재면 6.7%, scikit-learn 3,000그루로 재면 6.9%)
		expect(Math.abs((100 * odd) / T - 6.7)).toBeLessThan(1.2);
	});

	it('점수: c 만큼 걸리면 0.5, 빨리 혼자 남을수록 1에 가깝다', () => {
		// 원래 논문의 c(n) = 2H(n−1) − 2(n−1)/n
		let h = 0;
		for (let i = 1; i < N; i++) h += 1 / i;
		expect(usual(N)).toBeCloseTo(2 * h - (2 * (N - 1)) / N, 9);
		expect(score(usual(N), N)).toBeCloseTo(0.5, 12);
		expect(score(1, N)).toBeGreaterThan(score(5, N));
	});
});
