import { expect, test } from 'vitest';
import { BOWL, descend, RAVINE, TWO, type V2, type Valley } from '../src/worlds/valley/valley';
import { rng } from '../src/kit/rng';

/* 화면과 같은 규칙: 기울기가 0.005 보다 작아지면 멈추고, 300걸음에서 그만둔다 */
function walk(v: Valley, from: V2, lr: number) {
	let p = from, n = 0, stopped = false;
	while (n < 300 && !stopped) { p = descend(v, p, lr); n++; const [, gx, gy] = v.at(p[0], p[1]); stopped = Math.hypot(gx, gy) <= 0.005; }
	return { p, n, stopped, L: v.at(p[0], p[1])[0] };
}
test('기울기가 수치 미분과 같다', () => {
	const r = rng(3), d = 1e-5;
	for (let i = 0; i < 100; i++) for (const v of [TWO, BOWL, RAVINE]) {
		const x = r.range(-4, 4), y = r.range(-2.2, 2.2), [, gx, gy] = v.at(x, y);
		expect(gx).toBeCloseTo((v.at(x + d, y)[0] - v.at(x - d, y)[0]) / (2 * d), 6); expect(gy).toBeCloseTo((v.at(x, y + d)[0] - v.at(x, y - d)[0]) / (2 * d), 6);
	}
});
test('글에 적은 걸음 수', () => {
	expect([-1.5, -1, -0.5, -0.25].map((p) => walk(TWO, TWO.start, 10 ** p).n)).toEqual([143, 44, 13, 7]);
	expect(walk(TWO, TWO.start, 1).stopped).toBe(false);
});
test('처음 출발점에서는 얕은 골짜기, 조금 오른쪽에서는 깊은 골짜기로 간다', () => {
	const low = TWO.at(...TWO.low)[0];
	expect(walk(TWO, TWO.start, 10 ** -0.5).L - low).toBeGreaterThan(0.5);
	expect(Math.abs(walk(TWO, [0, 1.75], 10 ** -0.5).L - low)).toBeLessThan(0.03);
});
