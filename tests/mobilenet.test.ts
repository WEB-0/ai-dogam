/* MobileNet 편. 곱셈의 수는 한 번씩 세어 견주고, 두 모델의 점수는 PyTorch 가 낸 값(tests/fixtures/mobilenet.json)과 견준다. */
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import * as nn from '../src/kit/nn.ts';
import { rng } from '../src/kit/rng.ts';
import { glyph, paint, STYLES } from '../src/worlds/digits/brush.ts';
import { digits28, one } from '../src/worlds/digits/data.ts';
import { bill, BODY, cost, FIRST, INPUTS, K, loadFull, loadSplit, mix, ratio, scan, split, whole } from '../src/sims/mobilenet/algo.ts';
import { accuracy, still_shift } from '../src/sims/mobilenet/measured.ts';
import { STILL } from '../src/sims/cnn/algo.ts';

const ref = JSON.parse(readFileSync('tests/fixtures/mobilenet.json', 'utf8')) as { labels: number[]; images: number[][]; full: number[][]; split: number[][] };
const full = loadFull(), parted = loadSplit(), top = (p: ArrayLike<number>) => { let b = 0; for (let i = 1; i < p.length; i++) if (p[i] > p[b]) b = i; return b; };

/** 곱할 때마다 하나씩 세는 합성곱. 빈 가장자리는 0으로 채워 곱한다 */
let times = 0;
const mul = (a: number, b: number) => { times++; return a * b; };
function slow(x: number[], C: number, S: number, w: number[], O: number, k: number, stride: number, each: boolean) {
	const pad = k >> 1, T = Math.floor((S + 2 * pad - k) / stride) + 1, at = (c: number, y: number, q: number) => (y < 0 || q < 0 || y >= S || q >= S ? 0 : x[(c * S + y) * S + q]), out: number[] = [];
	for (let o = 0; o < O; o++) for (let y = 0; y < T; y++) for (let q = 0; q < T; q++) {
		let s = 0;
		for (let c = 0; c < (each ? 1 : C); c++) for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) s += mul(w[((o * (each ? 1 : C) + c) * k + i) * k + j], at(each ? o : c, y * stride + i - pad, q * stride + j - pad));
		out.push(s);
	}
	return out;
}
const some = (n: number, r = rng(7)) => Array.from({ length: n }, () => r.next() * 2 - 1);

describe('곱셈 세기', () => {
	test('한 점에서: 만들 그림 1~32장 모두 하나씩 센 것과 같다', () => {
		for (let n = 1; n <= 32; n++) {
			/* 3×3 그림의 가운데 점 하나만 */
			const x = some(INPUTS * 9);
			times = 0; for (let o = 0; o < n; o++) for (let i = 0; i < INPUTS * 9; i++) mul(x[i], o); expect(whole(n)).toBe(times);
			times = 0; const mid: number[] = []; for (let c = 0; c < INPUTS; c++) { let s = 0; for (let i = 0; i < 9; i++) s += mul(x[c * 9 + i], i); mid.push(s); } expect(scan()).toBe(times);
			for (let o = 0; o < n; o++) for (let c = 0; c < INPUTS; c++) mul(mid[c], o); expect(split(n)).toBe(times); expect(mix(n)).toBe(times - scan());
			expect(split(n) / whole(n)).toBeCloseTo(ratio(n), 12);
			for (const m of [3, 16, 512]) expect(split(n, m) / whole(n, m)).toBeCloseTo(ratio(n), 12);
		}
	});
	test('숫자 읽기 모델 전체: 층을 하나씩 돌며 센 것과 같다', () => {
		for (const isSplit of [false, true]) {
			times = 0; let x = slow(some(784), 1, 28, some(FIRST.out * 9), FIRST.out, K, 2, false), S: number = FIRST.side;
			for (const [m, n, stride, side] of BODY) {
				if (isSplit) { x = slow(x, m, S, some(m * 9), m, 3, stride, true); x = slow(x, m, side, some(m * n), n, 1, 1, false); } else x = slow(x, m, S, some(m * n * 9), n, 3, stride, false);
				S = side; expect(x.length).toBe(n * side * side);
			}
			for (let i = 0; i < BODY[2][1] * 10; i++) mul(1, 1);
			expect(cost(isSplit)).toBe(times); const q = bill(isSplit); expect(q.whole + q.scan + q.mix).toBe(times); if (!isSplit) expect(q.scan + q.mix).toBe(0);
		}
		console.log(cost(false), cost(true), (cost(false) / cost(true)).toFixed(3));
	});
	test('글에 쓴 숫자', () => {
		expect([whole(1), split(1), whole(32), split(32)]).toEqual([72, 80, 2304, 328]);
		expect(1 / ratio(32)).toBeCloseTo(7.02, 2); expect(1 / ratio(1024)).toBeGreaterThan(8.9); expect(1 / ratio(1e9)).toBeLessThan(9);
		expect((cost(false) / cost(true)).toFixed(1)).toBe('5.5');
	});
});

test('쪼갠 합성곱은 보통 합성곱의 특별한 경우다: 필터를 곱으로 묶을 수 있을 때 결과가 같다', () => {
	const r = rng(3), v = (n: number) => Float32Array.from({ length: n }, () => r.next() * 2 - 1), M = 8, N = 16, x = nn.tensor(v(M * 81), [1, M, 9, 9]), s = v(M * 9), m = v(N * M);
	const w = new Float32Array(N * M * 9); for (let o = 0; o < N; o++) for (let c = 0; c < M; c++) for (let i = 0; i < 9; i++) w[(o * M + c) * 9 + i] = m[o * M + c] * s[c * 9 + i];
	const a = nn.conv2d(x, nn.tensor(w, [N, M, 3, 3]), null, { pad: 1 }).data, b = nn.conv2d(nn.conv2d(x, nn.tensor(s, [M, 1, 3, 3]), null, { pad: 1, groups: M }), nn.tensor(m, [N, M, 1, 1]), null).data;
	expect(Math.max(...a.map((q, i) => Math.abs(q - b[i])))).toBeLessThan(1e-5);
});

describe('배운 두 모델', () => {
	test('점수가 PyTorch 와 같다', () => { let worst = 0; for (const [m, want] of [[full, ref.full], [parted, ref.split]] as const) ref.images.forEach((im, i) => m.read(im.map((v) => v / 15)).logits.forEach((v, k) => (worst = Math.max(worst, Math.abs(v - want[i][k]))))); console.log('가장 큰 차이', worst); expect(worst).toBeLessThan(2e-4); });
	test('시험 그림에서 맞힌 비율이 적어 둔 값과 맞는다', () => {
		const D = digits28(), n = D.n, hit = [full, parted].map((m) => { let h = 0; for (let i = 0; i < n; i++) if (top(m.read(one(D, i)).probs) === D.labels[i]) h++; return h / n; });
		console.log(`시험 그림 ${n}장`, hit, accuracy.full.shown, accuracy.split.shown);
		[accuracy.full.shown, accuracy.split.shown].forEach((p, k) => expect(Math.abs(hit[k] - p)).toBeLessThan(4 * Math.sqrt((p * (1 - p)) / n)));
	}, 60000);
	test('보통 모델이 씨앗마다 쪼갠 모델보다 잘 맞힌다', () => expect(accuracy.full.low).toBeGreaterThan(accuracy.split.high));
	test('본보기 숫자를 읽는다', () => { const c = [full, parted].map((m) => { let h = 0; for (let d = 0; d < 10; d++) for (let s = 0; s < STYLES; s++) if (top(m.read(paint(glyph(d, s))).probs) === d) h++; return h; }); console.log('본보기 30개 가운데', c, [full, parted].map((m) => Array.from({ length: 10 }, (_, d) => top(m.read(paint(glyph(d))).probs)).join(''))); expect(Math.min(...c)).toBeGreaterThan(24); });
});

test('CNN 편의 점선은 여기서 잰 값이다', () => expect([...STILL]).toEqual([...still_shift]));
