import { expect, test } from 'vitest';
import { best, blank, contest, EVEN, learn, pickNext, PRIOR, pull, search, study, twoPeaks, type Look } from '../src/sims/bayes-opt/algo';
import { cookie, sugar } from '../src/sims/bayes-opt/foods';
import { rng } from '../src/kit/rng';

const HALF = Array.from({ length: 161 }, (_, i) => 140 + i / 2), DEG = Array.from({ length: 81 }, (_, i) => 140 + i);
const look = (list: [number, number][]): Look[] => list.map(([x, y]) => ({ x, y }));

/* 바깥 기준: scikit-learn 1.10 의 GaussianProcessRegressor(ConstantKernel(400)*RBF(10), alpha=0.25, optimizer=None) 를 y−50 에 맞춘 값 */
const SPOTS = [140, 150, 163.5, 180, 197, 205.5, 220];
const SK: { seen: [number, number][]; mean: number[]; sd: number[] }[] = [
	{ seen: [[152, 64], [168, 54]], mean: [56.79653788, 63.70534669, 57.31286111, 50.334884, 50.00233527, 50.0001137, 50.00000016], sd: [17.30659352, 3.6772706, 6.56396573, 17.30659352, 19.99759237, 19.99999154, 20] },
	{ seen: [[152, 64], [168, 54], [140, 40], [220, 36], [192, 81]], mean: [40.01418782, 61.10878137, 58.50416154, 63.59833946, 76.71172857, 57.55983575, 36.00913517], sd: [0.49979145, 2.40412979, 6.17755075, 14.63911856, 9.32758523, 16.98663916, 0.49984376] },
	{ seen: [[152, 64], [168, 54], [153, 66], [157, 71], [158, 71], [159, 71], [160, 70], [156, 70]], mean: [46.7039236, 59.84628448, 64.60727413, 43.55152033, 49.72620131, 49.98371672, 49.99997579], sd: [12.59439853, 1.21637531, 0.87745905, 14.35758351, 19.98926708, 19.99995448, 20] }
];
test('scikit-learn 의 GaussianProcessRegressor 와 예측과 폭이 같다', () => {
	for (const { seen, mean, sd } of SK) {
		const m = study(HALF, look(seen));
		SPOTS.forEach((x, i) => { const j = HALF.indexOf(x); expect(Math.abs(m.mean[j] - mean[i])).toBeLessThan(1e-6); expect(Math.abs(Math.sqrt(m.vari[j]) - sd[i])).toBeLessThan(1e-6); });
	}
});
test('잰 차례를 바꿔도 끝의 믿음은 같고, 예측은 빗나간 만큼에 끌려가는 정도를 곱해 움직인다', () => {
	const seen = look(SK[1].seen), a = study(HALF, seen), b = study(HALF, [...seen].reverse());
	a.mean.forEach((v, j) => expect(Math.abs(v - b.mean[j])).toBeLessThan(1e-9));
	const i = HALF.indexOf(197), next = learn(a, i, 90);
	for (const x of [150, 185, 197, 201.5, 210]) { const j = HALF.indexOf(x); expect(next.mean[j]).toBeCloseTo(a.mean[j] + pull(a, i, j) * (90 - a.mean[i]), 9); }
	expect(blank(HALF).mean[0]).toBe(PRIOR.mean);
});
test('쿠키: 좋았던 곳 근처만 재면 낮은 봉우리에 머물고, 모르는 곳도 섞으면 높은 봉우리를 찾는다', () => {
	const top = Math.max(...DEG.map(cookie.f)), run = (k: number) => search(cookie.f, cookie.start, DEG, k, 8);
	expect(Math.round(top)).toBe(92);
	expect([0, 0.5, 1].map((k) => best(run(k)).y)).toEqual([71, 71, 71]);
	expect([1.5, 2, 2.5, 3].map((k) => best(run(k)).y >= 91)).toEqual([true, true, true, true]);
	expect(best(run(6)).y).toBe(88);
	expect(run(6)[2]).toEqual({ x: 205, y: 88 }); // 셋째 날에 찾고도 더 나아가지 못한다
	expect(Math.max(...EVEN.map((x) => Math.round(cookie.f(x))))).toBe(88);
	/* 화면은 반 도 간격으로 그리지만 1도 단위로만 굽는다. 고르는 자리가 같아야 한다 */
	for (const k of [0, 1, 2, 4, 6]) expect(search(cookie.f, cookie.start, HALF, k, 8)).toEqual(run(k));
	expect(HALF[pickNext(study(HALF, search(cookie.f, cookie.start, HALF, 2, 2)), look([[152, 64], [168, 54]]), 2)]).toBe(140);
	expect(run(2).slice(2, 4).map((p) => p.x)).toEqual([140, 220]); // 먼저 양쪽 끝을 굽는다
});
test('쿠키: 142–176도에서 처음 두 자리를 어떻게 잡아도 마찬가지다 (378가지를 모두 센다)', () => {
	const hit = [0, 2, 6].map(() => 0);
	let n = 0;
	for (let a = 142; a <= 176; a++) for (let b = a + 8; b <= 176; b++) { n++; [0, 2, 6].forEach((k, i) => { if (best(search(cookie.f, [a, b], DEG, k, 8)).y >= 88) hit[i]++; }); }
	expect(n).toBe(378);
	/* 0일 때도 처음 두 번이 모두 50점에 못 미치면 실망해서 멀리 떠나, 높은 봉우리를 찾기도 한다 */
	expect(hit[0] / n).toBeLessThan(0.08);
	expect(hit[1]).toBe(378);
	expect(hit[2] / n).toBeLessThan(0.6);
});
test('설탕 과자: 띠가 아주 좁은 온도에서 진짜 맛이 띠를 크게 벗어난다', () => {
	const seen = search(sugar.f, sugar.start, DEG, 2, 8), m = study(DEG, seen), j = DEG.indexOf(172);
	expect(Math.round(sugar.f(172))).toBe(95);
	expect(2 * Math.sqrt(m.vari[j])).toBeLessThan(2.5);
	expect(sugar.f(172) - m.mean[j]).toBeGreaterThan(30);
	expect(best(seen).y).toBeLessThan(66);
});
test('봉우리 두 개짜리 곡선 1,000개: 조금 섞어 살필 때가 가장 잘 찾는다', () => {
	const r = rng(77), { found, even } = contest(() => r.next(), 1000, [0, 1, 2, 3, 6]);
	expect(found[0]).toBeLessThan(0.72);
	expect(found[2]).toBeGreaterThan(0.95);
	expect(found[4]).toBeLessThan(0.9);
	expect(found[4]).toBeGreaterThan(even);
	expect(even).toBeGreaterThan(0.48);
	expect(even).toBeLessThan(0.65);
});
test('지어낸 곡선은 늘 점수 범위 안에 있다', () => {
	const r = rng(5);
	for (let c = 0; c < 300; c++) { const { f, start } = twoPeaks(() => r.next()), ys = DEG.map(f); expect(Math.min(...ys)).toBeGreaterThan(30); expect(Math.max(...ys)).toBeLessThan(105); expect(Math.abs(start[0] - start[1])).toBeGreaterThanOrEqual(8); }
});
