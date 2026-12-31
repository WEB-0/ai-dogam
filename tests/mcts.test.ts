import { expect, test } from 'vitest';
import { answer, chance, CHECKS, MAX, START, STOPS, stopOf, TRAP, Trial, turn } from '../src/sims/mcts/algo';
import { place, trunk } from '../src/sims/mcts/grow';
import { EMPTY, ended, four, landing, moves, play, W, type Pos } from '../src/worlds/boardgame/four';
import { rightMoves, verdicts } from '../src/worlds/boardgame/solve';
import { Uct } from '../src/worlds/boardgame/uct';
import { rng } from '../src/kit/rng';

const SEEDS = Array.from({ length: 30 }, (_, i) => i + 1);
/** 씨앗마다 10, 100, 1,000, 3,000번에서 멈추어 적은 것 */
let memo: { table: { visits: number; rate: number }[]; deep: number[]; pick: number }[][] | null = null;
const runs = () => (memo ??= SEEDS.map((s) => { const u = new Uct(START, s, MAX); return [10, 100, 1000, 3000].map((n) => { u.run(n); return { table: u.table(), deep: place(u).deep, pick: u.pick() }; }); }));
const plain = (v: (number | null)[]) => v.map((x) => (x === null ? null : x + 0));

test('시작 판은 짐·비김·이김·비김·짐으로 갈리고, 함정 판의 정답은 4열뿐이다', () => {
	expect(plain(verdicts(START))).toEqual([-1, 0, 1, 0, -1]); expect(plain(verdicts(TRAP))).toEqual([-1, -1, -1, 0, -1]);
	expect(chance(START)).toBe(0.2);
	// 글: ‘3열에 두면 상대가 4열로 받아 이깁니다’
	expect(plain(verdicts(play(TRAP, 2)))).toEqual([0, -1, 0, 1, 0]);
});
test('횟수가 늘수록 정답 열을 더 자주 시험하고, 그 가지가 가장 깊다', () => {
	const share = [10, 100, 1000, 3000].map((n, i) => { let v = 0, deepest = 0, right = 0; for (const r of runs()) { const { table, deep, pick } = r[i]; v += table[2].visits / n / SEEDS.length; if (deep[2] === Math.max(...deep)) deepest++; if (pick === 2) right++; } return { v, deepest, right }; });
	expect(share.map((q) => q.v)).toEqual([...share.map((q) => q.v)].sort((a, b) => a - b));
	expect(share[0].v).toBeLessThan(0.3); expect(share[3].v).toBeGreaterThan(0.5);
	expect(share[2].right).toBe(30); expect(share[3].right).toBe(30); expect(share[3].deepest).toBe(30);
	expect(share[0].right).toBeLessThan(15);
});
test('횟수가 적으면 승률이 크게 흔들린다', () => {
	const width = (i: number) => { const q = runs().map((r) => r[i].table[2].rate); return Math.max(...q) - Math.min(...q); };
	expect(width(0)).toBeGreaterThan(0.6); expect(width(3)).toBeLessThan(0.1);
});
test('첫 화면: 100번에서는 2열을 골라 틀리고 200번부터 3열로 바로잡는다', () => {
	const u = new Uct(START, 78, MAX), got = [100, 200, 300, 500, 1000, 2000, 3000].map((n) => u.run(n).pick() + 1);
	expect(got).toEqual([2, 3, 3, 3, 3, 3, 3]);
});
test('해 보기에 적은 말이 화면과 맞는다', () => {
	// 10번: 승률 100%인 5열을 고른다
	const a = new Uct(START, 1, 10).run(10); expect(a.pick()).toBe(4); expect(a.table()[4].rate).toBe(1);
	expect(new Set(SEEDS.slice(0, 10).map((s) => new Uct(START, s, 10).run(10).pick())).size).toBeGreaterThan(3);
	// 덤 없이: 지는 5열에 2,986번
	const b = new Uct(START, 20, MAX, 0).run(MAX); expect(b.pick()).toBe(4); expect(b.table()[4].visits).toBe(2986);
	// 함정: 씨앗을 바꾸어도 늘 3열을 고르고 승률이 가장 높다
	for (const s of [78, ...SEEDS.slice(0, 8)]) { const t = new Uct(TRAP, s, MAX).run(MAX), q = t.table(); expect(t.pick()).toBe(2); expect(q[2].rate).toBe(Math.max(...q.map((x) => x.rate))); expect(q[2].rate).toBeGreaterThan(0.55); }
});
test('10번이면 눈앞의 수를 자주 놓치고 300번이면 거의 놓치지 않는다', () => {
	const r = rng(5), wins = (p: Pos) => moves(p).filter((c) => four(p.me | landing(p.me | p.op, c))), list: { p: Pos; c: number }[] = [];
	while (list.length < 160) {
		let p = EMPTY; const n = 6 + r.int(7);
		while (p.n < n && ended(p) === null) p = play(p, r.pick(moves(p)));
		if (ended(p) !== null || moves(p).length < 3) continue;
		const w = wins(p), d = wins({ me: p.op, op: p.me, n: p.n });
		if (w.length === 1) list.push({ p, c: w[0] }); else if (!w.length && d.length === 1) list.push({ p, c: d[0] });
	}
	const missed = (n: number) => list.filter(({ p, c }, i) => answer(p, n, i + 1, Math.SQRT2) !== c).length / list.length;
	expect(missed(10)).toBeGreaterThan(0.3); expect(missed(300)).toBeLessThan(0.03);
});
test('그래프에 쓰는 재기는 곧바로 센 것과 같고, 덤이 있을 때만 끝까지 오른다', () => {
	const t = new Trial(START, 100, Math.SQRT2), g = new Trial(START, 100, 0);
	while (t.step(777)); while (g.step(131));
	const direct = CHECKS.map(() => 0);
	for (let i = 0; i < 100; i++) { const u = new Uct(START, 1000 + i, 1000); CHECKS.forEach((n, k) => { if (rightMoves(START).includes(u.run(n).pick())) direct[k]++; }); }
	expect(t.ok).toEqual(direct); expect(t.done).toBe(100);
	expect(t.ok[6]).toBeGreaterThan(90); expect(g.ok[6]).toBeLessThan(60); expect(t.ok[0]).toBeLessThan(50);
	expect(g.ok[6] - g.ok[3]).toBeLessThan(10); // 덤이 없으면 100번이나 1,000번이나
});
test('나무 그림: 형제끼리 겹치지 않고, 굵기의 합이 부모를 넘지 않는다', () => {
	for (const [s, n, c] of [[1, 10, Math.SQRT2], [78, 1000, Math.SQRT2], [20, 3000, 0]]) {
		const u = new Uct(START, s, n, c).run(n), q = place(u); let bad = 0;
		for (let i = 0; i < u.size; i++) { let last = -1, cum = 0; for (let k = 0; k < W; k++) { const j = u.kid[i * W + k]; if (!j) continue; if (q.x[j] <= last || q.x[j] < 0 || q.x[j] > 1) bad++; last = q.x[j]; if (q.from[j] !== cum) bad++; cum += u.visits[j]; if (q.depth[j] !== q.depth[i] + 1) bad++; } if (cum > u.visits[i]) bad++; }
		expect(bad).toBe(0);
		const five = Array.from({ length: W }, (_, k) => q.x[u.kid[k]]); for (let k = 1; k < W; k++) expect(five[k] - five[k - 1]).toBeGreaterThan(0.12);
		const way = trunk(u, u.pick()); expect(u.col[way[0]]).toBe(u.pick()); for (let k = 1; k < way.length; k++) expect(u.up[way[k]]).toBe(way[k - 1]);
	}
});
test('슬라이더의 자리와 횟수가 서로 맞고, 독자가 둔 뒤에는 다시 독자의 차례다', () => {
	STOPS.forEach((n, i) => expect(stopOf(n)).toBe(i)); expect(stopOf(85)).toBeCloseTo(14.5, 9);
	const t = turn(START, 2, 1000, 5, Math.SQRT2); expect(t.mine).toBe(true); expect(t.p.n).toBe(START.n + 2);
	let p = EMPTY, mine = true, k = 0; while (ended(p) === null) { const q = turn(p, moves(p)[k++ % moves(p).length], 30, k, Math.SQRT2); p = q.p; mine = q.mine; }
	expect(p.n).toBeLessThanOrEqual(20); expect(typeof mine).toBe('boolean');
});
