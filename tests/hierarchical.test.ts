import { expect, test } from 'vitest';
import { agglomerate, dist, groupsAfter, grow, meet, mergedBelow, span, type Link, type Pt } from '../src/sims/hierarchical/algo';
import { PTS, sample } from '../src/worlds/clusters/penguins';
import { PENGUINS } from '../src/data/penguins';
import { rng } from '../src/kit/rng';

const LINKS: Link[] = ['single', 'complete', 'average'];
const home = sample(7, 414), P = home.map((i) => PTS[i]);
/* scipy.cluster.hierarchy.linkage(P, …) 1.18.1 이 낸 결과 [a, b, 높이, 점 수] */
const SCIPY: Record<Link, [number, number, number, number][]> = {
	single: [[11, 13, 0.179796, 2], [7, 21, 0.196773, 3], [5, 6, 0.232242, 2], [17, 19, 0.259199, 2], [8, 22, 0.290144, 4], [18, 24, 0.306761, 3], [10, 12, 0.360323, 2], [16, 26, 0.418637, 4], [4, 23, 0.428566, 3], [2, 3, 0.437048, 2], [9, 27, 0.48935, 3], [1, 30, 0.511268, 3], [29, 32, 0.563195, 6], [14, 20, 0.642014, 2], [15, 28, 0.669011, 5], [31, 35, 0.712429, 8], [25, 36, 0.755438, 12], [33, 37, 0.770022, 18], [34, 38, 0.783627, 20], [0, 39, 0.810239, 21]],
	complete: [[11, 13, 0.179796, 2], [5, 6, 0.232242, 2], [17, 19, 0.259199, 2], [7, 8, 0.290144, 2], [10, 12, 0.360323, 2], [21, 24, 0.409014, 4], [16, 18, 0.418637, 2], [2, 3, 0.437048, 2], [4, 22, 0.472911, 3], [14, 20, 0.642014, 2], [15, 23, 0.677373, 3], [9, 25, 0.804601, 3], [0, 28, 0.871961, 3], [1, 33, 0.922964, 4], [27, 31, 1.068447, 5], [26, 32, 1.310927, 7], [29, 34, 1.887045, 7], [30, 35, 2.002698, 7], [36, 38, 3.248037, 14], [37, 39, 5.085463, 21]],
	average: [[11, 13, 0.179796, 2], [5, 6, 0.232242, 2], [17, 19, 0.259199, 2], [7, 21, 0.272647, 3], [8, 24, 0.359232, 4], [10, 12, 0.360323, 2], [16, 18, 0.418637, 2], [2, 3, 0.437048, 2], [4, 22, 0.450739, 3], [14, 20, 0.642014, 2], [23, 27, 0.642224, 4], [9, 26, 0.646975, 3], [1, 28, 0.709515, 3], [15, 31, 0.791471, 5], [0, 33, 0.868388, 4], [25, 32, 1.041443, 7], [29, 35, 1.183281, 7], [30, 34, 1.280113, 7], [36, 38, 1.937341, 14], [37, 39, 2.581388, 21]]
};
test('SciPy 와 같은 차례, 같은 높이로 합친다', () => {
	for (const l of LINKS) agglomerate(P, l).forEach((m, t) => {
		const [a, b, h, n] = SCIPY[l][t];
		expect([m.a, m.b, m.n]).toEqual([a, b, n]);
		expect(m.h).toBeCloseTo(h, 5);
	});
});
test('가장 가까운 둘로 재면: 높이는 최소 신장 나무의 변 길이, 만나는 높이는 가장 덜 뛰는 길의 가장 긴 걸음과 같다', () => {
	for (let seed = 1; seed <= 25; seed++) {
		const r = rng(seed), q: Pt[] = Array.from({ length: 18 }, () => [r.normal(), r.normal()]), n = q.length, t = grow(q, 'single');
		/* 프림 알고리즘으로 따로 구한 최소 신장 나무 */
		const inside = new Set([0]), edge: number[] = [];
		while (inside.size < n) { let b = Infinity, k = -1; for (const i of inside) for (let j = 0; j < n; j++) if (!inside.has(j) && dist(q[i], q[j]) < b) { b = dist(q[i], q[j]); k = j; } inside.add(k); edge.push(b); }
		edge.sort((a, b) => a - b).forEach((e, i) => expect(t.merges[i].h).toBeCloseTo(e, 10));
		const M = q.map((a) => q.map((b) => dist(a, b)));
		for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) M[i][j] = Math.min(M[i][j], Math.max(M[i][k], M[k][j]));
		for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) expect(t.y[meet(t, i, j)]).toBeCloseTo(M[i][j], 10);
	}
});
test('선을 내리면 무리가 쪼개지기만 하고, 함께 보이는 무리는 색 번호가 겹치지 않는다', () => {
	for (let seed = 1; seed <= 60; seed++) for (const l of LINKS) {
		const t = grow(sample(7, seed).map((i) => PTS[i]), l);
		let above = [new Set(t.leaves)];
		for (let k = 1; k <= t.n; k++) {
			const g = groupsAfter(t, t.n - k), big = g.filter((v) => t.set[v].length > 1);
			expect(g.length).toBe(k);
			expect(g.flatMap((v) => t.set[v]).sort((a, b) => a - b)).toEqual(t.leaves.map((_, i) => i));
			for (const v of g) expect(above.some((s) => t.set[v].every((i) => s.has(i)))).toBe(true);
			expect(new Set(big.map((v) => t.hue[v])).size).toBe(big.length);
			above = g.map((v) => new Set(t.set[v]));
		}
		for (let i = 1; i < t.n - 1; i++) expect(t.merges[i].h).toBeGreaterThanOrEqual(t.merges[i - 1].h - 1e-12);
	}
});
test('글에 적은 숫자', () => {
	const t = grow(P, 'average'), g = groupsAfter(t, t.n - 3), f = (v: number) => v.toFixed(2);
	expect(g.map((k) => t.set[k].length)).toEqual([7, 7, 7]);
	for (const k of g) expect(new Set(t.set[k].map((i) => PENGUINS[home[i]][0])).size).toBe(1); // 처음 보이는 21마리는 세 종으로 꼭 갈라진다
	expect(span(t, 3).map(f)).toEqual(['1.28', '1.94']);
	const wide = (k: number) => span(t, k)[1] - span(t, k)[0];
	for (let k = 2; k < t.n; k++) if (k !== 3) expect(wide(3)).toBeGreaterThan(wide(k));
	/* 바로 옆자리인데 맨 꼭대기에서 만나는 둘 */
	const at = t.leaves.findIndex((p, i) => i < 20 && meet(t, p, t.leaves[i + 1]) === 40), [a, b] = [t.leaves[at], t.leaves[at + 1]];
	expect(f(t.y[40])).toBe('2.58');
	expect(dist(P[a], P[b])).toBeGreaterThan(2.8);
	const v = grow(P, 'average', true);
	expect([v.leaves.indexOf(a), v.leaves.indexOf(b)].sort((x, y) => x - y)).toEqual([0, 20]);
	expect(v.y).toEqual(t.y); expect(v.hue).toEqual(t.hue);
	/* 초록(색 0번) 무리의 양 끝은 여섯 칸 떨어져 1.04 에서 만난다 */
	const green = g.find((k) => t.hue[k] === 0)!, s = t.set[green].map((i) => t.leaves.indexOf(i)).sort((x, y) => x - y);
	expect(s[6] - s[0]).toBe(6);
	expect(f(t.y[meet(t, t.leaves[s[0]], t.leaves[s[6]])])).toBe('1.04');
	const one = grow(P, 'single');
	expect(groupsAfter(one, one.n - 3).map((k) => one.set[k].length)).toEqual([18, 2, 1]);
	expect(mergedBelow(t, 1.6)).toBe(18);
});
test('뽑기를 바꿔도 사슬처럼 이어지는 일은 가장 가까운 둘로 잴 때 가장 잦다', () => {
	const chain: Record<Link, number> = { single: 0, complete: 0, average: 0 }, S = 400;
	for (let seed = 1; seed <= S; seed++) { const q = sample(7, seed).map((i) => PTS[i]); for (const l of LINKS) { const t = grow(q, l); if (t.set[groupsAfter(t, t.n - 3)[0]].length >= 15) chain[l]++; } }
	console.log(`세 무리로 잘랐을 때 한 무리가 15마리를 넘게 삼킨 뽑기 (${S}번 가운데)`, chain);
	expect(chain.single).toBeGreaterThan(3 * chain.average);
	expect(chain.single).toBeGreaterThan(3 * chain.complete);
});
