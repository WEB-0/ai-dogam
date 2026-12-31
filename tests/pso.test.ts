import { describe, expect, it } from 'vitest';
import { AROUND, DEPTH, FOUND, HEIGHT, PEAKS, START, WIDTH, height } from '../src/worlds/mountain/mountain';
import { ascent, atLeastOnce } from '../src/sims/hill-climbing/algo';
import { FAST, flight, KEEP, MANY, meanHeight, MOVES, near, OWN, peakOf, PULLS, RING, scatter, trial, turn, type Vec } from '../src/sims/pso/algo';
import { rng } from '../src/kit/rng';

/* 바깥 기준 1: 같은 규칙을 NumPy 로 따로 짜서 무리 20,000개를 날려 얻은 비율.
   [힘, 980 m, 660 m, 640 m 봉우리를 찾은 비율(%), 18마리 넘게 모인 비율(%), 마지막 평균 높이(m)] */
const FROM_START = [[0, 23.3, 17.82, 2.91, 0, 503.3], [0.05, 85.67, 7.85, 0.94, 0, 742], [0.1, 92.12, 6.84, 0.82, 2.1, 823.6], [0.2, 90.94, 7.83, 1.1, 82.1, 919.3], [0.4, 46.58, 37.82, 15.57, 95.4, 794.9], [0.8, 15.78, 59.06, 25.16, 98.6, 693.3], [1.2, 17.45, 49.16, 33.37, 90.3, 686]];
const EVERYWHERE = [[0, 81.75, 0.06, 0, 0, 632.9], [0.2, 99.88, 0.1, 0.01, 97.5, 961.9], [1.2, 99.08, 0.66, 0.27, 92.6, 948.1]];
/* 바깥 기준 2: 목표 둘이 움직이지 않을 때 한 마리가 머무는 자리의 평균과 표준편차. 모멘트 방정식을 풀어 얻은 정확한 값. [힘, 평균, 표준편차] */
const MOMENTS = [[0.1, 0.75, 0.118094], [0.2, 0.6, 0.170848], [0.8, 0.272727, 0.251377], [1.2, 0.2, 0.29542]];

describe('입자 군집 최적화', () => {
	it('다음 움직임은 세 화살표의 합이고, 1.5 km 를 넘으면 길이만 줄인다', () => {
		const at = { x: 1, y: 1 }, a = turn(at, [0.5, -0.2], { x: 2, y: 3 }, { x: 4, y: 0 }, 0.4, 0.5, 0.25);
		expect(a.keep).toEqual([0.4, expect.closeTo(-0.16, 12)]); expect(a.own).toEqual([expect.closeTo(0.15, 12), expect.closeTo(0.3, 12)]); expect(a.group).toEqual([expect.closeTo(0.3, 12), expect.closeTo(-0.1, 12)]);
		expect(a.sum[0]).toBeCloseTo(0.85, 12); expect(a.sum[1]).toBeCloseTo(0.04, 12);
		const b = turn(at, [1, 1], { x: 6, y: 3 }, { x: 7, y: 4 }, 1.2, 1, 1), x = b.keep[0] + b.own[0] + b.group[0], y = b.keep[1] + b.own[1] + b.group[1];
		expect(Math.hypot(...b.sum)).toBeCloseTo(FAST, 12); expect(b.sum[1] / b.sum[0]).toBeCloseTo(y / x, 12);
		expect([KEEP, OWN]).toEqual([0.8, 0.3]); // 글에 적은 수
	});
	it('한 마리가 두 목표 사이에 머무는 자리가 정확한 평균, 표준편차와 맞는다', () => {
		for (const [pull, mean, sd] of MOMENTS) {
			const r = rng(11), own = { x: 0.01, y: 0 }, best = { x: 0, y: 0 }; let at = { x: 0, y: 0 }, v: Vec = [0, 0], s = 0, q = 0; const N = 400000;
			for (let i = -200; i < N; i++) { v = turn(at, v, own, best, pull, r.next(), r.next()).sum; at = { x: at.x + v[0], y: at.y + v[1] }; if (i >= 0) { const u = at.x / 0.01; s += u; q += u * u; } }
			expect(Math.abs(s / N - mean), `${pull} 평균`).toBeLessThan(0.006); expect(Math.sqrt(q / N - (s / N) ** 2) / sd, `${pull} 표준편차`).toBeCloseTo(1, 1);
		}
	});
	it('처음에는 출발점 둘레에 퍼지고, 언제나 지도 안에서 1.5 km 안쪽으로 움직인다', () => {
		for (const { x, y } of scatter({ x: 4, y: 2 }, rng(1)).birds) expect(Math.hypot(x - 4, y - 2)).toBeCloseTo(RING, 9);
		for (let i = 0; i < 60; i++) {
			const f = flight(i % 2 ? START : null, PULLS[i % 7], 5 + i * 7919); expect(f.length).toBe(MOVES + 1);
			f.forEach(({ birds, best }, k) => {
				expect(birds.length).toBe(MANY);
				for (const b of birds) { expect(b.x >= 0 && b.x <= WIDTH && b.y >= 0 && b.y <= DEPTH).toBe(true); expect(Math.hypot(...b.v)).toBeLessThan(FAST + 1e-9); expect(b.own.z).toBeGreaterThanOrEqual(height(b.x, b.y) - 1e-9); }
				expect(best.z).toBe(Math.max(...birds.map((b) => b.own.z))); expect(best.z).toBeCloseTo(height(best.x, best.y), 9);
				if (k) f[k - 1].birds.forEach((a, j) => expect(Math.hypot(birds[j].x - a.x, birds[j].y - a.y)).toBeLessThan(FAST + 1e-9));
			});
		}
	});
	it('찾은 봉우리, 모인 정도, 평균 높이가 NumPy 로 따로 짠 것과 맞는다', () => {
		const N = 1000;
		for (const [from, table] of [[START, FROM_START], [null, EVERYWHERE]] as const) for (const [pull, p0, p1, p2, gather, mean] of table) {
			const got = [0, 0, 0]; let all = 0, high = 0;
			for (let i = 0; i < N; i++) { const e = flight(from, pull, 31 + i * 7919)[MOVES], k = peakOf(e); if (k >= 0 && k < 3) got[k]++; if (near(e, e.best) >= 18) all++; high += meanHeight(e) / N; }
			/* 표준오차의 네 배 안 */
			[p0, p1, p2, gather].forEach((w, k) => { const p = w / 100; expect(Math.abs([...got, all][k] / N - p), `${pull} ${k}`).toBeLessThan(4 * Math.sqrt((p * (1 - p)) / N) + 0.002); });
			expect(Math.abs(high - mean), `${pull} 평균 높이`).toBeLessThan(12);
		}
	}, 30000);
	it('글과 해 보기에 적은 숫자', () => {
		const hundred = (from: typeof START | null, l: number) => { let n = 0; for (let i = 0; i < 100; i++) if (trial(from, l, i) === 0) n++; return n; };
		const here = PULLS.map((_, l) => hundred(START, l)); expect(here).toEqual([24, 84, 91, 91, 45, 17, 17]);
		/* 100번의 결과가 정확한 확률에서 두 번 넘게 벗어나지 않는, 흔한 표본이다. 가장 잘 찾는 힘은 0.1과 0.2 */
		FROM_START.forEach(([, p], l) => expect(Math.abs(here[l] - p)).toBeLessThan(2));
		expect(PULLS.map((_, l) => hundred(null, l)).slice(1).every((n) => n >= 99)).toBe(true);
		/* 같은 100번에서: 힘 0.2 이면 열 번 안에 85번 찾는다. 따로 날면 서른 번을 움직여도 24번(위의 here[0]) */
		const soon = (l: number) => Array.from({ length: 100 }, (_, i) => flight(START, PULLS[l], 247205 + i * 7919).slice(0, 11).some((f) => f.best.z >= FOUND)).filter(Boolean).length;
		expect(PULLS[3]).toBe(0.2); expect(soon(3)).toBe(85);
		/* 높이를 620번 재는 동안 언덕 오르기는 13번쯤 새로 출발하고, 그러면 거의 틀림없이 꼭대기를 찾는다 */
		const cost = [...HEIGHT.keys()].reduce((n, i) => n + 1 + ascent(i).reduce((m, j) => m + AROUND[j].length, 0), 0) / HEIGHT.length;
		expect(MANY * (MOVES + 1)).toBe(620); expect(Math.round(620 / cost)).toBe(13); expect(atLeastOnce(13)).toBeGreaterThan(0.99);
		/* 화면이 쓰는 씨앗 226 */
		const end = (from: typeof START | null, l: number) => flight(from, PULLS[l], 226), east = (f: ReturnType<typeof end>) => Math.max(...f.flatMap((x) => x.birds.map((b) => b.x)));
		const alone = end(START, 0), e0 = alone[MOVES]; expect([Math.round(e0.best.z), peakOf(e0), near(e0, e0.best)]).toEqual([865, -1, 1]); expect(Math.hypot(e0.best.x - PEAKS[0].x, e0.best.y - PEAKS[0].y)).toBeLessThan(0.5);
		const fair = end(START, 3), e3 = fair[MOVES]; expect([fair.findIndex((f) => f.best.z >= FOUND), Math.round(e3.best.z), near(e3, e3.best)]).toEqual([5, 980, 20]);
		const strong = end(START, 6), e6 = strong[MOVES]; expect([Math.round(e6.best.z), near(e6, e6.best)]).toEqual([660, 20]); expect(east(strong)).toBeLessThan(5); // 980 m 봉우리(가로 6.25)에는 아무도 가지 않았다
		const wide = end(null, 6), w = wide[MOVES]; expect([Math.round(w.best.z), near(w, w.best)]).toEqual([980, 20]); expect(Math.min(...wide[0].birds.map((b) => Math.hypot(b.x - PEAKS[0].x, b.y - PEAKS[0].y)))).toBeLessThan(0.5);
	});
});
