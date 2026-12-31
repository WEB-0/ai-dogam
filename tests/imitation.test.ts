import { describe, expect, it } from 'vitest';
import { rng } from '../src/kit/rng.ts';
import { ARMS, MOST, Net, ride, School, SIDE, TIMES, type Grade } from '../src/sims/imitation/algo.ts';
import { BACK, FAR, FULL } from '../src/sims/imitation/average.ts';
import { go, HALF, LAP, N, near, person, place, type Car } from '../src/sims/imitation/road.ts';

/* 바깥 기준은 모두 tools/train/imitation_ref.py 에서 얻었다. 길, 사람, 자동차, 신경망, 실험을 numpy 와 PyTorch 로 따로 짠 것이다 */
const off = (c: Car) => Math.abs(near(c.x, c.y).off), far = (g: Grade) => (g.trip.out < 0 ? MOST : g.trip.out), mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const sees = (c: Car) => Float64Array.of((c.x - 28) / 20, (c.y - 22.5) / 20, Math.cos(c.a), Math.sin(c.a));

describe('길과 사람', () => {
	/* [x, y, 방향] → [가운데에서 벗어난 거리, 사람의 운전대, 1 m 달린 뒤의 x, y] */
	const NUMPY = [[34.7552, 22.6956, 0.8012, 5.4485, 1, 35.3758, 23.4796], [49.4495, 24.8004, 0.0875, -0.6391, 1, 50.432, 24.9868], [42.887, 43.8065, -0.0194, -13.6615, -1, 43.8799, 43.6874], [48.1719, 43.5253, -1.9071, -14.3345, -0.1711, 47.8258, 42.5871], [1.2843, 10.2583, 1.1906, -8.9407, -0.8353, 1.7316, 11.1527], [44.0417, 27.3392, -0.8089, 2.2351, -1, 44.6564, 26.5504], [16.035, 23.1402, -2.1423, 9.3371, -0.1025, 15.4855, 22.3047], [14.763, 21.0469, -1.4409, 7.5041, -0.701, 14.8227, 20.0486], [25.0341, 40.4382, 2.3581, -9.1524, 0.7675, 24.2737, 41.0876]];
	it('numpy 로 따로 짠 길, 사람, 자동차와 같다', () => {
		expect(LAP).toBeCloseTo(129.32, 2); expect(N).toBe(259);
		for (const [x, y, a, o, u, x1, y1] of NUMPY) {
			const c = { x, y, a }, d = go(c, person(c));
			expect(near(x, y).off).toBeCloseTo(o, 2); expect(person(c)).toBeCloseTo(u, 2); expect(d.x).toBeCloseTo(x1, 2); expect(d.y).toBeCloseTo(y1, 2);
		}
	});
	it('사람은 어디에서 옆으로 밀려도 길을 벗어나지 않고 가운데로 돌아온다', () => {
		for (const from of SIDE) { let c = from; for (let k = 1; k <= 60; k++) { c = go(c, person(c)); expect(off(c)).toBeLessThan(k < 15 ? HALF : 1); } }
	});
});

describe('신경망', () => {
	it('기울기가 수치 미분과 같다', () => {
		const net = new Net(rng(2)), x = sees(place(40, 1.3)), want = 0.4; net.back(x, 0, want);
		for (let i = 0; i < net.w.length; i += 7) { const w = net.w[i], h = 1e-5, at = (v: number) => { net.w[i] = v; return (net.run(x) - want) ** 2; }, d = (at(w + h) - at(w - h)) / (2 * h); net.w[i] = w; expect(net.g[i]).toBeCloseTo(d, 6); }
	});
	it('같은 무게에서 시작하면 PyTorch 의 Adam 과 같은 걸음을 걷는다', () => {
		const want = [-0.0382, -0.078, 0.5602, 0.2554, -0.3209, 0.6011, 0.5154, 0.3613], before = [-0.581, -0.6215, 0.0523, 0.2498, -0.1867, -0.215, -0.6296, -0.874], after = [0.014, -0.0713, 0.5443, 0.269, -0.3103, 0.6033, 0.5284, 0.386];
		const net = new Net(rng(3)), at = want.map((_, i) => place(32 * i, [0, 1.5, -1.5, 0.5][i % 4])), u = at.map(person), same = (v: number[]) => at.forEach((c, i) => expect(net.steer(c)).toBeCloseTo(v[i], 2));
		u.forEach((v, i) => expect(v).toBeCloseTo(want[i], 2)); same(before);
		for (let t = 0; t < 40; t++) { at.forEach((c, i) => net.back(sees(c), 0, u[i], 1 / 8)); net.adam(0.01); }
		same(after);
	});
});

describe('더 배우는 세 가지', () => {
	it('여러 번 되풀이한 평균이 PyTorch 로 따로 되풀이한 평균과 맞는다', () => {
		/* 다시 배우기와 더 보기는 160번, 바람은 96번 되풀이한 평균 */
		const REF = {
			far: { again: [124.4, 200.3, 328.7, 380.7, 388, 388], more: [124.4, 144.5, 152.3, 167.2, 168.5, 166.8], windy: [125.3, 238.1, 274.5, 335.2, 367.3, 376.3] },
			back: { again: [24.1, 35.3, 41.6, 44.9, 46.4, 46.4], more: [24.1, 25, 25.4, 26.1, 25.7, 26.2], windy: [23.9, 35.7, 40.2, 42.7, 43.9, 45.1] }
		};
		/* 표준 오차의 네 배쯤까지 봐준다 */
		for (const a of ARMS) for (let k = 0; k <= TIMES; k++) { expect(Math.abs(FAR[a][k] - REF.far[a][k]), `${a} ${k}`).toBeLessThan(50); expect(Math.abs(BACK[a][k] - REF.back[a][k]), `${a} ${k}`).toBeLessThan(1.6); }
		for (let k = 1; k <= TIMES; k++) { expect(FAR.again[k]).toBeGreaterThanOrEqual(FAR.again[k - 1]); expect(FAR.more[k]).toBeLessThan(FAR.again[1]); }
		expect(FULL.again[TIMES]).toBeGreaterThan(5 * FULL.more[TIMES]);
	});
	it('다른 운에서도 다시 배운 차만 끝까지 돈다', { timeout: 180000 }, () => {
		const all = [1, 2, 3, 4].map((s) => { const S = new School(s); while (S.grades.again.length <= TIMES || S.grades.more.length <= TIMES) S.work(1e9, ['again', 'more']); return S.grades; });
		for (const g of all) { expect(g.again[TIMES].trip.out).toBe(-1); expect(g.again[TIMES].back).toBeGreaterThan(g.more[TIMES].back + 10); }
		expect(mean(all.map((g) => far(g.more[TIMES])))).toBeLessThan(MOST / 2);
	});
});

describe('화면의 글에 적힌 숫자', { timeout: 180000 }, () => {
	const S = new School(54).all(), { again, more, windy } = S.grades, ROUND = Math.round(LAP), count = (g: Grade) => g.runs.reduce((n, r) => n + r.spots.length, 0);
	it('길을 벗어나기까지 달린 거리와 배운 자리의 수', () => {
		expect(MOST).toBe(388); expect(ROUND).toBe(129);
		expect(again.map(far)).toEqual([114, 140, 388, 388, 388, 388]); expect(more.map(far)).toEqual([114, 116, 147, 135, 117, 119]); expect(windy.map(far)).toEqual([114, 105, 114, 134, 388, 388]);
		expect([count(again[2]), count(more[2])]).toEqual([255, 260]);
	});
	it('잘 달린 모습은 길 가운데에만 있고, 바람 부는 날에는 2 m 넘게 밀리지만 길은 벗어나지 않는다', () => {
		expect(Math.max(...more[TIMES].runs.flatMap((r) => r.path.map(off)))).toBeLessThan(0.8);
		const blown = Math.max(...windy[TIMES].runs.slice(2).flatMap((r) => r.spots.map(off))); expect(blown).toBeGreaterThan(2); expect(blown).toBeLessThan(HALF);
	});
	it('처음에 벗어난 굽이에서 옆으로 밀면 답을 들은 차만 돌아온다', () => {
		const at = place(208, -2), gap = (g: Grade) => Math.min(...g.runs.flatMap((r) => r.spots.map((p) => Math.hypot(p.x - at.x, p.y - at.y))));
		expect(ride(again[2].net, at, ROUND).lost).toBe(false); expect(ride(more[2].net, at, ROUND).out).toBe(16); expect(gap(again[2])).toBeLessThan(1); expect(gap(more[2])).toBeGreaterThan(1.5);
		const first = again[0].trip, c = first.path[first.out]; expect(Math.hypot(c.x - at.x, c.y - at.y)).toBeLessThan(10); expect(near(c.x, c.y).off).toBeLessThan(0);
	});
	it('거꾸로 세우면 다섯 번 다시 배운 차도 7 m 에서 벗어난다', () => {
		const c = place(0), back = { ...c, a: c.a + Math.PI }; for (const g of [again, more]) expect(ride(g[TIMES].net, back, ROUND).out).toBe(7);
	});
	it('조금씩 나누어 배워도 한꺼번에 배운 것과 같다', () => {
		const T = new School(54); while (T.grades.more.length < 3) T.work(4, ['more']);
		expect([...T.grades.more[2].net.w]).toEqual([...more[2].net.w]);
	});
});
