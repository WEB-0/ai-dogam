import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { rng } from '../src/kit/rng.ts';
import { build, find, gap, measure, row, scan, trail, type Points } from '../src/sims/hnsw/algo.ts';
import { ASKS, MAP, NET, ON_MAP, ON_MAP_FLAT, VEC, VEC_FLAT, askOf, askText, noteText } from '../src/sims/hnsw/notes.ts';

const v = new Int8Array(readFileSync(new URL('./fixtures/notes-128.bin', import.meta.url))), D = 128;
const VECS: Points = { n: 1000, dim: D, x: v.slice(0, 1000 * D) }, QS = Array.from({ length: 200 }, (_, i) => Array.from(v.slice((1000 + i) * D, (1001 + i) * D)));
const net = build(VECS, rng(7), 8, 60), misses = (m: string) => m.split('x').length - 1;

describe('여러 층의 이웃 그물 (HNSW)', () => {
	it('싣고 있는 그물은 다시 만든 것과 같고, 이웃 수를 넘지 않는다', () => {
		const again = build(MAP, rng(7), 8, 60);
		expect([again.entry, again.top, again.level]).toEqual([NET.entry, NET.top, NET.level]);
		NET.links.forEach((l, c) => l.forEach((a, i) => { expect(a).toEqual(again.links[c][i]); expect(a.length).toBeLessThanOrEqual(c ? 8 : 16); expect(new Set(a).size).toBe(a.length); expect(a.every((j) => j !== i && NET.level[j] >= c)).toBe(true); }));
		expect([0, 1, 2].map((c) => NET.level.filter((l) => l >= c).length)).toEqual([1000, 129, 10]);
	});
	it('후보를 점의 수만큼 들면 완전 탐색과 같은 차례로 찾는다', () => {
		for (const q of ASKS.slice(0, 20)) { const d = Array.from({ length: 1000 }, (_, i) => gap(MAP, i, q)).sort((a, b) => a - b), f = find(NET, q, 1000); expect(f.near.length).toBe(1000); expect(f.near.map((i) => gap(MAP, i, q))).toEqual(d); expect(scan(MAP, q).d).toBe(d[0]); }
	});
	/* FAISS 1.16.1 IndexHNSWFlat(M=8, efConstruction=60), 씨앗 여덟 개에서 나온 맞힌 비율의 가장 작은 값과 큰 값 */
	const FAISS = { map: { 1: [0.93, 0.98], 2: [0.985, 1], 4: [1, 1] }, vec: { 1: [0.415, 0.54], 2: [0.615, 0.725], 4: [0.815, 0.88], 8: [0.92, 0.95], 16: [0.97, 0.995] } };
	it('같은 자료에서 FAISS 와 맞힌 비율이 비슷하다', () => {
		for (const s of measure(NET, ASKS, [1, 2, 4])) { const [a, b] = FAISS.map[s.ef as 1]; expect(s.hit).toBeGreaterThanOrEqual(a - 0.01); expect(s.hit).toBeLessThanOrEqual(b + 0.01); }
		for (const s of measure(net, QS, [1, 2, 4, 8, 16])) { const [a, b] = FAISS.vec[s.ef as 1]; expect(s.hit).toBeGreaterThanOrEqual(a - 0.01); expect(s.hit).toBeLessThanOrEqual(b + 0.01); }
	});
	it('싣고 있는 표는 다시 잰 것과 같다', () => {
		for (const [t, g, q, flat] of [[ON_MAP, NET, ASKS, false], [ON_MAP_FLAT, NET, ASKS, true], [VEC, net, QS, false], [VEC_FLAT, net, QS, true]] as const)
			for (const s of measure(g, q, [1, 5, 16], flat)) { expect(s.miss).toBe(t.miss[s.ef - 1]); expect(s.cost).toBeCloseTo(t.cost[s.ef - 1], 1); }
	});
	it('씨앗을 바꾸어도: 후보가 늘면 덜 놓치고 더 재며, 벡터에서 훨씬 자주 놓친다', { timeout: 60_000 }, () => {
		for (const seed of [11, 12, 13]) {
			const a = measure(build(MAP, rng(seed), 8, 60), ASKS, [1, 4, 16]), b = measure(build(VECS, rng(seed), 8, 60), QS, [1, 4, 16]);
			for (const s of [a, b]) { expect(s[0].hit).toBeLessThan(s[1].hit); expect(s[1].hit).toBeLessThanOrEqual(s[2].hit); expect(s[0].cost).toBeLessThan(s[1].cost); expect(s[1].cost).toBeLessThan(s[2].cost); }
			expect(a[1].hit).toBeGreaterThanOrEqual(0.98); expect(a[1].cost).toBeLessThan(50); expect(1 - b[0].hit).toBeGreaterThan(5 * (1 - a[0].hit)); expect(b[1].hit).toBeLessThan(0.94);
		}
	});
	it('길은 출발점에서 찾은 점까지 줄로 이어지고 층마다 가까워진다', () => {
		for (const q of ASKS.slice(0, 40)) for (const ef of [1, 6]) {
			const f = find(NET, q, ef), t = trail(f.hops);
			expect(t[0].path[0]).toBe(NET.entry); expect(t[t.length - 1].path.at(-1)).toBe(f.near[0]);
			t.forEach(({ layer, path }, k) => { if (k) expect(path[0]).toBe(t[k - 1].path.at(-1)); path.slice(1).forEach((b, i) => expect(NET.links[layer][path[i]]).toContain(b)); });
			expect(new Set([NET.entry, ...f.hops.flatMap((h) => h.look)]).size).toBe(f.seen.length);
			for (const h of f.hops) expect(h.pool.length).toBeLessThanOrEqual(h.layer ? 1 : ef);
		}
	});
	it('쪽에 적은 숫자', () => {
		expect(askText(198)).toBe('도서관 전화는 몇 번인가요?'); expect(find(NET, ASKS[198], 1).seen.length).toBe(30); expect(find(NET, ASKS[198], 1, true).seen.length).toBe(87);
		expect(find(NET, ASKS[198], 1).near[0]).toBe(askOf(198)); expect(find(NET, ASKS[198], 1, true).near[0]).toBe(askOf(198));
		expect(askText(85)).toBe('어린이집은 미리 예약해야 하나요?'); expect(noteText(find(NET, ASKS[85], 1).near[0])).toContain('장난감방 예약'); expect(find(NET, ASKS[85], 2).near[0]).toBe(askOf(85));
		expect([VEC.miss[0], VEC.miss[15], ON_MAP.miss[0], ON_MAP.miss[1]].map(misses)).toEqual([108, 4, 8, 0]);
		expect([VEC.cost[0], VEC.cost[15], VEC_FLAT.cost[0]].map(Math.round)).toEqual([41, 141, 43]);
		expect(ASKS.filter((q, k) => scan(MAP, q).i === askOf(k)).length).toBe(169); expect(row(MAP, 0).length).toBe(2);
	});
});
