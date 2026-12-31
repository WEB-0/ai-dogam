import { describe, expect, it } from 'vitest';
import { ALL, ALPHA, CLIFF, create, END, episode, gapOf, LAST, route, Tape, turn, type Kind } from '../src/sims/q-learning/algo.ts';

const HOME = 140670, SPEEDS = [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5];
/* 바깥 기준: NumPy 로 탐험까지 셈에 넣은 방정식을 끝까지 풀어 얻은 가장 좋은 길. 절벽에서 떨어진 칸 수 */
const EXACT = [0, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2];
const UP = 0, RIGHT = 1, DOWN = 2;
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;

describe('Q-러닝과 SARSA', () => {
	it('걸음마다 고친 점수가 두 방법의 식과 맞는다', () => {
		for (const kind of ['q', 'sarsa'] as Kind[]) {
			const L = create(kind, 0.2, 77), Q = CLIFF.cell.map(() => [0, 0, 0, 0]);
			for (let n = 0; n < 60; n++) {
				let at = CLIFF.start;
				for (const o of episode(L)) {
					expect(o.s).toBe(at); at = o.t;
					const next = o.end ? 0 : kind === 'q' ? Math.max(...Q[o.t]) : Q[o.t][o.b];
					Q[o.s][o.a] = 0.9 * Q[o.s][o.a] + 0.1 * (o.pay + next);
					expect(o.to).toBeCloseTo(Q[o.s][o.a], 9);
					expect(o.pay).toBe(CLIFF.cell[o.t] === 3 ? -100 : -1);
				}
			}
			Q.forEach((q, s) => q.forEach((v, a) => expect(L.Q[s * 4 + a]).toBeCloseTo(v, 9)));
		}
		expect(ALPHA).toBe(0.1);
	});
	it('Q-러닝의 점수는 NumPy 로 푼 정답에 다가간다', () => {
		const Q = new Tape('q', 0.1, HOME).at(ALL, END).Q;
		expect(Q[30 * 4 + UP]).toBeCloseTo(-11, 1); // 출발점
		expect(Q[24 * 4 + RIGHT]).toBeCloseTo(-6, 1); // 3행 5열. 정답은 위 −8, 오른쪽 −6, 아래 −100, 왼쪽 −8
		expect(Q[24 * 4 + DOWN]).toBeLessThan(-80);
	});
	it('로봇 여러 대의 평균이 NumPy 로 따로 돌린 2000대와 맞는다', () => {
		/* [방법, 탐험, 떨어진 판, 마지막 100판의 평균 점수, 가장 흔한 길, 그 비율] */
		for (const [kind, eps, falls, score, gap, share] of [['q', 0.1, 182.25, -31.87, 0, 1], ['sarsa', 0.1, 77.24, -18.45, 1, 0.874], ['q', 0.5, 604.62, -83.83, 0, 1], ['sarsa', 0.5, 343.83, -56.25, 2, 0.665]] as const) {
			const f: number[] = [], d: number[] = [], g: number[] = [];
			for (let s = 1; s <= 200; s++) { const L = create(kind, eps, s * 7919 + 13); for (let n = 0; n < LAST; n++) episode(L); f.push(L.falls); d.push(mean(L.score.slice(-100))); g.push(gapOf(L.Q)); }
			expect(Math.abs(mean(f) - falls)).toBeLessThan(3.5);
			expect(Math.abs(mean(d) - score)).toBeLessThan(1.6);
			expect(Math.abs(g.filter((v) => v === gap).length / 200 - share)).toBeLessThan(0.11);
		}
	}, 60_000);
	it('화면의 씨앗에서 비율마다 배운 길이 정답과 같다', () => {
		SPEEDS.forEach((e, i) => {
			const q = new Tape('q', e, HOME), s = new Tape('sarsa', e, HOME);
			for (const n of [LAST, ALL]) { expect(q.at(n, END).gap, `Q ${e}`).toBe(0); expect(s.at(n, END).gap, `SARSA ${e}`).toBe(EXACT[i]); }
		});
	});
	it('앞뒤로 오가도 같은 판은 같은 모습이다', () => {
		const t = new Tape('sarsa', 0.1, HOME), a = t.at(300, END), b = (t.at(500, 3), t.at(300, END));
		expect(b.trail).toEqual(a.trail); expect([...b.Q]).toEqual([...a.Q]); expect(b.falls).toBe(a.falls);
	});
	it('절벽에 떨어지는 길은 배운 길로 치지 않는다', () => {
		const Q = new Float64Array(160).fill(-1); Q[30 * 4 + RIGHT] = 0;
		expect(route(Q).done).toBe(false); expect(gapOf(Q)).toBe(-1);
		expect(new Tape('q', 0.1, HOME).at(1, END).found).toBe(false);
	});
	it('글에 적은 숫자가 맞다', () => {
		const see = (kind: Kind, e: number, n: number, k = END) => new Tape(kind, e, HOME).at(n, k), r = (v: number) => Number(v.toFixed(0));
		const [a, b] = [see('q', 0.1, 1), see('sarsa', 0.1, 1)];
		expect([a.long, b.long]).toEqual([32, 33]);
		for (const v of [a, b]) { expect(CLIFF.cell[v.trail.at(-1)!]).toBe(3); expect(v.last!.a).toBe(DOWN); expect(v.last!.to).toBeCloseTo(-10, 9); }
		/* 해 보기 1 */
		const at = turn(0.1, HOME), o = see('sarsa', 0.1, at.n, at.k).last!;
		expect([o.a, o.b, o.from.toFixed(1), o.to.toFixed(1), o.seen.toFixed(1), o.top.toFixed(1)]).toEqual([RIGHT, DOWN, '-15.0', '-20.7', '-71.8', '-11.8']);
		/* 해 보기 2 */
		const [q, s] = [see('q', 0.1, ALL), see('sarsa', 0.1, ALL)];
		expect([q.during, s.during, q.after, s.after].map((v) => r(v!))).toEqual([-29, -19, -11, -13]);
		expect([q.path.length - 1, s.path.length - 1]).toEqual([11, 13]);
		/* 해 보기 3, 4 */
		expect([see('q', 0.5, ALL).falls, see('sarsa', 0.5, ALL).gap, see('sarsa', 0.5, ALL).path.length - 1]).toEqual([607, 2, 15]);
		expect([see('q', 0, ALL).path, see('q', 0, ALL).path.length - 1]).toEqual([see('sarsa', 0, ALL).path, 11]);
	});
});
