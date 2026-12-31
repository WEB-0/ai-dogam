/* ResNet. 층 수와 지름길에 따라 맞힌 수, 두 층을 뺀 뒤의 수, 짝이 맞은 수를 PyTorch 로 따로 배운 값(tools/train/resnet_facts.py → resnet.ref.json)과 견준다.
   신경망 전체의 값과 기울기는 depth.test.ts 가 PyTorch 와 견준다 */
import { expect, test } from 'vitest';
import * as nn from '../src/kit/nn.ts';
import { rng } from '../src/kit/rng.ts';
import { DEEPEST, front, gauge, MEANS, pairs, RATE, spec, STEPS, survey, through } from '../src/sims/resnet/algo.ts';
import { fit, N, X, Y } from '../src/worlds/depth/digits.ts';
import { batchNorm, CELLS, Deep, dense } from '../src/worlds/depth/net.ts';
import { exam, Lesson, rms } from '../src/worlds/depth/train.ts';
import { digits8 } from '../src/worlds/digits/digits8.ts';
import ref from './resnet.ref.json';

const near = (a: ArrayLike<number>, b: ArrayLike<number>, d = 4) => { expect(a.length).toBe(b.length); for (let i = 0; i < a.length; i++) expect(a[i]).toBeCloseTo(b[i], d); };
const taught = new Map<string, Deep>();
function teach(depth: number, skip: boolean, seed = 1): Deep {
	const key = `${depth}/${skip}/${seed}`, old = taught.get(key);
	if (old) return old;
	const L = new Lesson(spec(depth, skip, seed), RATE);
	while (L.fixed < STEPS) L.step();
	taught.set(key, L.net);
	return L.net;
}
const right = (net: Deep, gone?: number) => survey(net, 'stat', gone === undefined ? undefined : new Set([gone])).right;
const of = (depth: number, skip: boolean) => (ref as unknown as Record<string, { right: number[]; unseen: number[]; gone?: number[][]; start?: number[][]; end?: number[][] }>)[`${depth} ${skip ? 'skip' : 'plain'}`];
const mean = (a: readonly number[]) => a.reduce((s, v) => s + v, 0) / a.length;
const within = (v: number, a: readonly number[], slack: number, what: string) => { expect(v, what).toBeGreaterThanOrEqual(Math.min(...a) - slack); expect(v, what).toBeLessThanOrEqual(Math.max(...a) + slack); };

test('짝은 상관이 가장 큰 다른 그림이다 (모두 견준 것과 같다)', () => {
	const slow = (h: ArrayLike<number>) => {
		const n = h.length / CELLS, row = (i: number) => Array.from({ length: CELLS }, (_, j) => h[i * CELLS + j]);
		const corr = (a: number[], b: number[]) => { const u = mean(a), v = mean(b), dot = (p: number[], s: number, q: number[], t: number) => p.reduce((k, x, j) => k + (x - s) * (q[j] - t), 0); return dot(a, u, b, v) / Math.sqrt(dot(a, u, a, u) * dot(b, v, b, v) || 1); };
		const all = Array.from({ length: n }, (_, i) => row(i));
		return all.filter((a, i) => { let best = -2, mate = -1; all.forEach((b, q) => { const c = q === i ? -2 : corr(a, b); if (c > best) { best = c; mate = q; } }); return Y[mate] === Y[i]; }).length;
	};
	expect(pairs(X)).toBe(slow(X));
	const r = rng(7), noise = Float32Array.from({ length: N * CELLS }, () => r.normal());
	expect(pairs(noise)).toBe(slow(noise));
	expect(pairs(noise)).toBeLessThan(35); // 아무렇게나 짝지으면 200 × 19/199 = 19.1장
});
test('얕은 신경망은 배우기 전에는 깊은 신경망의 앞부분과 똑같다', () => {
	for (const skip of [false, true]) {
		const whole = survey(new Deep(spec(DEEPEST, skip)), 'peek');
		for (const depth of [2, 12]) { const a = survey(new Deep(spec(depth, skip)), 'peek'), b = front(whole, depth); expect(b.pairs).toEqual(a.pairs); expect(b.z.length).toBe(depth / 2); a.z.forEach((z, k) => near(z, b.z[k])); }
	}
});
test('조금씩 나누어 재어도 한꺼번에 잰 것과 끝자리까지 같고, 신경망은 바뀌지 않는다', () => {
	const net = teach(10, true), whole = survey(net, 'stat', new Set([1])), g = gauge(net, 'stat', new Set([1]));
	let r = g.next(), n = 0;
	while (!r.done) { n++; r = g.next(); }
	expect(n).toBe(200 / 25 + 5);
	expect(r.value).toEqual(whole);
	expect(net.params.every((p) => p.need)).toBe(true);
	expect(survey(net, 'stat').right).toBe(200);
});
test('나가는 값은 두 층이 만든 값에 들어온 값을 더한 것이다', () => {
	const net = teach(10, true), s = survey(net, 'stat'), use = (a: nn.T, l: number) => batchNorm(dense(a, net.W[l], net.b[l]), net.gain[l], net.bias[l], net.stat[l], 'stat');
	for (const b of [0, 3]) {
		const t = through(s, b, 5, true), x = nn.tensor(t.x, [1, CELLS]);
		near(t.f, use(nn.relu(use(x, 2 * b)), 2 * b + 1).data, 3); // 두 층을 따로 지나게 한 값
		near(t.y, t.f.map((f, j) => Math.max(0, f + t.x[j])));
		const out = through(survey(net, 'stat', new Set([b])), b, 5, true, true);
		near(out.y, out.x); near(out.f, new Float32Array(CELLS));
	}
	const p = through(survey(teach(10, false), 'stat'), 3, 5, false);
	near(p.y, p.f.map((f) => Math.max(0, f)));
});
test('쪽에 적은 수: 층 수마다 맞힌 그림', () => {
	for (const [depth, plain] of [[2, 200], [10, 198], [20, 94], [30, 51]] as const) {
		expect(right(teach(depth, false)), `${depth}층`).toBe(plain);
		expect(right(teach(depth, true)), `${depth}층, 지름길`).toBe(200);
		if (depth !== 20) for (const skip of [false, true]) within(right(teach(depth, skip)), of(depth, skip).right, 12, `${depth}층 PyTorch`);
	}
	within(94, [...of(18, false).right, ...of(22, false).right], 0, '20층은 18층과 22층 사이');
}, 300000);
test('쪽에 적은 수: 두 층을 뺀 뒤', () => {
	expect([right(teach(10, false), 3), right(teach(10, true), 3), right(teach(10, true), 0)]).toEqual([11, 198, 116]);
	/* 지름길이 있으면 셋째 묶음부터는 빼도 거의 그대로이고, 없으면 어느 묶음을 빼도 무너진다. PyTorch 에서도 그렇다 */
	for (let b = 0; b < 5; b++) {
		const skip = of(10, true).gone!.map((g) => g[b]), plain = of(10, false).gone!.map((g) => g[b]);
		within(right(teach(10, true), b), skip, 15, `지름길, 묶음 ${b}`);
		expect(Math.max(...plain, right(teach(10, false), b)), `지름길 없음, 묶음 ${b}`).toBeLessThan(60);
		if (b > 1) expect(Math.min(...skip, right(teach(10, true), b)), `지름길, 묶음 ${b}`).toBeGreaterThan(180);
	}
}, 120000);
test('쪽에 적은 말: 맨 앞의 두 층은 받은 값만큼, 9층과 10층은 그 절반쯤을 더한다', () => {
	for (const seed of [1, 2, 3]) {
		const s = survey(teach(10, true, seed), 'stat'), part = (b: number) => mean(Y.map((_, i) => { const t = through(s, b, i, true); return rms(t.f) / rms(t.x); }));
		expect(part(0)).toBeCloseTo(1, 1); expect(part(4)).toBeGreaterThan(0.42); expect(part(4)).toBeLessThan(0.58);
	}
}, 120000);
test('짝이 맞은 수는 지름길이 없으면 배우기 전에 찍는 수준까지 줄어든다', () => {
	for (const seed of [1, 2]) {
		const [plain, skip] = [false, true].map((k) => survey(new Deep(spec(DEEPEST, k, seed)), 'peek').pairs);
		for (const [mine, theirs] of [[plain, of(30, false).start!], [skip, of(30, true).start!]] as const) for (const b of [0, 4, 9, 14]) within(mine[b], theirs.map((p) => p[b]), 22, `묶음 ${b}`);
		expect(plain[14]).toBeLessThan(35); expect(skip[14]).toBeGreaterThan(35);
	}
});
test('식 옆의 그래프: 10층은 다시 배워 얻은 평균과 같고, 모든 층 수가 PyTorch 의 평균과 가깝다', () => {
	const D = digits8(), x = fit(D.images);
	for (const [name, skip] of [['plain', false], ['skip', true]] as const) {
		const nets = [1, 2, 3, 4, 5].map((seed) => teach(10, skip, seed)), at = (k: 'seen' | 'new', depth: number) => MEANS[name][k].find(([d]) => d === depth)![1];
		expect(mean(nets.map((net) => right(net))) / 2).toBeCloseTo(at('seen', 10), 0);
		expect((100 * mean(nets.map((net) => exam(net, x, D.labels).right))) / D.n).toBeCloseTo(at('new', 10), 0);
		for (const depth of [2, 6, 10, 14, 18, 22, 26, 30]) {
			expect(Math.abs(at('seen', depth) - mean(of(depth, skip).right) / 2), `${name} ${depth}층`).toBeLessThan(6);
			expect(Math.abs(at('new', depth) - mean(of(depth, skip).unseen) / 10), `${name} ${depth}층, 처음 보는 그림`).toBeLessThan(6);
		}
	}
}, 300000);
