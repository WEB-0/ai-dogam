import { expect, test } from 'vitest';
import { DATA, grad, learn, loss, make, right, type DataKey } from '../src/sims/mlp/net';

const train = (key: DataKey, K: number, seed: number, times = 600) => { let n = make(K, seed); for (let i = 0; i < times; i++) n = learn(n, DATA[key].pts); return n; };
const missed = (key: DataKey, K: number, seed: number, times = 600) => DATA[key].pts.length - right(train(key, K, seed, times), DATA[key].pts);

test('기울기가 수치 미분과 같다', () => {
	const n = make(3, 5), pts = DATA.ring.pts, g = grad(n, pts), d = 1e-5;
	for (let i = 0; i < 13; i++) {
		const at = (e: number) => { const h = n.h.slice(), o = n.o.slice(); if (i < 9) h[i] += e; else o[i - 9] += e; return loss({ ...n, h, o }, pts); };
		expect(g[i]).toBeCloseTo((at(d) - at(-d)) / (2 * d), 7);
	}
});
test('고리는 칸 두 개로 못 가두고 세 개면 가둔다', () => {
	for (let s = 1; s <= 5; s++) { expect(missed('ring', 2, s)).toBeGreaterThan(15); expect(missed('ring', 3, s)).toBe(0); }
	expect(missed('ring', 2, 1)).toBe(19); expect(missed('ring', 2, 1, 3000)).toBe(19);
});
test('초승달을 칸 세 개로 가르면 시작에 따라 결과가 갈린다', () => { expect([4, 5].map((s) => missed('moons', 3, s))).toEqual([9, 0]); });
