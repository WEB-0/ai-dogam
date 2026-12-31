import { describe, expect, it } from 'vitest';
import { BOOKS, RATING_CHECK } from '../src/data/ratings';
import { alike, guess, nearest, rank } from '../src/sims/collaborative/algo';
import { learn, loss, MEAN, score, settle, slope, type State, STEPS, turn } from '../src/sims/matrix-factorization/algo';
import { average, BOOK_MEAN, HIDDEN, miss, N_BOOKS, READERS, SEEN } from '../src/worlds/taste/table';

describe('협업 필터링', () => {
	/* 바깥 기준: SciPy 1.18 의 pearsonr 로 구한 닮은 정도와, NumPy 로 따로 짠 예측 */
	const A = [4, 0, 4, 0, 1, 0, 0, 0, 2, 0, 0, 0, 5, 0, 0, 0], B = A.map((v, i) => (i === 4 ? 5 : i === 12 ? 1 : v));
	const R = [-0.473684, null, 0.730297, 0.948683, 0.755929, 0.755929, null, null, -0.927173, -0.57735, -1, null, 1, null, 0.691023, -0.5, 0.944911, null, 0.970725, -0.749269, 1, -0.866025, 0.777778, -1];
	const N = [4, 2, 4, 4, 3, 3, 2, 2, 4, 4, 2, 2, 2, 1, 5, 3, 3, 2, 3, 4, 3, 3, 4, 2];
	const people = (me: readonly number[], k: number, careful: boolean) => nearest(rank(me, SEEN, careful), k);
	const row = (me: readonly number[], k: number, careful: boolean) => { const near = people(me, k, careful); return BOOKS.map((_, i) => (me[i] ? null : (guess(me, SEEN, near, i)?.value ?? null))); };
	const close = (a: readonly (number | null)[], b: readonly (number | null)[], d: number) => a.forEach((v, i) => { if (b[i] === null) expect([i, v]).toEqual([i, null]); else expect(v).toBeCloseTo(b[i]!, d); });

	it('닮은 정도와 겹친 책 수가 SciPy 와 같다', () => {
		close(SEEN.map((r) => alike(A, r).r), R, 5);
		expect(SEEN.map((r) => alike(A, r).n)).toEqual(N);
	});
	it('이웃과 예상 별점이 NumPy 로 따로 짠 것과 같다', () => {
		const id = (me: readonly number[], k: number, c: boolean) => people(me, k, c).map((p) => p.v + 1);
		expect(id(A, 5, false)).toEqual([13, 21, 19, 4, 17]);
		expect(id(A, 5, true)).toEqual([4, 21, 19, 17, 23]);
		expect(id(B, 5, false)).toEqual([11, 13, 24, 10, 22]);
		expect(id(A, 24, false)).toEqual([13, 21, 19, 4, 17, 23, 5, 6, 3, 15]);
		close(row(A, 5, false), [null, 4.1868, null, 4.3208, null, 1.9991, 2.0008, 1.8427, null, 2.8756, 2.6529, 2.533, null, 3.8918, 4.858, 2.5877], 3);
		close(row(A, 5, true), [null, 4.2801, null, 4.5502, null, 1.6643, 1.6324, 1.1371, null, 2.836, 2.3795, 2.8165, null, 3.9536, 4.849, 3.6072], 3);
		close(row(B, 5, false), [null, 4.011, null, 3.914, null, 3.3315, 3.8191, 3.9073, null, 3.5472, 2.7436, 3.3, null, 2.565, 2.4065, 1.3315], 3);
		close(row(A, 1, false), [null, 3.9, null, 3.9, null, 2.9, 3.9, 3.9, null, null, 2.9, null, null, 2.9, null, 0.9], 3);
	});
	it('이웃 수에 따른 오차가 NumPy 로 잰 것과 같고, 한 명만 따라 하면 책 평균보다 많이 틀린다', () => {
		const curve = (c: boolean) => { const o = SEEN.map((r, u) => rank(r, SEEN, c, u)); return Array.from({ length: 23 }, (_, k) => miss((u, i) => guess(SEEN[u], SEEN, nearest(o[u], k + 1), i)?.value ?? average(SEEN[u]))); };
		const plain = curve(false), wary = curve(true), mean = miss((_, i) => BOOK_MEAN[i]);
		close(plain, [1.3961, 1.354, 1.257, 1.1169, 1.091, 1.0653, 1.0544, 1.0422, 1.0402, 1.046, 1.042, 1.0459, 1.0433, 1.0426, 1.0449, 1.0437, 1.0431, 1.0431, 1.0431, 1.0431, 1.0431, 1.0431, 1.0431], 3);
		close(wary, [1.1739, 1.1946, 1.1519, 1.0616, 1.0638, 1.0291, 1.0222, 1.0318, 1.0221, 1.0292, 1.026, 1.029, 1.0278, 1.028, 1.0306, 1.0295, 1.0288, 1.0288, 1.0288, 1.0288, 1.0288, 1.0288, 1.0288], 3);
		expect(mean).toBeCloseTo(RATING_CHECK.bookMean, 4);
		expect(plain[0]).toBeGreaterThan(mean);
		expect(plain[7]).toBeLessThan(mean - 0.15);
		expect(HIDDEN.length).toBe(154);
	});
	it('겹친 책이 두 권뿐이면 닮은 정도는 1 아니면 −1뿐이다', () => {
		for (const a of SEEN) for (const b of SEEN) { const { n, r } = alike(a, b); if (n === 2 && r !== null) expect(Math.abs(r)).toBeCloseTo(1, 9); }
	});
});

describe('행렬 분해', () => {
	const cells = Array.from({ length: READERS * N_BOOKS }, (_, c) => [Math.floor(c / N_BOOKS), c % N_BOOKS] as const);
	const gap = (a: State, b: State, K: number) => Math.max(...cells.map(([u, i]) => Math.abs(score(a, K, u, i) - score(b, K, u, i))));

	it('기울기가 손실을 조금씩 흔들어 잰 값과 같다', () => {
		for (const K of [1, 2, 5]) for (const penalty of [true, false]) {
			const s = learn(K, penalty, 5, 7).states[7], g = slope(s, K, penalty), h = 1e-5;
			for (const key of ['p', 'q', 'bu', 'bi'] as const) for (let j = 0; j < s[key].length; j++) {
				const at = (d: number) => loss({ ...s, [key]: s[key].map((v, k) => (k === j ? v + d : v)) }, K, penalty);
				expect(g[key][j]).toBeCloseTo((at(h) - at(-h)) / (4 * h), 5);
			}
		}
	});
	/* 바깥 기준: 같은 목적 함수를 PyTorch 자동 미분과 L-BFGS 로 줄여 얻은 가장 작은 값과 그때의 오차 */
	it.each([[1, 161.1494, 0.9626, 0.6469], [2, 149.6493, 0.953, 0.5521], [3, 144.2961, 0.9573, 0.4884], [5, 140.69, 0.9299, 0.423]])('숫자 %i개: PyTorch 로 찾은 가장 작은 값에 닿는다', (K, low, hidden, shown) => {
		const m = learn(K);
		expect(loss(m.states[STEPS], K, true)).toBeCloseTo(low, 1);
		expect(m.hidden[STEPS]).toBeCloseTo(hidden, 2);
		expect(m.shown[STEPS]).toBeCloseTo(shown, 2);
		if (K < 4) expect(m.hidden[STEPS]).toBeCloseTo(RATING_CHECK.factors[K as 1 | 2 | 3], 2);
	});
	it('숫자를 재는 축을 돌리면 숫자는 모두 바뀌고 별점은 그대로다', () => {
		const m = learn(2), a = settle(m, [4, 5, 6, 7], [8, 9, 10, 11]);
		for (const t of [0, 20, STEPS]) expect(gap(m.states[t], a.states[t], 2)).toBeLessThan(1e-12);
		for (const w of [0.3, 2.2, 4]) {
			const b = turn(a.states[STEPS], 2, [[Math.cos(w), Math.sin(w)], [-Math.sin(w), Math.cos(w)]]);
			expect(gap(a.states[STEPS], b, 2)).toBeLessThan(1e-12);
			expect(Math.max(...b.p.map((v, j) => Math.abs(v - a.states[STEPS].p[j])))).toBeGreaterThan(0.2);
		}
		const five = learn(5);
		expect(gap(five.states[STEPS], settle(five, [4], [8]).states[STEPS], 5)).toBeLessThan(1e-12);
	});
	it('글에 적은 숫자: 나를 맞은편으로 옮기기, 벌점 없이 다섯 개씩', () => {
		const s = settle(learn(2), [4, 5, 6, 7], [8, 9, 10, 11]).states[STEPS];
		const my = (x: number, y: number) => (i: number) => MEAN + s.bi[i] + x * s.q[2 * i] + y * s.q[2 * i + 1];
		const here = my(1.2, 0.2), there = my(-1.2, -0.2), one = (v: number) => v.toFixed(1);
		expect([BOOKS[4].title, one(here(4)), one(there(4))]).toEqual(['트와일라잇', '4.8', '1.9']);
		expect([BOOKS[12].title, one(here(12)), one(there(12))]).toEqual(['1984', '1.8', '4.8']);
		const free = learn(5, false);
		expect([free.hidden[0], free.hidden[STEPS], free.shown[STEPS]].map((v) => v.toFixed(2))).toEqual(['1.16', '1.26', '0.12']);
		expect(free.hidden[STEPS]).toBeGreaterThan(miss((_, i) => BOOK_MEAN[i]));
		expect(learn(5).hidden[STEPS]).toBeLessThan(0.94);
	});
	it('시작하는 난수를 바꾸면 마흔 번에 열여덟 번은 다른 답에 닿고, 2점 넘게 달라지는 칸이 있다', () => {
		const mine = learn(2, true, 12, 1500).states[1500];
		const far = Array.from({ length: 40 }, (_, k) => learn(2, true, k + 1, 1500).states[1500]).map((s) => [gap(s, mine, 2), loss(s, 2, true)]);
		expect(far.filter(([d]) => d > 0.05).length).toBe(18);
		expect(Math.max(...far.map(([d]) => d))).toBeGreaterThan(2);
		for (const [, l] of far) expect(l).toBeLessThan(150);
	}, 60_000);
});
