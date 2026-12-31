/* GRPO 편의 셈. 바깥 기준은 tools/train/grpo_ref.py 가 만든 grpo.ref.json (논문의 목적식을 PyTorch 자동 미분으로 한 묶음씩 올라간 것)과,
   나올 수 있는 묶음을 모두 늘어놓고 확률로 더한 값. */
import { describe, expect, it } from 'vitest';
import { rng } from '../src/kit/rng';
import { ANSWERS, COUNT, FIRST } from '../src/worlds/align/answers';
import { answers } from '../src/sims/dpo/algo';
import { LAST, LUCKY, MOST, STEP, course, draw, force, judge, learn, luck, more, policy, tally, times, win } from '../src/sims/grpo/algo';
import ref from './grpo.ref.json';

const far = (a: readonly number[], b: readonly number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
const zero = COUNT[0].map(() => 0), sizes = Array.from({ length: MOST }, (_, i) => i + 1);
/** 아무 θ 와 아무 묶음 */
const some = (seed: number, size: number) => { const r = rng(seed); return { theta: zero.map(() => 3 * r.next() - 1.5), picks: Array.from({ length: size }, () => r.int(8)) }; };
/** 답 여덟 개로 만들 수 있는 묶음 모두 */
const every = (size: number): number[][] => (size ? every(size - 1).flatMap((g) => FIRST.map((_, i) => [...g, i])) : [[]]);

describe('한 묶음을 배우기', () => {
	it('PyTorch 로 논문의 목적식을 올라간 것과 θ 도 확률도 같다', () => {
		expect(ref.length).toBe(12);
		for (const c of ref) {
			let t: readonly number[] = zero;
			for (const picks of c.groups) t = learn(t, judge(picks, c.strict));
			expect(far(t, c.theta), `${c.size}번, ${c.strict}`).toBeLessThan(1e-7);
			expect(far(policy(t), c.p)).toBeLessThan(1e-7);
		}
	});
	it('확률은 DPO 편과 같은 모델에서 나온다', () => {
		for (let seed = 1; seed <= 50; seed++) { const { theta } = some(seed, 1); expect(far(policy(theta), answers(theta))).toBeLessThan(1e-12); }
		expect(far(policy(zero), FIRST)).toBeLessThan(1e-12);
	});
	it('A 는 더하면 0, 제곱해 더하면 푼 횟수이고, 한 걸음은 (1/G)ΣA ln p 를 수치 미분한 것과 같다', () => {
		for (let seed = 1; seed <= 80; seed++) {
			const { theta, picks } = some(seed, 2 + (seed % 11)), g = judge(picks, seed % 2 === 0), A = g.marks.map((m) => (m ? g.up : g.down));
			expect(A.reduce((s, v) => s + v, 0)).toBeCloseTo(0, 10);
			expect(A.reduce((s, v) => s + v * v, 0)).toBeCloseTo(g.sd ? picks.length : 0, 9);
			const J = (t: readonly number[]) => { const p = policy(t); return picks.reduce((s, i, j) => s + A[j] * Math.log(p[i]), 0) / picks.length; }, h = 1e-5, next = learn(theta, g);
			theta.forEach((v, k) => { const at = (d: number) => J(theta.map((w, i) => (i === k ? w + d : w))); expect(next[k] - v).toBeCloseTo((STEP * (at(h) - at(-h))) / (2 * h), 6); });
		}
	});
	it('밀어 올리는 힘을 모든 묶음에 걸쳐 평균하면 (G−1)/G × (점수와 문장 수의 공분산)이다. 하나씩 풀면 0 이다', () => {
		const p = policy(some(9, 1).theta), mean = (f: (i: number) => number) => p.reduce((s, v, i) => s + v * f(i), 0);
		for (const strict of [false, true]) for (const size of [1, 2, 3, 4]) for (const k of [1, 4, 6, 8]) {
			const r = (i: number) => (strict ? ANSWERS[i].good : ANSWERS[i].ten) ? 1 : 0, c = (i: number) => COUNT[i][k];
			const cov = mean((i) => r(i) * c(i)) - mean(r) * mean(c), all = every(size).reduce((s, picks) => { const g = judge(picks, strict); return s + picks.reduce((q, i) => q * p[i], 1) * ((g.sd * force(g, k)) / size); }, 0);
			expect(all).toBeCloseTo(((size - 1) / size) * cov, 10);
		}
	});
	it('확률대로 뽑는다', () => {
		const p = policy(some(4, 1).theta), hits = FIRST.map(() => 0), N = 200000;
		for (let i = 0; i < N; i++) hits[draw(p, (i + 0.5) / N)]++;
		expect(far(hits.map((h) => h / N), p)).toBeLessThan(1e-5);
	});
});

describe('드러나야 할 사실', () => {
	const SEEDS = 300, at = (size: number, strict: boolean, seed: number) => course(size, strict, luck(seed));
	it('하나씩 풀면 어떤 운에서도 아무것도 배우지 못한다', () => {
		for (let seed = 1; seed <= SEEDS; seed++) for (const strict of [false, true]) { const c = at(1, strict, seed); expect(c.p.every((p) => far(p, FIRST) < 1e-12)).toBe(true); expect(c.groups.every((g) => !g.sd && !g.up && !g.down)).toBe(true); }
	});
	it('둘씩만 풀어도 어떤 운에서나 정답이 늘고, 마지막 답만 보면 풀이가 틀린 답도 함께 는다', () => {
		for (let seed = 1; seed <= SEEDS; seed++) for (const size of [2, 3, 5, 8, 12]) {
			const p = at(size, false, seed).p[LAST];
			expect(win(p, false), `씨앗 ${seed}, ${size}번`).toBeGreaterThan(0.75); expect(p[LUCKY]).toBeGreaterThan(FIRST[LUCKY]); expect(win(p, true)).toBeGreaterThan(win(FIRST, true));
		}
	});
	it('풀이까지 채점하면 풀이가 틀린 답은 준다', () => {
		const grown = (size: number) => { let n = 0; for (let seed = 1; seed <= SEEDS; seed++) if (at(size, true, seed).p[LAST][LUCKY] > FIRST[LUCKY]) n++; return n / SEEDS; };
		expect(grown(2)).toBeLessThan(0.12); expect(grown(3)).toBeLessThan(0.03); for (const size of [4, 8, 12]) expect(grown(size)).toBe(0);
	});
	it('문장을 나누어 쓰지 않고 답마다 따로 밀면, 정답이 이 화면만큼(97%쯤) 는 뒤에는 300판 가운데 226판에서 풀이가 틀린 답이 준다', () => {
		let less = 0, ten = 0;
		for (let seed = 1; seed <= SEEDS; seed++) {
			const u = luck(seed); let t = FIRST.map(() => 0);
			const now = () => { const e = FIRST.map((v, i) => v * Math.exp(t[i])), s = e.reduce((a, b) => a + b, 0); return e.map((v) => v / s); };
			for (let n = 0; n < LAST; n++) { const p = now(), g = judge(u[n].slice(0, 8).map((v) => draw(p, v)), false); t = t.map((v, i) => v + (0.5 / 8) * g.picks.reduce((s, q, j) => s + (q === i ? (g.marks[j] ? g.up : g.down) : 0), 0)); }
			const p = now(); if (p[LUCKY] < FIRST[LUCKY]) less++; ten += win(p, false) / SEEDS;
		}
		expect(less).toBe(226); expect(ten).toBeCloseTo(0.97, 2);
		let mine = 0; for (let seed = 1; seed <= SEEDS; seed++) mine += win(at(8, false, seed).p[LAST], false) / SEEDS; expect(mine).toBeCloseTo(0.97, 2);
	});
	it('200판 평균은 몇 묶음을 배웠든 하나에서 둘로 늘릴 때 가장 많이 오르고, 여덟 번을 넘으면 거의 같다', () => {
		for (const strict of [false, true]) {
			const t = tally(), start = 100 * win(FIRST, strict); while (t.runs < 200) more(t, strict);
			for (let n = 1; n <= LAST; n++) {
				const v = t.sum.map((s) => (100 * s[n]) / 200), rise = v.slice(1).map((x, i) => x - v[i]);
				expect(v[0]).toBeCloseTo(start, 6); expect(rise[0], `${n}묶음`).toBeGreaterThan(2 * Math.max(...rise.slice(1))); expect(Math.abs(v[11] - v[7])).toBeLessThan(2.5);
			}
			for (const n of [10, LAST]) { const v = t.sum.map((s) => s[n]); for (let i = 1; i < MOST; i++) expect(v[i]).toBeGreaterThan(v[i - 1] - 0.4); }
		}
	});
});

describe('화면의 글과 식에 적은 숫자', () => {
	const one = (v: number) => (v * 100).toFixed(1), HOME = luck(7367);
	it('해 보기에 적은 숫자가 나온다', () => {
		const c = course(8, false, HOME), s = course(8, true, HOME), read = (p: readonly number[]) => [one(win(p, false)), one(win(p, true)), one(p[LUCKY])];
		expect([read(FIRST), read(c.p[1]), read(c.p[LAST]), read(s.p[LAST])]).toEqual([['48.0', '40.0', '8.0'], ['54.4', '45.1', '9.3'], ['96.8', '75.3', '21.5'], ['96.2', '93.2', '3.0']]);
		expect(c.groups[0].picks).toEqual([2, 3, 0, 4, 2, 0, 0, 5]);
		const end = c.groups[LAST - 1]; expect(end.marks.every((m) => m === 1)).toBe(true); expect(end.picks.filter((i) => i === LUCKY).length).toBe(3);
		expect([c, s].map((q) => q.groups.filter((g) => !g.sd).length)).toEqual([21, 13]);
	});
	it('한 칸만 늘려 둘씩 풀어도 움직인다', () => { expect(win(course(2, false, HOME).p[LAST], false)).toBeGreaterThan(0.9); });
	it('둘씩 풀면 처음에는 절반이 같은 점수이다', () => { expect(every(2).reduce((s, g) => s + (judge(g, false).sd ? 0 : FIRST[g[0]] * FIRST[g[1]]), 0)).toBeCloseTo(0.5, 2); });
	it('식에 적힌 숫자로 셈해도 같은 답이 나온다', () => {
		const r = (v: number, k: number) => Number(v.toFixed(k));
		for (const size of sizes) for (let hit = 1; hit < size; hit++) {
			const g = judge(sizes.slice(0, size).map((i) => (i <= hit ? 1 : 0)), false), m = r(g.mean, 3), s = r(g.sd, 3);
			expect(Math.abs((1 - m) / s - g.up), `${size}번 가운데 ${hit}번`).toBeLessThan(0.01); expect(Math.abs(-m / s - g.down)).toBeLessThan(0.01);
			expect(Math.abs(hit < size - hit ? g.up : g.down)).toBeGreaterThanOrEqual(Math.abs(hit < size - hit ? g.down : g.up));
		}
		for (const size of sizes) { const c = course(size, false, HOME); c.groups.forEach((g, n) => expect(Math.abs(r(c.theta[n][1], 2) + (STEP / size) * r(force(g, 1), 2) - c.theta[n + 1][1])).toBeLessThan(0.011)); }
	});
	it('횟수를 우리말로 적는다', () => { expect([1, 2, 4, 8, 11, 12].map(times)).toEqual(['한 번', '두 번', '네 번', '여덟 번', '열한 번', '열두 번']); });
});
