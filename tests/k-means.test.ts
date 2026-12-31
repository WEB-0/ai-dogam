import { expect, test } from 'vitest';
import { attach, relocate, spread, type Pt } from '../src/sims/k-means/algo';
import { PENGUINS } from '../src/data/penguins';
import { rng } from '../src/kit/rng';
import { mean, std } from '../src/kit/math';

const fx = PENGUINS.map((p) => p[3]), by = PENGUINS.map((p) => p[1]);
const mx = mean(fx), sx = std(fx), my = mean(by), sy = std(by);
const pts: Pt[] = PENGUINS.map((p) => [(p[3] - mx) / sx, (p[1] - my) / sy]);
function run(start: Pt[]) {
	let c = start, g = attach(pts, c), n = 0;
	const J = [spread(pts, g, c)];
	for (; n < 200; n++) {
		c = relocate(pts, g, c); J.push(spread(pts, g, c));
		const h = attach(pts, c); J.push(spread(pts, h, c));
		if (h.every((v, i) => v === g[i])) break;
		g = h;
	}
	return { c, g, J, n };
}
test('오차 J는 단계마다 줄거나 그대로다', () => {
	const r = rng(3);
	for (let t = 0; t < 40; t++) {
		const { J } = run([0, 1, 2].map(() => r.pick(pts)));
		for (let i = 1; i < J.length; i++) expect(J[i]).toBeLessThanOrEqual(J[i - 1] + 1e-9);
	}
});
/* 쪽의 글에 적은 숫자. 화면과 같은 씨앗으로 중심을 뿌린다 */
const scatter = (k: number, seed: number): Pt[] => { const r = rng(seed); return Array.from({ length: k }, () => { const p = r.pick(pts); return [p[0] + r.normal(0, 0.15), p[1] + r.normal(0, 0.15)] as Pt; }); };
test('글에 적은 숫자', () => {
	const first = run(scatter(3, 4)), corner = run([[1.9, 1.6], [2.1, 1.2], [1.6, 1.9]]);
	expect(first.J.at(-1)!.toFixed(1)).toBe('157.8'); expect(corner.J.at(-1)!.toFixed(1)).toBe('157.8'); expect(corner.n + 2).toBe(5);
	const t = [0, 1, 2].map(() => [0, 0, 0]); first.g.forEach((g, i) => t[g][PENGUINS[i][0]]++);
	expect(t.reduce((s, r) => s + Math.max(...r), 0)).toBe(327);
	expect([5, 6].map((s) => run(scatter(5, s)).J.at(-1)!.toFixed(1))).toEqual(['91.5', '113.6']);
});
test('시작 위치에 따라 다른 결과로 끝날 수 있다', () => {
	const r = rng(5), ends = new Map<string, number>();
	for (let t = 0; t < 300; t++) { const k = run([0, 1, 2].map(() => r.pick(pts))); const key = k.J.at(-1)!.toFixed(1); ends.set(key, (ends.get(key) ?? 0) + 1); }
	console.log('K=3 끝난 J 분포', [...ends].sort((a, b) => b[1] - a[1]).slice(0, 8));
	const corner = run([[1.9, 1.6], [2.1, 1.2], [1.6, 1.9]] as Pt[]);
	console.log('한쪽 구석에서 시작', corner.J.at(-1), corner.n);
	for (const K of [2, 3, 4, 5, 6]) { let best = 1e9; for (let t = 0; t < 60; t++) best = Math.min(best, run(Array.from({ length: K }, () => r.pick(pts))).J.at(-1)!); console.log('K', K, best.toFixed(1)); }
	const good = [...ends].sort((a, b) => Number(a[0]) - Number(b[0]))[0]; console.log('가장 좋은', good);
});
