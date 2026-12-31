/* 139번 오토인코더와 그 바탕(src/worlds/restore). 바깥 기준은 PyTorch 로 잰 값 (tools/train/restore.py 의 measure 가 restore.ref.json 에 적는다) */
import { expect, test } from 'vitest';
import ref from './restore.ref.json';
import measured from '../src/worlds/restore/measured.json';
import { back, fit, into } from '../src/worlds/restore/fit';
import { CELLS, differ, ODD, people, speckle } from '../src/worlds/restore/sheets';
import { loadCnn, normalize } from '../src/worlds/digits/model';
import { glyph, paint } from '../src/worlds/digits/brush';
import { apart, dust, fitOf, loss, nets, redraw, revive, sheetsOf, squeeze, WIDTHS } from '../src/sims/autoencoder/algo';

const cnn = loadCnn(), read = (x: ArrayLike<number>) => { const p = cnn.forward(x).probs; return p.indexOf(Math.max(...p)); };
const digits = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

test('같은 가중치로 PyTorch 와 같은 숫자와 그림이 나온다', () => {
	WIDTHS.forEach((k, j) => ref.img.forEach((hex, i) => {
		const z = nets[j].encode(Float32Array.from(hex, (c) => parseInt(c, 16) / 15)), out = nets[j].decode(z), want = ref.ae[k];
		expect(nets[j].k).toBe(k); expect(z.length).toBe(k); expect(out.length).toBe(CELLS);
		want.z[i].forEach((v, n) => expect(z[n]).toBeCloseTo(v, 3));
		want.out[i].forEach((v, n) => expect(out[200 + 7 * n]).toBeCloseTo(v, 3));
	}));
});
test('직접 쓴 글씨를 맞추는 법이 CNN 편과 같고, 되돌리면 쓴 자리에 온다', () => {
	for (const d of digits) {
		const img = paint(glyph(d), { x: 11, y: 10, h: 14 }), f = fit(img)!, x = into(img, f), want = normalize(img);
		x.forEach((v, i) => expect(v).toBeCloseTo(want[i], 5));
		expect(loss(back(x, f), img)).toBeLessThan(0.006);
	}
	expect(fit(new Float32Array(CELLS))).toBeNull();
});
test('빈 종이는 맞추지 않고, 잡음은 씨앗이 같으면 늘 같다', () => {
	const img = people(7)[0], a = speckle(img, 0.2, 5), b = speckle(img, 0.2, 5);
	expect(Array.from(a)).toEqual(Array.from(b));
	expect(Array.from(a)).not.toEqual(Array.from(speckle(img, 0.2, 6)));
	let hit = 0;
	a.forEach((v, i) => { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); if (v !== img[i]) hit++; });
	expect(hit / CELLS).toBeGreaterThan(0.15); expect(hit / CELLS).toBeLessThan(0.25);
	expect(differ(img, img)).toBe(0); expect(loss(img, img)).toBe(0);
	const blank = { img: new Float32Array(CELLS), own: true };
	expect(fitOf(blank)).toBeNull();
	WIDTHS.forEach((_, j) => redraw(j, blank.img, null).forEach((v) => expect(Number.isFinite(v)).toBe(true)));
});
test('좁힐수록 저마다 다르게 쓴 네 장이 서로 닮아 간다', () => {
	const far = digits.map((d) => { const img = sheetsOf(d).map((s) => s.img); return WIDTHS.map((_, j) => apart(img.map((x) => redraw(j, x, null))) / apart(img)); });
	const mean = WIDTHS.map((_, j) => far.reduce((s, f) => s + f[j], 0) / 10);
	for (let j = 1; j < 5; j++) expect(mean[j]).toBeLessThan(mean[j - 1]);
	for (const f of far) expect(f[4]).toBeLessThan(0.7 * f[0]);
});
/** 첫 7의 가로줄: 14–17번째 줄에서 짙은 칸이 여덟을 넘는 줄의 왼쪽 세 칸 */
const barOf = (img: Float32Array) => [14, 15, 16, 17].flatMap((y) => { const r = Array.from({ length: 28 }, (_, x) => y * 28 + x).filter((i) => img[i] > 0.5); return r.length >= 8 ? r.slice(0, 3) : []; });
test('첫 7의 가로줄은 32개를 지나면 남고, 8개부터는 사라진다. 두 개를 지나도 7로 읽힌다', () => {
	const img = sheetsOf(7)[0].img, bar = barOf(img);
	expect(bar.length).toBeGreaterThanOrEqual(3);
	const ink = WIDTHS.map((_, j) => { const o = redraw(j, img, null); return bar.reduce((s, i) => s + o[i], 0) / bar.length; });
	expect(ink[0]).toBeGreaterThan(0.6);
	for (const j of [2, 3, 4]) expect(ink[j]).toBeLessThan(0.3);
	WIDTHS.forEach((_, j) => expect(read(redraw(j, img, null))).toBe(7));
});
test('예상하기와 해 보기의 말이 맞다', () => {
	/* 숫자 두 개를 지나면 4 네 장이 모두 9로 읽힌다 */
	expect(sheetsOf(4).map((s) => read(s.img))).toEqual([4, 4, 4, 4]);
	expect(sheetsOf(4).map((s) => read(redraw(4, s.img, null)))).toEqual([9, 9, 9, 9]);
	/* 집과 웃는 얼굴은 0이 되고, 별은 짙은 칸이 집의 절반도 안 되게 흐리다. 배운 적 없는 그림은 글씨보다 크게 틀린다 */
	const odd = sheetsOf(10);
	expect(odd.map((s) => s.name)).toEqual(ODD.map((o) => o.name));
	const back0 = odd.map((s) => redraw(4, s.img, fitOf(s)));
	expect([0, 3].map((i) => read(back0[i]))).toEqual([0, 0]);
	const dark = back0.map((x) => x.reduce((n, v) => n + (v > 0.7 ? 1 : 0), 0));
	expect(dark[2]).toBeLessThan(0.5 * dark[0]);
	WIDTHS.forEach((_, j) => {
		const off = (list: ReturnType<typeof sheetsOf>) => list.reduce((s, q) => s + loss(q.img, redraw(j, q.img, fitOf(q))), 0) / list.length;
		expect(off(odd)).toBeGreaterThan(1.5 * Math.max(...digits.map((d) => off(sheetsOf(d)))));
	});
	/* 잡음을 섞은 5: 첫 장은 잡음이 걷히고, 굵은 마지막 장은 8이 된다 */
	const five = sheetsOf(5), wet = five.map((s, i) => dust(s.img, i)), dry = wet.map((x) => redraw(2, x, null));
	expect(differ(five[0].img, dry[0])).toBeLessThan(0.5 * differ(five[0].img, wet[0]));
	expect(five.map((s) => read(s.img))).toEqual([5, 5, 5, 5]); expect(read(dry[0])).toBe(5); expect(read(dry[3])).toBe(8);
	/* 두 번째 숫자를 끝까지 끌면 7이 9, 5, 6을 지나 0이 된다 */
	const z = squeeze(4, sheetsOf(7)[0].img, null), seen: number[] = [];
	for (let i = 0; i <= 60; i++) { const d = read(revive(4, [z[0], z[1] + ((1 - z[1]) * i) / 60], null)); if (seen.at(-1) !== d) seen.push(d); }
	expect(seen).toEqual([7, 9, 5, 6, 0]);
});
test('시험 그림 1만 장으로 잰 값: 좁힐수록 더 틀리고, 덜 읽히고, 버릇이 준다. 같은 수로 줄이면 PCA 보다 덜 틀린다', () => {
	expect(measured.n).toBe(10000);
	const ks = ['2', '4', '8', '16', '32'] as const, ae = ks.map((k) => measured.ae[k]), pca = ks.map((k) => measured.pca[k]);
	for (let i = 1; i < 5; i++) { expect(ae[i].gap).toBeLessThan(ae[i - 1].gap); expect(ae[i].read).toBeGreaterThan(ae[i - 1].read); expect(ae[i].habit).toBeGreaterThan(ae[i - 1].habit); }
	ae.forEach((a, i) => expect(a.gap).toBeLessThan(pca[i].gap));
	/* 두 개로 줄이면 4는 거의 9로 읽힌다. 가운데 숫자가 많을수록 무작위 값은 배운 그림에서 먼 곳을 짚는다 */
	expect(ae[0].nine).toBeGreaterThan(0.9); expect(ae[4].nine).toBeLessThan(0.05);
	expect(ae[0].stray).toBeLessThan(1.2); for (const i of [2, 3, 4]) expect(ae[i].stray).toBeGreaterThan(1.7);
});
