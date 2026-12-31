/*
  겨루기(GAN)의 계산.
  한 판의 셈은 PyTorch 의 자동 미분과 Adam(tests/gan.ref.json, tools/train/gan_ref.py)과, 가려내는 쪽의 가장 좋은 답은 정확한 확률의 비와 견준다.
  만드는 쪽만 여러 번 배우면 한 무리에 몰리는 일이 정말 일어나는지 처음 조건을 바꿔 가며 센다.
*/
import { describe, expect, it, vi } from 'vitest';
import { rng } from '../src/kit/rng';
import { SHAPES, draw, energy } from '../src/worlds/dots/shapes';
import { BATCH, H, size } from '../src/sims/gan/net';
import { plain, quick, type Desk } from '../src/sims/gan/kernel';
import { Contest, GAP, ROUNDS, TIMES, around, ask, covered, groups, settled } from '../src/sims/gan/algo';
import ref from './gan.ref.json' with { type: 'json' };

vi.setConfig({ testTimeout: 240000 });
const num = (n: number, salt: number, scale: number) => Float32Array.from({ length: n }, (_, i) => ((((i + 1) * 7919 + salt * 104729) % 10007) / 10007 - 0.5) * scale);
const near = (a: ArrayLike<number>, b: ArrayLike<number>, tol: number) => { expect(a.length).toBe(b.length); for (let i = 0; i < a.length; i++) expect(Math.abs(a[i] - b[i]), `${i}번째: ${a[i]} ≠ ${b[i]}`).toBeLessThan(tol); };
const some = (p: Float32Array) => p.filter((_, i) => i % 37 === 0);

describe('겨루기 한 판의 셈', () => {
	const desks: [string, () => Desk | null][] = [['WebAssembly', quick], ['JavaScript', plain]];
	for (const [name, make] of desks) it(`${name}: 가중치와 답이 PyTorch 와 같다`, () => {
		const d = make()!; expect(d).not.toBeNull();
		d.maker(1).set(num(size(2), 1, 0.8)); d.judge(1).set(num(size(1), 2, 0.8)); d.fresh(1);
		for (let r = 0; r < 3; r++) {
			d.real.set(num(2 * BATCH, 10 + r, 5)); d.z.set(num(2 * BATCH * 3, 20 + r, 4)); d.round(1, 2, 0.002);
			if (r === 0) { near(some(d.maker(1)), ref.one.maker, 2e-5); near(some(d.judge(1)), ref.one.judge, 2e-5); }
		}
		near(some(d.maker(1)), ref.end.maker, 1e-4); near(some(d.judge(1)), ref.end.judge, 1e-4);
		near(d.see(d.maker(1), num(40, 30, 5)), ref.end.made, 1e-3); near(d.see(d.judge(1), num(40, 30, 5)), ref.end.said, 1e-3);
	});
	it('가려내는 쪽만 오래 배우면 진짜 ÷ (진짜 + 만든 것) 에 다가간다', () => {
		/* 받은 잡음을 그대로 내놓는 만드는 쪽: 만든 점의 확률이 표준정규분포라 정확한 답을 안다 */
		const d = quick()!, p = d.maker(0).fill(0), r = rng(5), shape = SHAPES.ring;
		p[0] = 1; p[1] = -1; p[H + 2] = 1; p[H + 3] = -1; for (let j = 0; j < 4; j++) p[3 * H + j * H + j] = 1;
		const U = 4 * H + H * H; p[U] = 1; p[U + 1] = -1; p[U + H + 2] = 1; p[U + H + 3] = -1;
		const judge = d.judge(0); for (let i = 0; i < judge.length; i++) judge[i] = r.normal(0, i < 3 * H ? 0.8 : 0.2); d.fresh(0);
		near(d.see(p, [0.3, -1.2, -2, 0.7]), [0.3, -1.2, -2, 0.7], 1e-6);
		for (let n = 0; n < 9000; n++) { for (let j = 0; j < 2 * BATCH; j++) d.z[j] = r.normal(); d.real.set(draw(shape, BATCH, r)); d.round(0, 0, n < 6000 ? 0.003 : 0.0005); }
		const xy = [...draw(shape, 500, r), ...Float64Array.from({ length: 1000 }, () => r.normal())], said = d.see(judge, xy); let off = 0;
		for (let i = 0; i < 1000; i++) {
			const x = xy[2 * i], y = xy[2 * i + 1], q = Math.exp(-(x * x + y * y) / 2) / (2 * Math.PI); let a = 0;
			for (let k = 0; k < 8; k++) { const s2 = shape.s[k] ** 2; a += (shape.w[k] * Math.exp(-((x - shape.x[k]) ** 2 + (y - shape.y[k]) ** 2) / (2 * s2))) / (2 * Math.PI * s2); }
			off += Math.abs(said[i] - a / (a + q)) / 1000;
		}
		expect(off).toBeLessThan(0.06);
	});
	it('미는 방향은 가려내는 쪽의 답이 커지는 쪽이다', () => {
		const c = new Contest(SHAPES.ring, 1, [1]); c.at(0, 200);
		const j = c.notes[0][20].judge; for (const [x, y] of [[0.5, 1], [-1.5, 0.3], [2, -2]]) { const a = ask(j, x, y), n = Math.hypot(...a.push); expect(ask(j, x + (0.01 * a.push[0]) / n, y + (0.01 * a.push[1]) / n).p).toBeGreaterThan(a.p); }
	});
});

describe('네 겨루기', () => {
	it('씨앗이 같으면 결과가 같고, 어디까지 갔는지와 사이의 모습이 맞는다', () => {
		const a = new Contest(SHAPES.ring, 3), b = new Contest(SHAPES.ring, 3, TIMES, quick()!);
		while (a.ready < 60) a.advance(); near(b.at(3, 60).made, a.notes[3][6].made, 1e-12);
		const m = a.at(0, 25), p = a.notes[0][2].made, q = a.notes[0][3].made; expect(m.made[7]).toBeCloseTo((p[7] + q[7]) / 2, 9);
		expect(a.at(1, 0)).toBe(a.notes[1][0]);
	});
	it('화면의 첫 조건: 배우기 전에도 답의 평균은 반반이고, 끝에는 8무리, 8무리, 한 덩어리, 한 덩어리가 된다', () => {
		const c = new Contest(SHAPES.ring, 64), f = c.notes[0][0]; expect(Math.abs(f.real - 0.5)).toBeLessThan(0.04); expect(Math.abs(f.fake - 0.5)).toBeLessThan(0.04);
		const end = TIMES.map((_, i) => c.at(i, ROUNDS)), g = end.map((v) => groups(v.made));
		expect(g[0]).toBe(8); expect(g[1]).toBe(8); expect(g[2]).toBeLessThanOrEqual(1); expect(g[3]).toBeLessThanOrEqual(1);
		expect(Math.abs(end[0].real - 0.5)).toBeLessThan(0.05); expect(Math.abs(end[0].fake - 0.5)).toBeLessThan(0.05); expect(end[0].value).toBeCloseTo(-2 * Math.log(2), 1);
	});
	it('여덟 무리: 한 번씩 번갈아 배우면 모두 채우고, 만드는 쪽만 열 번씩 배우면 두 무리도 못 채운다', () => {
		/* 씨앗 1–100 으로 센 결과(여덟 무리를 모두 채운 것): 1번 96, 2번 84, 5번 20, 10번 2. 여기서는 다섯 개만 다시 해 본다 */
		let far = 0, gap = 0; const seeds = [65, 66, 67, 68, 69];
		for (const seed of seeds) {
			const c = new Contest(SHAPES.ring, seed, [1, 10]), a = c.at(0, ROUNDS), b = c.at(1, ROUNDS);
			expect(groups(a.made)).toBeGreaterThanOrEqual(7); expect(groups(b.made)).toBeLessThanOrEqual(2);
			far += energy(a.made, c.real) / seeds.length; gap += energy(b.made, c.real) / seeds.length;
		}
		console.log(`에너지 거리: 한 번씩 ${far.toFixed(3)}, 열 번씩 ${gap.toFixed(2)}, 진짜끼리 ${energy(draw(SHAPES.ring, 400, rng(1), true), draw(SHAPES.ring, 400, rng(2), true)).toFixed(3)}`);
		expect(far).toBeLessThan(0.05); expect(gap).toBeGreaterThan(0.8);
	});
	it('하트: 한 번씩 번갈아 배우면 테두리를 거의 채우고, 열 번씩 배우면 한 토막에 몰린다', () => {
		for (const seed of [64, 65]) { const c = new Contest(SHAPES.heart, seed, [1, 10]); expect(covered(c.at(0, ROUNDS).made)).toBeGreaterThan(0.8); expect(covered(c.at(1, ROUNDS).made)).toBeLessThan(0.35); }
	});
	it('세는 법: 진짜 점은 여덟 무리와 하트 테두리를 모두 채우고, 둘레의 점을 바르게 센다', () => {
		const ring = draw(SHAPES.ring, 400, rng(4), true), heart = draw(SHAPES.heart, 400, rng(4), true);
		expect(groups(ring)).toBe(8); expect(covered(heart)).toBe(1); expect(settled(SHAPES.ring, ring)).toBeGreaterThan(385);
		expect(around([0, 0, 0.4, 0, 0, 0.6, 3, 3], 0, 0, 0.5)).toBe(2); expect(GAP * 150).toBe(ROUNDS);
	});
});
