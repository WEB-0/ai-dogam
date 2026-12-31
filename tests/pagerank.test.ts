/* 페이지랭크. 바깥 기준은 둘이다. networkx 3.7 의 pagerank(alpha = 1 − 뛸 확률)가 낸 값과,
   p = q/N + (1 − q)·Σ p_j/L_j 를 연립방정식으로 놓고 가우스 소거로 바로 푼 값. */
import { describe, expect, test } from 'vitest';
import { FEW, hop, NAMES, pagerank, pour, TRAP } from '../src/sims/pagerank/algo';
import { neighbors, type Line } from '../src/worlds/karate/graph';
import { KARATE, KARATE_CHECK, KARATE_EDGES } from '../src/data/karate';
import { rng } from '../src/kit/rng';

const few = (lines: readonly Line[]) => neighbors(8, lines, true), club = neighbors(KARATE.length, KARATE_EDGES);
const gap = (a: readonly number[], b: readonly number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
/** 연립방정식을 바로 푼 값. 나가는 화살표가 없는 사람은 모두를 가리킨 것으로 친다 */
function solve(out: number[][], q: number): number[] {
	const n = out.length, A = Array.from({ length: n }, (_, i) => Array.from({ length: n + 1 }, (_, j) => (j === n ? q / n : i === j ? 1 : 0)));
	out.forEach((to, j) => (to.length ? to : out.map((_, i) => i)).forEach((i, _, all) => (A[i][j] -= (1 - q) / all.length)));
	for (let c = 0; c < n; c++) {
		let p = c; for (let r = c; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
		[A[c], A[p]] = [A[p], A[c]];
		for (let r = 0; r < n; r++) if (r !== c) { const k = A[r][c] / A[c][c]; for (let j = c; j <= n; j++) A[r][j] -= k * A[c][j]; }
	}
	return A.map((r, i) => r[n] / r[i]);
}

describe('점수', () => {
	test('networkx 가 낸 값과 같다 (나가는 화살표가 없는 사람이 있을 때도)', () => {
		const NX: [readonly Line[], number, number[]][] = [
			[FEW, 0.15, [0.122349, 0.267627, 0.292797, 0.132492, 0.040276, 0.075059, 0.05065, 0.01875]],
			[[...FEW, [5, 7], [6, 7], [4, 7]], 0.15, [0.117754, 0.260786, 0.284748, 0.129584, 0.029989, 0.073823, 0.039667, 0.063651]],
			[[...FEW, [2, 7]], 0.15, [0.211102, 0.143233, 0.2929, 0.079624, 0.036218, 0.05259, 0.041101, 0.143233]],
			[TRAP, 0.15, [0.059391, 0.173883, 0.182509, 0.09265, 0.01875, 0.058126, 0.214022, 0.200669]],
			[FEW.filter(([a]) => a !== 0), 0.15, [0.217218, 0.190626, 0.175055, 0.122845, 0.076593, 0.094039, 0.081796, 0.041829]],
			[FEW.filter(([a]) => a !== 0 && a !== 6), 0.4, [0.191647, 0.16788, 0.159392, 0.122609, 0.072245, 0.109028, 0.104953, 0.072245]]
		];
		for (const [lines, q, want] of NX) expect(gap(pagerank(few(lines), q), want)).toBeLessThan(2e-6);
		expect(gap(pagerank(club, 0.15), KARATE_CHECK.pagerank)).toBeLessThan(2e-6);
	});
	test('무작위 연결망 60개에서 연립방정식을 푼 값과 같고, 모두 더하면 1이다', () => {
		const r = rng(7);
		for (let t = 0; t < 60; t++) {
			const n = 3 + r.int(10), out = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => j).filter((j) => j !== i && r.next() < 0.25)), q = 0.05 + 0.95 * r.next(), p = pagerank(out, q);
			expect(gap(p, solve(out, q))).toBeLessThan(1e-9); expect(p.reduce((a, v) => a + v, 0)).toBeCloseTo(1, 9); expect(gap(pour(out, q, p), p)).toBeLessThan(1e-9);
		}
	});
	test('뛰지 않아도 멈춘다: 둘이 서로만 가리키면 반씩 갖고, 방향 없는 줄에서는 친구 수에 비례한다', () => {
		expect(gap(pagerank(few(TRAP), 0), [0, 0, 0, 0, 0, 0, 0.5, 0.5])).toBeLessThan(1e-6);
		expect(gap(pagerank(club, 0), club.map((v) => v.length / (2 * KARATE_EDGES.length)))).toBeLessThan(1e-9);
	});
	test('화살표를 따라 걷는 사람이 머문 비율이 점수에 다가간다', () => {
		for (const [out, q] of [[few(FEW), 0.15], [few(FEW.filter(([a]) => a !== 0)), 0.15], [club, 0.3]] as const) {
			const r = rng(11), seen = out.map(() => 0); let at = 0; for (let k = 0; k < 200000; k++) { at = hop(out, q, at, r).to; seen[at]++; }
			expect(gap(seen.map((v) => v / 200000), pagerank(out, q))).toBeLessThan(0.005);
		}
	});
});

describe('글에 쓴 숫자', () => {
	const pc = (v: number) => (100 * v).toFixed(1), got = (i: number) => FEW.filter(([, b]) => b === i).length;
	test('화살표를 가장 많이 받은 가온은 넷째, 하나만 받은 나래는 둘째다', () => {
		const p = pagerank(few(FEW), 0.15), order = p.map((_, i) => i).sort((a, b) => p[b] - p[a]).map((i) => NAMES[i]);
		expect(order).toEqual(['다솜', '나래', '라온', '가온', '바다', '새봄', '마루', '아람']);
		expect(NAMES.map((_, i) => got(i))).toEqual([4, 1, 3, 1, 1, 1, 1, 0]);
	});
	test('아람은 낮은 셋에게서 받으면 6.4%, 다솜 하나에게서 받으면 14.3%', () => {
		expect([pagerank(few(FEW), 0.15), pagerank(few([...FEW, [5, 7], [6, 7], [4, 7]]), 0.15), pagerank(few([...FEW, [2, 7]]), 0.15)].map((p) => pc(p[7]))).toEqual(['1.9', '6.4', '14.3']);
	});
	test('가라테 동아리에서는 친구 수의 차례와 점수의 차례가 어긋나지 않는다 (방향 없는 줄이면 늘 그런 것은 아니다)', () => {
		const flips = (p: number[]) => { let k = 0; for (let i = 0; i < 34; i++) for (let j = 0; j < 34; j++) if (club[i].length > club[j].length && p[i] < p[j] - 1e-9) k++; return k; };
		expect(flips(pagerank(club, 0.15))).toBe(0); expect(flips(pagerank(club, 0))).toBe(0); expect(flips(pagerank(club, 0.5))).toBeGreaterThan(0);
	});
	test('뛰지 않으면 새봄과 아람에게 한번 들어간 사람은 나오지 못한다', () => {
		const out = few(TRAP), r = rng(3); let at = 0, inside = false; for (let k = 0; k < 5000; k++) { at = hop(out, 0, at, r).to; if (inside) expect(at).toBeGreaterThan(5); if (at > 5) inside = true; } expect(inside).toBe(true);
	});
});
