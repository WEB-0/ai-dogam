import { describe, expect, it } from 'vitest';
import { DEPTH, FOUND, height, PEAKS, TOP, WIDTH } from '../src/worlds/mountain/mountain';
import { breed, BUDGET, CHANCES, kinds, lineage, MANY, mean, odds, parent, race, RIVALS, settle, SHAKE, summit, TIMES, trial } from '../src/sims/genetic/algo';
import { MANY as BIRDS, MOVES } from '../src/sims/pso/algo';
import { rng } from '../src/kit/rng';

/* 바깥 기준: 같은 규칙을 NumPy 로 따로 짜서 20,000번씩 돌려 얻은 값.
   [돌연변이 확률, 980 m 봉우리에서 끝난 비율(%), 한 번이라도 찾은 비율(%), 마지막 세대의 가장 높은 높이와 평균 높이(m)] */
const PLAIN = [[0, 28.47, 34.34, 869.8, 869.8], [0.02, 74.97, 81.03, 943.9, 930.2], [0.05, 92.98, 95.12, 960.9, 936.3], [0.1, 96.8, 97.31, 967.6, 919.1], [0.2, 98.45, 98.8, 972.8, 864.5], [0.5, 65, 100, 950.6, 684.8], [1, 26.66, 99.95, 892.5, 560.5]];
const KEEPING = [[0, 35.33, 35.33, 898.5, 898.3], [0.1, 99.21, 99.21, 976.2, 931.1], [1, 99.99, 99.99, 976.8, 593.4]];

describe('유전 알고리즘', () => {
	it('등수마다 부모로 뽑힐 확률', () => {
		/* 두 번 고르는 400가지를 모두 늘어놓고 센 것과 같다 */
		const count = Array<number>(MANY).fill(0); for (let i = 0; i < MANY; i++) for (let j = 0; j < MANY; j++) count[Math.min(i, j)]++;
		count.forEach((n, k) => expect(odds(k)).toBeCloseTo(n / 400, 12)); expect([count[0], count[19]]).toEqual([39, 1]); // 글에 적은 수
		const r = rng(3), got = Array<number>(MANY).fill(0), N = 100000; for (let i = 0; i < N; i++) got[parent(r)]++;
		got.forEach((n, k) => expect(Math.abs(n / N - odds(k))).toBeLessThan(0.004));
	});
	it('자식은 한쪽 부모의 가로와 다른 쪽 부모의 세로를 물려받는다', () => {
		const r = rng(9), old = settle(r), next = breed(old, 0, r); expect([old.length, next.length]).toEqual([MANY, MANY]);
		for (const c of next) { const { a, b, born } = c.birth!; expect([c.x, c.y]).toEqual([old[a].x, old[b].y]); expect(born).toEqual({ x: c.x, y: c.y }); expect(c.z).toBe(height(c.x, c.y)); }
		for (const c of [old, next]) for (let i = 1; i < MANY; i++) expect(c[i].z).toBeLessThanOrEqual(c[i - 1].z);
		/* 섞기만 하면 처음 스무 개체의 숫자 밖으로 나가지 못한다 */
		const all = lineage(0, 77), xs = new Set(all[0].map((c) => c.x)), ys = new Set(all[0].map((c) => c.y)); expect(all.flat().every((c) => xs.has(c.x) && ys.has(c.y))).toBe(true);
	});
	it('돌연변이는 정한 확률로 일어나고, 바뀌는 크기의 표준편차는 0.8 km', () => {
		const r = rng(21), mid = Array.from({ length: MANY }, () => ({ x: 4, y: 2, z: 0, birth: null })), D: number[] = []; let hit = 0;
		for (let i = 0; i < 1500; i++) for (const c of breed(mid, 0.2, r)) { if (c.x !== 4) { hit++; D.push(c.x - 4); } expect(c.x >= 0 && c.x <= WIDTH && c.y >= 0 && c.y <= DEPTH).toBe(true); }
		expect(hit / 30000).toBeCloseTo(0.2, 1); expect(Math.abs(hit / 30000 - 0.2)).toBeLessThan(0.01);
		expect(Math.abs(D.reduce((a, b) => a + b) / D.length)).toBeLessThan(0.04); expect(Math.sqrt(D.reduce((a, b) => a + b * b, 0) / D.length)).toBeCloseTo(SHAKE, 1);
		expect(D.filter((d) => Math.abs(d) < SHAKE).length / D.length).toBeCloseTo(0.683, 1); // 글: 셋에 둘
	});
	it('끝난 자리, 찾은 비율, 높이가 NumPy 로 따로 짠 것과 맞는다', () => {
		const N = 1200;
		for (const [keep, table] of [[false, PLAIN], [true, KEEPING]] as const) for (const [p, end, ever, top, avg] of table) {
			let e = 0, v = 0, z = 0, m = 0;
			for (let i = 0; i < N; i++) { const all = lineage(p, 5 + i * 7919, keep), last = all[TIMES]; if (summit(last) === 0) e++; if (all.some((c) => summit(c) === 0)) v++; z += last[0].z / N; m += mean(last) / N; if (keep) for (let k = 1; k <= TIMES; k++) expect(all[k][0].z).toBeGreaterThanOrEqual(all[k - 1][0].z); }
			for (const [got, want] of [[e, end], [v, ever]]) { const q = want / 100; expect(Math.abs(got / N - q), `${p} ${want}`).toBeLessThan(4 * Math.sqrt((q * (1 - q)) / N) + 0.003); }
			expect(Math.abs(z - top), `${p} 가장 높은 높이`).toBeLessThan(12); expect(Math.abs(m - avg), `${p} 평균 높이`).toBeLessThan(12);
		}
	}, 30000);
	it('글과 해 보기에 적은 숫자', () => {
		const hundred = (l: number, keep = false) => { let n = 0; for (let i = 0; i < 100; i++) if (trial(l, keep, i) === 0) n++; return n; };
		const here = CHANCES.map((_, l) => hundred(l)); expect(here).toEqual([28, 74, 94, 98, 99, 67, 27]);
		PLAIN.forEach(([, p], l) => expect(Math.abs(here[l] - p)).toBeLessThan(2.1)); // 정확한 확률에서 멀지 않은, 흔한 표본
		expect(hundred(6, true)).toBe(100);
		/* 화면이 쓰는 씨앗 64582 */
		const S = 64582, usual = lineage(0.1, S), one = usual[1][0], { a, b } = one.birth!;
		expect([usual[0][a].z, usual[0][b].z, one.z].map(Math.round)).toEqual([554, 526, 809]); expect(usual[0][a].y).toBeLessThan(one.y); expect(usual[0][b].x).toBeLessThan(one.x);
		const still = lineage(0, S); expect([still.findIndex((c) => kinds(c) === 1), Math.round(still[TIMES][0].z)]).toEqual([10, 809]);
		const wild = lineage(1, S), top = wild.map((c) => c[0].z), k = top.indexOf(Math.max(...top)); expect([k, Math.round(top[k]), summit(wild[TIMES])]).toEqual([10, 978, -1]);
		const later = wild.slice(10).reduce((s, c) => s + mean(c), 0) / 21; expect(Math.abs(later - 550)).toBeLessThan(15);
		const kept = lineage(1, S, true); expect([kept.findIndex((c) => summit(c) === 0), summit(kept[TIMES])]).toEqual([2, 0]);
		/* 돌연변이는 열에 여덟은 자식을 더 낮은 자리로 옮긴다 */
		let worse = 0, moved = 0; for (let i = 0; i < 400; i++) for (const c of lineage(0.1, 1 + i * 7919).slice(1).flat()) { const { born } = c.birth!; if (born.x !== c.x || born.y !== c.y) { moved++; if (c.z < height(born.x, born.y)) worse++; } }
		expect(worse / moved).toBeGreaterThan(0.8); expect(worse / moved).toBeLessThan(0.88);
	});
	it('다섯 방법이 높이를 똑같이 620번씩 잰다', () => {
		expect(BUDGET).toBe(620); expect(BIRDS * (MOVES + 1)).toBe(BUDGET);
		const got = RIVALS.map((_, j) => Array.from({ length: 100 }, (_, i) => race(j, i))), by = (m: number) => got.map((t) => t.filter((n) => n <= m).length);
		expect(by(200)).toEqual([83, 52, 99, 78, 60]); expect(by(BUDGET)).toEqual([100, 77, 100, 97, 93]); // 글: 아무 데나 재면 93번
		/* 바깥 기준: 아무 데나 쟀을 때는 950 m 를 넘는 땅의 넓이로 확률을 바로 구할 수 있다 */
		let area = 0; for (let i = 0; i < 800; i++) for (let j = 0; j < 400; j++) { const p = { x: (i + 0.5) / 100, y: (j + 0.5) / 100 }; if (height(p.x, p.y) >= FOUND && Math.hypot(p.x - TOP.x, p.y - TOP.y) <= 0.5) area += 1 / 320000; }
		const exact = 1 - (1 - area) ** BUDGET, N = 4000; expect(exact).toBeCloseTo(0.9316, 2);
		let n = 0; for (let i = 0; i < N; i++) if (RIVALS[4].find(7 + i * 7919) <= BUDGET) n++;
		expect(Math.abs(n / N - exact)).toBeLessThan(4 * Math.sqrt((exact * (1 - exact)) / N));
		expect(PEAKS[0].z).toBe(TOP.z);
	});
});
