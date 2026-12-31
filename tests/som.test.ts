import { describe, expect, it } from 'vitest';
import { alike, APART, beside, crossings, EDGES, END, homes, lands, likest, LINE, Net, NODES, rangeAt, resident, together, winner } from '../src/sims/som/algo.ts';
import { FIELD, INK, MET, NEAT, SHEETS, similar, type Key } from '../src/sims/som/data.ts';
import { DIM, sheet } from '../src/worlds/dimension/digits.ts';
import { inkOf } from '../src/sims/pca/data.ts';

/* 견준 값은 MiniSom 2.3.6 에 같은 출발, 같은 차례, 같은 이웃 함수를 넣어 4,000번 배우게 한 것이다. K-평균은 scikit-learn 1.10 의 KMeans */
const LONG = 120000, n = SHEETS.n;
const full = (key: Key, range: number, seed = FIELD[key].seed) => { const m = new Net(FIELD[key].X, n, FIELD[key].dim, range, seed); while (m.step()); return m; };
const digit = (W: Float64Array) => likest(W, SHEETS.X, n, DIM).map((i) => SHEETS.y[i]);
const range2 = [0, 1, 2, 3, 4, 5].map((r) => full('two', r)), map5 = full('all', 5), map10 = full('all', 5, FIELD.all.other), lone = full('all', 0);
const gap = (W: Float64Array, X: Float64Array, dim: number, j: number, i: number) => { let d = 0; for (let k = 0; k < dim; k++) d += (X[i * dim + k] - W[j * dim + k]) ** 2; return d; };
const avg = (a: readonly number[]) => a.reduce((s, v) => s + v, 0) / a.length;

describe('배우는 셈', () => {
	it('이긴 그물코와 옮긴 자리가 MiniSom 과 같다', () => {
		const ref: [Net, [number, number][], number[], number][] = [
			[range2[5], [[0, 0], [0, 1], [44, 0], [99, 1]], [6.664514503, 5.02834157, 5.61248155, 6.988325295], 1147.525528],
			[range2[2], [[0, 0], [0, 1], [44, 0], [99, 1]], [7.675184826, 5.918861175, 5.492761786, 7.62328949], 1146.798009],
			[range2[0], [[0, 0], [0, 1], [44, 0], [99, 1]], [7.920601629, 5.839335269, 5.879332989, 9.336280568], 1144.249677],
			[map5, [[0, 27], [9, 20], [44, 35], [99, 12]], [0.143802428, 0.71159796, 0.631524629, 0.696780676], 1120.610015],
			[map10, [[0, 27], [9, 20], [44, 35], [99, 12]], [0.076655184, 0.562366972, 0.564681104, 0.703700958], 1125.715768],
			[lone, [[0, 27], [9, 20], [44, 35], [99, 12]], [0.778546859, 0, 0.866666675, 0.866666675], 1217.953738]
		];
		for (const [m, at, v, sum] of ref) { at.forEach(([j, k], q) => expect(m.W[j * m.dim + k]).toBeCloseTo(v[q], 8)); expect(m.W.reduce((s, x) => s + x, 0)).toBeCloseTo(sum, 5); expect(m.t).toBe(END); }
	});
	it('이긴 그물코는 모두 재어 본 가운데 가장 가깝다', () => {
		for (const [m, X, dim] of [[map5, SHEETS.X, DIM], [range2[2], INK, 2]] as const) for (let i = 0; i < n; i += 7) {
			const all = Array.from({ length: NODES }, (_, j) => gap(m.W, X, dim, j, i));
			expect(all[winner(m.W, X, dim, i * dim)]).toBe(Math.min(...all));
		}
	});
	it('함께 끌려가는 정도는 한 칸마다 똑같이 줄고, 범위를 한 칸 벗어나면 0이다', () => {
		expect([0, 1, 2, 3, 4, 5, 6, 7].map((d) => +together(d, 5).toFixed(4))).toEqual([1, 0.8333, 0.6667, 0.5, 0.3333, 0.1667, 0, 0]);
		expect([0, 1, Math.SQRT2].map((d) => together(d, 0))).toEqual([1, 0, 0]);
		expect([rangeAt(0, 5), rangeAt(END, 5), rangeAt(END, 1), rangeAt(END / 2, 0)]).toEqual([5, 1, 1, 0]);
		expect(EDGES.length).toBe(180); expect(APART[0 * NODES + 99]).toBeCloseTo(9 * Math.SQRT2, 12); expect([beside(0, 11), beside(0, 2), beside(9, 10)]).toEqual([true, false, false]);
	});
	it('엇갈린 곳의 수가 두 줄의 방정식을 풀어 센 것과 같다', () => {
		const count = (W: Float64Array) => {
			let c = 0;
			for (let i = 0; i < EDGES.length; i++) for (let j = 0; j < i; j++) {
				const [a, b] = EDGES[i], [p, q] = EDGES[j]; if (new Set([a, b, p, q]).size < 4) continue;
				const rx = W[2 * b] - W[2 * a], ry = W[2 * b + 1] - W[2 * a + 1], sx = W[2 * q] - W[2 * p], sy = W[2 * q + 1] - W[2 * p + 1], x = W[2 * p] - W[2 * a], y = W[2 * p + 1] - W[2 * a + 1], det = rx * sy - ry * sx;
				const t = (x * sy - y * sx) / det, u = (x * ry - y * rx) / det;
				if (t > 0 && t < 1 && u > 0 && u < 1) c++;
			}
			return c;
		};
		for (const m of range2) expect(crossings(m.W)).toBe(count(m.W));
	});
	it('이웃을 끌지 않으면 K-평균과 같은 일을 한다', () => {
		const home = homes(lone.W, SHEETS.X, n, DIM), sum = home.reduce((s, j, i) => s + gap(lone.W, SHEETS.X, DIM, j, i), 0);
		expect(sum / 391.8).toBeGreaterThan(0.95); expect(sum / 391.8).toBeLessThan(1.02);
		/* 그물코는 제 무리의 평균에 와 있다. 무리끼리는 2.4쯤 떨어져 있다 */
		const off = Array.from({ length: NODES }, (_, j) => { const mine = home.flatMap((h, i) => (h === j ? [i] : [])); let d = 0; for (let k = 0; k < DIM; k++) d += (lone.W[j * DIM + k] - avg(mine.map((i) => SHEETS.X[i * DIM + k]))) ** 2; return Math.sqrt(d); });
		expect(avg(off)).toBeLessThan(0.05);
	});
	it('두 숫자는 PCA 편의 위쪽 잉크, 아래쪽 잉크와 같다', () => { for (let i = 0; i < n; i++) inkOf(sheet(SHEETS, i)).forEach((v, k) => expect(INK[2 * i + k]).toBeCloseTo(v, 12)); });
});

describe('화면과 글에 적은 것', () => {
	it('땅의 이름은 셋 넘게 이어진 같은 숫자마다 하나씩 찍는다', () => {
		/* 이어진 칸끼리 번호를 작은 쪽으로 맞추기를 더 바뀌지 않을 때까지 되풀이한 것과 견준다 */
		for (const m of [map5, map10, lone]) {
			const l = digit(m.W), id = l.map((_, j) => j);
			for (let more = true; more; ) { more = false; for (const [a, b] of EDGES) if (l[a] === l[b] && id[a] !== id[b]) { id[a] = id[b] = Math.min(id[a], id[b]); more = true; } }
			expect(lands(l)).toEqual([...new Set(id)].filter((v) => id.filter((w) => w === v).length >= 3).sort((a, b) => a - b));
		}
	});
	it('평면에서는 1칸·2칸이면 꼬이고 3칸부터 펴진다', () => { expect(range2.map((m) => crossings(m.W))).toEqual([3494, 177, 63, 0, 0, 0]); });
	it('출발 자리를 바꾸어 100번씩 해 본 횟수', () => { expect([0, 1, 2, 3, 4, 5].map((r) => Array.from({ length: 100 }, (_, i) => crossings(full('two', r, i + 1).W)).filter((c) => c === 0).length)).toEqual([...NEAT]); }, LONG);
	it('같은 숫자끼리 맞닿은 쌍은 이웃이 있어야 늘어난다', () => {
		expect([map5, map10, lone].map((m) => alike(digit(m.W)))).toEqual([114, 117, 23]);
		for (const r of [0, 1, 3]) { const v = [1, 2, 3, 4].map((s) => alike(digit(full('all', r, s).W))); expect(Math.abs(avg(v) - MET[r])).toBeLessThan(6); }
	}, LONG);
	it('다른 자리에서 출발한 지도는 좌우로 뒤집혀 나온다', () => {
		const a = digit(map5.W), b = digit(map10.W), flip = (j: number) => Math.floor(j / LINE) * LINE + LINE - 1 - (j % LINE);
		expect(a.filter((v, j) => v === b[flip(j)]).length).toBe(79); expect(a.filter((v, j) => v === b[j]).length).toBe(21);
		const at = (l: number[], d: number) => { const c = l.flatMap((v, j) => (v === d ? [j] : [])); return [avg(c.map((j) => j % LINE)), avg(c.map((j) => Math.floor(j / LINE)))]; };
		expect(at(a, 1)[0]).toBeLessThan(3.5); expect(at(b, 1)[0]).toBeGreaterThan(5.5); expect(at(a, 1)[1]).toBeLessThan(3.5); expect(at(b, 1)[1]).toBeLessThan(3.5);
		expect(at(a, 0)[0]).toBeGreaterThan(5.5); expect(at(b, 0)[0]).toBeLessThan(3.5);
	});
	it('고른 6과 비슷한 열 장은 이웃과 함께 배운 두 지도에서 곁에 있다', () => {
		expect(SHEETS.y[128]).toBe(6);
		expect([map5, map10, lone].map((m) => { const h = homes(m.W, SHEETS.X, n, DIM); return similar(128).filter((j) => beside(h[j], h[128])).length; })).toEqual([9, 10, 1]);
	});
	it('칸마다의 글씨는 이웃 없이 배울 때 더 또렷하다', () => {
		const off = (W: Float64Array) => avg(homes(W, SHEETS.X, n, DIM).map((j, i) => Math.sqrt(gap(W, SHEETS.X, DIM, j, i))));
		expect(off(map5.W)).toBeCloseTo(1.241, 3); expect(off(lone.W)).toBeCloseTo(0.904, 3);
	});
	it('칸을 누르면 그 칸이 이긴 글씨 가운데 가장 닮은 것을 고른다', () => {
		const home = homes(map5.W, SHEETS.X, n, DIM);
		for (let c = 0; c < NODES; c++) { const i = resident(map5.W, SHEETS.X, n, DIM, c), mine = home.flatMap((h, k) => (h === c ? [k] : [])); if (mine.length) expect(gap(map5.W, SHEETS.X, DIM, c, i)).toBe(Math.min(...mine.map((k) => gap(map5.W, SHEETS.X, DIM, c, k)))); }
	});
});
