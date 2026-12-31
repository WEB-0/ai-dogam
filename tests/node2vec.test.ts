import { describe, expect, it } from 'vitest';
import { KARATE, KARATE_EDGES } from '../src/data/karate';
import { neighbors, type Line } from '../src/worlds/karate/graph';
import { bridge, closest, crossing, CURVE, fresh, guess, habit, KEPT, learn, LENGTH, measure, overlap, ROUNDS, SEEDS, slope, spots, stroll, ways, WINDOW, type Spot } from '../src/sims/node2vec/algo';
import { tags } from '../src/worlds/karate/tags';
/* tools/train/node2vec_ref.py 가 적은 값. 걷는 확률은 node2vec 0.5.0, 배우기는 PyTorch, 견줄 지도는 gensim 4.4.0 */
import ref from './node2vec.ref.json';

const n = KARATE.length, side = KARATE.map((m) => m.side), near = neighbors(n, KARATE_EDGES), id = (...no: number[]) => no.map((k) => k - 1);
const mean = (v: readonly number[]) => v.reduce((a, b) => a + b, 0) / v.length, S = Array.from({ length: 100 }, (_, i) => i + 1);
const map = (lines: readonly Line[], t: number, o: { seed: number; start: number }) => spots(learn(neighbors(n, lines), habit(t), o).M);
const variety = (t: number, seed: number) => mean(Array.from({ length: n * ROUNDS }, (_, w) => new Set(stroll(near, w, habit(t), seed)).size));
/** 두 편 사이에 줄을 k 개 더 그은 동아리 */
const joined = (k: number) => { let L: Line[] = [...KARATE_EDGES]; const add: Line[] = []; while (add.length < k) { add.push(bridge(neighbors(n, L), side)); L = [...L, add[add.length - 1]]; } return { L, add }; };
const same = S.map((s) => map(KARATE_EDGES, 0, { seed: s, start: s })), mine = map(KARATE_EDGES, 0, SEEDS), SLOW = 60000;
/** 버릇만 바꿔 다시 걷고 배운 지도. 두 군데에서 쓰므로 적어 둔다 */
const memo = new Map<number, Spot[][]>(), tilt = (t: number) => memo.get(t) ?? memo.set(t, S.slice(0, t % 2 ? 50 : 100).map((s) => map(KARATE_EDGES, t, { seed: s, start: s }))).get(t)!;
/** 한 사람에게서 다른 편까지의 평균 거리 ÷ 같은 편까지의 평균 거리 */
const reach = (p: readonly Spot[], i: number) => { const d = (s: number) => mean(p.flatMap((q, j) => (j !== i && side[j] === s ? [Math.hypot(q[0] - p[i][0], q[1] - p[i][1])] : []))); return d(1 - side[i]) / d(side[i]); };

describe('걷기', () => {
	it('다음 사람을 고르는 확률이 node2vec 꾸러미의 확률표와 같다', () => {
		for (const { p, q, next } of ref.walk) for (const { prev, now, to, chance } of next) {
			const w = ways(near, prev, now, { p, q });
			expect(w.map((x) => x.to).sort((a, b) => a - b)).toEqual([...to].sort((a, b) => a - b));
			for (const x of w) expect(x.chance).toBeCloseTo(chance[to.indexOf(x.to)], 9);
		}
	});
	it('p 와 q 가 1이면 고르게 고른다 (DeepWalk)', () => {
		for (const w of ways(near, 0, 2, habit(0))) expect(w.chance).toBeCloseTo(1 / near[2].length, 12);
	});
	it('실제로 뽑은 길도 그 확률을 따른다', () => {
		for (const { p, q, tenth } of ref.walk) {
			const seen = new Array(n).fill(0), all = 12000;
			for (let s = 0; s < all; s++) seen[stroll(near, 0, { p, q }, s)[LENGTH - 1]] += 1 / all;
			expect(tenth.reduce((s, v, i) => s + Math.abs(v - seen[i]), 0) / 2).toBeLessThan(0.025);
		}
	});
	it('줄로 이어진 사람에게만 가고, 혼자인 사람에게서는 멈춘다', () => {
		for (let w = 0; w < 340; w++) { const r = stroll(near, w, habit(2), 3); expect(r[0]).toBe(w % n); expect(r).toHaveLength(LENGTH); r.slice(1).forEach((v, i) => expect(near[r[i]]).toContain(v)); }
		expect(stroll([[], [2], [1]], 0, habit(0), 1)).toEqual([0]);
	});
});

describe('배우기', () => {
	it('기울기가 조금 움직여 잰 값과 같다', () => {
		const { C, M } = learn(near, habit(0), { ...SEEDS, count: 40 }), { g } = slope(M, C), e = 1e-5;
		[M.v, M.u, M.b].forEach((x, h) => { for (const i of [0, 7, 20, 33]) { const o = x[i]; x[i] = o + e; const up = slope(M, C).loss; x[i] = o - e; const down = slope(M, C).loss; x[i] = o; expect(g[h][i]).toBeCloseTo((up - down) / 2 / e, 7); } });
	});
	it('문장 340개를 배운 자리와 틀린 정도가 PyTorch 의 자동 미분·Adam 과 같다', () => {
		expect(Math.max(...ref.learn.v.map((v, i) => Math.abs(v - mine[i >> 1][i % 2])))).toBeLessThan(1e-7);
		[1, 10, 100, 340].forEach((k, i) => { const b = learn(near, habit(0), { ...SEEDS, count: k }), a = learn(near, habit(0), { ...SEEDS, count: k - 1 }); expect(slope(a.M, b.C).loss).toBeCloseTo(ref.learn.loss[i], 9); });
	});
	it('같은 문장을 gensim 으로 배운 지도와 닮았다', () => {
		const gaps = (p: readonly (readonly number[])[]) => p.flatMap((a, i) => p.slice(i + 1).map((b) => Math.hypot(...a.map((v, k) => v - b[k])))), z = (v: number[]) => { const m = mean(v), s = Math.sqrt(mean(v.map((x) => (x - m) ** 2))); return v.map((x) => (x - m) / s); }, me = z(gaps(mine));
		for (const { dim, v } of ref.gensim) {
			expect(mean(z(gaps(v)).map((x, i) => x * me[i]))).toBeGreaterThan(0.8);
			if (dim === 2) { const m = measure(v as unknown as Spot[], side); expect(m.near).toBeGreaterThanOrEqual(31); expect(Math.abs(m.ratio - measure(mine, side).ratio)).toBeLessThan(0.3); }
		}
	});
	it('v 와 u 를 함께 돌려도 짐작이 그대로라 방향에는 뜻이 없다', () => {
		const { M } = learn(near, habit(0), SEEDS), turn = (x: Float64Array) => x.map((_, i) => (i % 2 ? 0.8 * x[i - 1] + 0.6 * x[i] : 0.6 * x[i] - 0.8 * x[i + 1])), a = guess(M, 5), b = guess({ ...M, v: turn(M.v), u: turn(M.u) }, 5);
		a.forEach((v, j) => expect(b[j]).toBeCloseTo(v, 12));
		expect(a.reduce((s, v) => s + v, 0)).toBeCloseTo(1, 12);
	});
});

describe('화면의 글에 적은 것', () => {
	const now = measure(mine, side), six = joined(6);
	it('편을 알려 주지 않아도 두 편이 갈라진다', () => {
		expect(measure(spots(fresh(n, SEEDS.start)), side).near).toBe(16);
		expect(now.ratio.toFixed(2)).toBe('1.97'); expect(now.near).toBe(32);
		const all = same.map((p) => measure(p, side)); // 화면의 씨앗은 씨앗 100개의 평균에 가깝다
		expect(Math.abs(mean(all.map((m) => m.ratio)) - now.ratio)).toBeLessThan(0.05); expect(Math.abs(mean(all.map((m) => m.near)) - now.near)).toBeLessThan(0.5);
	});
	it('줄 여섯 개를 그으면 1.51배가 되고, 줄로 이어진 사람은 모두 건너편에 가까워진다', () => {
		expect(new Set(six.add.flat()).size).toBe(12);
		for (const i of six.add.flat()) expect(near[i].length).toBeLessThanOrEqual(3);
		const p = map(six.L, 0, SEEDS); expect(measure(p, side).ratio.toFixed(2)).toBe('1.51');
		const many = S.map((s) => map(six.L, 0, { seed: s, start: s }));
		many.forEach((q, i) => expect(measure(q, side).ratio).toBeLessThan(measure(same[i], side).ratio));
		expect(mean(many.map((q) => measure(q, side).ratio))).toBeLessThan(CURVE.rows.find((r) => r[0] === 17)![1] - 0.1); // 아무 데나 그은 것보다 더 떨어진다
		for (const i of six.add.flat()) { expect(reach(p, i)).toBeLessThan(reach(mine, i)); expect(mean(many.map((q) => reach(q, i)))).toBeLessThan(mean(same.map((q) => reach(q, i))) - 0.4); }
	}, SLOW);
	it('줄을 모두 끊은 사람은 문장에 혼자만 나오고 지도의 자리가 처음 그대로다', () => {
		const lines = KARATE_EDGES.filter(([a, b]) => a !== 11 && b !== 11), cut = neighbors(n, lines), first = fresh(n, SEEDS.start);
		expect(near[11]).toHaveLength(1); expect(stroll(cut, 11, habit(0), SEEDS.seed)).toEqual([11]);
		const { M } = learn(cut, habit(0), SEEDS); expect([M.v[22], M.v[23]]).toEqual([first.v[22], first.v[23]]); expect(M.v[0]).not.toBe(first.v[0]);
	});
	it('서로 줄이 없는 다섯 사람이 한자리에 모인다', () => {
		const five = id(15, 16, 19, 21, 23);
		for (const i of five) expect([...near[i]].sort((a, b) => a - b)).toEqual(id(33, 34));
		expect(new Set(closest(mine, 14).slice(0, 4))).toEqual(new Set(five.slice(1)));
		const d = (p: readonly Spot[], v: readonly number[]) => mean(v.flatMap((a) => v.filter((b) => b !== a).map((b) => Math.hypot(p[a][0] - p[b][0], p[a][1] - p[b][1]))));
		for (const p of same) expect(d(p, five) / d(p, side.map((_, i) => i))).toBeLessThan(0.35);
	});
	it('처음 자리를 바꾸면 방향은 돌아가고 곁에 있는 사람은 그대로다', () => {
		const way = (p: readonly Spot[]) => { const c = [0, 1].map((s) => [0, 1].map((h) => mean(p.filter((_, i) => side[i] === s).map((q) => q[h])))); return Math.atan2(c[1][1] - c[0][1], c[1][0] - c[0][0]); };
		let last = way(mine);
		for (let k = 1; k <= 8; k++) { const p = map(KARATE_EDGES, 0, { seed: SEEDS.seed, start: SEEDS.start + k }), w = way(p); if (k === 1) expect(Math.cos(w - last)).toBeLessThan(0); last = w; expect(overlap(mine, p)).toBeGreaterThan(4.5); }
	});
	it('곁만 맴돌면 문장은 좁아지지만 지도는 다시 걸은 만큼만 달라진다', () => {
		expect(variety(0, SEEDS.seed).toFixed(1)).toBe('7.1'); expect(variety(-2, SEEDS.seed).toFixed(1)).toBe('4.6'); expect(variety(2, SEEDS.seed)).toBeGreaterThan(8);
		const kept = (p: Spot[][]) => mean(p.map((q, i) => overlap(same[i], q)));
		expect(kept(S.map((s) => map(KARATE_EDGES, 0, { seed: s + 1000, start: s })))).toBeCloseTo(KEPT.again, 2); expect(kept(tilt(-2))).toBeCloseTo(KEPT.stay, 2); expect(kept(tilt(2))).toBeCloseTo(KEPT.roam, 2);
	}, SLOW);
	it('어떤 버릇으로 걸어도 곁에 자주 나오는 사람이 비슷하다', () => {
		const five = (t: number, seed: number) => { const { C } = learn(near, habit(t), { seed, start: 1 }); return side.map((_, i) => side.map((_, j) => j).filter((j) => j !== i).sort((a, b) => C[i * n + b] - C[i * n + a] || a - b).slice(0, 5)); };
		const kept = (t: number) => mean(S.slice(0, 20).map((s) => { const a = five(0, s), b = five(t, s + 1000); return mean(a.map((v, i) => v.filter((j) => b[i].includes(j)).length)); })), again = kept(0);
		for (const t of [-2, 2]) expect(kept(t)).toBeGreaterThan(again - 0.4);
	}, SLOW);
	it('어느 버릇도 DeepWalk 보다 두 편을 더 잘 가르지 않는다', () => {
		for (const t of [-2, -1, 1, 2]) {
			const m = tilt(t).map((p) => measure(p, side)), base = same.slice(0, m.length).map((p) => measure(p, side));
			expect(mean(m.map((v) => v.ratio))).toBeLessThan(mean(base.map((v) => v.ratio)) + 0.02); expect(mean(m.map((v) => v.near))).toBeLessThan(mean(base.map((v) => v.near)) + 0.2);
		}
	}, SLOW);
	it('서른네 명은 모두 다섯 걸음 안에 이어져 있다', () => {
		const far = side.map((_, s) => { const d = new Array(n).fill(Infinity); d[s] = 0; const q = [s]; for (const a of q) for (const b of near[a]) if (d[b] === Infinity) { d[b] = d[a] + 1; q.push(b); } return Math.max(...d); });
		expect(Math.max(...far)).toBe(5); expect(WINDOW).toBe(3);
	});
	it('그래프의 미리 계산한 값이 다시 셈한 값과 같다', () => {
		for (const k of [0, 17]) {
			const nets = S.map((s) => crossing(KARATE_EDGES, side, k, s)), [, avg, low, high] = CURVE.rows.find((r) => r[0] === k)!;
			for (const L of nets) { expect(L.filter(([a, b]) => side[a] !== side[b])).toHaveLength(k); expect(new Set(L.map(([a, b]) => Math.min(a, b) * n + Math.max(a, b))).size).toBe(L.length); }
			const r = nets.map((L, i) => measure(map(L, 0, { seed: i + 1, start: i + 1 }), side).ratio).sort((a, b) => a - b);
			expect(mean(r)).toBeCloseTo(avg, 3); expect(r[Math.round(99 * 0.1)]).toBeCloseTo(low, 3); expect(r[Math.round(99 * 0.9)]).toBeCloseTo(high, 3);
		}
	}, SLOW);
});

describe('이름표', () => {
	it('누구를 골라도 이름끼리 겹치지 않고 그림 밖으로 나가지 않는다', () => {
		const w = 336, h = 305, xs = mine.map((q) => q[0]), ys = mine.map((q) => q[1]), x0 = (Math.min(...xs) + Math.max(...xs)) / 2, y0 = (Math.min(...ys) + Math.max(...ys)) / 2, k = 125 / ((Math.max(...ys) - Math.min(...ys)) / 2);
		for (let i = 0; i < n; i++) {
			const pins = mine.map(([x, y], j) => ({ x: w / 2 + (x - x0) * k, y: h / 2 - (y - y0) * k, r: j === i ? 12.5 : 6.5 })), who = [...new Set([i, ...closest(mine, i).slice(0, 4), ...(near[i].length < 4 ? near[i] : []), 0, 33])];
			const box = tags(pins, who, (j) => `${j + 1}번`, { w, h, size: 13 }).map((t) => { const half = t.text.length * 4 + 2; return [t.x - half, t.x + half, t.y - 6.5, t.y + 6.5]; });
			box.forEach((a, m) => { expect(a[0]).toBeGreaterThan(0); expect(a[1]).toBeLessThan(w); expect(a[2]).toBeGreaterThan(0); expect(a[3]).toBeLessThan(h); for (const b of box.slice(m + 1)) expect(a[0] < b[1] && a[1] > b[0] && a[2] < b[3] && a[3] > b[2]).toBe(false); });
		}
	});
});
