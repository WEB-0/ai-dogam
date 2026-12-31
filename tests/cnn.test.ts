/* CNN 편. 층마다의 값은 tests/digits.test.ts 가 PyTorch 와 견준다. 여기서는 칸이 보는 자리, 밀기, 필터의 버릇, 해 보기의 글이 맞는지 본다. */
import { describe, expect, test } from 'vitest';
import * as nn from '../src/kit/nn.ts';
import { rng } from '../src/kit/rng.ts';
import { glyph, paint, STYLES } from '../src/worlds/digits/brush.ts';
import { digits28, one } from '../src/worlds/digits/data.ts';
import { loadCnn, loadMlp, shift_accuracy, slide } from '../src/worlds/digits/model.ts';
import { follow, GRID, habit, HOUSE, peak, sheet, SHEETS, sight, sketch, TOP, type Layer } from '../src/sims/cnn/algo.ts';

const cnn = loadCnn(), mlp = loadMlp(), top = (p: ArrayLike<number>) => { let b = 0; for (let i = 1; i < p.length; i++) if (p[i] > p[b]) b = i; return b; };
const maps = (img: Float32Array, l: Layer) => { const o = cnn.forward(img); return l === 1 ? o.conv1 : o.conv2; };
const D = digits28();

test('칸이 보는 자리: 기울기가 있는 입력 칸이 모두 네모 안에 있고, 네모를 꽉 채운다', () => {
	const r = rng(105);
	for (const l of [1, 2] as const) for (let k = 0; k < 12; k++) {
		const n = GRID[l], y = 2 + r.int(n - 4), x = 2 + r.int(n - 4); let L = 99, R = -1, T = 99, B = -1;
		/* 아무 그림이나 스무 장 넣어 본다. 최댓값 줄이기는 그림마다 다른 칸의 기울기만 흘려보내기 때문이다 */
		for (let q = 0; q < 20; q++) {
			const img = new nn.T(Float32Array.from({ length: 784 }, () => r.next()), [784], true), g = cnn.graph(img), layer = l === 1 ? g.conv1 : g.conv2;
			const one = new Float32Array(layer.n); for (let c = 0; c < SHEETS[l]; c++) one[(c * n + y) * n + x] = 1;
			nn.sum(nn.mul(layer, nn.tensor(one, layer.shape))).backward();
			g.input.grad!.forEach((v, i) => { if (v) { const u = i % 28, w = Math.floor(i / 28); L = Math.min(L, u); R = Math.max(R, u); T = Math.min(T, w); B = Math.max(B, w); } });
		}
		const [sx, sy, s] = sight(l, y, x);
		expect([L, T, R - L + 1, B - T + 1]).toEqual([Math.max(0, sx), Math.max(0, sy), Math.min(28, sx + s) - Math.max(0, sx), Math.min(28, sy + s) - Math.max(0, sy)]);
	}
}, 60000);

test('밀면 표시도 밀린다: 첫 층은 어느 칸 수든, 둘째 층은 짝수면 값까지 똑같다', () => {
	let odd = 0, all = 0;
	for (let i = 0; i < 100; i++) for (const dx of [-4, -3, 2, 3, 4]) {
		const a = one(D, i), b = slide(a, dx); let cut = 0; a.forEach((v, k) => { const u = (k % 28) + dx; if (v && (u < 2 || u > 25 || k % 28 < 2 || k % 28 > 25)) cut++; });
		if (cut) continue;
		for (const l of [1, 2] as const) {
			const p = maps(a, l), q = maps(b, l), n = GRID[l];
			for (let c = 0; c < SHEETS[l]; c++) {
				const m = sheet(p, l, c), w = sheet(q, l, c), t = peak(m, n), x = follow(w, l, t.y, t.x, dx), d = Math.abs(w[t.y * n + x] - m[t.y * n + t.x]);
				if (m[t.y * n + t.x] < 0.05 || t.x < 2 || t.x > n - 3 || x < 2 || x > n - 3) continue;
				if (l === 1 || dx % 2 === 0) expect(d).toBeLessThan(1e-5); else { all++; if (d > 0.005) odd++; }
			}
		}
	}
	console.log(`둘째 층을 홀수로 밀었을 때 값이 달라진 것 ${odd} / ${all}`);
	expect(odd / all).toBeGreaterThan(0.8);
}, 60000);

test('첫 층 필터의 버릇: 직접 대 본 방향과 시험 그림 600장에서 켜진 자리의 방향이 맞는다', () => {
	const w = cnn.params['conv1.w'].data, b = cnn.params['conv1.b'].data, sum = Array.from({ length: 8 }, () => [0, 0, 0, 0]);
	for (let i = 0; i < 600; i++) {
		const a = one(D, i), m = cnn.forward(a).conv1;
		for (let y = 1; y < 27; y++) for (let x = 1; x < 27; x++) {
			/* 먹에서 종이 쪽으로 가는 방향 */
			const gx = a[y * 28 + x - 1] - a[y * 28 + x + 1], gy = a[(y - 1) * 28 + x] - a[(y + 1) * 28 + x];
			for (let c = 0; c < 8; c++) { const v = m[(c * 28 + y) * 28 + x]; sum[c][0] += v * gx; sum[c][1] += v * gy; sum[c][2] += v * Math.hypot(gx, gy); sum[c][3] += v; }
		}
	}
	const out = sum.map((s, c) => { const h = habit(w.subarray(c * 9, c * 9 + 9), b[c]), n = Math.hypot(s[0], s[1]); return { c: c + 1, name: h.name, 한쪽으로: +(n / s[2]).toFixed(2), 맞음: h.dir ? +((s[0] * h.dir[0] + s[1] * h.dir[1]) / n / Math.hypot(...h.dir)).toFixed(2) : null }; });
	console.table(out);
	for (const q of out) if (q.맞음 !== null) expect(q.맞음).toBeGreaterThan(0.8); else expect(q.한쪽으로).toBeLessThan(0.35);
});

describe('글에 쓴 사실', () => {
	const at = (d: number, dx: number) => { const img = slide(paint(glyph(d)), dx), p = cnn.forward(img).probs, q = mlp.forward(img).probs; return { cnn: top(p), p: Math.max(...p), mlp: top(q), q: Math.max(...q), ink: img.reduce((s, v) => s + v, 0) }; };
	test('3을 6칸 밀면 CNN 은 3, 완전연결은 0', () => { const a = at(3, 6); expect([a.cnn, a.mlp]).toEqual([3, 0]); expect(at(3, 0).mlp).toBe(3); expect(a.p).toBeGreaterThan(0.95); });
	test('1을 8칸 밀면 획이 잘리지 않았는데 CNN 이 4', () => { const a = at(1, 8), b = at(1, 0); expect(a.ink).toBeCloseTo(b.ink, 4); expect([b.cnn, a.cnn]).toEqual([1, 4]); });
	test('집을 그리면 0이라고 100%로 답한다', () => { const p = cnn.forward(sketch(HOUSE)).probs; expect(top(p)).toBe(0); expect(p[0]).toBeGreaterThan(0.995); });
	test('첫 화면의 9: 오른쪽으로 7칸까지 CNN 은 9, 8칸에서 8. 여덟 필터 가운데 여섯이 획의 테두리', () => {
		expect(Array.from({ length: 9 }, (_, k) => at(9, k).cnn).join('')).toBe('999999998');
		const w = cnn.params['conv1.w'].data, b = cnn.params['conv1.b'].data;
		expect(Array.from({ length: 8 }, (_, c) => habit(w.subarray(c * 9, c * 9 + 9), b[c]).dir).filter(Boolean)).toHaveLength(6);
	});
	test('본보기 30개를 밀 때 CNN 이 완전연결보다 오래 버틴다', () => {
		const n = [0, 4, 6, 8].map((k) => { let a = 0, b = 0; for (let d = 0; d < 10; d++) for (let s = 0; s < STYLES; s++) for (const dx of [k, -k]) { const im = slide(paint(glyph(d, s)), dx); if (top(cnn.forward(im).probs) === d) a++; if (top(mlp.forward(im).probs) === d) b++; } return [k, a, b]; });
		console.log('민 칸 수, CNN, 완전연결 (60번 가운데)', JSON.stringify(n));
		for (const [k, a, b] of n) if (k) expect(a).toBeGreaterThan(b);
		expect([shift_accuracy.cnn[4], shift_accuracy.cnn[8], shift_accuracy.cnnPlain[0], shift_accuracy.cnnPlain[4]].map((v) => Math.round(v * 100))).toEqual([98, 67, 99, 74]);
	});
	test('색을 칠하는 기준값', () => { for (const l of [1, 2] as const) { const m = new Array(SHEETS[l]).fill(0); for (let d = 0; d < 10; d++) for (let s = 0; s < STYLES; s++) { const a = maps(paint(glyph(d, s)), l); for (let c = 0; c < m.length; c++) for (const v of sheet(a, l, c)) if (v > m[c]) m[c] = v; } console.log(l, m.map((v) => +(v * 0.75).toFixed(1)).join(', ')); m.forEach((v, c) => expect(Math.abs(TOP[l][c] / (v * 0.75) - 1)).toBeLessThan(0.06)); } });
});
