import { describe, expect, test } from 'vitest';
import { count, differ, layout, look, louvain, MIXED, modularity, paint, rewire, ring, shuffled } from '../src/sims/louvain/algo';
import { INSTRUCTOR, KARATE, KARATE_CHECK, KARATE_EDGES, PRESIDENT } from '../src/data/karate';
import { connected, neighbors, toggle, type Line } from '../src/worlds/karate/graph';
/* 파이썬으로 따로 짠 루뱅이 옮긴 차례와 마지막 무리. 옮겨 볼 곳마다 모듈성을 처음부터 분수로 다시 셈한다.
   마지막 모듈성은 networkx 3.7 과도 1e-12 안에서 같았다.
   club 동아리, cut 9번과 31번 사이를 끊은 것, order 차례를 섞은 것, hand 손으로 두 명을 옮긴 데서 이어 간 것, mixed 뒤섞은 연결망 6·7·8번 */
import ref from './louvain.ref.json';

const N = KARATE.length, E: readonly Line[] = KARATE_EDGES, SIDE = KARATE.map((m) => m.side), CUT = toggle(E, 8, 30);
const club = louvain(N, E), friends = (lines: readonly Line[]) => neighbors(N, lines).map((v) => v.length);
const mates = (g: readonly number[], i: number) => g.flatMap((v, j) => (v === g[i] ? [j] : []));
const sets = (g: readonly (number | string)[]) => [...new Set(g)].map((v) => g.flatMap((w, i) => (w === v ? [i] : [])).join(' ')).sort();
const cross = (lines: readonly Line[], g: readonly number[]) => lines.length - modularity(lines, g).inside;

describe('루뱅', () => {
	test('연결망 일곱 가지에서 옮긴 차례와 마지막 무리가 따로 짠 루뱅과 같다', () => {
		const cases: [keyof typeof ref, readonly Line[], number[]?, number[]?][] = [
			['club', E], ['cut', CUT], ['order', E, ref.order.order], ['hand', E, undefined, ref.hand.start],
			['mixed6', rewire(N, E, 6)], ['mixed7', rewire(N, E, 7)], ['mixed8', rewire(N, E, 8)]
		];
		for (const [name, lines, order, start] of cases) {
			const r = ref[name], t = louvain(N, lines, order ?? null, start ?? null);
			if ('lines' in r) expect(lines).toEqual(r.lines);
			expect(t.events.filter((e) => e.kind === 'move').map((e) => [e.level, e.who, e.to])).toEqual(r.moves);
			expect(t.group).toEqual(r.group);
			expect(t.q).toBeCloseTo(r.q, 8);
		}
		expect(shuffled(N, 5)).toEqual(ref.order.order);
	});
	test('동아리의 답은 알려진 가장 높은 모듈성이고, 실제로 갈라진 두 편보다 높다', () => {
		expect(club.q).toBeCloseTo(KARATE_CHECK.bestQ, 5);
		expect(sets(club.group)).toEqual(sets([...KARATE_CHECK.bestGroups]));
		const ours = modularity(E, club.group), real = modularity(E, SIDE);
		expect(real.q).toBeCloseTo(KARATE_CHECK.realQ, 5);
		expect([ours.inside, real.inside]).toEqual([57, 67]); // 안쪽 줄은 두 편으로 나눌 때 더 많지만
		expect([ours.chance, real.chance].map((v) => +v.toFixed(3))).toEqual([0.311, 0.501]); // 우연의 몫이 더 크게 는다
	});
	test('네 무리는 9번 한 명만 빼고 실제로 갈라진 자리를 넘지 않는다. 9번과 31번 사이를 끊으면 9번만 건너간다', () => {
		const stray = (g: readonly number[]) => SIDE.flatMap((s, i) => { const m = mates(g, i); return m.filter((j) => SIDE[j] === s).length * 2 < m.length ? [i] : []; });
		expect(stray(club.group)).toEqual([8]);
		const cut = louvain(N, CUT).group;
		expect(differ(club.group, cut)).toEqual([8]);
		expect(cut[8]).toBe(cut[INSTRUCTOR]); expect(club.group[8]).toBe(club.group[PRESIDENT]);
		expect([count(cut), stray(cut).length]).toEqual([4, 0]);
		/* 그림의 세로줄: 사범 편은 모두 왼쪽, 회장 편은 모두 오른쪽 */
		expect(Math.max(...KARATE.filter((m) => !m.side).map((m) => m.x))).toBeLessThan(0.0155);
		expect(Math.min(...KARATE.filter((m) => m.side).map((m) => m.x))).toBeGreaterThan(0.0155);
	});
	test('옮길 때의 이득은 앞뒤 모듈성의 차이이고, 옮길 때마다 오르며, 끝나면 오르는 곳이 없다', () => {
		let q = modularity(E, club.start).q, g = club.start;
		for (const e of club.events) {
			if (e.kind === 'move') { expect(e.q - q).toBeCloseTo(e.look!.options[0].gain, 12); expect(e.q).toBeGreaterThan(q); expect(e.who.every((i) => e.group[i] === e.to && g[i] === e.look!.from)).toBe(true); }
			else expect(e.group).toEqual(g);
			q = e.q; g = e.group;
		}
		for (let i = 0; i < N; i++) for (const o of look(E, club.group, [i]).options) {
			const h = club.group.slice(); h[i] = o.to;
			expect(modularity(E, h).q - club.q).toBeCloseTo(o.gain, 12); expect(o.gain).toBeLessThan(0);
		}
	});
	test('5번과 11번은 한 명씩은 못 옮기고, 접은 뒤 함께 옮겨 간다', () => {
		const k = club.events.findIndex((e) => e.kind === 'fold'), g = club.events[k].group, next = club.events[k + 1], six = g[5];
		expect(mates(g, 4)).toEqual([4, 10]); expect(count(g)).toBe(5);
		for (const i of [4, 10]) expect(look(E, g, [i]).options.find((o) => o.to === six)!.gain).toBeLessThan(0);
		expect(look(E, g, [4, 10]).options[0]).toMatchObject({ to: six }); expect(look(E, g, [4, 10]).options[0].gain).toBeGreaterThan(0.02);
		expect([next.kind, next.who, next.to, next.level]).toEqual(['move', [4, 10], six, 1]);
		expect(club.events.map((e) => e.kind).filter((v) => v !== 'move')).toEqual(['fold', 'fold', 'end']);
	});
	test('차례를 2,000번 섞어도 언제나 네 무리이고, 모듈성은 0.38에서 0.42까지 나온다', () => {
		const t = Array.from({ length: 2000 }, (_, s) => louvain(N, E, shuffled(N, s + 1))), q = t.map((v) => v.q);
		expect(new Set(t.map((v) => count(v.group)))).toEqual(new Set([4]));
		expect(Math.min(...q)).toBeCloseTo(0.38, 2); expect(Math.max(...q)).toBeCloseTo(0.42, 3);
	}, 60000);
	test('뒤섞은 연결망 1,000개: 친구 수가 그대로인데 모두 무리가 나오고, 동아리만큼 모듈성이 높은 것은 없다', () => {
		const bins = MIXED.counts.map(() => 0), q: number[] = [], groups = new Set<number>(), between: number[] = [];
		for (let s = 1; s <= MIXED.runs; s++) {
			const L = rewire(N, E, s), t = louvain(N, L);
			expect(friends(L)).toEqual(friends(E));
			if (s <= 50) { expect(connected(N, L)).toBe(true); expect(new Set(L.map(([a, b]) => Math.min(a, b) * N + Math.max(a, b))).size).toBe(E.length); expect(L.every(([a, b]) => a !== b)).toBe(true); }
			bins[Math.floor((t.q - MIXED.from) * 100)]++; q.push(t.q); groups.add(count(t.group)); between.push(cross(L, t.group));
		}
		expect(bins).toEqual([...MIXED.counts]);
		expect([Math.min(...groups), Math.max(...groups)]).toEqual([3, 7]);
		expect(Math.min(...q)).toBeGreaterThan(0.245); expect(Math.max(...q)).toBeLessThan(0.35);
		expect(Math.min(...between)).toBeGreaterThan(cross(E, club.group)); // 무리 사이의 줄은 언제나 동아리보다 많다
	}, 60000);
});

describe('그림', () => {
	const frames = (t: ReturnType<typeof louvain>) => [t.start, ...t.events.map((e) => e.group)];
	test('같은 무리는 화면이 바뀌어도 같은 색이고, 다른 무리는 다른 색이다', () => {
		for (const back of [true, false]) {
			const g = frames(club), c = paint(g, [], back);
			g.forEach((group, t) => {
				const used = new Map<number, number>();
				group.forEach((v, i) => { const k = c[t][i], big = mates(group, i).length > 2; if (!big) expect(k).toBe(-1); if (k >= 0) { expect(used.get(k) ?? v).toBe(v); used.set(k, v); if (t && c[t - 1][i] >= 0 && g[t - 1][i] === v) expect(k).toBe(c[t - 1][i]); } });
			});
		}
	});
	test('줄 하나를 끊고 다시 묶어도 9번 말고는 색이 그대로다', () => {
		const old = paint(frames(club)).at(-1)!, now = paint(frames(louvain(N, CUT)), old).at(-1)!;
		expect(now.flatMap((c, i) => (c !== old[i] ? [i] : []))).toEqual([8]);
	});
	test('무리의 이름표가 달라도 같은 사람들이면 바뀐 사람이 없다', () => {
		expect(differ([0, 0, 0, 3, 3], [2, 2, 2, 4, 4])).toEqual([]);
		expect(differ([0, 0, 0, 3, 3], [2, 2, 4, 4, 4])).toEqual([2]);
	});
	test('뒤섞은 연결망의 사람들은 그림 안에 겹치지 않게 놓인다', () => {
		for (let s = 1; s <= 12; s++) {
			const p = layout(N, rewire(N, E, s));
			for (const [x, y] of p) { expect(Math.abs(x)).toBeLessThanOrEqual(1); expect(Math.abs(y)).toBeLessThanOrEqual(0.68); }
			for (let i = 0; i < N; i++) for (let j = 0; j < i; j++) expect(Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1])).toBeGreaterThan(0.15);
		}
	});
	test('접은 점은 어느 두 점을 이은 줄 위에도 놓이지 않는다', () => {
		const p = ring([[-0.4, 0.2], [0.4, 0.3], [0.5, -0.3], [-0.7, -0.5], [-0.6, -0.3]]);
		p.forEach(([x, y], i) => p.forEach(([ax, ay], a) => p.forEach(([bx, by], b) => {
			if (a >= b || i === a || i === b) return;
			const u = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
			expect(Math.hypot(x - ax - u * (bx - ax), y - ay - u * (by - ay))).toBeGreaterThan(0.15);
		})));
	});
});
