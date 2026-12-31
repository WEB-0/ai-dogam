import { expect, test } from 'vitest';
import { cost, HOME_TOWN, MUD, neighbors, parse, solve, WALL, type Town } from '../src/worlds/town/search';
import { rng } from '../src/kit/rng';

const random = (seed: number): Town => { const r = rng(seed); const t = parse(Array.from({ length: 9 }, () => Array.from({ length: 13 }, () => (r.next() < 0.22 ? '#' : r.next() < 0.25 ? '~' : '.')).join(''))); const cell = t.cell.slice(); cell[0] = 0; cell[cell.length - 1] = 0; return { ...t, cell, start: 0, goal: cell.length - 1 }; };
/* 벨만-포드로 구한 정답과 견준다 */
function truth(t: Town) { const n = t.cell.length, C = [1, 5, Infinity], d = Array(n).fill(Infinity); d[t.start] = 0; for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) { if (t.cell[i] === WALL) continue; for (const j of [i - t.cols, i + t.cols, i % t.cols ? i - 1 : -1, (i + 1) % t.cols ? i + 1 : -1]) if (j >= 0 && j < n && d[j] + C[t.cell[i]] < d[i]) d[i] = d[j] + C[t.cell[i]]; } return d[t.goal]; }
test('다익스트라와 A*는 언제나 가장 빠른 길을 찾는다', () => {
	let less = 0, both = 0;
	for (let s = 1; s <= 200; s++) {
		const t = random(s), a = solve(t, 'best', 0), b = solve(t, 'best', 1), best = truth(t);
		if (best === Infinity) { expect(a.path).toBeNull(); expect(b.path).toBeNull(); continue; }
		expect(cost(t, a.path!)).toBe(best); expect(cost(t, b.path!)).toBe(best); both++;
		if (b.opened <= a.opened) less++;
	}
	expect(less / both).toBeGreaterThan(0.95);
});
test('BFS는 칸 수가 가장 적은 길을 찾는다', () => {
	for (let s = 1; s <= 80; s++) { const t = random(s), flat = { ...t, cell: t.cell.map((c) => (c === WALL ? WALL : 0)) }, a = solve(t, 'bfs'), b = solve(flat, 'best', 0); expect(a.path?.length ?? 0).toBe(b.path?.length ?? 0); }
});
test('DFS는 재귀로 짠 깊이 우선과 같은 차례로 칸을 꺼낸다', () => {
	for (let s = 1; s <= 80; s++) {
		const t = random(s), seen = new Set<number>(), order: number[] = [];
		const go = (i: number): boolean => { seen.add(i); order.push(i); return i === t.goal || neighbors(t, i).some((j) => !seen.has(j) && go(j)); };
		go(t.start); const a = solve(t, 'dfs'), mine: number[] = []; a.turn.forEach((k, i) => { if (k) mine[k - 1] = i; });
		expect(mine).toEqual(order);
	}
});
test('모든 칸이 1분이면 다익스트라와 BFS가 같은 차례로 퍼진다', () => {
	for (let s = 1; s <= 80; s++) { const t = random(s), flat = { ...t, cell: t.cell.map((c) => (c === WALL ? WALL : 0)) }; expect([...solve(flat, 'best', 0).turn]).toEqual([...solve(flat, 'bfs').turn]); }
});
/* 세 쪽의 글에 적은 숫자 */
test('처음 지도의 숫자', () => {
	const t = HOME_TOWN, flat = { ...t, cell: t.cell.map((c) => (c === WALL ? WALL : 0)) }, of = (m: Town, k: 'bfs' | 'dfs' | 'best', w = 0) => { const s = solve(m, k, w); return [s.opened, s.path!.length - 1, cost(m, s.path!)]; };
	expect(of(flat, 'bfs')).toEqual([192, 20, 20]); expect(of(flat, 'dfs')).toEqual([75, 74, 74]);
	expect(of(t, 'bfs').slice(1)).toEqual([20, 36]); expect(of(t, 'best', 0)).toEqual([220, 26, 26]);
	expect(of(t, 'best', 1)).toEqual([78, 26, 26]); expect(of(t, 'best', 2)).toEqual([54, 20, 36]);
	const top = t.cell.slice(); for (const c of [7, 8, 9, 10]) for (const r of [0, 1, 2]) top[r * 24 + c] = MUD;
	expect(of({ ...t, cell: top }, 'best', 0).slice(1)).toEqual([28, 28]);
	const cup = t.cell.slice(); for (let r = 2; r <= 10; r++) cup[r * 24 + 17] = WALL; for (const c of [18, 19, 20]) { cup[2 * 24 + c] = WALL; cup[10 * 24 + c] = WALL; }
	expect(of({ ...t, cell: cup }, 'best', 1)[0]).toBe(152);
});
