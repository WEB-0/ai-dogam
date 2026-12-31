import { expect, test } from 'vitest';
import { FROM, HOME, LONE, MISS, WALK, apart, cuts, enlarge, frame, gather, link, ncut, onward, pieces, settle, steady, swap, type Pt, type Walk } from '../src/sims/spectral/algo';
import { dbscan, neighbours } from '../src/sims/dbscan/algo';
import { kmeans } from '../src/worlds/clusters/kmeans';
import { paths } from '../src/worlds/clusters/park';

const ALL: Pt[] = [...WALK, HOME], BOX: [Pt, Pt] = [[7, -5], [183, 101]], rim = () => 14;
/** 모은 자리(또는 원래 자리)에서 K-평균으로 나누고, 번호를 원래 산책로에 맞춘다 */
function run(pts: readonly Pt[], k: number, from = FROM, old = false) {
	const near = link(pts, k), g = kmeans(old ? pts : settle(near, pts), 2, 14).group, z = swap(g, from), group = g.map((v) => v ^ z);
	return { near, group, wrong: from.filter((f, i) => group[i] !== f).length, lines: near.reduce((s, l) => s + l.length, 0) / 2, cut: ncut(near, group, 2) };
}

test('이웃 수가 적든 많든 scikit-learn SpectralClustering 과 똑같이 나눈다', () => {
	/* sklearn 1.10.0  SpectralClustering(2, affinity='precomputed', assign_labels='kmeans', n_init=20), 줄은 kneighbors_graph 를 양쪽으로 이은 것 */
	const SK: Record<number, string> = {
		3: '0100101101011111011000001101000000000011100100110001010001100001010011100000000001000000010010111111111010001110000101100',
		8: '0100111101011111011000001111000000011011100100110101010001110011010011100000000101100001010010111111111010001110001101100',
		20: '0100111101011111011000001111000000011011100100110001010001110011010011100010000101001010010010111111111010001110001101100',
		30: '0100101101011111011000001101000000011011100100110001010001110011010011101110100001001010010010111111111010001110000101110'
	};
	for (const [k, want] of Object.entries(SK)) { const g = run(ALL, Number(k)).group; expect(g.map((v) => v ^ g[0]).join('')).toBe(want); }
});
test('줄어드는 비율과 모인 자리가 SciPy 로 구한 고유값, 고유벡터와 같다', () => {
	/* scipy.linalg.eigh(D^-½ W D^-½): 둘째·셋째 고유값, 둘째 고유벡터의 0·1·60·119·120번째 */
	const SP: Record<number, [number, number, number[]]> = {
		3: [0.99912461, 0.99778075, [0.729536, -1.48444, 1.01205, 0.970488, 0.504071]],
		8: [0.99723502, 0.98969909, [0.840843, -1.331661, 1.069976, 0.976656, 0.528067]],
		12: [0.99439994, 0.97733274, [0.956288, -1.279504, 1.211244, 0.728171, 0.557912]],
		30: [0.91416526, 0.71035923, [1.182951, -1.382735, 1.364056, -0.218641, 0.727361]]
	};
	for (const [k, [a, b, u]] of Object.entries(SP)) {
		const near = link(ALL, Number(k)), { value, vector: [v] } = steady(near), sign = Math.sign(v[0]);
		expect(value[0]).toBeCloseTo(a, 7); expect(value[1]).toBeCloseTo(b, 5);
		[0, 1, 60, 119, 120].forEach((i, j) => expect(sign * v[i]).toBeCloseTo(u[j], 5));
		/* 한 번 옮기면 모두가 똑같이 λ배가 된다 */
		gather(near, Array.from(v, (x): Pt => [x, 0])).forEach((p, i) => expect(p[0]).toBeCloseTo(value[0] * v[i], 6));
	}
});
test('이어진 사람들의 평균 자리로 되풀이해 옮기면 고유벡터로 구한 자리에 닿고, 그림을 벗어나지 않는다', () => {
	expect(gather([[1], [0, 2], [1]], [[0, 0], [3, 6], [9, 0]])).toEqual([[3, 6], [4.5, 0], [3, 6]]);
	for (const k of [2, 5, 8, 14, 30]) {
		const near = link(ALL, k), end = enlarge(near, ALL, settle(near, ALL), BOX, rim).seats; let seats = ALL, last = ALL, turns = 0, frames = 0;
		for (;;) { const next = turns ? Math.max(turns + 1, Math.round(turns * 1.25)) : 1; seats = gather(near, seats, next - turns); turns = next; frames++; const now = enlarge(near, ALL, seats, BOX, rim).seats, still = now.every((p, i) => Math.hypot(p[0] - last[i][0], p[1] - last[i][1]) <= 0.1); last = now; if (still) break; }
		last.forEach((p, i) => expect(Math.hypot(p[0] - end[i][0], p[1] - end[i][1])).toBeLessThan(0.15));
		expect(frames).toBeLessThan(45);
		for (const [x, y] of end) { expect(Math.abs(x - 95)).toBeLessThan(74 + 1e-9); expect(Math.abs(y - 48)).toBeLessThan(39 + 1e-9); }
		/* 떠나기 전에는 원래 자리 그대로 그린다 */
		enlarge(near, ALL, ALL, BOX, rim, 0).seats.forEach((p, i) => { expect(p[0]).toBeCloseTo(ALL[i][0], 9); expect(p[1]).toBeCloseTo(ALL[i][1], 9); });
	}
	/* 비켜 세운 뒤에는 아무도 겹치지 않고, 처음 놓은 사람은 제자리에 있다 */
	const same = Array.from({ length: 80 }, (): Pt => [5, 5]), free = apart(same, 4, 3, 9);
	expect(free[3]).toEqual([5, 5]);
	apart(same, 4, 3, 9, [0, 60, 0, 60]).forEach(([x, y]) => { expect(Math.min(x, y)).toBeGreaterThanOrEqual(0); expect(Math.max(x, y)).toBeLessThanOrEqual(60); });
	free.forEach((p, i) => free.forEach((q, j) => { if (j > i) expect(Math.hypot(p[0] - q[0], p[1] - q[1])).toBeGreaterThanOrEqual(i === 3 || j === 3 ? 9 : 4); }));
});
test('외따로 있는 사람을 넣거나 주황 사람을 옮겨 오래 되풀이해도, 끝 그림은 고유벡터로 구한 자리다', () => {
	/* 그림이 줄어드는 대로 두면 5,299번 뒤에는 자리의 차이가 셈의 자릿수 아래로 사라져 28 m 까지 어긋나던 경우(이웃 7명)를 넣는다 */
	const box: [Pt, Pt] = [[0, -8], [190, 104]];
	for (const [k, me] of [[7, HOME], [8, HOME], [8, [49, 46]], [8, [60, 29]], [8, [105, 37]], [8, [180, -1]]] as [number, Pt][]) {
		const all = [...WALK, me, ...LONE], near = link(all, k), end = enlarge(near, all, settle(near, all), box, rim).seats, wide = frame(near, all).size;
		let w: Walk = { seats: all, turns: 0, times: 1 }, last: readonly Pt[] = all;
		for (;;) { w = onward(near, all, w, Math.max(w.turns + 1, Math.round(w.turns * 1.25))); expect(frame(near, w.seats).size).toBeCloseTo(wide, 6); const now = enlarge(near, all, w.seats, box, rim).seats, still = now.every((p, i) => Math.hypot(p[0] - last[i][0], p[1] - last[i][1]) <= 0.1); last = now; if (still) break; }
		expect(w.turns).toBeLessThan(20000);
		last.forEach((p, i) => expect(Math.hypot(p[0] - end[i][0], p[1] - end[i][1])).toBeLessThan(0.5));
		/* 몇 배로 키웠는지는 고유값대로다: 한 번에 λ배로 줄어든다 */
		const l = steady(near).value[0], more = onward(near, all, w, w.turns + 10); expect(more.times / w.times).toBeCloseTo(l ** -10, 4);
	}
});
test('글과 그래프에 적은 숫자', () => {
	const near8 = link(ALL, 8);
	expect(MISS.map(([k]) => run(ALL, k).wrong)).toEqual(MISS.map(([, n]) => n));
	const a = run(ALL, 8), b = run(ALL, 8, FROM, true), c = run(ALL, 30), d = run(ALL, 2), full = [...ALL, ...LONE], e = run(full, 8);
	expect([a.lines, a.cut.cut, a.wrong]).toEqual([525, 2, 0]); expect(a.cut.value).toBeCloseTo(0.0076, 4);
	expect(near8[120].map((j) => FROM[j]).filter((f) => f === 1)).toHaveLength(2);
	expect([b.cut.cut, b.wrong]).toEqual([22, 25]); expect(b.cut.value).toBeCloseTo(0.0839, 4);
	expect([c.lines, c.cut.cut, c.wrong]).toEqual([2062, 202, 14]);
	expect(cuts(c.near, [...FROM, c.group[120]]).length).toBeGreaterThan(300);
	expect([pieces(d.near).count, d.cut.cut, d.wrong]).toEqual([5, 0, 43]);
	expect([full.length, e.lines, e.cut.cut, e.wrong]).toEqual([132, 606, 23, 40]);
	/* 외따로 있는 사람까지 넣으면 산책로 사이보다 산책로 중간이 약하다 */
	expect(e.cut.value).toBeLessThan(ncut(e.near, e.group.map((g, i) => FROM[i] ?? g), 2).value);
	/* 같은 사람들을 DBSCAN 은 처음 설정(11 m 안에 4명)으로 모두 제대로 나눈다 */
	const db = dbscan(neighbours(full, 11), 4), z = db.label[0] ^ FROM[0];
	expect(db.groups).toBe(2); FROM.forEach((f, i) => expect(db.label[i] ^ z).toBe(f)); full.slice(120).forEach((_, i) => expect(db.label[120 + i]).toBe(-1));
});
test('사람들을 다시 뿌려도 같은 이야기다', () => {
	for (let seed = 1; seed <= 40; seed++) {
		const c = paths(seed), walk = c.pts.filter((_, i) => c.from[i] >= 0), from = c.from.filter((f) => f >= 0);
		expect(run(walk, 8, from).wrong).toBe(0); expect(run(walk, 30, from).wrong).toBeGreaterThan(5); expect(run(walk, 8, from, true).wrong).toBeGreaterThan(15);
	}
});
