import { expect, test } from 'vitest';
import { ask, cases, cell, parts, type Facts, type Net } from '../src/sims/bayes-net/algo';
import { STORIES } from '../src/sims/bayes-net/stories';

const G = STORIES.grass.net, all = cases(G);
const p = (facts: Facts, i: number, net = all) => ask(net, facts).p![i];
/* 마디 차례: 흐림, 물, 비, 젖음 */

/* 바깥 기준 1: NumPy 2.5 의 einsum 으로 네 표를 곱해 만든 2×2×2×2 배열에서 얻은 값 */
const NUMPY: [Facts, number[], number][] = [
	[[null, null, null, null], [0.5, 0.3, 0.5, 0.648], 1],
	[[null, null, null, 1], [0.575617, 0.430556, 0.708333, 1], 0.648],
	[[null, 1, null, 1], [0.175627, 1, 0.322581, 1], 0.279],
	[[null, 0, null, 1], [0.878049, 0, 1, 1], 0.369],
	[[null, 1, null, null], [0.166667, 1, 0.3, 0.93], 0.3],
	[[null, null, null, 0], [0.360795, 0.059659, 0.116477, 0], 0.352],
	[[1, null, null, 1], [1, 0.131367, 0.975871, 1], 0.373],
	[[null, null, 0, 1], [0.047619, 1, 0, 1], 0.189],
	[[1, 1, null, 1], [1, 1, 0.816327, 1], 0.049]
];
test('넘파이로 표를 통째로 곱해 얻은 값과 같다', () => {
	expect(all.reduce((s, c) => s + c.p, 0)).toBeCloseTo(1, 12);
	for (const [facts, ps, left] of NUMPY) { const a = ask(all, facts); expect(a.left).toBeCloseTo(left, 9); ps.forEach((v, i) => expect(a.p![i]).toBeCloseTo(v, 5)); }
});
/* 바깥 기준 2: 교과서에 실린 잔디 그물(둘 다일 때 젖을 확률 0.99)의 답 */
test('교과서 숫자를 넣으면 교과서의 답이 나온다', () => {
	const book: Net = [...G.slice(0, 3), { from: [1, 2], yes: [0, 0.9, 0.9, 0.99] }], b = cases(book);
	expect(ask(b, [null, null, null, 1]).left).toBeCloseTo(0.6471, 6);
	expect(p([null, null, null, 1], 2, b)).toBeCloseTo(0.708, 3);
	expect(p([null, null, null, 1], 1, b)).toBeCloseTo(0.43, 3);
	expect(p([null, null, 1, 1], 1, b)).toBeCloseTo(0.1945, 4);
});
test('젖은 것을 보면 비의 확률이 오르고, 물을 뿌린 것까지 알면 내려간다', () => {
	expect([p([null, null, null, null], 2), p([null, null, null, 1], 2), p([null, 1, null, 1], 2), p([null, 0, null, 1], 2)].map((v) => Math.round(v * 100))).toEqual([50, 71, 32, 100]);
	const days = all.map((c) => c.p * 1000);
	for (const d of days) expect(Math.abs(d - Math.round(d))).toBeLessThan(1e-9);
	expect(days.filter((d) => d > 0.5).length).toBe(12);
});
test('기침 이야기: 10% → 39% → 17%, 알레르기만 알면 감기는 10% 그대로', () => {
	const k = cases(STORIES.cough.net), q = (f: Facts) => Math.round(p(f, 0, k) * 100);
	expect([q([null, null, null]), q([null, null, 1]), q([null, 1, 1]), q([null, 0, 1]), q([null, 1, null])]).toEqual([10, 39, 17, 64, 10]);
	for (const c of k) expect(Math.abs(c.p * 1000 - Math.round(c.p * 1000))).toBeLessThan(1e-9);
});
test('규칙에서 일어날 수 없는 사실이면 답이 없고, 0% 칸을 올리면 답이 생긴다', () => {
	expect(ask(all, [null, 0, 0, 1])).toEqual({ left: 0, p: null });
	const fixed = cases([...G.slice(0, 3), { from: [1, 2], yes: [0.1, 0.9, 0.9, 1] }]);
	expect(ask(fixed, [null, 0, 0, 1]).left).toBeCloseTo(0.029, 9);
});
/* 바깥 기준 3: 규칙대로 날을 하루씩 지어 보고, 아는 사실에 맞는 날만 모아 직접 센다. 규칙을 아무렇게나 바꿔도 맞아야 한다 */
test('규칙대로 지어낸 날을 직접 세어도 같은 답이 나온다 (무작위 규칙 6벌)', () => {
	let seed = 12345; const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
	for (let trial = 0; trial < 6; trial++) {
		const net: Net = G.map((r) => ({ from: r.from, yes: r.yes.map(() => 0.1 + 0.8 * next()) })), exact = cases(net), facts: Facts = [null, trial % 2 ? 1 : null, null, trial % 3 ? 1 : 0];
		let kept = 0; const yes = [0, 0, 0, 0];
		for (let d = 0; d < 120000; d++) {
			const v = [0, 0, 0, 0];
			net.forEach((r, i) => (v[i] = next() < r.yes[cell(r.from, v)] ? 1 : 0));
			if (facts.some((f, i) => f !== null && f !== v[i])) continue;
			kept++; v.forEach((x, i) => (yes[i] += x));
		}
		const a = ask(exact, facts);
		expect(Math.abs(a.left - kept / 120000)).toBeLessThan(0.01);
		a.p!.forEach((v, i) => expect(Math.abs(v - yes[i] / kept)).toBeLessThan(0.02));
	}
});
test('한 경우의 확률은 마디마다 정한 확률의 곱이고, 줄은 정한 차례로 선다', () => {
	expect(parts(G, [1, 0, 1, 1])).toEqual([0.5, 0.9, 0.8, 0.9]);
	const rows = cases(G, STORIES.grass.order);
	expect(rows.slice(0, 8).every((c) => c.v[3] === 1)).toBe(true);
	expect(rows.slice(0, 4).every((c) => c.v[3] === 1 && c.v[1] === 1)).toBe(true);
	expect(rows.slice(0, 2).every((c) => c.v[2] === 1)).toBe(true);
});
