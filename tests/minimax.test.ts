import { expect, test } from 'vitest';
import { beats, blanks, ended, grow, judge, known, parse, put, reply, skim, survey, think, upto, walk, type Board } from '../src/sims/minimax/algo';

/* 바깥 기준: 파이썬으로 따로 짠 재귀(글자열 판, 가지치기 창은 −1…+1)에서 얻은 살펴본 판의 수.
   빈 판을 끝까지 펼친 549,946판과 끝난 대국 255,168가지는 널리 알려진 값과도 같다. */
const SEEN = [
	['.........', 0, 549946, 16811, 2312, 197668],
	['OXO/O../X..', 1, 57, 27, 8, 46],
	['XOO/O.X/X..', 1, 16, 16, 6, 16]
] as const;
/* 빈칸 1…9개: [나올 수 있는 판의 수, 모두 볼 때의 평균, 가지치기 할 때의 평균] */
const AVERAGE = [[222, 2, 2], [696, 4.275862, 3.678161], [1372, 10.64723, 6.387026], [1140, 39.831579, 18.797368], [756, 181.666667, 47.126984], [252, 1091, 222.392857], [72, 7638, 659.833333], [9, 61105, 3062.777778], [1, 549946, 16811]];

/** 어느 쪽이 먼저 시작해도 나올 수 있는 모든 판 */
const ALL: Board[] = [];
{
	const met = new Set<number>();
	const go = (b: Board) => { const key = b.x | (b.o << 9) | (b.mine ? 1 << 18 : 0); if (met.has(key)) return; met.add(key); ALL.push(b); if (ended(b.x, b.o) === null) for (const i of blanks(b)) go(put(b, i)); };
	go(parse('.........')); go(parse('.........', false));
}
const OPEN = ALL.filter((b) => ended(b.x, b.o) === null);

test('살펴본 판의 수가 따로 짠 파이썬과 같다', () => {
	for (const [s, value, full, plain, good, bad] of SEEN) {
		const b = parse(s);
		expect(walk(b, false)).toEqual({ value, seen: full });
		expect(judge(b)).toMatchObject({ value, size: full });
		expect([walk(b, true), walk(b, true, 'good'), walk(b, true, 'bad')].map((r) => [r.value, r.seen])).toEqual([[value, plain], [value, good], [value, bad]]);
		for (const o of ['plain', 'good', 'bad'] as const) expect(skim(b, true, o).seen).toBe(walk(b, true, o).seen);
		expect(skim(b, false).seen).toBe(full);
	}
	survey().forEach((r, i) => { expect(r.boards).toBe(AVERAGE[i][0]); expect(r.full).toBeCloseTo(AVERAGE[i][1], 5); expect(r.pruned).toBeCloseTo(AVERAGE[i][2], 5); });
});
test('끝까지 둔 대국은 255,168가지', () => {
	const memo = new Map<string, number>();
	const games = (b: Board): number => { if (ended(b.x, b.o) !== null) return 1; const k = `${b.x},${b.o}`; let v = memo.get(k); if (v === undefined) memo.set(k, (v = blanks(b).reduce((s, i) => s + games(put(b, i)), 0))); return v; };
	expect(games(parse('.........'))).toBe(255168);
});
test('가지치기를 켜도 모든 판에서 값과 고르는 칸이 같고, 살펴보는 판은 늘지 않는다', () => {
	for (const b of OPEN) if (b.mine && blanks(b).length <= 7) for (const o of ['plain', 'good', 'bad'] as const) {
		const full = skim(b, false, o), cut = skim(b, true, o);
		expect([cut.value, cut.pick]).toEqual([full.value, full.pick]);
		expect(cut.value).toBe(judge(b).value);
		expect(cut.seen).toBeLessThanOrEqual(full.seen);
		expect(cut.kids.every((f) => f.known.lo <= f.truth && f.truth <= f.known.hi)).toBe(true);
	}
}, 60000);
test('가지 그림: 한 걸음씩 올린 값이 참값과 맞고, 어느 순간에도 적힌 범위가 참값을 벗어나지 않는다', () => {
	for (const b of OPEN.filter((q) => q.mine && blanks(q).length <= 4)) for (const o of ['plain', 'good', 'bad'] as const) {
		const tree = grow(b, o), full = think(tree, false), cut = think(tree, true);
		expect(tree.length).toBe(judge(b).size);
		expect(full.seen.size).toBe(tree.length);
		expect(cut.seen.size).toBe(walk(b, true, o).seen);
		expect(cut.seen.size + cut.cut.size).toBe(tree.length);
		expect([cut.value, cut.pick]).toEqual([full.value, full.pick]);
		expect(known(tree, full.seen).every((k, i) => k.lo === tree[i].truth && k.hi === tree[i].truth)).toBe(true);
		const end = known(tree, cut.seen);
		expect([end[0].lo, end[0].hi]).toEqual([cut.value, cut.value]);
		for (const m of beats(tree, cut)) {
			const v = upto(tree, cut, m + 1);
			expect(known(tree, v.seen).every((k, i) => k.lo <= tree[i].truth && tree[i].truth <= k.hi)).toBe(true);
		}
		const last = upto(tree, cut, cut.steps.length);
		expect([last.seen, last.cut]).toEqual([cut.seen, cut.cut]);
	}
}, 60000);
test('시작 판: 글에 적은 숫자', () => {
	const tree = grow(parse('OXO/O../X..')), t = think(tree, true);
	expect(tree[0].kids.map((i) => [tree[i].at, tree[i].truth])).toEqual([[4, 0], [5, 0], [7, 1], [8, 0]]);
	expect([t.seen.size, t.cut.size, [...t.cut].filter((i) => tree[i].truth === 1).length]).toEqual([27, 30, 6]);
	expect(blanks(parse('.........')).map((i) => judge(put(parse('.........'), i)).value)).toEqual(new Array(9).fill(0));
});
test('기계는 지지 않고, 독자가 ‘짐’에 두면 반드시 이긴다. 적힌 결과를 따르면 독자도 지지 않는다', () => {
	const met = new Set<number>(); let lost = 0;
	const play = (b: Board, doomed: boolean) => {
		const key = b.x | (b.o << 9) | (doomed ? 1 << 18 : 0); if (met.has(key)) return; met.add(key);
		const best = judge(b).value;
		for (const i of blanks(b)) {
			let n = put(b, i); const v = judge(n).value, end = ended(n.x, n.o);
			expect(v).toBeLessThanOrEqual(best);
			if (end !== null) { expect(end).not.toBe(1); if (doomed) throw new Error('기계가 이길 판을 놓쳤다'); continue; }
			n = put(n, reply(n));
			expect(judge(n).value).toBe(v); // 기계의 응수는 값을 바꾸지 않는다
			const over = ended(n.x, n.o);
			if (over !== null) { if (over === -1) lost++; expect(over).toBe(v); } else play(n, v === -1);
		}
	};
	play(parse('.........'), false);
	expect(lost).toBeGreaterThan(0);
});
