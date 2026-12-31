import { describe, expect, test } from 'vitest';
import * as nn from '../src/kit/nn';
import { argmax, mean } from '../src/kit/math';
import { rng, type Rng } from '../src/kit/rng';
import { digits28, digits8, one, shrink, train28, train8, type Digits } from '../src/worlds/digits/data';
import { glyph, paint, STYLES, type Point, type Strokes } from '../src/worlds/digits/brush';
import { accuracy, loadCnn, loadMlp, normalize, score, shift_accuracy, slide } from '../src/worlds/digits/model';
import ref from './digits.ref.json';

const cnn = loadCnn(), mlp = loadMlp(), D = digits28();
const floats = (s: string) => new Float32Array(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer);
/** 두 묶음에서 가장 크게 어긋난 차이 */
const gap = (a: ArrayLike<number>, r: { step: number; data: string }) => { const b = floats(r.data); let m = 0; for (let i = 0; i < b.length; i++) m = Math.max(m, Math.abs(a[i * r.step] - b[i])); return m; };
/** 기울기의 차이를 기준값의 크기로 나눈 것. 기준이 너무 작으면 견주나 마나이므로 틀린 것으로 친다 */
const off = (a: ArrayLike<number>, r: { step: number; data: string }) => { const top = floats(r.data).reduce((m, v) => Math.max(m, Math.abs(v)), 0); return top > 0.01 ? gap(a, r) / top : Infinity; };
const guess = (net: typeof cnn | typeof mlp, img: ArrayLike<number>) => argmax(net.forward(img).logits);
const rate = (net: typeof cnn | typeof mlp, f: (img: Float32Array) => ArrayLike<number> = (x) => x, n = 600) => mean(D.labels.slice(0, n).map((y, i) => (guess(net, f(one(D, i))) === y ? 1 : 0)));
const LONG = 90_000; /* 다른 작업과 CPU 를 나눠 쓸 때를 위한 넉넉한 시간(ms) */

describe('숫자 자료', () => {
	const sets: [string, Digits, number, number][] = [['digits28', D, 600, 28], ['train28', train28(), 200, 28], ['digits8', digits8(), 1000, 8], ['train8', train8(), 200, 8]];
	test.each(sets)('%s: 장 수와 값의 범위, 열 장마다 0…9 한 번씩', (_, d, n, side) => {
		expect([d.n, d.side, d.labels.length, d.images.length]).toEqual([n, side, n, n * side * side]);
		expect(d.images.every((v) => v >= 0 && v <= 1)).toBe(true);
		for (let i = 0; i < n; i += 10) expect(d.labels.slice(i, i + 10).sort().join('')).toBe('0123456789');
	});
	test('digits8 의 앞 600장은 digits28 을, train8 은 train28 을 줄인 것이다', () => {
		for (const [big, small, n] of [[D, digits8(), 600], [train28(), train8(), 200]] as const) for (let i = 0; i < n; i++) {
			expect(small.labels[i]).toBe(big.labels[i]);
			const a = shrink(one(big, i)), b = one(small, i);
			for (let k = 0; k < 64; k++) expect(Math.abs(a[k] - b[k])).toBeLessThan(0.07); /* 4비트로 줄이며 생긴 차이 */
		}
	});
	test('학습 그림과 시험 그림이 겹치지 않는다', () => {
		const seen = new Set(D.labels.map((_, i) => one(D, i).join()));
		expect(seen.size).toBe(600);
		const t = train28();
		expect(t.labels.some((_, i) => seen.has(one(t, i).join()))).toBe(false);
	});
	test('참고: 8×8 에서 학습 그림 200장으로 가장 가까운 이웃을 찾으면', () => {
		const t = train8(), d = digits8();
		let ok = 0;
		for (let i = 0; i < d.n; i++) { const x = one(d, i); let b = 0, m = Infinity; for (let j = 0; j < t.n; j++) { const z = one(t, j); let s = 0; for (let k = 0; k < 64; k++) s += (x[k] - z[k]) ** 2; if (s < m) { m = s; b = j; } } if (t.labels[b] === d.labels[i]) ok++; }
		console.log(`1-최근접 이웃 (8×8, 학습 200장 → 시험 1,000장): ${((ok / d.n) * 100).toFixed(1)}%`);
		expect(ok / d.n).toBeGreaterThan(0.7);
	}, LONG);
});

test('참고: 화면에서 직접 가르치기 (8×8, 64-32-10, 학습 200장)', () => {
	const t = train8(), d = digits8(), m = new nn.MLP(rng(1), [64, 32, 10], 'relu'), opt = new nn.Adam(m.params, 0.01), X = nn.tensor(t.images, [t.n, 64]);
	const right = (q: Digits) => { const z = m.forward(nn.tensor(q.images, [q.n, 64])).data; return mean(q.labels.map((y, i) => (argmax(z.subarray(i * 10, i * 10 + 10)) === y ? 1 : 0))); };
	const t0 = performance.now();
	for (let i = 0; i < 100; i++) { nn.crossEntropy(m.forward(X), t.labels).backward(); opt.step(); }
	const ms = performance.now() - t0, a = right(t), b = right(d);
	console.log(`100걸음 ${ms.toFixed(0)}ms, 학습 ${(a * 100).toFixed(1)}%, 시험 ${(b * 100).toFixed(1)}%`);
	expect(a).toBeGreaterThan(0.98); expect(b).toBeGreaterThan(0.75);
}, LONG);

describe('PyTorch 와 같은 값', () => {
	test('층마다의 값과 기울기 (실제 그림 8장)', () => {
		const worst: Record<string, number> = {}, slope: Record<string, number> = {};
		const see = (k: string, v: number, at = worst) => (at[k] = Math.max(at[k] ?? 0, v));
		ref.forEach((r, i) => {
			const img = one(D, i), out = cnn.forward(img), out2 = mlp.forward(img);
			expect(D.labels[i]).toBe(r.label);
			for (const k of ['conv1', 'conv2', 'hidden', 'logits'] as const) see('합성곱 ' + k, gap(out[k], r.cnn[k]));
			for (const k of ['hidden', 'logits'] as const) see('완전연결 ' + k, gap(out2[k], r.mlp[k]));
			const x = nn.param(img, [784]), g = cnn.graph(x);
			nn.crossEntropy(g.logits, [r.target]).backward(); /* 틀린 답 쪽으로 구한다. digits.py 의 reference 와 같다 */
			see('합성곱 입력', off(x.grad!, r.cnn.dInput), slope); see('합성곱 conv2', off(g.conv2.grad!, r.cnn.dConv2), slope);
			const g2 = mlp.graph(nn.tensor(img, [784]));
			nn.crossEntropy(g2.logits, [r.target]).backward();
			see('완전연결 입력', off(g2.input.grad!, r.mlp.dInput), slope);
		});
		const show = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.toExponential(1)]));
		console.log('PyTorch 와의 가장 큰 차이', show(worst), '기울기의 상대 차이', show(slope));
		expect(ref.length).toBe(8);
		for (const [k, v] of Object.entries(worst)) expect(v, k).toBeLessThan(2e-4);
		for (const [k, v] of Object.entries(slope)) expect(v, k + ' 기울기').toBeLessThan(1e-4);
	});
	test('forward 와 graph 의 값이 같고, 여러 장을 한꺼번에 넣어도 같다', () => {
		const g = cnn.graph(nn.tensor(D.images.subarray(0, 3 * 784), [3, 784]));
		for (let i = 0; i < 3; i++) cnn.forward(one(D, i)).logits.forEach((v, k) => expect(g.logits.data[i * 10 + k]).toBeCloseTo(v, 4));
		expect([g.conv1, g.pool1, g.conv2, g.pool2, g.hidden, g.logits].map((t) => t.shape.slice(1))).toEqual([cnn.shapes.conv1, cnn.shapes.pool1, cnn.shapes.conv2, cnn.shapes.pool2, cnn.shapes.hidden, cnn.shapes.logits]);
	});
});

describe('정확도', () => {
	test('시험 그림 600장', () => {
		const a = rate(cnn), b = rate(mlp);
		console.log(`600장: 합성곱 ${(a * 100).toFixed(1)}%, 완전연결 ${(b * 100).toFixed(1)}% (1만 장에서 잰 값 ${(accuracy.cnn.test * 100).toFixed(2)}%, ${(accuracy.mlp.test * 100).toFixed(2)}%)`);
		expect(accuracy.cnn.test).toBeGreaterThan(0.985);
		expect(Math.abs(a - accuracy.cnn.test)).toBeLessThan(0.015);
		expect(Math.abs(b - accuracy.mlp.test)).toBeLessThan(0.025);
	}, LONG);
	test('옆으로 옮기면 완전연결이 더 많이 틀린다. shift_accuracy 와도 맞는다', () => {
		const rows = [3, 6].map((d) => { const f = (n: typeof cnn | typeof mlp) => (rate(n, (x) => slide(x, d), 400) + rate(n, (x) => slide(x, -d), 400)) / 2; return [d, f(cnn), f(mlp)] as const; });
		console.log('옮긴 칸, 합성곱, 완전연결 (400장)', rows.map((r) => r.map((v, i) => (i ? v.toFixed(3) : v)).join(' ')).join(' | '));
		for (const [d, a, b] of rows) { expect(a).toBeGreaterThan(b); expect(Math.abs(a - shift_accuracy.cnn[d])).toBeLessThan(0.04); expect(Math.abs(b - shift_accuracy.mlp[d])).toBeLessThan(0.05); }
	}, LONG);
});

/* 손으로 쓴 것처럼 본보기의 점마다 떨림, 기울기, 크기, 자리, 가로 비율을 흔든다 */
function wobble(s: Strokes, r: Rng): Strokes {
	const lean = r.normal(0.05, 0.12), turn = r.normal(0, 0.09), c = Math.cos(turn), d = Math.sin(turn);
	return s.map((line) => {
		const ox = r.normal(0, 0.025), oy = r.normal(0, 0.025);
		let last: Point | null = null, was: Point | null = null;
		return line.map((p) => {
			if (last && was && last[0] === p[0] && last[1] === p[1]) return was; /* 꺾이는 자리의 두 점은 함께 움직인다 */
			const y = p[1] - 0.5 + oy + r.normal(0, 0.025), x = p[0] - 0.5 + ox + r.normal(0, 0.03) - lean * y;
			last = p;
			return (was = [0.5 + c * x - d * y, 0.5 + d * x + c * y]);
		});
	});
}
describe('붓으로 쓴 숫자', () => {
	const kinds = Array.from({ length: 10 * STYLES }, (_, i) => ({ digit: i % 10, style: Math.floor(i / 10) }));
	const tell = (l: { digit: number; style: number; got: number }[]) => l.map((q) => `${q.digit}(${q.style + 1})→${q.got}`).join(' ') || '없음';
	test('본보기 30개를 맞힌다', () => {
		const all = kinds.map((k) => ({ ...k, img: paint(glyph(k.digit, k.style)) }));
		const wrong = all.map((q) => ({ ...q, got: guess(cnn, normalize(q.img)) })).filter((q) => q.got !== q.digit);
		const raw = all.map((q) => ({ ...q, got: guess(cnn, q.img) })).filter((q) => q.got !== q.digit);
		const flat = all.map((q) => ({ ...q, got: guess(mlp, normalize(q.img)) })).filter((q) => q.got !== q.digit);
		console.log(`붓 글씨 30개: 합성곱 ${30 - wrong.length}/30 (틀림 ${tell(wrong)}), normalize 없이 ${30 - raw.length}/30 (틀림 ${tell(raw)}), 완전연결 ${30 - flat.length}/30 (틀림 ${tell(flat)})`);
		expect(wrong.length).toBeLessThanOrEqual(1);
	}, LONG);
	test('본보기를 흔들어 만든 600개', () => {
		const r = rng(1), n = { ok: 0, raw: 0, flat: 0 }, miss: Record<string, number> = {};
		for (let k = 0; k < 20; k++) for (const q of kinds) {
			const h = r.range(13, 24), wide = 0.72 * Math.exp(r.normal(0, 0.13)), room = (v: number) => r.range(1.5, Math.max(1.6, 26.5 - v));
			const img = paint(wobble(glyph(q.digit, q.style), r), { h, wide, x: room(h * wide), y: room(h) }), fit = normalize(img), got = guess(cnn, fit);
			if (got === q.digit) n.ok++; else miss[`${q.digit}→${got}`] = (miss[`${q.digit}→${got}`] ?? 0) + 1;
			if (guess(cnn, img) === q.digit) n.raw++;
			if (guess(mlp, fit) === q.digit) n.flat++;
		}
		console.log(`흔든 붓 글씨 600개: 합성곱 ${(n.ok / 6).toFixed(1)}%, normalize 없이 ${(n.raw / 6).toFixed(1)}%, 완전연결 ${(n.flat / 6).toFixed(1)}%. 합성곱이 틀린 것`, miss);
		expect(n.ok / 600).toBeGreaterThan(0.95);
	}, LONG);
});

describe('normalize', () => {
	const box = (img: ArrayLike<number>) => { let l = 28, r = -1, t = 28, b = -1, m = 0, x = 0, y = 0; for (let i = 0; i < 784; i++) { const v = img[i], c = i % 28, q = Math.floor(i / 28); m += v; x += v * c; y += v * q; if (v > 0.1) { l = Math.min(l, c); r = Math.max(r, c); t = Math.min(t, q); b = Math.max(b, q); } } return { size: Math.max(r - l, b - t) + 1, x: x / m, y: y / m }; };
	test('크기와 자리가 MNIST 와 같아진다', () => {
		for (const [x, y, h] of [[2, 2, 24], [15, 12, 13], [3, 14, 12], [9, 4, 20]]) for (let d = 0; d < 10; d++) {
			const b = box(normalize(paint(glyph(d), { x, y, h })));
			expect(Math.abs(b.size - 20)).toBeLessThanOrEqual(1);
			expect(Math.abs(b.x - 14)).toBeLessThan(0.25); expect(Math.abs(b.y - 14)).toBeLessThan(0.25);
		}
		/* 자료 자체의 무게중심도 14, 14 번째 칸이다 */
		const c = D.labels.map((_, i) => box(one(D, i)));
		expect(mean(c.map((q) => q.x))).toBeCloseTo(14, 1); expect(mean(c.map((q) => q.y))).toBeCloseTo(14, 1);
	});
	test('빈 그림은 비어 있고, 점 하나도 셈이 된다', () => {
		expect(normalize(new Float32Array(784)).every((v) => v === 0)).toBe(true);
		const dot = new Float32Array(784); dot[0] = 1;
		const n = normalize(dot);
		expect(n.every(Number.isFinite)).toBe(true); expect(Math.max(...n)).toBe(1);
	});
	test('이미 맞춰진 그림에 다시 써도 정확도가 그대로다', () => { expect(Math.abs(rate(cnn, normalize) - rate(cnn))).toBeLessThan(0.01); }, LONG);
});

describe('기울기 쓰기', () => {
	test('입력을 기울기 쪽으로 조금 밀면 정답의 확률이 떨어진다 (적대적 예제)', () => {
		let down = 0, flip = 0;
		for (let i = 0; i < 40; i++) {
			const img = one(D, i), y = D.labels[i], x = nn.param(img.slice(), [784]);
			nn.crossEntropy(cnn.graph(x).logits, [y]).backward();
			const adv = img.map((v, k) => Math.min(1, Math.max(0, v + 0.15 * Math.sign(x.grad![k]))));
			const a = cnn.forward(img), b = cnn.forward(adv);
			if (b.probs[y] < a.probs[y]) down++;
			if (argmax(b.probs) !== y) flip++;
		}
		console.log(`0.15 만큼 민 그림 40장 가운데 확률이 떨어진 것 ${down}, 답이 바뀐 것 ${flip}`);
		expect(down).toBeGreaterThanOrEqual(39);
	}, LONG);
	test('Grad-CAM: conv2 의 기울기는 고른 답마다 다르고, 다시 계산해도 같다', () => {
		const cam = (k: number) => { const g = cnn.graph(nn.tensor(one(D, 0), [784])); score(g.logits, k).backward(); const [C, H, W] = cnn.shapes.conv2, m = new Float32Array(H * W); for (let c = 0; c < C; c++) { let a = 0; for (let i = 0; i < H * W; i++) a += g.conv2.grad![c * H * W + i] / (H * W); for (let i = 0; i < H * W; i++) m[i] += a * g.conv2.data[c * H * W + i]; } return m.map((v) => Math.max(0, v)); };
		const a = cam(D.labels[0]), b = cam((D.labels[0] + 1) % 10);
		expect(Math.max(...a)).toBeGreaterThan(0); expect(a.some((v, i) => Math.abs(v - b[i]) > 1e-3)).toBe(true); expect([...cam(D.labels[0])]).toEqual([...a]);
		expect(cnn.params['conv1.w'].grad).toBeNull(); /* 가중치에는 기울기가 쌓이지 않는다 */
	});
});
test('한 장을 셈하는 시간', () => {
	const time = (f: () => void, n = 200) => { for (let i = 0; i < 30; i++) f(); const t = performance.now(); for (let i = 0; i < n; i++) f(); return ((performance.now() - t) / n).toFixed(2) + 'ms'; };
	const x = one(D, 1), back = () => { const g = cnn.graph(nn.tensor(x, [784])); score(g.logits, 1).backward(); };
	console.log(`합성곱 ${time(() => cnn.forward(x))}, 기울기까지 ${time(back)}, 완전연결 ${time(() => mlp.forward(x))}, normalize ${time(() => normalize(x))}. 가중치 ${cnn.count}, ${mlp.count}개`);
}, LONG);
