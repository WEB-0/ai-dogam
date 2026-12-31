/* 140번 VAE. 바깥 기준은 PyTorch 로 잰 값 (tools/train/restore.py 의 clouds 가 vae.ref.json 과 clouds.json 에 적는다) */
import { expect, test } from 'vitest';
import ref from './vae.ref.json';
import { rng } from '../src/kit/rng';
import { loadCnn, loadMlp } from '../src/worlds/digits/model';
import { differ, people } from '../src/worlds/restore/sheets';
import { apart, atlas, cloudOf, depth, EDGE, FORCE, K, miss, narrow, nets, original, place, rates, revive, rim, spots, stray, tight, TOUR, waysOf } from '../src/sims/vae/algo';

const ONE = FORCE.indexOf(1), LAST = FORCE.length - 1, WAY = 3;
const cnn = loadCnn(), mlp = loadMlp(), top = (p: ArrayLike<number>) => { let b = 0; for (let i = 1; i < p.length; i++) if (p[i] > p[b]) b = i; return b; };
const read = (x: ArrayLike<number>) => top(cnn.forward(x).probs), read2 = (x: ArrayLike<number>) => top(mlp.forward(x).probs);
const images = ref.img.map((hex) => Float32Array.from(hex, (c) => parseInt(c, 16) / 15)), seven = people(7)[0];
const dice = (seed: number) => { const r = rng(seed); return () => Float32Array.from({ length: K }, () => r.normal()); };
/** 무작위로 짚은 n 자리에서 되살린 그림 */
const random = (j: number, n: number, seed = 11) => { const r = dice(seed); return Array.from({ length: n }, () => revive(j, r())); };

test('같은 가중치로 PyTorch 와 같은 구름, 같은 그림, 같은 벗어난 정도가 나온다', () => {
	FORCE.forEach((b, j) => {
		expect(nets[j].k).toBe(K);
		if (!j) return;
		const want = (ref.net as Record<string, { m: number[][]; s: number[][]; far: number[]; out: number[][] }>)[String(b)];
		images.forEach((x, i) => {
			const c = cloudOf(j, x), out = revive(j, c.m);
			want.m[i].forEach((v, n) => expect(c.m[n]).toBeCloseTo(v, 3)); want.s[i].forEach((v, n) => expect(c.s[n]).toBeCloseTo(v, 3));
			want.out[i].forEach((v, n) => expect(out[200 + 7 * n]).toBeCloseTo(v, 3));
			expect(stray(c)).toBeCloseTo(want.far[i], 2);
		});
	});
});
test('구름에서 뽑은 자리 스물 가운데 열아홉이 둘레 안에 들고, 지도에 그린 둘레는 그 깊이에 있다', () => {
	const c = cloudOf(ONE, seven), r = dice(5); let n = 0;
	for (let i = 0; i < 4000; i++) if (depth(c, r().map((e, k) => c.m[k] + c.s[k] * e)) <= EDGE) n++;
	expect(n / 4000).toBeGreaterThan(0.935); expect(n / 4000).toBeLessThan(0.965);
	const w = waysOf(WAY);
	for (const [x, y] of rim(c, w)) { const d = depth(c, place(c.m, w, x, y)); if (Math.max(Math.abs(x), Math.abs(y)) < 0.999) expect(d).toBeCloseTo(EDGE, 0); else expect(d).toBeLessThanOrEqual(EDGE + 1e-6); }
});
test('지도의 한가운데는 넣은 그림의 자리고, 변에는 무작위 숫자만 남는다', () => {
	const w = waysOf(WAY), a = cloudOf(0, seven).m, b = cloudOf(0, people(2)[0]).m;
	expect(Array.from(place(a, w, 0, 0))).toEqual(Array.from(a));
	for (const [x, y] of spots(3)) if (x || y) expect(Array.from(place(a, w, x, y))).toEqual(Array.from(place(b, w, x, y)));
	expect(Array.from(place(a, w, 1, 0))).toEqual(Array.from(w.right)); expect(Array.from(place(a, w, 0, 1))).toEqual(Array.from(w.up));
	expect(spots(3)[4]).toEqual([0, 0]); expect(spots(9)[40]).toEqual([0, 0]); expect(spots(9)[0]).toEqual([-1, 1]);
});
test('무작위로 짚은 그림을 두 신경망이 같은 숫자로 읽는 비율은 오토인코더보다 VAE 가 높고, 적어 둔 값과 맞는다', () => {
	for (const j of [0, ONE]) { const list = random(j, 700), f = list.filter((x) => read(x) === read2(x)).length / list.length; expect(Math.abs(f - rates[j].same)).toBeLessThan(0.06); }
	expect(rates[ONE].same - rates[0].same).toBeGreaterThan(0.2); expect(rates[ONE].same).toBeLessThan(original); expect(narrow).toBeGreaterThan(0.7);
});
test('세게 모을수록 되살린 그림은 원래와 멀어지고, 무작위로 짚은 그림은 서로 닮아 간다', () => {
	for (let j = 1; j <= LAST; j++) {
		expect(rates[j].cells).toBeGreaterThan(rates[j - 1].cells); expect(rates[j].read).toBeLessThan(rates[j - 1].read); expect(rates[j].apart).toBeLessThan(rates[j - 1].apart);
		if (j > 1) expect(rates[j].far!).toBeLessThan(rates[j - 1].far!);
	}
	expect(Math.max(...rates.map((r) => r.same))).toBe(rates[ONE].same); expect(rates[LAST].same).toBe(0); expect(rates[LAST].used.length).toBe(0);
});
test('세기 1에서는 무작위로 짚은 자리 열에 여덟 넘게를 배운 글씨의 구름이 덮고, 세기 0.3 에서는 거의 덮지 않아도 숫자로 읽힌다', () => {
	expect(rates[ONE].cover).toBeGreaterThan(0.8); expect(rates[1].cover).toBeLessThan(0.02); expect(rates[1].same).toBeGreaterThan(rates[0].same + 0.15);
});
test('가운데 숫자가 두 개뿐인 오토인코더는 무작위로 짚어도 숫자로 읽히지만, 넣은 그림은 덜 되살린다', () => { expect(narrow).toBeGreaterThan(rates[0].same + 0.2); expect(tight).toBeLessThan(rates[ONE].read - 0.1); });
test('회색 막대로 보이는 숫자는 바꾸어도 그림이 그대로다', () => {
	for (let j = 1; j <= LAST; j++) { const a = dice(3), b = dice(4); for (let i = 0; i < 40; i++) { const z = a(), q = b(); for (const k of rates[j].used) q[k] = z[k]; expect(differ(revive(j, z), revive(j, q))).toBeLessThan(3); } }
});
test('가장 세게 모으면 무엇을 넣고 어디를 짚어도 같은 얼룩이 나온다', () => {
	const [a, ...rest] = random(LAST, 60);
	for (const b of [a, ...rest]) expect([read(b), read2(b)]).toEqual([9, 8]);
	for (const b of rest) { expect(differ(a, b)).toBe(0); a.forEach((v, i) => expect(Math.abs(v - b[i])).toBeLessThan(0.1)); }
	for (const d of [0, 3, 7]) { expect(stray(cloudOf(LAST, people(d)[0]))).toBeLessThan(0.05); expect(differ(a, revive(LAST, cloudOf(LAST, people(d)[0]).m))).toBe(0); }
	expect(Math.round(apart(atlas(LAST, cloudOf(LAST, seven), waysOf(WAY), 3)))).toBe(0);
});
/** 지도를 한 바퀴 도는 동안 걸음마다 읽힌 숫자. 두 신경망의 답이 갈리면 -1 */
const tour = (j: number) => { const c = cloudOf(j, seven), w = waysOf(WAY); return TOUR.map(([x, y]) => { const p = revive(j, place(c.m, w, x, y)), a = read(p); return a === read2(p) ? a : -1; }); };
test('해 보기: 오토인코더의 지도를 돌면 셋에 하나 넘게 숫자로 읽히지 않고, VAE 는 여섯에 하나도 안 된다', () => {
	const a = tour(0), b = tour(ONE), lost = (l: number[]) => l.filter((v) => v < 0).length / l.length;
	expect(TOUR.length).toBe(144); expect(TOUR.at(-1)).toEqual([1, 0]);
	expect(lost(a)).toBeGreaterThan(0.35); expect(lost(b)).toBeLessThan(0.16);
});
test('해 보기: VAE 의 지도를 돌면 7이 2와 3을 지나 4, 9, 5로 바뀐다', () => {
	const runs: [number, number][] = [];
	for (const v of tour(ONE)) if (v >= 0) { const e = runs.at(-1); if (e?.[0] === v) e[1]++; else runs.push([v, 1]); }
	expect(runs.filter(([, n]) => n >= 6).map(([v]) => v)).toEqual([7, 2, 3, 2, 1, 4, 9, 5, 3]);
});
test('해 보기: 세기 1에서는 7의 가로줄이 사라지고, 그대로 되살리는 일은 오토인코더가 낫다', () => {
	const back = [0, ONE].map((j) => revive(j, cloudOf(j, seven).m)), bar = (x: ArrayLike<number>) => { let s = 0; for (const y of [14, 15]) for (let i = 9; i < 14; i++) s += x[y * 28 + i] / 10; return s; };
	expect(bar(seven)).toBeGreaterThan(0.75); expect(bar(back[0])).toBeGreaterThan(0.6); expect(bar(back[1])).toBeLessThan(0.1);
	expect(differ(seven, back[1])).toBeGreaterThan(5 * differ(seven, back[0])); expect(miss(seven, back[1])).toBeGreaterThan(3 * miss(seven, back[0]));
});
