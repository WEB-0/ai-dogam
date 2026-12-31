import { expect, test } from 'vitest';
import { APART, BIN, BINS, cell, gap, SEED, sizeOf, stride, total, truth, TWIN, wander } from '../src/sims/mcmc/algo';
import { tomorrow } from '../src/sims/markov/algo';
import { rng } from '../src/kit/rng';

test('산이 차지하는 몫이 SciPy 의 적분과 같다', () => {
	const a = truth(TWIN), b = truth(APART);
	expect(total(TWIN)).toBeCloseTo(18325.821, 0); expect(total(APART)).toBeCloseTo(11089.636, 0);
	for (const [i, v] of [[16, 0.050934], [27, 0.008995], [35, 0.032672]] as const) expect(a[i]).toBeCloseTo(v, 5);
	expect(a.slice(0, 25).reduce((s, v) => s + v, 0)).toBeCloseTo(0.62342, 4);
	expect(b.slice(0, 25).reduce((s, v) => s + v, 0)).toBeCloseTo(0.55942, 4);
});
test('높이의 비율만 보고 만든 넘어갈 확률표에서 모이는 비율이 산의 모양과 같다 (난수 없이)', () => {
	const h = Array.from({ length: BINS }, (_, i) => TWIN.at((i + 0.5) * BIN)), R = 6;
	const P = h.map((hi, i) => { const row = new Array(BINS).fill(0); for (let d = -R; d <= R; d++) { if (!d) continue; const j = i + d, go = j < 0 || j >= BINS ? 0 : Math.min(1, h[j] / hi) / (2 * R); if (go) row[j] = go; } row[i] = 1 - row.reduce((a, b) => a + b, 0); return row; });
	let q: number[] = new Array(BINS).fill(0); q[0] = 1;
	for (let t = 0; t < 6000; t++) q = tomorrow(q, P);
	const s = h.reduce((a, b) => a + b, 0);
	q.forEach((v, i) => expect(v).toBeCloseTo(h[i] / s, 7));
});
test('만 걸음을 걸은 결과가 따로 짠 NumPy 판과 같다', () => {
	/* [걸음, 겹치지 않는 부분, 받아들인 비율]: NumPy 로 씨앗 20개를 돌린 평균 */
	const ref = [[0.05, 0.55, 0.988], [0.3, 0.148, 0.943], [2, 0.046, 0.675], [10, 0.06, 0.292], [100, 0.2, 0.029]] as const, want = truth(TWIN);
	for (const [s, g, a] of ref) {
		let G = 0, A = 0; const K = 40;
		for (let k = 1; k <= K; k++) { const o = wander(TWIN, s, 10000, rng(k), false, 0.8); G += gap(o.seen, 10000, want) / K; A += o.went / K; }
		expect(Math.abs(A - a)).toBeLessThan(0.006); expect(Math.abs(G - g)).toBeLessThan(s < 0.1 ? 0.09 : 0.035);
	}
});
test('한 걸음씩 걷는 것과 한꺼번에 걷는 것이 같다', () => {
	const a = rng(9), b = rng(9), seen = new Float64Array(BINS); let x = TWIN.start;
	for (let i = 0; i < 3000; i++) { const t = stride(TWIN, x, 2, a); if (t.went) x = t.to; seen[cell(x)]++; }
	expect([...wander(TWIN, 2, 3000, b).seen]).toEqual([...seen]);
});
test('화면에 쓴 씨앗에서도 설명대로 된다', () => {
	/* 처음 여섯 걸음: 오르고, 퇴짜 맞고, 두 번 내려가 골짜기를 지나 둘째 봉우리로 오른 뒤 퇴짜 */
	const r = rng(SEED); let x = TWIN.start; const did: string[] = [];
	for (let i = 0; i < 6; i++) { const t = stride(TWIN, x, 2, r); did.push(t.odds === 1 ? '오름' : t.went ? '내려감' : '퇴짜'); if (t.went) x = t.to; }
	expect(did).toEqual(['오름', '퇴짜', '내려감', '내려감', '오름', '퇴짜']);
	const walk = (h: typeof TWIN, s: number, strict = false) => { const o = wander(h, s, 10000, rng(SEED), strict); return { off: gap(o.seen, 10000, truth(h)), went: o.went, right: o.seen.slice(BINS / 2).reduce((a, b) => a + b, 0) / 10000, ratio: o.seen[16] / o.seen[26] }; };
	const base = walk(TWIN, sizeOf(0.3)), tiny = walk(TWIN, sizeOf(-1.3)), huge = walk(TWIN, sizeOf(2)), up = walk(TWIN, sizeOf(0.3), true), stuck = walk(APART, sizeOf(-0.3)), jump = walk(APART, sizeOf(0.8));
	expect([-1.3, -0.3, 0.3, 0.8, 2].map(sizeOf)).toEqual([0.05, 0.5, 2, 6.3, 100]);
	console.log(JSON.stringify({ base, tiny, huge, up, stuck, jump }));
	expect(base.off).toBeLessThan(0.05); expect(Math.abs(base.ratio / (TWIN.at(3.3) / TWIN.at(5.3)) - 1)).toBeLessThan(0.1);
	expect(tiny.off).toBeGreaterThan(0.35); expect(tiny.went).toBeGreaterThan(0.98);
	expect(huge.off).toBeGreaterThan(0.15); expect(huge.went).toBeLessThan(0.035);
	expect(up.off).toBeGreaterThan(0.85); expect(stuck.right).toBe(0); expect(jump.off).toBeLessThan(0.07);
});
test('설명에 쓴 사실: 높은 곳으로만 가면 꼭대기에만, 골짜기가 깊으면 건너지 못한다', () => {
	let top = 0, stuck = 0, over = 0;
	for (let k = 1; k <= 200; k++) {
		const o = wander(TWIN, 2, 10000, rng(k), true); let m = 0; for (let i = 14; i <= 17; i++) m += o.seen[i]; if (m > 9500) top++;
		const right = (s: number) => { const q = wander(APART, s, 10000, rng(k)); let r = 0; for (let i = 25; i < BINS; i++) r += q.seen[i]; return r / 10000; };
		if (right(0.5) === 0) stuck++;
		if (Math.abs(right(6) - 0.44) < 0.1) over++;
	}
	console.log('높은 곳으로만: 꼭대기 둘레에 95% 넘게', top, '/200, 깊은 골짜기에서 0.5 km 걸음으로 못 건넌 것', stuck, '/200, 6 km 걸음으로 두 봉우리를 제 몫대로 들른 것', over, '/200');
	expect(top).toBe(200); expect(stuck).toBeGreaterThan(198); expect(over).toBeGreaterThan(190);
});
