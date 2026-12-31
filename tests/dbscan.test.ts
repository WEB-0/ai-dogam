import { expect, test } from 'vitest';
import { LONE, begin, copy, dbscan, hues, look, more, neighbours, type Pt } from '../src/sims/dbscan/algo';
import { kmeans } from '../src/worlds/clusters/kmeans';
import { meetups, paths } from '../src/worlds/clusters/park';
import { rng } from '../src/kit/rng';

const park = paths(59), three = meetups(2);
const line = (label: readonly number[]) => label.map((v) => (v < 0 ? '-' : v.toString(36))).join('');

test('scikit-learn DBSCAN 과 이름표까지 같다', () => {
	/* sklearn 1.10.0  DBSCAN(eps=r, min_samples=m).fit(P).labels_ */
	const SK: [readonly Pt[], number, number, string][] = [
		[park.pts, 6, 4, '-640129343-586197097--5-b-48721004-b-408808790414466-5-25ab74b41--80-0-87--100a164--c5c4480724c0c2-60dad37------7-59d5-13650d234a6--'],
		[park.pts, 7.5, 6, '21---0--2---011-43-4------2040-3-----2-00304-3-12-11-----1--2-21--0--3-04--13-111--------030-2-3---13312-4----------3--1-1--30-211--'],
		[park.pts, 11, 4, '0100111101-011111011--00000111100000-001101110010011-0-1010100011-10-0-11-0100111000000001011000010100101111-1111101000111000110110-'],
		[park.pts, 17.5, 4, '0000000000-0000000000-00000000000000-000000000000000-0-0000000000-00-0-00-0000000000000000000000000000000000000000000000000000000000'],
		[three.pts, 12, 4, '01200--11010000002111111001-1--11011-01011110-001--00211-111-0--11-100-0-1200-001000011---00']
	];
	for (const [p, r, m, want] of SK) expect(line(dbscan(neighbours(p, r), m).label)).toBe(want);
});
test('정의대로: 빽빽한 점끼리 이어진 덩어리가 무리이고, 빽빽한 점에 닿지 않으면 외톨이다', () => {
	for (let seed = 1; seed <= 60; seed++) {
		const g = rng(seed), n = 60, p: Pt[] = Array.from({ length: n }, () => [g.range(0, 100), g.range(0, 60)]), need = 2 + g.int(5), r = g.range(5, 16);
		const near = neighbours(p, r), core = near.map((q) => q.length >= need), s = dbscan(near, need);
		/* 넓게 훑어 구한 덩어리 */
		const part = new Array<number>(n).fill(-1); let k = 0;
		for (let i = 0; i < n; i++) if (core[i] && part[i] < 0) { const q = [i]; part[i] = k; while (q.length) for (const j of near[q.pop()!]) if (core[j] && part[j] < 0) { part[j] = k; q.push(j); } k++; }
		expect(s.groups).toBe(k);
		for (let i = 0; i < n; i++) {
			if (core[i]) expect(s.label[i]).toBe(part[i]);
			else { const ok = new Set(near[i].filter((j) => core[j]).map((j) => part[j])); expect(ok.size ? ok.has(s.label[i]) : s.label[i] === LONE).toBe(true); }
			if (s.by[i] >= 0) { expect(near[i]).toContain(s.by[i]); expect(core[s.by[i]]).toBe(true); expect(s.label[s.by[i]]).toBe(s.label[i]); }
		}
	}
});
test('누구에게서 시작하든 빽빽한 점의 무리와 색은 같고, 한 명씩 보아도 끝은 같다', () => {
	const near = neighbours(park.pts, 7.5), base = dbscan(near, 4), h0 = hues(base, near, 4);
	for (const start of [3, 40, 77, 120]) {
		const order = [start, ...park.pts.map((_, i) => i).filter((i) => i !== start)], s = dbscan(near, 4, order), h = hues(s, near, 4);
		near.forEach((q, i) => { if (q.length >= 4) expect(h[s.label[i]]).toBe(h0[base.label[i]]); });
		let t = begin(near.length), steps = 0;
		do { t = copy(t); look(t, near, 4, order); steps++; } while (more(t));
		expect(t.label).toEqual(s.label); expect(steps).toBe(near.length); // 사람마다 꼭 한 번씩 둘러본다
	}
});
const at = (r: number, m = 4) => dbscan(neighbours(park.pts, r), m);
test('글에 적은 숫자', () => {
	expect(park.pts.length).toBe(132);
	const a = at(11);
	expect(a.groups).toBe(2);
	expect(a.label.map((g) => (g < 0 ? -1 : g))).toEqual(park.from); // 산책로 둘과 외따로 있는 12명을 모두 맞힌다
	expect(at(6).groups).toBe(14);
	expect(at(6).label.filter((g) => g < 0).length).toBeGreaterThan(12);
	expect([at(17).groups, at(17.5).groups]).toEqual([2, 1]);
	/* 17.5 m 에서 두 산책로를 이어 준 사람은 외따로 있던 한 명뿐이다 */
	const near = neighbours(park.pts, 17.5), link = near.map((_, i) => i).filter((i) => near[i].length >= 4 && [0, 1].every((k) => near[i].some((j) => park.from[j] === k && near[j].length >= 4)));
	expect(link.length).toBe(1);
	expect(park.from[link[0]]).toBe(-1);
	const m = kmeans(park.pts, 2, 20);
	expect(m.J).toBeCloseTo(164641.8797, 3); // sklearn KMeans(n_init=50)
	const cut = [0, 1].map((f) => park.from.filter((v, i) => v === f && m.group[i] !== m.group[park.from.findIndex((w, j) => w === f && (f ? park.pts[j][0] > 150 : park.pts[j][0] < 40))]).length);
	expect(cut).toEqual([14, 14]);
});
test('씨앗을 바꾸어도: 두 산책로를 꼭 맞히는 반지름이 있고, 절반으로 줄이면 여러 토막이 난다', () => {
	let hit = 0, burst = 0, straight = 0; const S = 60;
	for (let seed = 1; seed <= S; seed++) {
		const c = paths(seed), ok = [8, 9, 10, 11, 12, 13].some((r) => dbscan(neighbours(c.pts, r), 4).label.join() === c.from.join());
		if (ok) hit++;
		if (Math.max(...[5.5, 6].map((r) => dbscan(neighbours(c.pts, r), 4).groups)) >= 8) burst++;
		const m = kmeans(c.pts, 2, 8), cross = c.from.filter((f, i) => f >= 0 && f !== m.group[i]).length; if (Math.min(cross, 120 - cross) > 20) straight++;
	}
	console.log(`꼭 맞히는 반지름이 있는 씨앗 ${hit}/${S}, 줄이면 여덟 토막이 넘는 씨앗 ${burst}/${S}, K-평균이 20명 넘게 섞는 씨앗 ${straight}/${S}`);
	expect(hit).toBeGreaterThan(S * 0.9); expect(burst).toBeGreaterThan(S * 0.9); expect(straight).toBe(S);
});
test('빽빽함이 다른 세 모임은 어떤 반지름과 기준으로도 셋으로 갈리지 않고, K-평균은 꼭 맞힌다', () => {
	const main = (label: readonly number[], k: number) => { const c = new Map<number, number>(); three.from.forEach((f, i) => { if (f === k && label[i] >= 0) c.set(label[i], (c.get(label[i]) ?? 0) + 1); }); const b = [...c].sort((x, y) => y[1] - x[1])[0]; return b ? [b[0], b[1] / three.from.filter((f) => f === k).length] : [-9 - k, 0]; };
	for (let r = 3; r <= 24; r += 0.5) for (let m = 2; m <= 10; m++) { const l = dbscan(neighbours(three.pts, r), m).label, b = [0, 1, 2].map((k) => main(l, k)); expect(new Set(b.map((v) => v[0])).size === 3 && b.every((v) => v[1] >= 0.7)).toBe(false); }
	const g = kmeans(three.pts, 3, 20).group;
	expect(new Set(three.from.map((f, i) => f + ':' + g[i])).size).toBe(3);
	const seven = dbscan(neighbours(three.pts, 7), 4);
	expect([seven.groups, seven.label.filter((v) => v < 0).length]).toEqual([2, 24]);
	expect(three.from.every((f, i) => (f === 2) === (seven.label[i] < 0))).toBe(true); // 오른쪽 사람들만 모두 외톨이
});
