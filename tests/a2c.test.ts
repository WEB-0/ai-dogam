import { describe, expect, it } from 'vitest';
import { ActorCritic, BETAS, LONE, SIZE, TOTAL, trace, USUAL, type Shot } from '../src/sims/a2c/algo.ts';
import { ALONE, CARTS, PAIRS } from '../src/sims/a2c/measured.ts';
import { PAIRED, SINGLE } from '../src/sims/a2c/records.ts';
import { learned, Reinforce } from '../src/sims/reinforce/algo.ts';
import { Crew, unpack, type Learner } from '../src/worlds/cartpole/crew.ts';
import { Critic, FAR, foresee, FULL, gain } from '../src/worlds/cartpole/critic.ts';
import { chance, KNOTS } from '../src/worlds/cartpole/curve.ts';
/* 바깥 기준: PyTorch 의 자동 미분과 SGD 로 따로 짠 액터-크리틱, 그리고 반반으로 미는 정책의 예상을 연립방정식으로 푼 답(tools/train/pole_a2c_ref.py) */
import REF from './a2c.ref.json';

const HOME = 14, VALLEY = KNOTS.map((k) => Math.abs(k) / 12);
const far = (a: ArrayLike<number>, b: ArrayLike<number>) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };
const round = (p: ActorCritic) => { while (!p.go()); return p; };
const teach = (p: ActorCritic, n = TOTAL) => { while (p.out.length < n) p.go(); return p; };
const crew = (make: (i: number) => Learner, n: number) => { const c = new Crew(20, TOTAL, make); c.work(Infinity, n); const L = c.look(n), t = L.map((x) => x.time); return { up: L.filter((x) => x.fate === 'up').length, low: Math.min(...t), high: Math.max(...t) }; };

describe('짝의 예상', () => {
	it('매듭 사이를 곧은 선으로 잇고, 고치면 그 자리의 예상이 표적 쪽으로 간다', () => {
		const c = new Critic([0, 0.2, 0.7, 1, 0.8, 0.1, 0]);
		for (let u = -14; u <= 14; u += 0.37) { const w = Math.max(-12, Math.min(12, u)), i = Math.min(5, Math.floor((w + 12) / 4)); expect(c.at(u)).toBeCloseTo(c.v[i] + ((c.v[i + 1] - c.v[i]) * (w - KNOTS[i])) / 4, 12); expect(foresee(c.v, u)).toBeCloseTo(c.at(u), 14); }
		const was = c.at(5); c.fix(0.1); expect(c.at(5)).toBeCloseTo(was + 0.1 * (0.75 ** 2 + 0.25 ** 2), 12);
		/* 끝없이 버틸 때의 예상: 0.02초씩 먼 것일수록 덜 쳐서 모두 더한 값 */
		let s = 0; for (let k = 0; k < 2000; k++) s += 0.02 * FAR ** k; expect(s).toBeCloseTo(FULL, 9); expect(gain(FULL, FULL)).toBeCloseTo(0, 12);
	});
	it('반반으로 미는 정책을 그대로 두고 짝만 배우게 하면, 겪은 걸음을 모아 연립방정식으로 푼 예상에 이른다', () => {
		const p = new ActorCritic(77, 0.004, undefined, 0), sum = new Float64Array(7); teach(p, 4000);
		for (let k = 0; k < 16000; k++) round(p).critic.v.forEach((v, i) => (sum[i] += v / 16000));
		expect(far(sum, REF.fixed.guess)).toBeLessThan(0.012); expect(sum[3]).toBeGreaterThan(3 * sum[0]); expect(far(p.curve.h, new Float64Array(7))).toBe(0);
	}, 120000);
});

describe('액터-크리틱', () => {
	it('PyTorch 로 따로 짠 것과 같은 판을 겪고 같은 θ 와 같은 예상에 이른다', () => {
		for (const q of REF.runs) { const p = new ActorCritic(q.seed, q.beta, q.first ?? undefined, q.alpha); q.theta.forEach((h, k) => { round(p); expect(far(p.curve.h, h)).toBeLessThan(1e-6); expect(far(p.critic.v, q.guess[k])).toBeLessThan(1e-6); }); expect(far(p.out, q.out)).toBeLessThan(1e-9); }
	});
	it('적어 둔 판을 다시 배우면 끝자리까지 같고, 실제로 더 버틴 시간은 앞날을 덜 쳐서 더한 값이다', () => {
		const p = new ActorCritic(HOME, 0.3); let was: Shot = p.save();
		for (let n = 0; n < 80; n++) {
			const s = round(p).save(), t = trace(was, s.round!, 0.3), m = t.u.length; was = s;
			expect(far(t.h(m), s.h)).toBe(0); expect(far(t.v(m), s.v)).toBe(0); expect(t.fell).toBe(p.out[n] < 9.99 || m < 500);
			if (t.fell) for (const k of [0, m >> 1, m - 1]) { let g = 0; for (let j = k; j < m; j++) g += 0.02 * FAR ** (j - k); expect(t.real[k]).toBeCloseTo(g, 10); }
		}
	});
	it('14번 수레의 20판째: 짝은 낮은 언덕을 그렸고, 29걸음 가운데 11걸음을 꾸중했고, 곡선이 휘기 시작했다', () => {
		const p = teach(new ActorCritic(HOME, BETAS[USUAL]), 19), was = p.save(), s = round(p).save(), t = trace(was, s.round!, BETAS[USUAL]);
		expect(t.u.length).toBe(29); expect(t.d.filter((d) => d < 0).length).toBe(11); expect(Math.max(...p.out.slice(0, 20))).toBeLessThan(1);
		expect(foresee(s.v, 0)).toBeCloseTo(0.31, 1); expect((foresee(s.v, -8) + foresee(s.v, 8)) / 2).toBeLessThan(0.15); expect(chance(s.h, -4)).toBeLessThan(0.4); expect(chance(s.h, 4)).toBeGreaterThan(0.6);
	});
	it('짝에게 거꾸로 일러두면 곡선이 먼저 거꾸로 휘었다가 짝을 따라 뒤집힌다', () => {
		const p = teach(new ActorCritic(HOME, BETAS[USUAL], VALLEY), 4); expect(chance(p.curve.h, -4)).toBeGreaterThan(0.6); expect(chance(p.curve.h, 4)).toBeLessThan(0.4); expect(foresee(p.critic.v, 0)).toBeLessThan(foresee(p.critic.v, 8) - 0.3);
		teach(p, 40); expect(chance(p.curve.h, -4)).toBeLessThan(0.1); expect(chance(p.curve.h, 4)).toBeGreaterThan(0.9); expect(foresee(p.critic.v, 0)).toBeGreaterThan(0.9);
	});
	it('수레 스무 대: 짝과 배우면 모두 36판에서 84판 사이에 배운다. 짝이 없으면 194판에서 364판 사이이고 두 대는 못 배운다. 배우지 않는 짝과는 400판째에도 모두 1초를 못 버틴다', () => {
		const when = (make: (i: number) => Learner) => Array.from({ length: 20 }, (_, i) => { const p = make(i); while (p.out.length < TOTAL) p.go(); return learned(p.out); }), a = when((i) => new ActorCritic(i + 1, BETAS[USUAL])), b = when((i) => new Reinforce(i + 1, LONE)), some = b.filter((x) => x);
		expect([Math.min(...a), Math.max(...a)]).toEqual([36, 84]); expect([some.length, Math.min(...some), Math.max(...some)]).toEqual([18, 194, 364]);
		expect(crew((i) => new ActorCritic(i + 1, BETAS[USUAL]), TOTAL).up).toBe(20); expect(crew((i) => new Reinforce(i + 1, LONE), TOTAL).up).toBe(16);
		const c = crew((i) => new ActorCritic(i + 1, 0), TOTAL); expect(c.up).toBe(0); expect(c.high).toBeLessThan(1);
	}, 120000);
	it('실어 둔 스무 대의 기록은 그 자리에서 가르친 것과 끝자리까지 같다', () => {
		const outs = (make: (i: number) => Learner, some: readonly number[]) => some.map((i) => { const p = make(i); while (p.out.length < TOTAL) p.go(); return [...p.out]; }), all = Array.from({ length: SIZE }, (_, i) => i);
		expect(unpack(SINGLE, SIZE)).toEqual(outs((i) => new Reinforce(i + 1, LONE), all)); expect(unpack(PAIRED[USUAL], SIZE)).toEqual(outs((i) => new ActorCritic(i + 1, BETAS[USUAL]), all));
		BETAS.forEach((b, k) => { const kept = unpack(PAIRED[k], SIZE), some = [3 * k, 19 - k]; expect(kept).toHaveLength(SIZE); for (const o of kept) expect(o).toHaveLength(TOTAL); expect(some.map((i) => kept[i])).toEqual(outs((i) => new ActorCritic(i + 1, b), some)); });
	}, 120000);
	it('배우지 않는 짝도 막대를 세우는 언덕을 그려 주면 스무 대가 모두 배운다', () => {
		const c = crew((i) => new ActorCritic(i + 1, 0, KNOTS.map((k) => 1 - Math.abs(k) / 12)), 100); expect(c.up).toBe(20);
	}, 120000);
	it('막대를 세울 줄 알게 된 수레는 바람에 넘어진다: 100판이 지나 넘어진 판은 모두 끝나기 전 1초 안에 바람이 불었다', () => {
		let fall = 0, wind = 0; for (let i = 1; i <= 20; i++) { const p = teach(new ActorCritic(i, BETAS[USUAL]), 100); while (p.out.length < 250) { const r = round(p).save().round!, m = r.push.length; if (m < 500) { fall++; if (r.gust.some((k, j) => j % 2 === 0 && m - k <= 50)) wind++; } } }
		expect(fall).toBeGreaterThan(200); expect(wind).toBe(fall);
	}, 120000);
	it('미리 센 값: 짝이 있으면 모두 배우고, 배우는 때가 앞당겨지고, 수레마다의 차이가 준다', () => {
		const m = PAIRS[USUAL], wide = (q: typeof m | typeof ALONE) => (q.when[2] || TOTAL) - q.when[0];
		expect(CARTS).toBe(100); expect(PAIRS.map((q) => q.beta)).toEqual(BETAS); expect(m.learned).toBe(100); expect(m.when[1]).toBeLessThan(ALONE.when[1] / 4); expect(wide(m)).toBeLessThan(wide(ALONE) / 4);
		expect(m.right).toBeGreaterThan(80); expect(Math.abs(ALONE.right - PAIRS[0].right)).toBeLessThanOrEqual(2); expect(m.miss).toBeLessThan(ALONE.miss / 2); expect(PAIRS[0].learned).toBe(0); expect(PAIRS[1].learned).toBeLessThan(ALONE.learned);
	});
});
