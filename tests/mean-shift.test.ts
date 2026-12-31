import { expect, test } from 'vitest';
import { average, crowd, settle, walk, type Pt } from '../src/sims/mean-shift/algo';
import { lawn, paths } from '../src/worlds/clusters/park';
import { rng } from '../src/kit/rng';

const home = lawn(367), P = home.pts;
const near = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

test('원 안의 사람을 똑같이 치면 scikit-learn MeanShift 와 봉우리가 같다', () => {
	/* sklearn 1.10.0  MeanShift(bandwidth=r).fit(P).cluster_centers_ */
	const SK: [number, Pt[]][] = [
		[20, [[38.709, 66.749], [73.697, 31.018], [127.375, 72.117], [152.989, 47.533]]],
		[25, [[39.143, 67.366], [73.697, 31.018], [126.392, 72.344], [148.548, 51.717]]],
		[40, [[48.806, 57.68], [139.836, 62.332]]]
	];
	for (const [r, want] of SK) {
		const s = settle(P, r, () => 1, r, 1e-3); // 멈춘 자리 사이가 r 보다 가까우면 하나로 치는 것도 sklearn 의 규칙이다
		expect(s.peaks.length).toBe(want.length);
		s.peaks.forEach((p, k) => expect(near(p.at, want[k])).toBeLessThan(2e-3));
	}
});
test('가까울수록 크게 치면 SciPy 로 찾은 붐비는 정도의 봉우리에 닿는다', () => {
	/* 0.5 m 격자에서 둘레보다 높은 곳을 모두 찾아 scipy.optimize.minimize 로 다듬은 값 */
	const SP: [number, Pt[]][] = [
		[25, [[73.69, 31.01], [152.28, 47.08], [39.47, 67.34], [127.27, 72.26]]],
		[50, [[45.07, 61.6], [137.68, 63.14]]],
		[80, [[58.01, 53.57]]]
	];
	for (const [r, want] of SP) {
		const s = settle(P, r);
		expect(s.peaks.length).toBe(want.length);
		for (const w of want) expect(Math.min(...s.peaks.map((p) => near(p.at, w)))).toBeLessThan(0.02);
	}
});
test('한 걸음 옮길 때마다 붐비는 정도는 줄지 않고, 멈춘 곳은 둘레보다 높다', () => {
	for (let seed = 1; seed <= 4; seed++) for (const c of [lawn(seed), paths(seed)]) for (const r of [12, 25, 50]) {
		const s = settle(c.pts, r);
		let down = 0;
		for (const p of s.paths) for (let i = 1, a = crowd(c.pts, p[0][0], p[0][1], r); i < p.length; i++) { const b = crowd(c.pts, p[i][0], p[i][1], r); if (b < a - 1e-9) down++; a = b; }
		expect(down).toBe(0);
		for (const { at } of s.peaks) for (let a = 0; a < 8; a++) expect(crowd(c.pts, at[0] + 0.3 * Math.cos(a * 0.785), at[1] + 0.3 * Math.sin(a * 0.785), r)).toBeLessThanOrEqual(crowd(c.pts, at[0], at[1], r) * 1.0005);
		s.paths.forEach((p, i) => expect(near(p[p.length - 1], s.peaks[s.to[i]].at)).toBeLessThan(0.05 * r + 1e-9)); // 한 무리로 묶인 사람은 정말 같은 곳에 닿았다
	}
}, 60000);
test('평균 자리는 정의대로 구한다', () => {
	const g = rng(3);
	for (let k = 0; k < 50; k++) {
		const at: Pt = [g.range(10, 180), g.range(5, 95)], r = g.range(15, 60), a = average(P, at, r);
		const w = P.map((p) => Math.max(0, 1 - near(p, at) ** 2 / r ** 2)), W = w.reduce((x, y) => x + y, 0);
		expect(a.n).toBe(P.filter((p) => near(p, at) <= r).length);
		if (W > 0) { expect(a.at[0]).toBeCloseTo(P.reduce((s, p, i) => s + p[0] * w[i], 0) / W, 9); expect(a.at[1]).toBeCloseTo(P.reduce((s, p, i) => s + p[1] * w[i], 0) / W, 9); }
	}
	expect(average([[0, 0]], [50, 50], 10)).toEqual({ at: [50, 50], n: 0 });
});
test('글에 적은 숫자', () => {
	const count = (r: number) => settle(P, r).peaks.length;
	expect([12, 25, 32, 50, 80].map(count)).toEqual([9, 4, 3, 2, 1]);
	const four = settle(P, 25), who = [0, 1, 2, 3].map((f) => new Set(home.from.flatMap((v, i) => (v === f ? [four.to[i]] : []))));
	expect(who.every((s) => s.size === 1)).toBe(true); expect(new Set(who.map((s) => [...s][0])).size).toBe(4); // 처음 화면의 네 무리는 만든 네 모임 그대로다
	expect(settle(P, 12).peaks.filter((p) => p.who === 1).length).toBe(4);
	const far = settle(P, 80).peaks[0].at;
	expect(P.filter((p) => near(p, far) < 5).length).toBe(0); // 80 m 이면 아무도 없는 자리에 멈춘다
	expect(settle(paths(59).pts, 25).peaks.length).toBeGreaterThan(8);
	const mine = walk(P, [83, 68], 25), e = mine[mine.length - 1];
	expect(mine.findIndex((q) => near(q, e) < 0.5)).toBe(8);
});
test('씨앗을 바꾸어도 범위를 넓히면 무리가 줄어든다', () => {
	let fewer = 0, two = 0, up = 0, all = 0; const S = 30;
	for (let seed = 1; seed <= S; seed++) {
		const c = lawn(seed), n = [12, 18, 25, 35, 50, 65, 80].map((r) => settle(c.pts, r).peaks.length);
		for (let i = 1; i < n.length; i++) { all++; if (n[i] > n[i - 1]) up++; }
		if (n[4] < n[2]) fewer++; if (n[4] === 2) two++;
	}
	console.log(`25 m → 50 m 에서 줄어든 씨앗 ${fewer}/${S}, 그때 두 무리인 씨앗 ${two}/${S}, 넓혔는데 늘어난 경우 ${up}/${all}`);
	expect(fewer).toBe(S); expect(two).toBeGreaterThan(0.9 * S); expect(up / all).toBeLessThan(0.01); // 봉우리가 새로 생기는 일이 드물게 있다
}, 60000);
