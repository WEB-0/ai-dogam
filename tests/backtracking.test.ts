import { expect, test } from 'vitest';
import { advance, BLANK, clash, countEach, countEnd, finish, pairs, spots, trace, type Search } from '../src/sims/backtracking/algo';

/* 바깥 기준. 놓을 때마다 확인할 때 첫 답까지 놓아 본 횟수는 OEIS A140450 (1, 6, 18, 26, 15, 171, 42, 876, …) 과 같아야 한다.
   9칸부터와 ‘다 놓고 나서’의 값은 파이썬으로 따로 센 것이다 (재귀와 집합, itertools.product 로 모든 판을 늘어놓기). */
const EACH: Record<number, number> = { 1: 1, 2: 6, 3: 18, 4: 26, 5: 15, 6: 171, 7: 42, 8: 876, 9: 333, 10: 975, 11: 517, 12: 3066, 13: 1365, 14: 26495, 15: 20280, 16: 160712, 17: 91222, 18: 743229, 19: 48184, 20: 3992510 };
const END: Record<number, number> = { 1: 1, 2: 6, 3: 39, 4: 154, 5: 450, 6: 15315, 7: 52913, 8: 1485548 };
const FIRST: Record<number, number[]> = { 4: [1, 3, 0, 2], 5: [0, 2, 4, 1, 3], 6: [1, 3, 5, 0, 2, 4], 7: [0, 2, 4, 6, 1, 3, 5], 8: [0, 4, 7, 5, 2, 6, 1, 3] };

test('첫 답까지 놓아 본 횟수가 바깥 기준과 같다', () => {
	for (const n in EACH) expect([n, finish(+n, 'each').tries]).toEqual([n, EACH[n]]);
	for (const n in END) expect([n, finish(+n, 'end').tries]).toEqual([n, END[n]]);
	// 그래프에 쓰는 빠른 셈
	for (const n in EACH) expect([n, countEach(+n)]).toEqual([n, EACH[n]]);
	for (const n of [4, 5, 6, 7, 8]) expect([n, countEnd(n)]).toEqual([n, END[n]]);
});
test('두 방법은 같은 답을 찾고, 2칸과 3칸 판에는 답이 없다고 한다', () => {
	for (const n in FIRST) for (const w of ['each', 'end'] as const) { const r = finish(+n, w); expect(r.end).toBe('found'); expect(r.q).toEqual(FIRST[n]); expect(pairs(spots(r.q))).toEqual([]); }
	for (const n of [2, 3]) for (const w of ['each', 'end'] as const) expect(finish(n, w).end).toBe('none');
});
test('한 번씩 놓아도, 여러 번씩 묶어 놓아도 같은 과정이다', () => {
	for (const n of [3, 4, 5, 6]) for (const w of ['each', 'end'] as const) for (const k of [7, 100]) {
		let a: Search = BLANK, b: Search = BLANK;
		while (!b.end) { b = advance(n, b, w, k); for (let i = 0; i < k && !a.end; i++) a = advance(n, a, w); expect([a.q, a.tries, a.end]).toEqual([b.q, b.tries, b.end]); }
	}
});
test('놓을 때마다 확인하면 부딪힌 말 아래로는 내려가지 않는다', () => {
	for (const n of [4, 5, 6, 7, 8]) {
		const t = trace(n);
		expect(t.length).toBe(EACH[n]);
		for (let i = 0; i < t.length; i++) {
			const { q, bad } = t[i];
			expect(pairs(spots(q.slice(0, -1)))).toEqual([]); // 위의 말끼리는 늘 괜찮다
			expect(bad).toBe(pairs(spots(q)).length > 0);
			if (bad && t[i + 1]) expect(t[i + 1].q.length).toBeLessThanOrEqual(q.length);
		}
	}
});
test('공격 판정: 여왕이 한 번에 갈 수 있는 칸을 한 칸씩 걸어가며 확인한 것과 같다', () => {
	const walk = (r: number, c: number, r2: number, c2: number) => { for (const dr of [-1, 0, 1]) for (const dc of [-1, 0, 1]) if (dr || dc) for (let k = 1; k < 8; k++) if (r + dr * k === r2 && c + dc * k === c2) return true; return false; };
	for (let a = 0; a < 64; a++) for (let b = 0; b < 64; b++) if (a !== b) expect(clash([a >> 3, a & 7], [b >> 3, b & 7])).toBe(walk(a >> 3, a & 7, b >> 3, b & 7));
});
