/* 파티클 필터. 바깥 기준은 NumPy 로 따로 짠 격자 베이즈 필터(5 cm 칸마다 확률을 모두 셈하고, 뽑기가 없다)다.
   같은 기록(어림한 걸음과 잰 거리)을 주고 방마다의 확률을 견준다. */
import { describe, expect, test } from 'vitest';
import { beams, blocked, COUNTS, crowd, Film, fits, FRESH, near, RATE, REACH, renew, roomOf, ROOMS, scatter, settle, shift, SLACK, solid, trip, WALLS, type Shot } from '../src/sims/particle/algo';
import { rng } from '../src/kit/rng';

const SEED = 2765, AWAY = [{ t: 25, x: 3.7, y: 5.2 }];
const found = (n: number, seed: number, st: ReturnType<typeof trip>, T: number, fresh = 0) => near(new Film(n, seed, st, fresh).at(T).next, st[T].robot.x, st[T].robot.y);

describe('지도와 거리', () => {
	test('네 방향의 거리가 조금씩 걸어가며 벽에 닿을 때까지 잰 것과 같다', () => {
		const r = rng(3), hit = (ax: number, ay: number, bx: number, by: number) => WALLS.some(([p, q, u, v]) => { const s = (x: number, y: number) => (u - p) * (y - q) - (v - q) * (x - p), w = (x: number, y: number) => (bx - ax) * (y - ay) - (by - ay) * (x - ax); return s(ax, ay) * s(bx, by) <= 0 && w(p, q) * w(u, v) <= 0; });
		for (let k = 0; k < 400; k++) {
			let x = 0, y = 0; do { x = r.next() * 16; y = r.next() * 8; } while (solid(x, y));
			const d = beams(x, y);
			([[1, 0], [0, 1], [-1, 0], [0, -1]] as const).forEach(([u, v], j) => { let s = 0; while (s < REACH && !hit(x + u * s, y + v * s, x + u * (s + 0.01), y + v * (s + 0.01))) s += 0.01; expect(Math.abs(Math.min(REACH, s) - d[j])).toBeLessThan(0.021); });
		}
	});
	test('벽을 뚫고 지나간 점은 막힌다. 표를 쓰는 빠른 길도 하나하나 따진 것과 같다', () => {
		const r = rng(5), c = scatter(4000, r);
		for (const o of [[0.55, 0], [0, -0.55], [-0.4, 0.4], [0.1, 0.05]] as const) { const m = shift(c, o); for (let i = 0; i < 4000; i++) expect(!!m.hit[i]).toBe(solid(c.x[i] + o[0], c.y[i] + o[1]) || blocked(c.x[i], c.y[i], c.x[i] + o[0], c.y[i] + o[1])); }
	});
	test('벽 속에 놓으면 가까운 바닥으로 옮긴다', () => { for (const [x, y] of [[6, 1], [5, 6], [0.05, 0.05], [15.9, 7.9]] as const) { const p = settle(x, y); expect(solid(...p)).toBe(false); expect(Math.hypot(p[0] - x, p[1] - y)).toBeLessThan(1.3); } });
});

describe('필터', () => {
	test('맞는 정도는 정규분포의 식 그대로이고, 뽑히는 횟수는 거기에 비례한다', () => {
		const at = beams(6.25, 6.95), one = (k: number, d: number) => fits(6.25, 6.95, at.map((v, i) => (i === k ? v - d : v)));
		expect(fits(6.25, 6.95, at)).toBeCloseTo(1, 6); expect(one(0, 0.4)).toBeCloseTo(0.6065, 4); expect(one(1, 0.8)).toBeCloseTo(0.1353, 4); expect(one(3, 1.2)).toBeCloseTo(0.0111, 4); expect(SLACK).toBe(0.4);
		const c = { x: Float32Array.of(2, 7, 12, 14), y: Float32Array.of(6, 6, 6, 1) }, w = Float64Array.of(0.1, 0.4, 0, 0.5), big = { x: new Float32Array(4000), y: new Float32Array(4000) }, W = new Float64Array(4000);
		rng(2).shuffle(Array.from({ length: 4000 }, (_, i) => i % 4)).forEach((k, i) => { big.x[i] = c.x[k]; big.y[i] = c.y[k]; W[i] = w[k]; });
		const q = renew(big, W, rng(1)).cloud, n = [0, 0, 0, 0]; for (let i = 0; i < 4000; i++) n[c.x.findIndex((x) => Math.abs(x - q.x[i]) < 0.9)]++;
		[400, 1600, 0, 2000].forEach((v, i) => expect(Math.abs(n[i] - v)).toBeLessThan(40));
	});
	test('점 2만 개로 셈한 방마다의 확률이 격자 필터와 같다', () => {
		/* tools/train/particle_ref.py 가 셈한 값: 1호실 2호실 3호실 휴게실 복도, 로봇 둘레 1 m */
		const REF: [number, number[], number][] = [[0, [0.299, 0.299, 0.305, 0, 0.097], 0.29], [3, [0.499, 0.499, 0.002, 0, 0], 0.499], [9, [0.5, 0.5, 0, 0, 0], 0.5], [12, [0, 0, 0, 0, 1], 0.525], [15, [0, 0, 0, 0, 1], 0.203], [18, [0, 0, 0, 1, 0], 1], [24, [0, 0, 0, 1, 0], 1]];
		const st = trip(24, [], 1), M = 3, films = Array.from({ length: M }, (_, k) => new Film(20000, 910 + k, st));
		const share = (s: Shot, f: (x: number, y: number) => boolean) => { let a = 0, b = 0; for (let i = 0; i < s.fit.length; i++) { a += s.fit[i]; if (f(s.moved.x[i], s.moved.y[i])) b += s.fit[i]; } return b / a; };
		for (const [t, room, close] of REF) {
			room.forEach((v, j) => expect(Math.abs(films.reduce((a, f) => a + share(f.at(t), (x, y) => roomOf(x, y) === j) / M, 0) - v)).toBeLessThan(0.025));
			expect(Math.abs(films.reduce((a, f) => a + share(f.at(t), (x, y) => Math.hypot(x - st[t].robot.x, y - st[t].robot.y) < 1) / M, 0) - close)).toBeLessThan(0.025);
		}
	});
	test('그래프에 실은 비율: 새 씨앗 200개로 다시 세어도 같다', { timeout: 60000 }, () => {
		const trips = Array.from({ length: 200 }, (_, k) => trip(24, [], 5000 + k));
		for (const [name, fresh] of [['plain', 0], ['fresh', FRESH]] as const) COUNTS.forEach((n, j) => { const rate = trips.filter((st, k) => found(n, 90000 + k, st, 24, fresh) > 0.5).length / 200; expect(Math.abs(rate - RATE[name][j])).toBeLessThan(0.1); });
	});
	test('옮겨진 로봇은 새로 뿌릴 때만 다시 찾는다 (씨앗 100개)', () => {
		const st = trip(54, AWAY); let back = 0, blind = 0;
		for (let k = 1; k <= 100; k++) { if (found(400, k, st, 54, FRESH) > 0.5) back++; if (found(400, k, st, 54) > 0.5) blind++; }
		console.log({ 새로뿌리면: back, 그대로면: blind }); expect(back).toBeGreaterThan(93); expect(blind).toBe(0);
	});
});

test('화면에 쓴 씨앗에서도 글에 적은 대로 된다', () => {
	const st = trip(24), f = new Film(400, SEED, st), both = (t: number) => [near(f.at(t).next, st[t].robot.x, st[t].robot.y), near(f.at(t).next, st[t].robot.x - 5, st[t].robot.y)];
	for (let t = 2; t <= 14; t++) for (const v of both(t)) expect(v).toBeGreaterThan(0.28); // 두 방에 나뉘어 함께 걷는다
	for (let t = 16; t <= 24; t++) expect(both(t)[0]).toBeGreaterThan(0.99); // 모퉁이를 지나는 16걸음째에 한쪽이 사라진다
	expect(st[15].z[3]).toBeLessThan(1); expect(st[16].z[3]).toBeGreaterThan(2.5);
	const eight = (n: number, T = 24, s = st, fresh = 0) => Array.from({ length: 8 }, (_, k) => found(n, SEED + k, s, T, fresh)).filter((v) => v > 0.5).length;
	expect(COUNTS.map((n) => eight(n))).toEqual([3, 4, 5, 7, 8, 8]);
	const few = new Film(50, SEED, st).at(24).next, c = crowd(few); expect(near(few, st[24].robot.x, st[24].robot.y)).toBe(0); expect(ROOMS[roomOf(c.x, c.y)].name).toBe('복도'); expect(c.share).toBeGreaterThan(0.95);
	const away = trip(54, AWAY), g = new Film(400, SEED, away, FRESH), q = (t: number) => near(g.at(t).next, away[t].robot.x, away[t].robot.y);
	for (let t = 27; t <= 54; t++) expect(q(t)).toBeGreaterThan(0.9); expect(q(26)).toBeLessThan(0.5);
	expect(eight(400, 54, away)).toBe(0); expect(eight(800, 54, away)).toBe(0); expect(eight(400, 54, away, FRESH)).toBe(8);
	/* ‘옮긴 지 몇 걸음째부터’: 화면처럼 점의 90%가 둘레 1 m 안에 끝까지 모여 있는 첫 걸음을 센다 */
	const back = Array.from({ length: 8 }, (_, k) => { const h = new Film(400, SEED + k, away, FRESH); let t = 54; while (t > 25 && near(h.at(t - 1).next, away[t - 1].robot.x, away[t - 1].robot.y) > 0.9) t--; return t - 24; });
	expect(back[0]).toBe(3); expect(Math.max(...back)).toBe(18);
});

test('점이 50개면 처음부터 로봇 곁이 비는 일이 네 번에 한 번이고, 놓칠 때는 한곳에 모인다', () => {
	const st = trip(24), r0 = st[0].robot; let none = 0, few = 0;
	for (let k = 0; k < 4000; k++) { const c = scatter(50, rng(700000 + k)); let n = 0; for (let i = 0; i < 50; i++) if (Math.hypot(c.x[i] - r0.x, c.y[i] - r0.y) < 1) n++; if (!n) none++; else if (n < 3) few++; }
	expect(Math.abs(none / 4000 - 0.25)).toBeLessThan(0.03); expect(few / 4000).toBeGreaterThan(0.55);
	let miss = 0; for (let k = 0; k < 100; k++) { const c = new Film(50, 40000 + k, st).at(24).next; if (near(c, st[24].robot.x, st[24].robot.y) > 0.5) continue; miss++; expect(crowd(c).share).toBeGreaterThan(0.9); }
	expect(miss).toBeGreaterThan(35);
});
