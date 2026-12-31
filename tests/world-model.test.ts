import { describe, expect, it } from 'vitest';
import { FLOOR, WALL, next } from '../src/worlds/room/room.ts';
import { Dyna, HOME, MOVED, RATE, replay, SHORT, stale } from '../src/sims/world-model/algo.ts';
import { look, shortest } from '../src/sims/world-model/look.ts';

const SEED = 2362, mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const mid = (v: number[]) => { const s = [...v].sort((a, b) => a - b); return s[s.length >> 1]; };
const many = (n: number, runs: number, rounds: number, o = RATE) => Array.from({ length: runs }, (_, s) => replay(n, s + 1, rounds, [], o));

describe('방', () => {
	it('책의 미로와 같다: 47칸, 가장 짧은 길 14걸음', () => {
		expect(HOME.cell.filter((x) => x !== WALL)).toHaveLength(47);
		expect([HOME, SHORT, MOVED].map(shortest)).toEqual([14, 10, 10]);
	});
	it('목표를 처음 찾기까지는 아무 데나 걷는 것과 같다 (연립방정식으로 푼 값 868.7걸음)', { timeout: 90000 }, () => {
		/* 아무 방향이나 고르는 걸음의 기댓값: h(i) = 1 + 네 이웃의 h 평균 */
		const N = 54, h = new Float64Array(N);
		for (let k = 0; k < 9000; k++) for (let i = 0; i < N; i++) if (HOME.cell[i] !== WALL && i !== 8) { let s = 0, stay = 0; for (let a = 0; a < 4; a++) { const j = next(HOME, i, a); if (j === i) stay++; else s += h[j]; } h[i] = (4 + s) / (4 - stay); }
		expect(h[HOME.start]).toBeCloseTo(868.7, 0);
		const first = many(0, 1500, 1).map((d) => d.steps[0]);
		expect(Math.abs(mean(first) - h[HOME.start])).toBeLessThan(3 * 750 / Math.sqrt(1500));
	});
});

describe('Dyna-Q', () => {
	it('따로 짠 numpy 구현과 배우는 빠르기가 같다', { timeout: 90000 }, () => {
		/* 책의 의사코드를 numpy 로 따로 옮겨 돌린 평균 (다른 난수, α 0.1 은 책의 설정) */
		const ref: [number, number, number, number[]][] = [[0.1, 1e-12, 5, [147.6, 62.3, 35.0, 24.3, 19.4, 17.8]], [0.1, 1e-12, 0, [686.9, 503.4, 331.0, 267.8, 225.0, 190.8]]];
		for (const [alpha, same, n, want] of ref) {
			const got = many(n, n ? 300 : 400, 7, { ...RATE, alpha, same });
			want.forEach((w, e) => { const v = got.map((d) => d.steps[e + 1]), se = Math.sqrt(mean(v.map((x) => (x - mean(v)) ** 2)) / v.length); expect(Math.abs(mean(v) - w)).toBeLessThan(4 * se); });
		}
	});
	it('첫 판은 연습 횟수가 달라도 똑같이 걷는다', () => {
		const t = [0, 5, 50].map((n) => { const d = new Dyna(HOME, n, 11), out: number[] = []; while (!d.step()) out.push(d.i); return out; });
		expect(t[1]).toEqual(t[0]); expect(t[2]).toEqual(t[0]);
	});
	it('같은 판수를 걸어도 많이 연습한 쪽이 빨리 지름길로 간다', { timeout: 90000 }, () => {
		const [a, b, c] = [0, 5, 50].map((n) => many(n, 40, 10));
		expect(mean(c.map((d) => d.steps[2]))).toBeLessThan(20);
		expect(mean(b.map((d) => d.steps[2]))).toBeGreaterThan(40);
		expect(mean(a.map((d) => d.steps[2]))).toBeGreaterThan(300);
		expect(mean(c.map((d) => d.bumps[9] - d.bumps[0]))).toBeLessThan(20);
		expect(mean(a.map((d) => d.bumps[9] - d.bumps[0]))).toBeGreaterThan(400);
	});
	it('머릿속 지도에는 겪은 것만 있다', () => {
		const d = replay(50, 5, 2, []);
		for (let k = 0; k < d.to.length; k++) if (d.to[k] >= 0) { expect(d.tried[k >> 2]).toContain(k & 3); expect(d.to[k]).toBe(next(HOME, k >> 2, k & 3)); } else expect(d.q[k]).toBe(0);
	});
});

describe('화면의 글에 적힌 숫자', () => {
	it('판마다 걸린 걸음과 부딪친 횟수', () => {
		expect(replay(50, SEED, 3, []).steps).toEqual([671, 35, 15]);
		expect(replay(0, SEED, 3, []).steps).toEqual([671, 582, 348]);
		const d = replay(50, SEED, 2, []), v = look(d);
		expect(v.top.filter((x) => x >= 0.5)).toHaveLength(46);
		expect(look(replay(0, SEED, 3, [])).top.filter((x) => x >= 0.5)).toHaveLength(3);
	});
	it('새로 열린 지름길은 서른 판이 되도록 알지 못한다', { timeout: 90000 }, () => {
		const d = replay(50, SEED, 10, [{ at: 10, cell: SHORT.cell }]);
		for (let e = 0; e < 20; e++) d.finish();
		expect(look(d).path).toHaveLength(15); expect(stale(d)).toHaveLength(1);
		/* 이 운에서만 그런 것이 아니다 */
		let found = 0;
		for (let s = 1; s <= 30; s++) { const g = replay(50, s, 10, [{ at: 10, cell: SHORT.cell }]); for (let e = 0; e < 20; e++) g.finish(); if (look(g).path.length === 11) found++; }
		expect(found).toBeLessThan(4);
	});
	it('다니던 길이 막히면 아무것도 모르던 첫 판보다 오래 헤맨다', { timeout: 90000 }, () => {
		const d = replay(50, SEED, 10, [{ at: 10, cell: MOVED.cell }]);
		d.finish(); expect(d.steps[10]).toBe(1676);
		const late: number[] = [], blank: number[] = [];
		for (let s = 1; s <= 40; s++) { const g = replay(50, s, 10, [{ at: 10, cell: MOVED.cell }]); g.finish(); late.push(g.steps[10]); const f = new Dyna(MOVED, 50, s); f.finish(); blank.push(f.steps[0]); }
		expect(mid(late)).toBeGreaterThan(1.5 * mid(blank));
	});
});

it('벽으로 바뀐 칸과 허문 벽을 틀린 기억으로 찾는다', () => {
	const d = replay(5, SEED, 6, []), cell = HOME.cell.slice(); cell[7] = FLOOR;
	expect(stale(d)).toEqual([]); d.room = { ...d.room, cell };
	expect(stale(d)).toEqual([25]);
});
