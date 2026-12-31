import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { KARATE, KARATE_EDGES } from '../src/data/karate';
import { between, blend, CURVE, fit, Gcn, grade, overlap, SEED, STOPS, tally } from '../src/sims/gcn/algo';
import { rewire } from '../src/sims/louvain/algo';
import { neighbors } from '../src/worlds/karate/graph';
/* tools/train/gcn_ref.py 가 적은 값. 배우기는 PyTorch 의 자동 미분과 Adam, 섞인 몫은 numpy 의 행렬 거듭제곱 */
import ref from './gcn.ref.json';

const n = KARATE.length, side = KARATE.map((m) => m.side), near = neighbors(n, KARATE_EDGES), HEADS = [0, 33], CORNERS = [16, 25], id = (no: number) => no - 1, SLOW = 60000;
const score = (L: number, known: readonly number[] = HEADS, seed = SEED, by = near) => { const t = tally(fit(by, L, known, side, seed).answers(), side, known); return [t.right, t.wrong, t.blank]; };
const pct = (v: number) => Math.round(100 * v);

describe('배우기', () => {
	it('거꾸로 보낸 기울기가 수치 미분과 같다', () => {
		for (const L of [0, 1, 3]) {
			const g = new Gcn(near, L, HEADS, side, 5); for (let k = 0; k < 12; k++) g.step();
			const got = g.slope().map((v) => v.slice()), all = [...g.W, ...g.b], e = 1e-6;
			all.forEach((w, h) => { for (let i = 0; i < w.length; i += Math.max(1, Math.floor(w.length / 40))) { const v = w[i]; w[i] = v + e; const up = g.loss(); w[i] = v - e; const down = g.loss(); w[i] = v; expect(got[h][i]).toBeCloseTo((up - down) / (2 * e), 6); } });
		}
	});
	it('PyTorch 로 200번 배운 확률과 틀린 정도가 같다', () => {
		for (const t of ref.train) {
			const g = new Gcn(near, t.layers, t.known, side, t.seed), loss: number[] = [];
			for (let k = 0; k < 200; k++) { if ([0, 9, 99, 199].includes(k)) loss.push(g.loss()); g.step(); }
			loss.forEach((v, k) => expect(v).toBeCloseTo(t.loss[k], 10)); g.answers().forEach((v, i) => expect(v).toBeCloseTo(t.p[i], 9));
		}
	}, SLOW);
	it('마지막 층에서 자기와 친구들이 보낸 점수의 평균이 답이 된다', () => {
		const g = fit(near, 2, HEADS, side, SEED), v = g.votes(), p = g.answers();
		near.forEach((f, i) => expect(1 / (1 + Math.exp(-f.reduce((s, j) => s + v[j], v[i]) / (f.length + 1)))).toBeCloseTo(p[i], 12));
	});
});

describe('어디서나 같은 결과', () => {
	it('끝자리가 브라우저마다 다른 함수를 쓰지 않는다', () => { const code = readFileSync(new URL('../src/sims/gcn/algo.ts', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, ''); expect(code).not.toMatch(/Math\.(exp|log|pow|sin|cos|tanh)|\*\*/); });
});

describe('섞기', () => {
	it('섞인 몫이 이웃 평균 행렬의 거듭제곱과 같다', () => {
		for (const [L, M] of Object.entries(ref.blend)) blend(near, Number(L)).forEach((row, i) => { row.forEach((v, j) => expect(v).toBeCloseTo(M[i][j], 10)); expect(row.reduce((a, b) => a + b)).toBeCloseTo(1, 12); });
	});
	it('32번 섞으면 누구를 골라도 95% 넘게 겹치고 사범과 회장은 98% 겹친다', () => {
		const S = blend(near, 32); expect(pct(overlap(S[0], S[33]))).toBe(98);
		S.forEach((a) => S.forEach((b) => expect(overlap(a, b)).toBeGreaterThan(0.95)));
	});
	it('섞지 않으면 32층에서도 사범과 회장을 구별한다', () => {
		for (const seed of [SEED, 1, 2]) { const p = fit(near, 32, HEADS, side, seed, false).answers(); expect(p[0]).toBeLessThan(0.1); expect(p[33]).toBeGreaterThan(0.9); }
	}, SLOW);
});

describe('화면의 숫자', () => {
	it('층의 수마다의 성적(맞힘, 틀림, 모름)', () => {
		expect(STOPS.map((L) => score(L).join('/'))).toEqual(['0/0/32', '30/1/1', '31/1/0', '31/1/0', '31/1/0', '30/2/0', '31/1/0', '30/2/0', '30/2/0', '0/0/32', '0/0/32']);
	}, SLOW);
	it('구석의 두 사람: 층 하나면 두 걸음보다 먼 19명은 겹치는 것이 없어 정확히 반반이고, 두 개면 28명을 맞힌다', () => {
		const S = blend(near, 1), out = S.map((row) => CORNERS.every((j) => overlap(row, S[j]) === 0)), m = grade(fit(near, 1, CORNERS, side, SEED).answers(), side, CORNERS);
		expect(out.filter(Boolean).length).toBe(19); expect(out[id(10)]).toBe(true);
		expect(score(1, CORNERS)).toEqual([12, 0, 20]); expect(score(2, CORNERS)).toEqual([28, 3, 1]);
		/* 겹치는데도 모름인 사람은 양쪽과 조금씩 겹친 사범뿐이다 */
		expect(m.flatMap((v, i) => (v === 0 && !out[i] ? [i] : []))).toEqual([0]); out.forEach((v, i) => { if (v) expect(m[i]).toBe(0); });
	});
	it('9번은 친구 다섯 가운데 셋이 회장 편이고 섞인 숫자도 회장과 더 겹치는데, 실제로는 사범 편이다', () => {
		const f = near[id(9)], S = blend(near, 2);
		expect([f.length, f.filter((j) => side[j]).length, side[id(9)]]).toEqual([5, 3, 0]);
		expect([pct(overlap(S[id(9)], S[0])), pct(overlap(S[id(9)], S[33]))]).toEqual([48, 68]);
		expect(grade(fit(near, 2, HEADS, side, SEED).answers(), side, HEADS).flatMap((v, i) => (v === -1 ? [i] : []))).toEqual([id(9)]);
	});
	it('친구의 상대를 뒤섞으면 절반 안팎만 맞힌다', () => {
		expect(between(KARATE_EDGES, side)).toBe(11);
		for (let deal = 1; deal <= 12; deal++) { const lines = rewire(n, KARATE_EDGES, deal), [right] = score(2, HEADS, SEED, neighbors(n, lines)); expect(right).toBeGreaterThanOrEqual(10); expect(right).toBeLessThanOrEqual(20); expect(between(lines, side)).toBeGreaterThan(30); }
	});
	it('이름표 둘이 같은 편이면 모두 그 편이라고 답한다', () => { for (const L of [0, 2, 32]) expect(score(L, [1, 2])).toEqual([15, 17, 0]); }, SLOW);
	it('미리 계산한 성적이 다시 배운 것과 맞는다', () => {
		const row = (L: number) => CURVE.rows.find((r) => r[0] === L)!, runs = (L: number, k: number) => Array.from({ length: k }, (_, s) => score(L, HEADS, s + 1)[0]);
		const two = runs(2, CURVE.runs); expect(two.reduce((a, b) => a + b) / CURVE.runs).toBeCloseTo(row(2)[1], 1); expect(CURVE.ours).toBeCloseTo(ref.mean[0], 1); expect(CURVE.paper).toBeCloseTo(ref.sym[0], 1);
		expect(runs(32, 4)).toEqual([0, 0, 0, 0]); expect(row(32)[1]).toBeLessThan(1);
	}, SLOW);
});
