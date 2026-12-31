/*
  손글씨 그림(28×28칸)을 숫자 몇 개로 줄였다가 되살리는 신경망. 139번 오토인코더가 쓰고, 140번 VAE 와 141번 VQ-VAE 가 같은 층을 이어 쓴다.
  배우는 일은 tools/train/restore.py 가 미리 했고(MNIST 6만 장), 여기 있는 계산은 모두 이 브라우저가 한다. 한 장을 줄였다가 되살리는 데 1ms 안팎이 든다.

    const net = restorer(file);          // file: ae2.json 처럼 restore.py 가 적은 가중치
    const z = net.encode(img);           // 그림 784칸(0 빈 종이 … 1 먹) → 가운데 숫자 net.k 개. 배운 그림이면 거의 모두 0…1 안에 든다
    const out = net.decode(z);           // 가운데 숫자 → 되살린 그림 784칸 (0…1)

  이 폴더에 있는 것
    ae2.json … ae32.json   가운데 숫자가 2, 4, 8, 16, 32개인 오토인코더의 가중치. ae2.json 은 가운데가 숫자 두 개라 그대로 0…1 짜리 지도가 된다
    vae0.3.json … vae10.json  가운데 숫자가 32개인 VAE 의 가중치. 이름 뒤의 수가 모으는 세기고, 세기 0은 ae32.json 이 맡는다. encode 가 구름의 평균 32개와 로그 분산 32개를 이어 준다
    clouds.json            그 다섯 신경망을 시험 그림 1만 장과 무작위로 짚은 1만 자리에서 잰 값. ae32.json 의 가운데 숫자를 평균 0, 퍼짐 1인 눈금으로 옮기는 mean, std 도 여기 있다
    sheets.ts              넣어 볼 그림(저마다 다르게 쓴 숫자 네 장씩, 숫자가 아닌 그림)과 잡음, 크게 달라진 칸 세기
    fit.ts                 독자가 쓴 글씨를 배운 그림과 같은 크기와 자리로 맞추고 되돌리기
    Flow.svelte            넣은 그림 → 좁은 가운데 → 되살린 그림의 짜임. 가운데 알맹이만 바꾸어 쓴다
    Field.svelte           넣은 그림 → 네모난 가운데 → 되살린 그림의 짜임. 가운데가 지도처럼 크고 네모난 편이 Flow 대신 쓴다
    Dials.svelte           가운데 숫자를 막대로 보이고 끌어서 바꾸기

  층의 차례
    줄이기    합성곱 둘(28 → 14 → 7칸, 8장)  →  완전연결 둘(392 → 64 → k)
    되살리기  완전연결 둘(k → 64 → 392)  →  7×7칸 8장을 두 배로 늘리고 합성곱 둘(16장, 4장)  →  4장을 2×2칸씩 펴 놓아 28×28칸

  이어 쓰는 법
    VAE     가중치의 이름과 모양이 같으면 그대로 돈다. 줄이기가 평균 k개와 퍼짐 k개를 내게 배웠으면 encode 가 2k 개를 이어서 준다.
    VQ-VAE  grid(img) 가 7×7칸 8장(줄이기의 합성곱까지), paint(표) 가 7×7칸 8장에서 그림까지다. 완전연결 넷이 없는 파일이면 이 둘만 쓴다.
  층을 바꾸려면 conv, dense, relu, double, spread 를 골라 잇는다. 모두 Float32Array 를 받아 새것을 돌려준다.
*/
import { unpack, type Packed, type T } from '#kit/nn.ts';

/** 7×7칸짜리 표의 장 수와 한 변 */
export const MAPS = 8, GRID = 7;

/** 합성곱. x 는 n×n칸짜리 여러 장을 이어 놓은 것, w 는 [나가는 장, 들어오는 장, 세로, 가로]. 가장자리 밖은 0으로 본다. stride 가 2면 칸 수가 반으로 준다 */
export function conv(x: Float32Array, n: number, w: T, b: T, stride = 1): Float32Array {
	const [d, c, q] = w.shape, h = q >> 1, p = n + 2 * h, m = n / stride, W = w.data, B = b.data;
	const pad = new Float32Array(c * p * p), out = new Float32Array(d * m * m);
	for (let k = 0; k < c; k++) for (let y = 0; y < n; y++) pad.set(x.subarray((k * n + y) * n, (k * n + y + 1) * n), (k * p + y + h) * p + h);
	for (let o = 0; o < d; o++) for (let y = 0; y < m; y++) for (let i = 0; i < m; i++) {
		let s = B[o], a = o * c * q * q;
		for (let k = 0; k < c; k++) { let at = (k * p + y * stride) * p + i * stride; for (let r = 0; r < q; r++, at += p - q) for (let t = 0; t < q; t++) s += W[a++] * pad[at++]; }
		out[(o * m + y) * m + i] = s;
	}
	return out;
}
/** 완전연결. w 는 [나가는 수, 들어오는 수] */
export function dense(x: ArrayLike<number>, w: T, b: T): Float32Array {
	const [d, c] = w.shape, W = w.data, out = new Float32Array(d);
	for (let o = 0, a = 0; o < d; o++) { let s = b.data[o]; for (let i = 0; i < c; i++) s += W[a++] * x[i]; out[o] = s; }
	return out;
}
export const relu = (x: Float32Array): Float32Array => x.map((v) => (v > 0 ? v : 0));
/** 칸 하나를 2×2칸으로 늘린다 */
export function double(x: Float32Array, n: number): Float32Array {
	const c = x.length / (n * n), m = 2 * n, out = new Float32Array(c * m * m);
	for (let k = 0; k < c; k++) for (let y = 0; y < m; y++) for (let i = 0; i < m; i++) out[(k * m + y) * m + i] = x[(k * n + (y >> 1)) * n + (i >> 1)];
	return out;
}
/** 네 장의 같은 칸을 2×2칸으로 펴 놓고, 시그모이드로 0…1 의 먹으로 바꾼다 */
export function spread(x: Float32Array, n: number): Float32Array {
	const m = 2 * n, out = new Float32Array(m * m);
	for (let y = 0; y < m; y++) for (let i = 0; i < m; i++) out[y * m + i] = 1 / (1 + Math.exp(-x[((((y & 1) << 1) | (i & 1)) * n + (y >> 1)) * n + (i >> 1)]));
	return out;
}

type Name = 'c1' | 'c2' | 'f1' | 'f2' | 'f3' | 'f4' | 'c3' | 'c4';
export interface Restorer {
	/** 가운데 숫자의 수 */
	k: number;
	/** 가중치의 수 */
	count: number;
	encode(img: ArrayLike<number>): Float32Array;
	decode(z: ArrayLike<number>): Float32Array;
	/** 그림 → 7×7칸 8장 (ReLU 를 지난 값, 장마다 이어서 392개) */
	grid(img: ArrayLike<number>): Float32Array;
	/** 7×7칸 8장 → 그림 */
	paint(map: Float32Array): Float32Array;
	params: Record<string, T>;
}
export function restorer(file: unknown): Restorer {
	const p = unpack(file as Packed), w = (n: Name) => p[n + '.w'], b = (n: Name) => p[n + '.b'];
	const grid = (img: ArrayLike<number>) => relu(conv(relu(conv(Float32Array.from(img), 28, w('c1'), b('c1'), 2)), 14, w('c2'), b('c2'), 2));
	const paint = (map: Float32Array) => spread(conv(relu(conv(double(map, GRID), 14, w('c3'), b('c3'))), 14, w('c4'), b('c4')), 14);
	return {
		params: p, k: p['f3.w']?.shape[1] ?? 0, count: Object.values(p).reduce((s, t) => s + t.n, 0), grid, paint,
		encode: (img) => dense(relu(dense(grid(img), w('f1'), b('f1'))), w('f2'), b('f2')),
		decode: (z) => paint(relu(dense(relu(dense(z, w('f3'), b('f3'))), w('f4'), b('f4'))))
	};
}
