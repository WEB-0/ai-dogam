import { describe, expect, it } from 'vitest';
import { cell, crashes, Dqn, Grid, KEEPS, learned, LEFT, RIGHT, scores, WIDE } from '../src/sims/dqn/algo.ts';
import { MEMORY, TABLE } from '../src/sims/dqn/measured.ts';
import { cos, exp, log, sin } from '../src/worlds/cartpole/exact.ts';
import { accel, DT, glide, step, TIP, tipped, type State } from '../src/worlds/cartpole/physics.ts';
/* 바깥 기준: NumPy 로 푼 운동 방정식과 값 반복(tools/train/pole_truth.py), PyTorch 와 NumPy 로 따로 짠 DQN 과 점수표(tools/train/pole_ref.py) */
import POLE from './pole.ref.json';
import REF from './dqn.ref.json';

const HOME = 7, TOTAL = 150;
const mean = (a: readonly number[]) => a.reduce((x, y) => x + y, 0) / a.length;
const far = (a: ArrayLike<number>, b: ArrayLike<number>) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };
/* 지도를 24×24로 나누어, 정답의 두 점수가 0.5점 넘게 갈리는 자리에서 같은 쪽을 고른 비율 */
const agree = (pick: (u: number, v: number) => number) => {
	let same = 0, all = 0;
	POLE.left.forEach((row, j) => row.forEach((l, i) => { const d = l - POLE.right[j][i]; if (Math.abs(d) >= 0.5) { all++; if (pick((2 * i + 1) / POLE.n - 1, (2 * j + 1) / POLE.n - 1) === (d > 0 ? LEFT : RIGHT)) same++; } }));
	return same / all;
};

describe('막대 세우기', () => {
	it('어디서나 같은 값이 나오는 sin, cos, exp, log 가 Math 와 맞는다', () => {
		for (let i = -5000; i <= 5000; i++) {
			const x = i * 0.0031;
			expect(Math.abs(sin(x) - Math.sin(x))).toBeLessThan(2e-15);
			expect(Math.abs(cos(x) - Math.cos(x))).toBeLessThan(2e-15);
			expect(Math.abs(exp(x) / Math.exp(x) - 1)).toBeLessThan(1e-15);
			if (i) expect(Math.abs(log(Math.abs(x)) - Math.log(Math.abs(x)))).toBeLessThan(2e-15);
		}
	});
	it('가속도가 NumPy 로 푼 운동 방정식의 답과 같다', () => {
		for (const [v, a, w, F, cart, pole] of POLE.physics) { const [x, y] = accel([0, v, a, w], F); expect(x).toBeCloseTo(cart, 12); expect(y).toBeCloseTo(pole, 12); }
	});
	it('가만히 둔 막대는 1초도 안 되어 넘어진다', () => {
		const s: State = [0.1, -0.2, 0.05, 0.3];
		expect(glide(s, 10, DT)).toEqual(step(s, 10));
		for (const lean of [0.035, 0.055, -0.06]) { let q: State = [0, 0, lean, 0], t = 0; while (!tipped(q)) { q = step(q, 0); t += DT; } expect(t).toBeLessThan(1); }
	});
});

describe('DQN', () => {
	it('PyTorch 로 따로 짠 DQN 과 같은 판을 겪고 같은 가중치에 이른다', () => {
		const d = new Dqn(REF.seed), g = new Grid(REF.seed, REF.grid.n);
		for (let i = 0; i < REF.steps; i++) { d.go(); g.go(); }
		expect(far(d.out, REF.net.out)).toBeLessThan(1e-9); expect(d.out.length).toBe(REF.net.out.length);
		expect(far(d.net.p, REF.net.p)).toBeLessThan(1e-6);
		expect(far(g.out, REF.grid.out)).toBeLessThan(1e-9);
		expect(far(g.q, REF.grid.q)).toBeLessThan(1e-9);
		expect(d.net.p.length).toBe(82);
		const q = d.net.run([0.3, -0.4]); expect(far(scores(d.net.p, 0.3, -0.4), [100 * q[0], 100 * q[1]])).toBeLessThan(1e-10);
	});
	const teach = <P extends Dqn | Grid>(p: P) => { while (p.out.length < TOTAL) p.go(); return p; };
	const net = (q: ArrayLike<number>) => (u: number, v: number) => { const [l, r] = scores(q, u, v); return r > l ? RIGHT : LEFT; };
	it('지난 5분을 기억하면 무너지지 않고 배우고, 배운 지도가 값 반복으로 구한 정답과 맞는다', () => {
		const d = teach(new Dqn(HOME));
		expect(learned(d.out)).toBe(59); expect(crashes(d.out)).toEqual([]);
		expect(agree(net(d.net.p))).toBeGreaterThan(0.9);
	}, 120000);
	it('3초만 기억하면 잘 버티다가 121판부터 여덟 판을 내리 1초도 못 버티고, 그때 지도의 왼쪽과 오른쪽이 뒤집혀 있다', () => {
		const d = new Dqn(HOME, { keep: KEEPS[0] }), at = new Map<number, Float32Array>();
		while (d.out.length < TOTAL) if (d.go()) at.set(d.out.length, d.save().p);
		expect(learned(d.out)).toBe(61); expect(crashes(d.out)).toEqual([121]);
		expect(d.out.slice(61, 120).filter((x) => x < 9.99).length).toBeLessThanOrEqual(2);
		expect(Math.max(...d.out.slice(120, 128))).toBeLessThan(1); expect(d.out[128]).toBeCloseTo(10, 9);
		for (const [n, right, left] of [[119, RIGHT, LEFT], [124, LEFT, RIGHT]]) for (const u of [0.25, 0.5, 0.8]) { expect(net(at.get(n)!)(u, 0)).toBe(right); expect(net(at.get(n)!)(-u, 0)).toBe(left); }
		expect(agree(net(at.get(119)!))).toBeGreaterThan(0.9); expect(agree(net(at.get(124)!))).toBeLessThan(0.6);
	}, 120000);
	it('점수표는 12×12칸이면 신경망보다 먼저 배우고 40×40칸이면 다 채우지 못한다', () => {
		const a = teach(new Grid(HOME, 12)), b = teach(new Grid(HOME, 40));
		expect(learned(a.out)).toBe(49);
		expect(agree((u, v) => { const c = cell(12, u, v); return a.q[c + 1] > a.q[c] ? RIGHT : LEFT; })).toBeGreaterThan(0.75);
		expect(learned(b.out)).toBe(0);
		let full = 0; for (let c = 0; c < b.q.length; c += 2) if (b.q[c] !== 0.5 || b.q[c + 1] !== 0.5) full++;
		expect(full).toBe(883);
	}, 120000);
	it('미리 센 값이 지금 코드에서 그대로 나오고, 기억을 늘릴수록 무너지는 수레가 준다', () => {
		/* 씨앗 2, 3, 4 에서 처음 배운 판과 무너진 판. 40대 모두는 tools/train/pole_dqn.mts */
		for (const [seed, when, fell] of [[2, 63, 97], [3, 53, 88], [4, 57, 86]]) { const { out } = teach(new Dqn(seed, { keep: KEEPS[0] })); expect(learned(out)).toBe(when); expect(crashes(out)).toEqual([fell]); }
		expect(MEMORY.map((m) => m.keep)).toEqual(KEEPS);
		for (let i = 1; i < MEMORY.length; i++) { expect(MEMORY[i].crashed).toBeLessThan(MEMORY[i - 1].crashed); expect(MEMORY[i].last).toBeGreaterThan(MEMORY[i - 1].last); }
		expect(MEMORY[0].crashed).toBeGreaterThan(20); expect(MEMORY[4].crashed).toBe(0);
		expect(TABLE.map((t) => t.cells)).toEqual([4, 12, 24, 40]); expect(mean([TABLE[0].last, TABLE[3].last])).toBeLessThan(TABLE[1].last);
	}, 120000);
});
