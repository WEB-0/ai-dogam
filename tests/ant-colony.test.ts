import { expect, test } from 'vitest';
import { ANTS, code, crowd, fade, FLOOR, fresh, ground, length, mark, nearest, odds, PLACES, Q, send, settle, shortest, walk, type Ground, type Pt, type Tour } from '../src/sims/ant-colony/algo';
import { rng } from '../src/kit/rng';

/* 0 에서 떠나는 모든 차례를 하나하나 재 본다. 도는 방향만 다른 것은 한 번만 센다 */
function every(G: Ground) {
	const { n, d } = G, left = Array.from({ length: n - 1 }, (_, i) => i + 1);
	let best = Infinity, count = 0;
	const go = (at: number, L: number, first: number) => {
		if (!left.length) { if (first < at) { count++; best = Math.min(best, L + d[at * n]); } return; }
		for (let k = 0; k < left.length; k++) { const j = left[k]; left.splice(k, 1); go(j, L + d[at * n + j], first || j); left.splice(k, 0, j); }
	};
	go(0, 0, 0);
	return { best, count };
}
const G = ground(PLACES), real = shortest(G), realL = length(G, real);

test('동적 계획법의 답은 18만 1,440가지를 모두 재 본 답과 같다', () => {
	const all = every(G);
	expect(all.count).toBe(181440);
	expect(realL).toBeCloseTo(all.best, 9);
	expect(realL).toBeCloseTo(22.76432517158317, 9); // NumPy 로 따로 잰 값
	const r = rng(11);
	for (const n of [4, 5, 6, 7, 8, 8, 8, 9, 9]) { const g = ground(Array.from({ length: n }, () => [r.range(0, 10), r.range(0, 5)] as Pt)); expect(length(g, shortest(g))).toBeCloseTo(every(g).best, 9); }
});
test('가까운 곳부터 들르기는 남은 곳 가운데 가장 가까운 곳으로만 간다', () => {
	for (let s = 0; s < 10; s++) { const t = nearest(G, s); expect(new Set(t).size).toBe(10); for (let i = 1; i < 10; i++) for (let j = i; j < 10; j++) expect(G.d[t[i - 1] * 10 + t[i]]).toBeLessThanOrEqual(G.d[t[i - 1] * 10 + t[j]]); }
	const t = nearest(G);
	expect(length(G, t).toFixed(1)).toBe('28.4');
	expect([t[8] + 1, t[9] + 1, G.d[t[8] * 10 + t[9]].toFixed(1)]).toEqual([10, 5, '6.6']); // 해 보기의 글
});
test('개미는 식에 적힌 확률대로 다음 곳을 고른다', () => {
	const r = rng(3);
	let scent = fresh(10);
	for (let g = 0; g < 6; g++) scent = mark(G, fade(scent, 0.2), send(G, scent, r)[0]);
	const hit = Array.from({ length: 10 }, () => new Array(10).fill(0)), from = new Array(10).fill(0), t: number[] = [];
	for (let k = 0; k < 200000; k++) { const L = walk(G, scent, r, t); if (!k) expect(L).toBeCloseTo(length(G, t), 9); from[t[0]]++; hit[t[0]][t[1]]++; }
	for (let i = 0; i < 10; i++) { const p = odds(G, scent, i); expect(p.reduce((a, b) => a + b)).toBeCloseTo(1, 9); p.forEach((v, j) => expect(Math.abs(hit[i][j] / from[i] - v)).toBeLessThan(0.015)); }
});
test('냄새는 ρ만큼 줄고, 한 바퀴를 돈 길에만 Q ÷ 길이 만큼 는다', () => {
	const scent = fresh(10).map((_, i) => 0.05 + (((i % 10) * 7 + ((i / 10) | 0) * 7) % 13) / 4), out = mark(G, fade(scent, 0.3), real), on = new Set(real.flatMap((a, k) => { const b = real[(k + 1) % 10]; return [a * 10 + b, b * 10 + a]; }));
	out.forEach((v, i) => expect(v).toBeCloseTo(Math.max(FLOOR, scent[i] * 0.7) + (on.has(i) ? Q / realL : 0), 12));
	expect(on.size).toBe(20);
	expect(code([3, 4, 7, 6, 9, 8, 1, 5, 2, 0])).toBe(code([5, 1, 8, 9, 6, 7, 4, 3, 0, 2]));
});

const near = (e: { L: number }) => e.L < realL + 1e-6;
const gathered = (t: readonly Tour[]) => { const c = crowd(t); return 2 * c.n >= ANTS && code(c.tour) === code(real); };
test('100세대 뒤에 가장 짧은 차례를 찾은 비율이 NumPy 로 따로 짠 결과와 맞다', () => {
	/* ρ, 찾음, 개미 절반 이상이 그 차례로 모임 (1,000번씩) */
	for (const [rho, found, half] of [[0, 0.452, 0.188], [0.1, 0.692, 0.633], [0.3, 0.931, 0.889], [0.9, 0.994, 0.48]]) {
		let f = 0, h = 0;
		for (let q = 1; q <= 600; q++) { const e = settle(G, rho, 100, rng(q * 7 + 3)); if (near(e)) f++; if (gathered(e.tours)) h++; }
		console.log(`ρ ${rho}: 찾음 ${(f / 600).toFixed(3)} (기준 ${found}), 모임 ${(h / 600).toFixed(3)} (기준 ${half})`);
		expect(Math.abs(f / 600 - found)).toBeLessThan(0.07); expect(Math.abs(h / 600 - half)).toBeLessThan(0.07);
	}
}, 60000);

test('예상하기에 적은 횟수는 쪽의 그래프와 같은 씨앗에서 나온다', () => {
	const found = (rho: number) => Array.from({ length: 100 }, (_, q) => settle(G, rho, 100, rng(1000 + q))).filter(near).length;
	expect([found(0), found(0.3)]).toEqual([43, 92]);
}, 30000);

/* 화면과 같은 차례로 한 세대씩 돌린다 */
function trace(rho: number, gens: number, g = G, scent = fresh(10), r = rng(10)) {
	const L: number[] = [];
	for (let k = 0; k < gens; k++) { const t = send(g, scent, r); scent = mark(g, fade(scent, rho), t[0]); L.push(length(g, t[0])); }
	return { L, scent, r, first: L.findIndex((v) => v < length(g, shortest(g)) + 1e-6) + 1 };
}
test('쪽에 적은 숫자가 화면에서 정말 나온다 (씨앗 10)', () => {
	const zero = trace(0, 100);
	for (const v of zero.L.slice(3)) expect(v.toFixed(1)).toBe('26.3'); // 4세대부터 갇힌다
	expect(Math.round((zero.L[99] / realL - 1) * 100)).toBe(15);
	expect(trace(0.3, 100, G, zero.scent, rng(77)).L.some((v) => v < realL + 1e-6)).toBe(true); // 확인하기: 이어서 30%로 올리면 빠져나온다
	const some = trace(0.3, 100), seen = [...new Set(some.L.map((v) => v.toFixed(1)))];
	for (const v of ['26.3', '24.2', '23.6', '22.8']) expect(seen).toContain(v);
	for (const v of some.L.slice(82)) expect(v.toFixed(1)).toBe('22.8'); // 83세대부터
	const g2 = ground(PLACES.map((p, i) => (i === 9 ? [8.6, 4.8] : p))), moved = trace(0.3, 100, g2, some.scent, some.r);
	expect(moved.L[0].toFixed(1)).toBe('29.8'); expect(length(g2, shortest(g2)).toFixed(1)).toBe('24.7');
	for (const v of moved.L.slice(44)) expect(v.toFixed(1)).toBe('24.7');
	const fast = trace(0.9, 100);
	expect(fast.first).toBe(16);
	for (let k = 46; k <= 51; k++) expect(fast.L[k - 1]).toBeGreaterThan(realL + 1); // 한동안 잊는다
	const stuck = trace(0, 100, g2, zero.scent, zero.r); // 0% 에서 옮기면 옛 차례를 떠나지 못한다
	console.log('0%에서 10번을 옮긴 뒤 100세대째', stuck.L[99].toFixed(1), '새 최단', length(g2, shortest(g2)).toFixed(1));
	expect(stuck.L[99]).toBeGreaterThan(length(g2, shortest(g2)) * 1.1);
});
