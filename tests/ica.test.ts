/* ICA. scikit-learn 의 FastICA 와 견주고(만드는 법 tools/train/ica_ref.py), 글에 쓴 사실이 정말 그런지 센다. */
import { describe, expect, test } from 'vitest';
import { apply, CLOSE, falls, far, hear, HOME, ica, later, made, MIDDLE, onto, owners, pointed, rain, share, SPOTS, unit, type Pair, type Point } from '../src/sims/ica/algo.ts';
import { load, WORDS } from '../src/worlds/sound/audio.ts';
import ref from './fixtures/ica.json';

const voice = [unit(load('yes2')), unit(later(load('no3'), 0.1))] as const, water = [rain(), falls()] as const;
function solve(src: Pair<Float32Array>, mics: Pair<Point>, echo = false) {
	const h = hear(src, mics, echo), u = ica(h.x), into = [made(1, 0, h.parts), made(0, 1, h.parts)], out = [made(u.M[0], u.M[1], h.parts), made(u.M[2], u.M[3], h.parts)];
	/* left 는 나눈 소리에 덜 지워진 다른 소리의 몫, hiss 는 잡음의 몫. 둘 가운데 나쁜 쪽 */
	return { h, u, into, out, left: Math.max(...out.map((v) => Math.min(v[0], v[1]))), hiss: Math.max(out[0][2], out[1][2]) };
}
const pct = (v: readonly number[]) => v.map((q) => Math.round(q * 100));
/** 방을 고르게 메운 자리들. 말하는 사람과는 0.4 m 넘게 떨어진다 */
const spots: Point[] = [0.3, 1, 1.7, 2.4, 3.1, 3.7].flatMap((x) => [0.3, 1.2, 2.1, 3, 3.7].map((y) => ({ x, y }))).filter((p) => SPOTS.every((s) => far(s, p) > 0.4));
const pairs = spots.flatMap((a, i) => spots.slice(i + 1).map((b) => [a, b] as const)), gap = ([a, b]: Pair<Point>) => Math.abs(share(a) - share(b));

describe('scikit-learn 의 FastICA 와 같은 값', () => {
	const cases = { home: solve(voice, HOME), close: solve(voice, CLOSE), middle: solve(voice, MIDDLE), spot: solve(voice, [{ x: 0.3, y: 3.1 }, { x: 0.3, y: 3.1 }]), water: solve(water, HOME), echo: solve(voice, HOME, true) };
	/** 순서와 앞뒤(±)는 정해지지 않으므로 맞춰 본 뒤 가장 크게 어긋난 값 */
	const off = (mine: Pair<Float32Array>, theirs: number[][]) => Math.min(...[[0, 1], [1, 0]].map((order) => Math.max(...order.map((m, k) => Math.min(...[1, -1].map((s) => Math.max(...ref.at.map((t, i) => Math.abs(mine[m][t] - s * theirs[k][i])))))))));
	for (const name of ['home', 'close', 'middle', 'spot', 'water', 'echo'] as const) test(name, () => {
		const r = ref.cases[name], { h, u, left } = cases[name], y = apply(h.x, u.M, u.mean);
		r.x.forEach((row, m) => row.forEach((v, i) => expect(Math.abs(h.x[m][ref.at[i]] - v)).toBeLessThan(1e-6)));
		/* 한자리에 두면 scikit-learn 은 첫걸음에 엉뚱한 각도에서 멈춘다. algo.ts 는 거기서 한 번 돌려놓고 더 찾는다 */
		if (name === 'spot') { expect(r.turned.steps).toBe(1); expect(u.path.length).toBeGreaterThan(3); }
		else {
			expect(u.path.length - 1).toBe(r.turned.steps);
			expect(off(y, r.turned.y)).toBeLessThan(1e-4);
			expect(Math.abs(left - r.turned.left)).toBeLessThan(1e-5);
			const sort = (v: readonly number[]) => [...v].sort((a, b) => a - b), want = sort(r.turned.pointed);
			sort(pointed(u.m, u.path[u.path.length - 1])).forEach((k, i) => expect(Math.abs(k - want[i])).toBeLessThan(1e-3));
		}
		/* 펴기까지 scikit-learn 에 맡기고 아무 축에서나 시작해도 같은 데서 멈춘다 */
		expect(off(y, r.whole.y)).toBeLessThan(5e-3);
	});
	test('scikit-learn 이 처음에 고르는 잣대(logcosh)로도 되고 안 되는 것이 같다', () => {
		for (const name of ['home', 'close'] as const) expect(ref.cases[name].whole.logcosh).toBeLessThan(0.005);
		for (const name of ['middle', 'water', 'echo'] as const) expect(ref.cases[name].whole.logcosh).toBeGreaterThan(0.25);
	});
});

describe('글에 쓴 사실', () => {
	test('처음 화면과 해 보기의 숫자', () => {
		const a = solve(voice, HOME), b = solve(voice, CLOSE), c = solve(voice, MIDDLE), d = solve(water, HOME), e = solve(voice, HOME, true);
		expect(a.into.map(pct)).toEqual([[71, 28, 1], [45, 54, 1]]); expect(a.out.map(pct)).toEqual([[98, 0, 2], [0, 97, 3]]);
		expect(b.into.map((v) => pct(v)[0])).toEqual([75, 62]); expect(pct(b.out[1])).toEqual([0, 95, 5]); expect(b.hiss).toBeGreaterThan(a.hiss);
		expect(far(...MIDDLE)).toBeCloseTo(1.4, 9); expect(pct(c.out[0])[0]).toBe(pct(c.out[0])[1]); expect(c.out[1][2]).toBeGreaterThan(0.97);
		expect(d.out[0][1]).toBeGreaterThan(0.3); expect(Math.max(...pointed(d.u.m, 0), ...pointed(d.u.m, d.u.path.at(-1)!))).toBeLessThan(0.2);
		/* 울리는 방: 나눈 소리가 마이크의 소리와 다를 바 없다 */
		e.out.forEach((v, m) => expect(Math.abs(v[0] - e.into[m][0])).toBeLessThan(0.02));
	});
	test('두 마이크의 비율이 10%p 넘게 다르면 어디에 놓아도 다른 목소리가 3% 아래로 남는다', () => {
		const far10 = pairs.filter((p) => gap(p) > 0.1), left = far10.map((p) => solve(voice, p).left);
		expect(far10.length).toBeGreaterThan(200); expect(Math.max(...left)).toBeLessThan(0.03);
	}, 30000);
	test('비율이 같으면 자리가 달라도, 한자리에 있어도 한쪽에는 잡음만 남는다', () => {
		for (const a of spots) {
			expect(solve(voice, [a, a]).hiss).toBeGreaterThan(0.9);
			for (const q of [spots[0], spots[12], spots[20]]) { const b = onto(q, share(a)); if (b.x > 0.1 && b.x < 3.9 && b.y > 0.1 && b.y < 3.9 && far(a, b) > 0.3 && SPOTS.every((s) => far(s, b) > 0.3)) { expect(gap([a, b])).toBeLessThan(1e-9); expect(solve(voice, [a, b]).hiss).toBeGreaterThan(0.8); } }
		}
	}, 30000);
	test('yes만 들릴 때의 점은 한 줄에 놓이고, 울리면 흩어진다', () => {
		const who = owners(voice), wide = (echo: boolean) => { const { x } = hear(voice, HOME, echo), at = [...who.keys()].filter((i) => who[i] === 1); let a = 0, b = 0, d = 0; for (const i of at) { a += x[0][i] ** 2; b += x[0][i] * x[1][i]; d += x[1][i] ** 2; } const root = Math.sqrt((a - d) ** 2 + 4 * b * b); return Math.sqrt((a + d - root) / (a + d + root)); };
		expect(wide(false)).toBeLessThan(0.02); expect(wide(true)).toBeGreaterThan(0.4);
	});
	test('ICA가 멈춘 각도에서 두 축의 뾰족한 정도를 더한 값이 가장 크고, 그래프의 눈금 안에 든다', () => {
		const some = pairs.filter((_, i) => i % 9 === 0);
		for (const [src, echo] of [[voice, false], [voice, true], [water, false]] as const) for (const p of some) {
			const { u } = solve(src, p, echo), sum = (d: number) => pointed(u.m, d).reduce((a, b) => a + b, 0), all = Array.from({ length: 101 }, (_, i) => sum(i - 50));
			expect(Math.min(...all)).toBeGreaterThan(-1); expect(Math.max(...all)).toBeLessThan(18);
			if (src === voice && gap(p) > 0.02) expect(sum(u.path[u.path.length - 1])).toBeGreaterThan(Math.max(...all) - 1e-3);
		}
	}, 30000);
	test('비와 폭포는 마이크를 어디에 놓아도 나뉘지 않고, 다른 비와 폭포를 만들어도 대개 그렇다', () => {
		for (const p of pairs.filter((p, i) => gap(p) > 0.05 && i % 2 === 0)) expect(solve(water, p).left).toBeGreaterThan(0.25);
		/* 멈추는 각도가 운에 달려 있으므로 더러는 우연히 맞는다. ‘한계’에 적은 400짝 */
		const left = Array.from({ length: 400 }, (_, i) => solve([rain(2 * i + 1), falls(2 * i + 2)], HOME).left).sort((a, b) => a - b);
		expect(left[200]).toBeGreaterThan(0.2); expect(left.filter((v) => v < 0.05).length).toBe(30);
	}, 60000);
	test('울리는 방에서는 마이크를 어디에 놓아도 다른 목소리가 다섯에 하나는 남고, 대개는 나누기 전과 다를 바 없다', () => {
		const some = pairs.filter((p, i) => gap(p) > 0.1 && i % 5 === 0).map((p) => solve(voice, p, true)), mean = (r: number[][]) => r.reduce((s, v) => s + Math.min(v[0], v[1]) / 2, 0), less = some.map((r) => mean(r.into) - mean(r.out)).sort((a, b) => a - b);
		for (const r of some) expect(mean(r.out)).toBeGreaterThan(0.18);
		expect(less[less.length >> 1]).toBeLessThan(0.03); expect(less[less.length - 1]).toBeLessThan(0.2);
	}, 30000);
	test('다른 사람이 말한 다른 낱말 168짝 가운데 140짝에서 다른 목소리가 5% 아래로 남는다', () => {
		const left: number[] = [], who = ['1', '2', '3'] as const;
		WORDS.forEach((a, i) => WORDS.slice(i + 1).forEach((b) => who.forEach((p) => who.forEach((q) => { if (p !== q) left.push(solve([unit(load(`${a}${p}`)), unit(load(`${b}${q}`))], HOME).left); }))));
		expect(left.length).toBe(168); expect(ref.pairs.n).toBe(168);
		expect(left.filter((v) => v < 0.05).length).toBe(140); expect(Math.abs(ref.pairs.cube - 140)).toBeLessThan(3);
	}, 30000);
});
