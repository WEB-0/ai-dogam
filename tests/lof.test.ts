import { describe, expect, test } from 'vitest';
import { field, gather, measure, own, probe, rank } from '../src/sims/lof/algo';
import { DAYS, find } from '../src/worlds/verdict/days';
import { rng } from '../src/kit/rng';
/* scikit-learn 1.10 LocalOutlierFactor 에 같은 352일(기온 ℃, 대여 천 회)을 준 점수. days 는 그날들 자신, free 는 새 자리 여덟 곳(novelty=True) */
import ref from './lof.ref.json';

const X = DAYS.map((q) => q.x), Y = DAYS.map((q) => q.y), c = gather(X, Y, 40);
const at = (k: number) => measure(c, k), day = (d: string, k = 10) => own(c, at(k), find(d));
const first = (x: number, y: number) => Math.min(...X.map((u, i) => Math.hypot(u - x, Y[i] - y)));

describe('LOF', () => {
	test('이웃 수 다섯 가지에서 352일과 새 자리의 점수가 scikit-learn 과 같다', () => {
		for (const [k, v] of Object.entries(ref.lof)) {
			const lv = at(Number(k));
			v.days.forEach((s, i) => expect(lv.score[i]).toBeCloseTo(s, 5));
			ref.free.forEach(([x, y], i) => expect(probe(c, lv, x, y).score).toBeCloseTo(v.free[i], 5));
		}
	});
	test('바탕의 값은 그 자리를 하나씩 시험한 값과 같다', () => {
		const lv = at(10), f = field(c, lv, 30, 20, (i) => -17 + i * 1.8, (j) => 38 - j * 2);
		for (let j = 0; j < 20; j += 3) for (let i = 0; i < 30; i += 4) { const p = probe(c, lv, -17 + i * 1.8, 38 - j * 2); expect(f.r[j * 30 + i]).toBeCloseTo(p.r, 4); expect(f.score[j * 30 + i]).toBeCloseTo(p.score, 4); }
	});
	test('간격이 같아도 추운 날들 옆에서는 언제나 점수가 훨씬 높다', () => {
		/* 추운 날들의 위와 비 온 날들의 오른쪽에서 아무 데나 고른 자리를, 간격이 같은 것끼리 짝지어 견준다 */
		const r = rng(3), lv = at(10), spot = (x: [number, number], y: [number, number]) => { for (;;) { const u = r.range(...x), v = r.range(...y); if (first(u, v) > 3) return probe(c, lv, u, v); } };
		let pairs = 0, more = 0, times = 0;
		for (let t = 0; t < 4000; t++) { const p = spot([-10, 0], [10, 17]), q = spot([24, 34], [0, 12]); if (Math.abs(p.r - q.r) > 0.1) continue; pairs++; if (p.score > q.score) more++; times += p.score / q.score; }
		expect(pairs).toBeGreaterThan(80); expect(more / pairs).toBeGreaterThan(0.98); expect(times / pairs).toBeGreaterThan(1.8);
	});
	test('글에 적은 숫자', () => {
		const A = [-6.5, 14.5] as const, B = [29.5, 4.5] as const, a = probe(c, at(10), ...A), b = probe(c, at(10), ...B), one = (v: number) => v.toFixed(1);
		const plain = (near: number[], [x, y]: readonly [number, number]) => near.reduce((s, o) => s + Math.hypot(X[o] - x, Y[o] - y), 0) / near.length;
		expect([one(a.r), one(b.r), one(a.score), one(b.score)]).toEqual(['7.7', '7.7', '3.4', '1.2']);
		expect([one(plain(a.near, A)), one(plain(b.near, B))]).toEqual(['7.7', '7.7']); // 두 점에서는 ‘평균 거리’가 글자 그대로 맞다
		expect(one(a.r / a.score)).toBe('2.3'); expect(Math.min(...b.near.map((o) => at(10).r[o]))).toBeGreaterThan(5.95); expect(b.r / b.score).toBeGreaterThan(6);
		expect(a.near.some((o) => DAYS[o].wet)).toBe(false); expect(b.near.every((o) => DAYS[o].wet)).toBe(true);
		const e = day('2017-12-24'), m = day('2018-05-18'); expect([one(e.r), one(m.r), one(e.score), one(m.score)]).toEqual(['3.7', '3.7', '2.1', '1.0']);
		const v = at(10), far = rank(v.r), odd = rank(v.score);
		const j = find('2018-07-01'); expect(odd[0]).toBe(find('2017-12-24')); expect(far.indexOf(j)).toBe(3); expect(one(day('2018-07-01').score)).toBe('1.0'); expect(day('2018-07-01').near.every((o) => DAYS[o].wet)).toBe(true); expect(DAYS[j].d.rain).toBe(81);
		/* 재는 법을 바꾸어도 외딴 날이다: 자로 잰 평균 거리로도, 열째 이웃까지의 거리로도 열 손가락 안에 든다 */
		expect(rank(X.map((x, i) => plain(own(c, v, i).near, [x, Y[i]]))).indexOf(j)).toBeLessThan(10); expect(rank(v.last).indexOf(j)).toBe(0);
		/* 맨 위 하루 말고는 점수가 뚝 끊기지 않는다 */
		const s = odd.map((i) => v.score[i]); expect(s[0] - s[1]).toBeGreaterThan(0.3); for (let i = 1; i < s.length - 1; i++) expect(s[i] - s[i + 1]).toBeLessThan(0.1);
		expect(rank(at(3).score)[0]).toBe(find('2018-06-09')); expect([one(at(3).score[find('2018-06-09')]), one(day('2018-06-09').score)]).toEqual(['2.3', '1.1']);
		expect(probe(c, at(40), ...B).near.filter((o) => !DAYS[o].wet).length).toBeGreaterThan(10); // 이웃 40일에는 마른 날도 든다
		expect(far.slice(0, 10).every((i) => DAYS[i].wet)).toBe(true); expect(far.slice(0, 10).filter((i) => odd.slice(0, 10).includes(i)).length).toBe(0);
		expect([v.score.filter((s) => s > 1.2).length, v.score.filter((s) => s > 1.4).length, at(3).score.filter((s) => s > 1.4).length]).toEqual([38, 10, 30]);
		expect([one(probe(c, at(40), ...A).score), one(probe(c, at(40), ...B).score)]).toEqual(['2.0', '1.7']);
		expect(one(probe(c, at(3), ...B).score)).toBe('3.4'); expect(DAYS[find('2017-12-24')].d.rain).toBe(20);
	});
});
