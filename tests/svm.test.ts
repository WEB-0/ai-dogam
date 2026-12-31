import { expect, test } from 'vitest';
import { dots, holds, sample, scorer, solve, width, type Dots, type Street } from '../src/sims/svm/algo';
import { aim, pair } from '../src/sims/lda/algo';
import { PENGUINS } from '../src/data/penguins';
import { rng } from '../src/kit/rng';

type P3 = [number, number, 1 | -1];
const split = (rows: typeof PENGUINS, plus: number) => rows.map((b): P3 => [b[1], b[2], b[0] === plus ? 1 : -1]);
const of = (...k: number[]) => PENGUINS.filter((b) => k.includes(b[0]));
const few = split(sample([of(0), of(2)]), 0), ag = split(of(0, 2), 0), mix = split(of(1, 2), 1), rest = split(PENGUINS, 1);
const miss = (m: Street) => { const f = scorer(m), d = m.dots; let c = 0; for (let i = 0; i < d.n; i++) if (d.s[i] * f(d.x[i], d.y[i]) < 0) c++; return c; };
const held = (m: Street) => [...m.a].filter((_, i) => holds(m, i)).length;
/** 쌍대 간격. 어떤 풀이든 0 이상이고, 0 이면 더 나은 길이 없다는 증명이 된다 */
const gap = (m: Street) => { const f = scorer(m), d = m.dots, q = (m.w[0] ** 2 + m.w[1] ** 2) / 2; let slack = 0, up = 0; for (let i = 0; i < d.n; i++) { slack += Math.max(0, 1 - d.s[i] * f(d.x[i], d.y[i])); up += m.a[i]; } return (q + m.C * slack - (up - q)) / (up - q); };

/* scikit-learn 1.10 SVC(tol=1e-6). [자료, C, γ, 앞의 세 점에서의 점수, 서포트 벡터 수, 잘못 나뉜 수] */
test('scikit-learn SVC 와 같은 답', () => {
	const ref: [P3[], number, number, number[], number, number][] = [
		[ag, 0.01, 0, [1.87609, 1.25032, 1.30732], 30, 1], [ag, 1, 0, [3.51317, 2.18708, 2.40345], 5, 1], [mix, 0.01, 0, [-2.28987, -0.66348, -1.99922], 81, 6], [mix, 1, 0, [-5.88595, -1.44653, -5.00612], 19, 7],
		[rest, 0.1, 0, [-1.8803, -2.43472, -1.95507], 99, 40], [rest, 1, 0.05, [-1.36786, -1.13551, -1.29052], 66, 10], [rest, 10, 0.1, [-3.28726, -2.66816, -2.52877], 38, 7], [rest, 10, 2, [-1.0016, -1.00419, -1.01655], 187, 1], [mix, 10, 0.1, [-3.19795, -2.37434, -3.72653], 24, 2]
	];
	for (const [rows, C, g, v, sv, err] of ref) {
		const m = solve(dots(rows), C, g), f = scorer(m);
		v.forEach((t, i) => expect(f(rows[i][0], rows[i][1])).toBeCloseTo(t, 2)); expect(held(m)).toBe(sv); expect(miss(m)).toBe(err);
	}
});
test('더 나은 곧은 길이 없다는 것을 쌍대 간격으로 확인한다', () => {
	for (const rows of [few, ag, mix, rest]) for (const C of [0.01, 0.1, 1, 10]) { const g = gap(solve(dots(rows), C)); expect(g).toBeGreaterThan(-1e-6); expect(g).toBeLessThan(2e-4); }
});
/** 두 점의 수직이등분이거나, 한쪽 두 점을 잇는 선과 나란한 길을 모두 재어 본 가장 넓은 길 */
function widest(d: Dots) {
	let best = 0;
	const look = (u: number, v: number) => { const l = Math.hypot(u, v); if (l < 1e-9) return; let a = Infinity, b = -Infinity, c = Infinity, e = -Infinity; for (let i = 0; i < d.n; i++) { const z = (u * d.x[i] + v * d.y[i]) / l; if (d.s[i] > 0) { a = Math.min(a, z); b = Math.max(b, z); } else { c = Math.min(c, z); e = Math.max(e, z); } } best = Math.max(best, a - e, c - b); };
	for (let i = 0; i < d.n; i++) for (let j = 0; j < d.n; j++) { const u = d.x[j] - d.x[i], v = d.y[j] - d.y[i]; if (d.s[i] !== d.s[j]) look(u, v); else look(-v, u); }
	return best;
}
test('깔끔하게 나뉘면 완전 탐색으로 찾은 가장 넓은 길과 폭이 같다', () => {
	expect(width(solve(dots(few), 10))).toBeCloseTo(widest(dots(few)), 4);
	let n = 0;
	for (let seed = 1; seed <= 120; seed++) { const d = dots(split(sample([of(0), of(2)], 20, seed), 0)), w = widest(d); if (w < 1.2) continue; n++; expect(width(solve(d, 100))).toBeCloseTo(w, 3); }
	expect(n).toBeGreaterThan(80);
});
test('길에 닿지 않는 점은 어디로 옮겨도, 모두 빼도 길이 그대로다', () => {
	const m = solve(dots(few), 10), f = scorer(m), sv = few.filter((_, i) => holds(m, i)), r = rng(5);
	expect(sv.length).toBe(3);
	const same = (q: Street) => { expect(q.w[0]).toBeCloseTo(m.w[0], 4); expect(q.w[1]).toBeCloseTo(m.w[1], 4); expect(width(q)).toBeCloseTo(width(m), 3); };
	let moved = 0;
	for (let k = 0; k < 400; k++) { const i = r.int(40); if (holds(m, i)) continue; const x = r.range(31, 61), y = r.range(11.6, 23.4), s = few[i][2]; if (s * f(x, y) < 1.02) continue; moved++; same(solve(dots(few.map((p, j) => (j === i ? [x, y, s] : p))), 10)); }
	expect(moved).toBeGreaterThan(80); same(solve(dots(sv), 10));
	/* 길가의 점을 길 안으로 옮기면 언제나 좁아진다 */
	for (const p of sv) for (const t of [0.3, 0.8, 1.2]) { const n = Math.hypot(...m.w), q: P3 = [p[0] - (p[2] * m.w[0] * t) / n, p[1] - (p[2] * m.w[1] * t) / n, p[2]]; expect(width(solve(dots(few.map((o) => (o === p ? q : o))), 10))).toBeLessThan(width(m) - 0.01); }
	/* 휜 길도 마찬가지 */
	const c = solve(dots(rest), 10, 0.1), cs = solve(dots(rest.filter((_, i) => holds(c, i))), 10, 0.1), fa = scorer(c), fb = scorer(cs);
	for (let k = 0; k < 200; k++) { const x = r.range(31, 61), y = r.range(11.6, 23.4); expect(fa(x, y)).toBeCloseTo(fb(x, y), 3); }
});
test('글에 적은 숫자', () => {
	expect(width(solve(dots(few), 10))).toBeCloseTo(3.39, 2);
	const put = (i: number, x: number, y: number) => few.map((p, j): P3 => (j === i ? [x, y, p[2]] : p)), turn = (rows: P3[]) => aim(pair(rows.map((p) => [p[0], p[1], p[2] > 0 ? 1 : 0] as const))).deg;
	expect(few[9]).toEqual([46, 21.5, 1]); expect(few[37][2]).toBe(-1); // 옮길 아델리와 젠투
	expect(width(solve(dots(put(9, 37, 23)), 10))).toBeCloseTo(3.39, 2); expect(Math.abs(turn(put(9, 37, 23)) - turn(few))).toBeGreaterThan(4);
	const odd = put(37, 40, 16.3); expect(width(solve(dots(odd), 10))).toBeCloseTo(0.73, 2);
	for (const e of [-0.25, -0.5, -1]) { const m = solve(dots(odd), 10 ** e); expect(width(m)).toBeGreaterThan(3); expect(miss(m)).toBe(1); }
	expect(miss(solve(dots(mix), 1))).toBe(7); const ws = [10, 1, 0.1, 0.01].map((C) => width(solve(dots(mix), C))); ws.slice(1).forEach((w, i) => expect(w).toBeGreaterThan(ws[i]));
	expect(miss(solve(dots(rest), 10, 0.1))).toBe(7); expect(miss(solve(dots(rest), 10))).toBe(40);
	expect(Math.exp(-0.1 * 4)).toBeCloseTo(0.67, 2); expect(Math.exp(-0.1 * 25)).toBeCloseTo(0.08, 2);
	/* 턱끈과 젠투는 어떤 직선으로도 깔끔하게 나뉘지 않는다 */
	expect(widest(dots(mix))).toBe(0);
});
