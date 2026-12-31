import { expect, test } from 'vitest';
import { NINETY, axes, divide, em, fitness, join, split, type Cloud, type Pt } from '../src/sims/gmm/algo';
import { PTS, fromMm, toMm } from '../src/worlds/clusters/penguins';
import { kmeans } from '../src/worlds/clusters/kmeans';
import { paths } from '../src/worlds/clusters/park';
import { PENGUINS } from '../src/data/penguins';
import { rng } from '../src/kit/rng';

const same = (at: Pt[], v: number): Cloud[] => at.map((mu) => ({ share: 1 / at.length, mu, S: [v, 0, v] }));
const film = em(PTS, same([[-0.5, -0.4], [0, 0.5], [0.5, -0.4]], 0.5), 0.01), end = film[film.length - 1];
const park = paths(59), walk = park.pts.map((p): Pt => [p[0] / 10, p[1] / 10]);
const road = em(walk, same([[2.61, 6.35], [7.34, 8.85]], 4), 0.01), far = road[road.length - 1];
const top = (r: readonly number[]) => r.indexOf(Math.max(...r));
type Ref = [number[], number[][], number[][], number];
const near = (c: readonly Cloud[], [w, mu, S]: Ref | [number[], number[][], number[][]], d = 4) => c.forEach((q, k) => { expect(q.share).toBeCloseTo(w[k], d); q.mu.forEach((v, j) => expect(v).toBeCloseTo(mu[k][j], d)); q.S.forEach((v, j) => expect(v).toBeCloseTo(S[k][j], d)); });

test('같은 자리에서 시작하면 되풀이마다 scikit-learn GaussianMixture 와 같다', () => {
	/* sklearn 1.10.0  GaussianMixture(3, weights_init, means_init, precisions_init=I/0.5, max_iter=n, tol=0) */
	const SK: Record<number, Ref> = {
		1: [[0.386347, 0.362227, 0.251426], [[-0.760705, -0.765321], [0.449099, 0.76274], [0.521903, 0.077136]], [[0.340599, 0.18837, 0.50008], [0.832969, 0.233122, 0.547754], [0.801738, 0.556172, 0.675611]], -826.6672],
		5: [[0.409675, 0.316575, 0.27375], [[-0.86515, -0.933596], [0.309492, 0.884814], [0.936815, 0.373922]], [[0.163943, 0.036735, 0.271373], [0.714869, 0.043375, 0.354414], [0.472401, 0.416149, 0.487433]], -780.3997],
		20: [[0.422471, 0.210126, 0.367404], [[-0.840338, -0.971011], [-0.293409, 0.88128], [1.134096, 0.612526]], [[0.177804, 0.037005, 0.217997], [0.235889, 0.082363, 0.359684], [0.235021, 0.211283, 0.361871]], -761.1333]
	};
	for (const [n, want] of Object.entries(SK)) { const q = film[2 * Number(n)]; expect(q.did).toBe('fit'); near(q.clouds, want); expect(q.fit).toBeCloseTo(want[3], 3); }
	near(road[60].clouds, [[0.154896, 0.845104], [[4.215202, 7.853054], [10.430531, 4.412981]], [[1.898747, 1.236098, 0.873936], [16.79058, -2.218533, 7.742558]]]);
	expect(split(film[40].clouds, fromMm(206.4, 48)).map((v) => +v.toFixed(5))).toEqual([0.00061, 0.72397, 0.27542]);
	/* 여러 곳에서 출발해 찾은 가장 좋은 답(sklearn, 40번과 60번)에 닿는다 */
	expect(end.fit).toBeGreaterThan(-760.6575 - 0.01); expect(far.fit).toBeGreaterThan(-673.2873 - 0.01);
});
test('새 점 40마리를 비율로 나누어 넣은 뒤의 타원이 scikit-learn 의 셈과 같다', () => {
	/* sklearn.mixture._gaussian_mixture._estimate_gaussian_parameters(점들과 새 점, 비율) */
	const at = fromMm(206.4, 48), c = film[40].clouds, nk = [144.384754, 99.930168, 137.685078];
	near(join(PTS, divide(PTS, c), at, split(c, at), 40), [nk.map((v) => v / 382), [[-0.840112, -0.971483], [-0.104997, 0.844868], [1.07068, 0.622882]], [[0.178135, 0.037326, 0.21781], [0.260906, 0.042305, 0.25988], [0.257607, 0.18656, 0.333719]]]);
	/* 한 점을 40배로 치는 것은 같은 점 40개를 넣는 것과 같다 */
	const a = join(PTS, divide(PTS, c), at, split(c, at), 3), many = [...PTS, at, at], b = join(many, divide(many, c), at, split(c, at), 1);
	a.forEach((q, k) => { expect(q.mu[0]).toBeCloseTo(b[k].mu[0], 10); expect(q.S[1]).toBeCloseTo(b[k].S[1], 10); });
});
test('어디서 시작하든 가능도는 내려가지 않는다', () => {
	let worst = 0;
	for (let seed = 1; seed <= 40; seed++) { const s = em(PTS, same(rng(seed).shuffle(PTS).slice(0, 3), 0.3), 0.01, 60); for (let i = 1; i < s.length; i++) worst = Math.min(worst, s[i].fit - s[i - 1].fit); }
	for (let i = 1; i < road.length; i++) worst = Math.min(worst, road[i].fit - road[i - 1].fit);
	expect(worst).toBeGreaterThan(-1e-3);
}, 30000);
test('타원 안에 90%가 든다', () => {
	const c = end.clouds[2], r = rng(3), q = axes(c.S); let n = 0;
	for (let i = 0; i < 20000; i++) if (Math.hypot(r.normal(0, q.long) / q.long, r.normal(0, q.short) / q.short) < NINETY) n++;
	expect(n / 20000).toBeCloseTo(0.9, 1);
	expect((q.long * q.short) ** 2).toBeCloseTo(c.S[0] * c.S[2] - c.S[1] ** 2, 10);
	expect(q.long ** 2 + q.short ** 2).toBeCloseTo(c.S[0] + c.S[2], 10);
});
test('글에 적은 숫자', () => {
	expect((film.length - 2) / 2).toBe(26);
	const ask = (x: number, y: number) => split(end.clouds, fromMm(x, y)).map((v) => Math.round(v * 100));
	expect(ask(206.4, 48)).toEqual([0, 58, 42]);
	expect(ask(200.6, 43.6)).toEqual([33, 34, 33]);
	expect(ask(202.9, 42.9)).toEqual([19, 9, 72]);
	/* 202.9, 42.9 는 1번과 3번 중심의 한가운데다 */
	const [a, , c] = end.clouds.map((q) => toMm(q.mu)); expect((a[0] + c[0]) / 2).toBeCloseTo(202.9, 0); expect((a[1] + c[1]) / 2).toBeCloseTo(42.9, 0);
	/* 실제 종과 견주기 */
	const right = (g: readonly number[]) => { const t = [0, 1, 2].map(() => [0, 0, 0]); g.forEach((k, i) => t[k][PENGUINS[i][0]]++); return t.reduce((s, r) => s + Math.max(...r), 0); };
	expect(right(end.R!.map(top))).toBe(324);
	expect(right(kmeans(PTS, 3, 20).group)).toBe(327);
	/* 산책로 */
	const wrong = [0, 1].map((f) => park.from.map((v, i) => i).filter((i) => park.from[i] >= 0 && (top(far.R![i]) ^ f) !== park.from[i])).sort((p, q) => p.length - q.length)[0];
	expect(park.from.filter((v) => v >= 0).length).toBe(120);
	expect(wrong.length).toBe(38);
	expect(wrong.every((i) => Math.max(...far.R![i]) > 0.9)).toBe(true);
	/* 처음 놓은 자리가 나쁘면 덜 좋은 답에서 멈춘다 */
	const stuck = em(PTS, same([[0.2, 1.6], [0.8, 1.8], [1.4, 1.8]], 0.15), 1e-6, 3000);
	expect(stuck[stuck.length - 1].fit).toBeLessThan(end.fit - 20);
}, 30000);
