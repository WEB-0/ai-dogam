import { describe, expect, it } from 'vitest';
import { A, affinity, around, B, EARLY, kept, lumps, nearest, pairs, regard, trio, Tsne, Umap, web, type Layout } from '../src/sims/tsne-umap/algo.ts';
import { even, field, TEN, three } from '../src/sims/tsne-umap/data.ts';
import { FIRST, LOSS } from '../src/sims/tsne-umap/start.ts';

/* 견준 값은 scikit-learn 1.10 의 t-SNE 속 함수(_joint_probabilities, _kl_divergence, _gradient_descent)와 umap-learn 0.6.1(compatibility_layout, n_neighbors = 이웃 수 + 1)에서 얻었다 */
const f = field('digits'), LONG = 120000;
const avg = (a: readonly number[]) => a.reduce((s, v) => s + v, 0) / a.length;
const end = <L extends Layout>(l: L): L => { while (l.step()); return l; };
const tsne = (D: Float64Array, n: number, count: number, X: Float64Array) => end(new Tsne(affinity(D, n, count), X));
const umap = (D: Float64Array, n: number, count: number, X: Float64Array) => end(new Umap(web(D, n, count), X));
const first = tsne(f.D, f.n, 10, f.start), second = umap(f.D, f.n, 10, f.start);

describe('이웃 찾기', () => {
	it('모두 정렬해서 앞에서 열 개를 고른 것과 같다', () => {
		for (let i = 0; i < f.n; i++) {
			const all = Array.from({ length: f.n }, (_, j) => j).filter((j) => j !== i).map((j) => f.D[i * f.n + j]).sort((a, b) => a - b).slice(0, TEN);
			expect(Array.from(f.near.subarray(i * TEN, i * TEN + TEN), (j) => f.D[i * f.n + j])).toEqual(all);
		}
	});
	it('곁에 남은 수는 두 목록에 함께 든 것의 수다', () => {
		const k = kept(f.near, first.at, TEN);
		for (const i of [0, 32, 128, 399]) { const map = around(first.at, i, TEN); expect(k[i]).toBe(Array.from(f.near.subarray(i * TEN, i * TEN + TEN)).filter((j) => map.includes(j)).length); }
	});
});

describe('t-SNE', () => {
	const P = affinity(f.D, f.n, 10);
	it('64칸에서 이웃으로 보는 정도가 scikit-learn 과 같다', () => {
		const t = new Tsne(P, f.start), ref = [1.9858280064299244e-7, 6.376687356616305e-10, 6.760476530529486e-7, 4.816355512224362e-6, 3.2071719970145365e-8, 1.0150350304939114e-8];
		ref.forEach((v, k) => expect(t.p[((k + 1) * k) / 2] / v).toBeCloseTo(1, 3));
		expect(t.p.reduce((s, v) => s + v * v, 0) / 0.00020817294884798026).toBeCloseTo(1, 4);
		expect(2 * t.p.reduce((s, v) => s + v, 0)).toBeCloseTo(1, 6);
	});
	it('50번, 60번, 80번 옮긴 자리가 scikit-learn 의 경사 하강과 같다', () => {
		const t = new Tsne(P, f.start);
		const ref: Record<number, number[]> = {
			50: [-0.8174214263206108, -0.48351889763255296, 0.8771671975129371, 0.8138073965904271, -1.1729837628226936, 1.2868296540664317],
			60: [-1.4434265587143735, -1.367626984706774, 1.9151338916802716, 2.0542136238594555, -2.9539195797072333, 3.6960153029536094],
			80: [-2.9171113796762427, -3.8178092926319684, 4.383874482271845, 3.956365230090668, -8.067483703905207, 8.755079600304649]
		};
		for (const [it, at] of Object.entries(ref)) { while (t.it < Number(it)) t.step(); at.forEach((v, k) => expect(t.at[k]).toBeCloseTo(v, 2)); }
	});
	it('기울기가 틀린 정도를 조금씩 바꾸어 잰 것과 같다', () => {
		const t = new Tsne(P, f.start);
		while (t.it < EARLY + 20) t.step();
		const g = t.slope().slice(), h = 1e-4;
		for (const k of [0, 1, 64, 257, 511, 799]) {
			const v = t.at[k];
			t.at[k] = v + h; const up = t.loss(); t.at[k] = v - h; const down = t.loss(); t.at[k] = v;
			expect((up - down) / (2 * h) / g[k]).toBeCloseTo(1, 3);
		}
	});
	it('끝까지 옮겼을 때 틀린 정도와 지킨 이웃이 scikit-learn 과 같다', () => {
		for (const [count, loss, keep] of [[3, 0.7842, 4.683], [10, 0.8053, 5.405], [100, 0.5245, 5.268]]) {
			const t = count === 10 ? first : tsne(f.D, f.n, count, f.start);
			expect(Math.abs(t.loss() - loss)).toBeLessThan(0.002);
			expect(Math.abs(avg(kept(f.near, t.at, TEN)) - keep)).toBeLessThan(0.03);
		}
	}, LONG);
});

describe('UMAP', () => {
	it('이웃을 이은 선의 세기가 umap-learn 과 같다', () => {
		const ref: [number, number, number, number[]][] = [
			[3, 1254.58642578125, 1796, [1, 1, 0.8167339563369751, 0.532131016254425, 0.4823891222476959, 0.29601725935935974]],
			[10, 2254.69580078125, 5776, [1, 1, 0.9114863872528076, 0.6780760288238525, 0.49489039182662964, 0.4137870967388153]],
			[100, 4666.0341796875, 55514, [1, 1, 0.9418801665306091, 0.8000738620758057, 0.6222014427185059, 0.5289919376373291]]
		];
		for (const [count, sum, lines, top] of ref) {
			const e = web(f.D, f.n, count);
			expect(e.w.reduce((s, v) => s + v, 0) / sum).toBeCloseTo(1, 5);
			expect(e.w.length).toBe(lines);
			Array.from(e.w.filter((_, q) => e.a[q] === 0)).sort((a, b) => b - a).slice(0, 6).forEach((v, k) => expect(v).toBeCloseTo(top[k], 4));
		}
	});
	it('지도에서 쓰는 곡선의 두 수가 find_ab_params(1, 0.1) 과 같다', () => {
		expect(A).toBeCloseTo(1.5769434602697652, 6);
		expect(B).toBeCloseTo(0.8950608778515733, 6);
	});
	it('같은 제비를 뽑으면 umap-learn 과 같은 자리로 옮긴다', () => {
		/* umap-learn 의 _optimize_layout_euclidean_single_epoch 에 같은 시작 자리와 같은 제비를 넣고 두 걸음 옮긴 자리.
		   그 뒤로는 끝자리의 차이가 걸음마다 불어나 umap-learn 끼리도 서로 다른 자리로 갈라지므로 두 걸음만 견준다 */
		const ref: ['even' | 'digits', number, [number, number, number][]][] = [
			['even', 3, [[239, 3.88765, 2.57176], [174, -2.15841, 1.14287], [118, 3.82001, 1.00362], [0, 5.40865, 4.78922]]],
			['digits', 10, [[352, -1.22958, 0.25472], [313, -1.32658, 11.10314], [62, -0.1925, 9.98511], [0, 5.19747, 5.87388]]]
		];
		for (const [key, count, spots] of ref) {
			const d = field(key), u = new Umap(web(d.D, d.n, count), d.start);
			u.step(); u.step();
			for (const [i, x, y] of spots) { expect(u.at[2 * i]).toBeCloseTo(x, 3); expect(u.at[2 * i + 1]).toBeCloseTo(y, 3); }
		}
	});
	it('지킨 이웃이 umap-learn 을 씨앗 셋으로 돌린 평균과 비슷하다', () => {
		for (const [count, keep] of [[3, 4.9], [10, 5.2], [100, 4.54]]) expect(Math.abs(avg(kept(f.near, (count === 10 ? second : umap(f.D, f.n, count, f.start)).at, TEN)) - keep)).toBeLessThan(0.12);
	}, LONG);
});

describe('화면과 글에 적은 것', () => {
	it('처음 화면의 지도는 끝까지 돌린 것과 같다', () => {
		expect(FIRST.length).toBe(2 * f.n);
		FIRST.forEach((v, k) => expect(Math.abs(first.at[k] - v)).toBeLessThan(0.0051));
		expect(first.loss()).toBeCloseTo(LOSS, 4);
	});
	it('곁에 남은 글씨는 평균 t-SNE 5.4장, UMAP 5.3장, PCA 1.8장', () => {
		expect(avg(kept(f.near, FIRST, TEN)).toFixed(1)).toBe('5.4');
		expect(avg(kept(f.near, second.at, TEN)).toFixed(1)).toBe('5.3');
		expect(avg(f.base).toFixed(1)).toBe('1.8');
		/* UMAP 이 이웃끼리 더 촘촘하게 붙인다: 지도에서 열째로 가까운 글씨까지의 거리를 지도가 퍼진 정도로 나눈 값 */
		const tight = (at: Float64Array) => { const D = pairs(at, f.n, 2), near = nearest(D, f.n, TEN), far = Array.from({ length: f.n }, (_, i) => Math.sqrt(D[i * f.n + near[i * TEN + 9]])).sort((a, b) => a - b); return far[f.n >> 1] / Math.sqrt(avg(Array.from(D)) / 2); };
		expect(tight(second.at)).toBeLessThan(0.9 * tight(first.at));
	}, LONG);
	it('처음 고른 6은 비슷한 열 장이 모두 6이고, 비스듬한 5는 여덟 장이 1이다', () => {
		const ten = (i: number) => Array.from(f.near.subarray(i * TEN, i * TEN + TEN), (j) => f.y[j]), k = kept(f.near, FIRST, TEN);
		expect([f.y[128], ten(128).filter((d) => d === 6).length, k[128], f.base[128]]).toEqual([6, 10, 8, 0]);
		expect([f.y[32], ten(32).filter((d) => d === 1).length, k[32]]).toEqual([5, 8, 6]);
	});
	it('한 덩어리는 이웃을 3개만 보면 끊어지고 20개를 보면 끊어지지 않는다', () => {
		for (let seed = 1; seed <= 5; seed++) {
			const X = even(seed), D = pairs(X, 300, 2), few = lumps(tsne(D, 300, 3, X).at);
			expect(lumps(X)).toBe(1);
			expect(few).toBeGreaterThan(seed === 1 ? 10 : 7);
			expect(lumps(tsne(D, 300, 20, X).at)).toBe(1);
		}
		const X = even(), D = pairs(X, 300, 2);
		expect(lumps(umap(D, 300, 3, X).at)).toBeGreaterThan(3);
		expect(lumps(umap(D, 300, 20, X).at)).toBe(1);
	}, LONG);
	it('다섯 배 먼 무리도, 세 배 넓은 무리도 지도에서는 같은 거리와 같은 크기가 된다', () => {
		for (let seed = 1; seed <= 3; seed++) {
			const X = three(seed), D = pairs(X, 300, 2);
			expect(trio(X).far).toBeCloseTo(5, 9);
			expect(trio(X).wide).toBeCloseTo(3, 9);
			/* 폭은 점마다 다르게 맞춘다. 넓은 무리의 점이 세 배쯤 멀리까지 이웃으로 본다 */
			const wide = (i: number) => { const p = new Float64Array(300); return Math.sqrt(1 / (2 * regard(D, 300, i, 20, p))); };
			const ratio = avg(Array.from({ length: 100 }, (_, i) => wide(100 + i))) / avg(Array.from({ length: 100 }, (_, i) => wide(i)));
			expect(ratio).toBeGreaterThan(2.7); expect(ratio).toBeLessThan(3.3);
			for (const count of [10, 20, 50]) { const t = trio(tsne(D, 300, count, X).at); expect(Math.abs(t.far - 1)).toBeLessThan(0.1); expect(Math.abs(t.wide - 1)).toBeLessThan(0.12); }
		}
	}, LONG);
	it('덩어리 세기: 점 셋보다 적은 것은 세지 않는다', () => {
		const at = [0, 0, 0.1, 0, 0.2, 0, 10, 0, 10.1, 0, 5, 5, 5.1, 5, 5.1, 5.1, 5, 5.1];
		expect(lumps(at)).toBe(2);
		expect(nearest(pairs(at, 9, 2), 9, 1)[3]).toBe(4);
	});
});
