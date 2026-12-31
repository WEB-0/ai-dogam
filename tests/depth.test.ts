/* 깊은 신경망(가중치 초기화, 정규화, ResNet)의 셈. PyTorch 2.15 의 nn.Linear·BatchNorm1d·LayerNorm·SGD 로 같은 가중치, 같은 차례를 돌린 값과 견준다 */
import { describe, expect, test } from 'vitest';
import * as nn from '../src/kit/nn.ts';
import { rng } from '../src/kit/rng.ts';
import { N, X, Y } from '../src/worlds/depth/digits.ts';
import { batchNorm, Deep, dense } from '../src/worlds/depth/net.ts';
import { Lesson, look, rms } from '../src/worlds/depth/train.ts';
import { CASES } from './fixtures/depth-cases.ts';
import ref from './fixtures/depth.json';

type Ref = { h: number[]; g: number[]; loss: number[]; test: number; right: number };
const REF = ref as Record<string, Ref>;
/** 상대 오차 */
const close = (a: number, b: number, tol: number, why = '') => expect(Math.abs(a - b) / Math.max(1e-12, Math.abs(b)), `${why} ${a} ≠ ${b}`).toBeLessThan(tol);

describe('PyTorch 와 견주기', () => {
	for (const c of CASES) test(c.name, () => {
		const L = new Lesson(c.spec, (c.lr * 20) / c.batch, c.batch), r = REF[c.name];
		const v = look(L.net, Array.from({ length: 40 }, (_, i) => i), { batch: c.batch });
		v.h.forEach((h, l) => close(rms(h), r.h[l], 2e-4, `${l + 1}층의 값`));
		if (c.wild !== 'grad') v.g.forEach((g, l) => close(g, r.g[l], 2e-3, `${l + 1}층의 기울기`));
		for (let s = 0; s < c.steps; s++) close(L.step(), r.loss[s], 4e-3, `${s + 1}번째 오차`);
		if (c.wild) return;
		const e = L.test();
		close(e.loss, r.test, 1e-2, '모두 넣은 오차');
		expect(Math.abs(e.right - r.right)).toBeLessThanOrEqual(1);
	});
});

describe('층 하나의 셈', () => {
	const r = rng(3);
	test('dense 는 matmul + add 와 값도 기울기도 같다', () => {
		for (const [n, k, m] of [[7, 13, 9], [4, 64, 64], [1, 5, 3]]) {
			const mk = () => { const q = rng(5); return [nn.randn(q, [n, k], 1), nn.randn(q, [k, m], 0.5), nn.randn(q, [m], 0.5)] as const; };
			const p = mk(), q = mk(), w = nn.tensor(Float32Array.from({ length: n * m }, (_, i) => Math.sin(i)), [n, m]);
			const a = dense(...p), b = nn.add(nn.matmul(q[0], q[1]), q[2]);
			a.data.forEach((v, i) => expect(v).toBeCloseTo(b.data[i], 4));
			nn.sum(nn.mul(a, w)).backward(); nn.sum(nn.mul(b, w)).backward();
			p.forEach((t, i) => t.grad!.forEach((v, j) => expect(v).toBeCloseTo(q[i].grad![j], 4)));
		}
	});
	test('배치 정규화의 기울기 = 조금 흔들어 잰 기울기', () => {
		const a = nn.randn(r, [5, 4], 1), g = nn.randn(r, [4], 1), b = nn.randn(r, [4], 1), w = nn.tensor(Float32Array.from({ length: 20 }, (_, i) => Math.cos(i * 1.3)), [5, 4]);
		const st = () => ({ mean: new Float32Array(4), var: new Float32Array(4).fill(1) }), f = () => nn.sum(nn.mul(batchNorm(a, g, b, st()), w));
		f().backward();
		for (const p of [a, g, b]) for (let i = 0; i < p.n; i++) {
			const h = 1e-2, k = p.data[i];
			p.data[i] = k + h; const u = f().item; p.data[i] = k - h; const d = f().item; p.data[i] = k;
			expect(Math.abs((u - d) / (2 * h) - p.grad![i])).toBeLessThan(0.02);
		}
	});
	test('배치 정규화는 세로줄을, 층 정규화는 가로줄을 평균 0, 분산 1로 맞춘다', () => {
		const a = nn.randn(r, [6, 8], 3), one = nn.tensor(new Float32Array(8).fill(1), [8]), zero = nn.tensor(new Float32Array(8), [8]);
		const B = batchNorm(a, one, zero, { mean: new Float32Array(8), var: new Float32Array(8) }).data, L = nn.layerNorm(a, one, zero).data;
		const line = (d: Float32Array, ids: number[]) => { const v = ids.map((i) => d[i]), m = v.reduce((x, y) => x + y, 0) / v.length; return [m, v.reduce((x, y) => x + (y - m) ** 2, 0) / v.length]; };
		for (let j = 0; j < 8; j++) { const [m, v] = line(B, [0, 1, 2, 3, 4, 5].map((i) => i * 8 + j)); expect(m).toBeCloseTo(0, 5); expect(v).toBeCloseTo(1, 3); }
		for (let i = 0; i < 6; i++) { const [m, v] = line(L, [0, 1, 2, 3, 4, 5, 6, 7].map((j) => i * 8 + j)); expect(m).toBeCloseTo(0, 5); expect(v).toBeCloseTo(1, 3); }
	});
	test('두 장씩 넣으면 배치 정규화를 지난 값은 +1 아니면 −1 이다', () => {
		const a = nn.randn(r, [2, 64], 3), one = nn.tensor(new Float32Array(64).fill(1), [64]), zero = nn.tensor(new Float32Array(64), [64]);
		for (const v of batchNorm(a, one, zero, { mean: new Float32Array(64), var: new Float32Array(64) }).data) expect(Math.abs(Math.abs(v) - 1)).toBeLessThan(0.02);
	});
	test('들여다보기는 신경망을 바꾸지 않는다', () => {
		const net = new Deep({ depth: 4, act: 'tanh', sd: 0.1, norm: 'batch', skip: false, seed: 1 }), before = net.params.map((p) => p.data.slice()), m = net.stat[2].mean.slice();
		look(net, [0, 1, 2, 3], { batch: 2 });
		net.params.forEach((p, i) => { expect(p.data).toEqual(before[i]); expect(p.grad === null || p.grad.every((v) => v === 0)).toBe(true); });
		expect(net.stat[2].mean).toEqual(m);
	});
});
test('그림 200장은 숫자마다 20장씩이고 평균 0, 퍼짐 1이다', () => {
	expect(N).toBe(200);
	for (let k = 0; k < 10; k++) expect(Y.filter((y) => y === k).length).toBe(20);
	expect(rms(X)).toBeCloseTo(1, 4);
	expect(X.reduce((a, b) => a + b, 0) / X.length).toBeCloseTo(0, 4);
});
