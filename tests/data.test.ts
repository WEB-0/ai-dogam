/* src/data 의 실제 자료가 원본 그대로인지, 파이썬으로 구한 기준값이 브라우저에서 쓰는 셈으로도 나오는지 확인한다. */
import { describe, expect, test } from 'vitest';
import { argmax, dist2, mean, range, sigmoid, solve, std, sum } from '../src/kit/math';
import { rng } from '../src/kit/rng';
import { PENGUIN_SOURCE, PENGUINS } from '../src/data/penguins';
import { BIKE_BY_HOUR, BIKE_DAYS, BIKE_OPEN, BIKE_SOURCE } from '../src/data/bike';
import { BIKE_HOURLY, BIKE_HOURLY_RAIN, BIKE_HOURLY_SOURCE, BIKE_HOURLY_START, BIKE_HOURLY_TEMP } from '../src/data/bike-hourly';
import { FIT_ALL, FIT_AT, FIT_FEW, FIT_SOURCE, toZ } from '../src/data/bike-fit';
import { INSTRUCTOR, KARATE, KARATE_CHECK, KARATE_EDGES, KARATE_LICENSE, KARATE_NEIGHBORS, KARATE_SOURCE, KARATE_WEIGHTS, PRESIDENT } from '../src/data/karate';
import { gray96, luma, PHOTO_SOURCE, PHOTOS, photoUrl, toBytes } from '../src/data/photos';
import { rgb96 } from '../src/data/photos-rgb';
import { BOOKS, RATING_CHECK, RATING_SOURCE, RATINGS, SHOWN } from '../src/data/ratings';
import { TUMOR_CHECK, TUMOR_FEATURES, TUMOR_MODEL, TUMOR_SOURCE, TUMORS } from '../src/data/tumor';

const corr = (a: number[], b: number[]) => { const ma = mean(a), mb = mean(b); return sum(a.map((v, i) => (v - ma) * (b[i] - mb))) / (a.length * std(a) * std(b)); };
const rmse = (a: number[], b: number[]) => Math.sqrt(mean(a.map((v, i) => (v - b[i]) ** 2)));

test('자료마다 다시 나눠 주어도 되는 라이선스가 적혀 있다', () => {
	for (const s of [PENGUIN_SOURCE, BIKE_SOURCE, BIKE_HOURLY_SOURCE, FIT_SOURCE, KARATE_SOURCE, PHOTO_SOURCE, RATING_SOURCE, TUMOR_SOURCE]) expect(s).toMatch(/CC0|CC BY( |-SA )4\.0|BSD 3-Clause/);
	for (const p of PHOTOS) expect(p.credit).toMatch(/CC0|공공 영역/);
	expect(KARATE_LICENSE).toMatch(/^Copyright \(c\) 2004-\d+, NetworkX Developers[\s\S]*SUCH DAMAGE\.$/);
});

test('펭귄: 342마리', () => {
	expect(PENGUINS.length).toBe(342);
	expect([0, 1, 2].map((s) => PENGUINS.filter((p) => p[0] === s).length)).toEqual([151, 68, 123]);
	expect(mean(PENGUINS.map((p) => p[4]))).toBeCloseTo(4201.75, 1);
});

describe('서울 공공자전거', () => {
	const t = BIKE_OPEN.map((d) => d.temp), y = BIKE_OPEN.map((d) => d.count);
	test('365일, 합계와 평균', () => {
		expect(BIKE_DAYS.length).toBe(365);
		expect([BIKE_DAYS[0].date, BIKE_DAYS[0].dow, BIKE_DAYS[364].date]).toEqual(['2017-12-01', 5, '2018-11-30']);
		expect(sum(BIKE_DAYS.map((d) => d.count))).toBe(6172314);
		expect(BIKE_OPEN.length).toBe(352);
		expect(mean(y)).toBeCloseTo(17489.42, 1);
		expect([Math.min(...y), Math.max(...y)]).toEqual([977, 36149]);
		expect(BIKE_DAYS.filter((d) => !d.open).map((d) => d.count)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 16037, 0, 0, 0, 0]);
		expect([0, 1, 2, 3].map((s) => BIKE_DAYS.filter((d) => d.season === s).length)).toEqual([92, 92, 91, 90]);
		expect(BIKE_DAYS.filter((d) => d.holiday).length).toBe(18);
		expect(mean(BIKE_DAYS.map((d) => d.temp))).toBeCloseTo(12.8838, 3);
		expect(sum(BIKE_DAYS.map((d) => d.rain))).toBeCloseTo(1302.5, 1);
		expect(corr(t, y)).toBeCloseTo(0.75379, 4);
		for (const d of BIKE_DAYS) { expect(d.humidity).toBeGreaterThan(10); expect(d.humidity).toBeLessThanOrEqual(100); }
	});
	test('시간대별 평균이 하루 자료와 맞고, 평일에는 출퇴근 때 솟는다', () => {
		const work = BIKE_OPEN.filter((d) => d.dow > 0 && d.dow < 6 && !d.holiday), rest = BIKE_OPEN.filter((d) => d.dow === 0 || d.dow === 6);
		expect([work.length, rest.length]).toEqual([238, 101]);
		expect(Math.abs(sum(BIKE_BY_HOUR.weekday) - mean(work.map((d) => d.count)))).toBeLessThan(12);
		expect(Math.abs(sum(BIKE_BY_HOUR.weekend) - mean(rest.map((d) => d.count)))).toBeLessThan(12);
		expect(argmax(BIKE_BY_HOUR.weekday)).toBe(18);
		expect(argmax(BIKE_BY_HOUR.weekday.slice(0, 12))).toBe(8);
		expect(argmax(BIKE_BY_HOUR.weekend)).toBe(17);
	});
	test('8주치 시간별 기록을 하루씩 더하면 하루 자료와 똑같다', () => {
		for (const a of [BIKE_HOURLY, BIKE_HOURLY_TEMP, BIKE_HOURLY_RAIN]) expect(a.length).toBe(1344);
		const s = BIKE_DAYS.findIndex((d) => d.date === BIKE_HOURLY_START);
		expect(BIKE_DAYS[s].dow).toBe(1);
		for (let k = 0; k < 56; k++) {
			const d = BIKE_DAYS[s + k], of = (a: readonly number[]) => a.slice(k * 24, k * 24 + 24);
			expect(d.open).toBe(true);
			expect(sum(of(BIKE_HOURLY))).toBe(d.count);
			expect(Math.abs(mean(of(BIKE_HOURLY_TEMP)) - d.temp)).toBeLessThan(0.051);
			expect(sum(of(BIKE_HOURLY_RAIN))).toBeCloseTo(d.rain, 5);
		}
		/* 요일×시각 평균이 설명하는 몫 */
		const week = range(168).map((h) => mean(range(8).map((w) => BIKE_HOURLY[w * 168 + h])));
		const m = mean(BIKE_HOURLY), r2 = 1 - sum(BIKE_HOURLY.map((v, i) => (v - week[i % 168]) ** 2)) / sum(BIKE_HOURLY.map((v) => (v - m) ** 2));
		expect(r2).toBeCloseTo(0.751, 3);
	});

	/* 정규방정식으로 푼 다항식 */
	const poly = (x: number[], y: number[], d: number) => { const z = x.map(toZ), n = d + 1, A = range(n).map((i) => range(n).map((j) => sum(z.map((v) => v ** (i + j))))); return solve(A, range(n).map((i) => sum(z.map((v, k) => v ** i * y[k])))); };
	const at = (w: readonly number[], x: number) => w.reduce((s, c, i) => s + c * toZ(x) ** i, 0);
	test('다항식 맞춤이 파이썬과 같다', () => {
		const inFew = new Set(FIT_FEW.days), few = BIKE_DAYS.filter((d) => inFew.has(d.i)), left = BIKE_OPEN.filter((d) => !inFew.has(d.i));
		expect([few.length, left.length]).toEqual([13, 339]);
		let worst = 0;
		for (const [ds, fits] of [[BIKE_OPEN, FIT_ALL.fits], [few, FIT_FEW.fits]] as const) for (const f of fits) {
			const x = ds.map((d) => d.temp), c = ds.map((d) => d.count), w = poly(x, c, f.degree);
			FIT_AT.forEach((q, i) => { worst = Math.max(worst, Math.abs(at(w, q) - f.at[i])); expect(Math.abs(at(f.w, q) - f.at[i])).toBeLessThan(0.02); });
			expect(rmse(x.map((q) => at(w, q)), c)).toBeCloseTo(f.rmse, 1);
			expect(1 - f.rmse ** 2 / std(c) ** 2).toBeCloseTo(f.r2, 4);
			if (f.test) expect(rmse(left.map((d) => at(w, d.temp)), left.map((d) => d.count))).toBeCloseTo(f.test, 0);
		}
		console.log('다항식 예측의 가장 큰 차이(회)', worst);
		expect(worst).toBeLessThan(0.1);
		/* 구부릴수록 배운 날은 잘 맞히고 다른 날은 못 맞힌다 */
		expect(FIT_FEW.fits.map((f) => Math.round(f.rmse))).toEqual([5782, 5361, 1323]);
		expect(FIT_FEW.fits.map((f) => Math.round(f.test!))).toEqual([6752, 6707, 15784]);
	});
	test('포아송 회귀가 파이썬과 같다', () => {
		const z = t.map(toZ);
		let b = [Math.log(mean(y)), 0];
		for (let k = 0; k < 30; k++) { const m = z.map((v) => Math.exp(b[0] + b[1] * v)), s = (f: (i: number) => number) => sum(z.map((_, i) => f(i))); const h = s((i) => m[i] * z[i]); b = solve([[sum(m), h], [h, s((i) => m[i] * z[i] ** 2)]], [s((i) => y[i] - m[i]), s((i) => z[i] * (y[i] - m[i]))]).map((v, i) => v + b[i]); }
		FIT_ALL.poisson.w.forEach((v, i) => expect(b[i]).toBeCloseTo(v, 6));
		FIT_AT.forEach((q, i) => expect(Math.abs(Math.exp(b[0] + b[1] * toZ(q)) - FIT_ALL.poisson.at[i])).toBeLessThan(0.02));
	});
});

describe('가라테 동아리', () => {
	const Q = (g: readonly number[]) => sum(KARATE_EDGES.map(([a, b]) => (g[a] === g[b] ? 1 : 0))) / 78 - sum([...new Set(g)].map((c) => (sum(KARATE.map((m) => (g[m.id] === c ? KARATE_NEIGHBORS[m.id].length : 0))) / 156) ** 2));
	test('34명 78줄, 17명씩 두 편', () => {
		expect([KARATE.length, KARATE_EDGES.length, KARATE_WEIGHTS.length]).toEqual([34, 78, 78]);
		expect(new Set(KARATE_EDGES.map(([a, b]) => a * 34 + b)).size).toBe(78);
		for (const [a, b] of KARATE_EDGES) expect(a).toBeLessThan(b);
		expect(sum(KARATE.map((m) => m.side))).toBe(17);
		expect([KARATE[INSTRUCTOR].side, KARATE[PRESIDENT].side]).toEqual([0, 1]);
		expect([INSTRUCTOR, PRESIDENT, 32].map((i) => KARATE_NEIGHBORS[i].length)).toEqual([16, 17, 12]);
		expect(sum(KARATE_WEIGHTS)).toBe(231);
		expect(KARATE_EDGES.filter(([a, b]) => KARATE[a].side !== KARATE[b].side).length).toBe(11);
		const tri = sum(KARATE_EDGES.map(([a, b]) => KARATE_NEIGHBORS[a].filter((c) => KARATE_NEIGHBORS[b].includes(c)).length)) / 3;
		expect(tri).toBe(45);
	});
	test('모듈성과 페이지랭크가 networkx 와 같다', () => {
		expect(Q(KARATE.map((m) => m.side))).toBeCloseTo(KARATE_CHECK.realQ, 5);
		expect(Q([...KARATE_CHECK.bestGroups].map(Number))).toBeCloseTo(KARATE_CHECK.bestQ, 5);
		let p = KARATE.map(() => 1 / 34);
		for (let k = 0; k < 200; k++) p = KARATE.map((m) => 0.15 / 34 + 0.85 * sum(KARATE_NEIGHBORS[m.id].map((j) => p[j] / KARATE_NEIGHBORS[j].length)));
		p.forEach((v, i) => expect(Math.abs(v - KARATE_CHECK.pagerank[i])).toBeLessThan(1e-6));
	});
	test('자리가 겹치지 않고 남의 줄에 가리지 않는다', () => {
		let near = 9, touch = 9;
		for (const a of KARATE) {
			expect(Math.abs(a.x)).toBeLessThanOrEqual(1); expect(Math.abs(a.y)).toBeLessThanOrEqual(0.7);
			for (const b of KARATE) if (b.id > a.id) near = Math.min(near, Math.sqrt(dist2([a.x, a.y], [b.x, b.y])));
			for (const [i, j] of KARATE_EDGES) if (i !== a.id && j !== a.id) {
				const p = KARATE[i], q = KARATE[j], dx = q.x - p.x, dy = q.y - p.y, u = Math.max(0, Math.min(1, ((a.x - p.x) * dx + (a.y - p.y) * dy) / (dx * dx + dy * dy)));
				touch = Math.min(touch, Math.hypot(a.x - p.x - u * dx, a.y - p.y - u * dy));
			}
		}
		console.log('점 사이 최소', near.toFixed(3), '점과 남의 줄 사이 최소', touch.toFixed(3));
		expect(near).toBeGreaterThan(0.16); expect(touch).toBeGreaterThan(0.05);
	});
});

describe('사진', () => {
	/* 파이썬에서 잰 회색 평균·표준편차 */
	const REF = { cat: [0.4607, 0.1197], coffee: [0.3756, 0.2438], rocket: [0.2454, 0.1277], galaxy: [0.0854, 0.1165], brick: [0.4371, 0.0857] };
	test('96×96 값의 개수와 평균, 회색은 컬러에서 밝기 식으로 나온다', () => {
		expect(PHOTOS.length).toBe(5);
		for (const { name, color } of PHOTOS) {
			const g = gray96(name), c = rgb96(name);
			expect([g.length, c.length]).toEqual([9216, 27648]);
			expect(mean(g)).toBeCloseTo(REF[name][0], 3); expect(std(g)).toBeCloseTo(REF[name][1], 3);
			let far = 0, tint = 0;
			for (let i = 0; i < g.length; i++) { far = Math.max(far, Math.abs(luma(c[i * 3], c[i * 3 + 1], c[i * 3 + 2]) - g[i])); tint = Math.max(tint, Math.abs(c[i * 3] - c[i * 3 + 2])); }
			expect(far).toBeLessThan(0.51 / 255); expect(tint > 0.01).toBe(color);
		}
		const a = gray96('cat'); a[0] = 9; expect(gray96('cat')[0]).toBeLessThanOrEqual(1);
	});
	test('192×192 JPEG 이다', async () => {
		for (const { name } of PHOTOS) {
			const url = await photoUrl(name);
			expect(url.startsWith('data:image/jpeg;base64,')).toBe(true);
			const b = toBytes(url.split(',')[1]);
			expect([b[0], b[1], b[b.length - 2], b[b.length - 1]]).toEqual([0xff, 0xd8, 0xff, 0xd9]);
			let i = 2;
			while (b[i + 1] !== 0xc0) i += 2 + b[i + 2] * 256 + b[i + 3];
			expect([b[i + 5] * 256 + b[i + 6], b[i + 7] * 256 + b[i + 8], b[i + 9]]).toEqual([192, 192, 3]);
		}
	});
});

describe('책 별점', () => {
	const hid = RATINGS.flatMap((r, u) => r.flatMap((v, i) => (SHOWN[u][i] ? [] : [[u, i, v]])));
	const off = (f: (u: number, i: number) => number) => Math.sqrt(mean(hid.map(([u, i, v]) => (Math.max(1, Math.min(5, f(u, i))) - v) ** 2)));
	const mu = mean(RATINGS.flatMap((r, u) => r.filter((_, i) => SHOWN[u][i])));
	test('24명 × 16권, 154칸을 가렸다', () => {
		expect([RATINGS.length, SHOWN.length, BOOKS.length]).toEqual([24, 24, 16]);
		for (const r of RATINGS) { expect(r.length).toBe(16); for (const v of r) expect([1, 2, 3, 4, 5]).toContain(v); }
		expect(hid.length).toBe(154);
		expect(mean(RATINGS.flat())).toBeCloseTo(3.7708, 3);
		expect(Math.min(...SHOWN.map((r) => r.filter(Boolean).length))).toBe(7);
		expect(Math.min(...BOOKS.map((_, i) => SHOWN.filter((r) => r[i]).length))).toBe(11);
		expect([0, 1, 2, 3].map((g) => BOOKS.filter((b) => b.group === g).length)).toEqual([4, 4, 4, 4]);
	});
	/* 번갈아 푸는 최소제곱 */
	function factor(k: number, seed: number) {
		const r = rng(seed), P = RATINGS.map(() => range(k).map(() => r.normal(0, 0.1))), V = BOOKS.map(() => range(k).map(() => r.normal(0, 0.1))), bu = RATINGS.map(() => 0), bi = BOOKS.map(() => 0);
		const pq = (u: number, i: number) => P[u].reduce((s, v, a) => s + v * V[i][a], 0), us = BOOKS.map((_, i) => range(24).filter((u) => SHOWN[u][i])), is = RATINGS.map((_, u) => range(16).filter((i) => SHOWN[u][i]));
		const ridge = (F: number[][], e: number[]) => solve(range(k).map((a) => range(k).map((b) => sum(F.map((f) => f[a] * f[b])) + (a === b ? 2 : 0))), range(k).map((a) => sum(F.map((f, j) => f[a] * e[j]))));
		for (let t = 0; t < 60; t++) {
			is.forEach((l, u) => { bu[u] = sum(l.map((i) => RATINGS[u][i] - mu - bi[i] - pq(u, i))) / (l.length + 3); });
			us.forEach((l, i) => { bi[i] = sum(l.map((u) => RATINGS[u][i] - mu - bu[u] - pq(u, i))) / (l.length + 3); });
			if (!k) continue;
			is.forEach((l, u) => { P[u] = ridge(l.map((i) => V[i]), l.map((i) => RATINGS[u][i] - mu - bu[u] - bi[i])); });
			us.forEach((l, i) => { V[i] = ridge(l.map((u) => P[u]), l.map((u) => RATINGS[u][i] - mu - bu[u] - bi[i])); });
		}
		return off((u, i) => mu + bu[u] + bi[i] + pq(u, i));
	}
	test('행렬 분해로 가린 별점을 더 잘 맞히고, 오차가 파이썬과 같다', () => {
		const book = BOOKS.map((_, i) => { const l = range(24).filter((u) => SHOWN[u][i]); return mean(l.map((u) => RATINGS[u][i])); });
		expect(off((_, i) => book[i])).toBeCloseTo(RATING_CHECK.bookMean, 3);
		expect(factor(0, 1)).toBeCloseTo(RATING_CHECK.bias, 3);
		const gap = ([1, 2, 3] as const).flatMap((k) => [1, 2].map((s) => Math.abs(factor(k, s) - RATING_CHECK.factors[k])));
		console.log('행렬 분해 오차의 가장 큰 차이', Math.max(...gap));
		expect(Math.max(...gap)).toBeLessThan(0.002);
		expect(RATING_CHECK.factors[2]).toBeLessThan(RATING_CHECK.bias * 0.87);
	});
});

describe('유방 종괴', () => {
	const X = TUMORS.map((t) => t.x), y = TUMORS.map((t) => t.y), D = range(6);
	test('569줄, 악성 212', () => {
		expect([TUMORS.length, sum(y), TUMOR_FEATURES.length]).toEqual([569, 212, 6]);
		for (const k of D) { expect(mean(X.map((r) => r[k]))).toBeCloseTo(TUMOR_MODEL.mean[k], 5); expect(std(X.map((r) => r[k]))).toBeCloseTo(TUMOR_MODEL.sd[k], 5); }
		expect(X[0]).toEqual([17.99, 10.38, 0.1184, 0.2776, 0.1471, 0.2419]);
		expect(range(10).map((f) => TUMORS.filter((t) => t.fold === f).length)).toEqual([57, 57, 57, 57, 57, 57, 57, 57, 57, 56]);
	});
	test('혼동 행렬과 ROC 넓이', () => {
		const c = (a: number, b: boolean) => TUMORS.filter((t) => t.y === a && t.z > 0 === b).length;
		expect([c(1, true), c(1, false), c(0, true), c(0, false)]).toEqual([TUMOR_CHECK.tp, TUMOR_CHECK.fn, TUMOR_CHECK.fp, TUMOR_CHECK.tn]);
		const bad = TUMORS.filter((t) => t.y), ok = TUMORS.filter((t) => !t.y);
		expect(sum(bad.flatMap((b) => ok.map((o) => (b.z > o.z ? 1 : b.z === o.z ? 0.5 : 0)))) / (bad.length * ok.length)).toBeCloseTo(TUMOR_CHECK.auc, 5);
	});
	/* 벌점 1인 로지스틱 회귀를 뉴턴법으로 푼다 */
	function learn(rows: number[]) {
		const m = D.map((k) => mean(rows.map((i) => X[i][k]))), s = D.map((k) => std(rows.map((i) => X[i][k])));
		const F = (x: readonly number[]) => [1, ...D.map((k) => (x[k] - m[k]) / s[k])], A = rows.map((i) => F(X[i]));
		let w = new Array(7).fill(0);
		for (let it = 0; it < 25; it++) {
			const p = A.map((a) => sigmoid(sum(a.map((v, j) => v * w[j]))));
			const g = range(7).map((j) => sum(A.map((a, i) => a[j] * (y[rows[i]] - p[i]))) - (j ? w[j] : 0));
			const H = range(7).map((j) => range(7).map((l) => sum(A.map((a, i) => a[j] * a[l] * p[i] * (1 - p[i]))) + (j && j === l ? 1 : 0)));
			const d = solve(H, g);
			w = w.map((v, j) => v + d[j]);
		}
		return { w, z: (x: readonly number[]) => sum(F(x).map((v, j) => v * w[j])) };
	}
	test('다시 배워도 같은 점수가 나온다 (열 묶음 모두)', () => {
		let worst = 0;
		for (let f = 0; f < 10; f++) { const m = learn(range(569).filter((i) => TUMORS[i].fold !== f)); for (const t of TUMORS) if (t.fold === f) worst = Math.max(worst, Math.abs(m.z(t.x) - t.z)); }
		console.log('교차 검증 점수의 가장 큰 차이', worst);
		expect(worst).toBeLessThan(0.002);
	});
	test('모두 배운 모델: 파이썬이 낸 확률과 같다', () => {
		const M = TUMOR_MODEL, p = (x: readonly number[]) => sigmoid(M.bias + sum(D.map((k) => (M.w[k] * (x[k] - M.mean[k])) / M.sd[k])));
		[[0, 0.999076], [19, 0.076785], [100, 0.525766], [300, 0.999367], [568, 0.000152]].forEach(([i, v]) => expect(Math.abs(p(X[i]) - v)).toBeLessThan(2e-6));
		const { w } = learn(range(569));
		expect(w[0]).toBeCloseTo(M.bias, 5); D.forEach((k) => expect(w[k + 1]).toBeCloseTo(M.w[k], 5));
	});
});
