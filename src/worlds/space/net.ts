/*
  장면 하나를 담은 작은 신경망(NeRF). 자리 (x, y, z) 를 넣으면 그 자리가 얼마나 막혀 있는지와 무슨 색인지를 답한다.
  자리 → 사인·코사인 여섯 단(39개) → 64칸 × 4층 → 숫자 4개. 모두 15,300개의 숫자다. 사진만 보고 미리 배웠다(tools/train/space_nerf.py).
  빛줄기 하나의 색: 줄기를 따라 여러 자리에 묻고, 앞에서부터 막힌 만큼 색을 더한다.

    const net = open(weights['8']);          // 사진 8장으로 배운 신경망
    beam(net, orbit(pose), 0.5, 0.5)         // 그림 한가운데의 빛줄기: 2 mm마다의 막힌 정도와 색, 다 더한 색
    ask(net, xyz, n)                         // 자리 n 곳에 바로 묻기
    trace(net, orbit(pose), w, h, out)       // 화소마다 신경망에 바로 물어 그리기. 느리다(320×256 에 몇 초). 빠른 그림은 volume.ts
*/
import { unpack, type Packed } from '#kit/nn.ts';
import { conv, grid } from '../scene/fast.ts';
import { rayAt, type Cam } from './camera.ts';
import { BACKDROP, BOUNDS } from './scene.ts';

export interface Net { w: Float32Array[]; b: Float32Array[] }
const LEVELS = 6, INPUT = 3 + 6 * LEVELS;
export const DENSE = 20;
export const NUMBERS = 15300;

export function open(p: Packed): Net {
	const t = unpack(p), n = Object.keys(p).length / 2, k = Array.from({ length: n }, (_, i) => i);
	return { w: k.map((i) => t['w' + i].data), b: k.map((i) => t['b' + i].data) };
}

/** 자리 n 곳을 한꺼번에 묻는다. xyz 는 [x…, y…, z…]. 답은 [막힌 정도의 날값…, 빨강…, 초록…, 파랑…] */
export function ask(net: Net, xyz: Float32Array, n: number): Float32Array {
	const a = new Float32Array(INPUT * n);
	for (let c = 0; c < 3; c++) {
		const mid = c === 2 ? 0.36 : 0;
		for (let i = 0; i < n; i++) {
			const q = (xyz[c * n + i] - mid) / 1.04;
			a[c * n + i] = q;
			/* 두 배각 공식으로 한 단씩 올라간다 */
			let s = Math.sin(Math.PI * q), o = Math.cos(Math.PI * q);
			for (let l = 0; l < LEVELS; l++) { const k = 3 + c * LEVELS + l; a[k * n + i] = s; a[(k + 3 * LEVELS) * n + i] = o; const t = 2 * s * o; o = 1 - 2 * s * s; s = t; }
		}
	}
	let g = grid(a, INPUT, 1, n);
	net.w.forEach((w, i) => { g = conv(g, { w, b: net.b[i], k: 1, stride: 1, dil: 1, relu: i < net.w.length - 1 }); });
	return g.data;
}
/** 막힌 정도의 날값 → 빛이 길이 1을 갈 때 막히는 세기 (언제나 0보다 크다) */
export const dense = (raw: number) => DENSE * (raw > 20 ? raw : Math.log1p(Math.exp(raw)));
export const tint = (raw: number) => 1 / (1 + Math.exp(-raw));

/** 빛줄기가 모형을 감싼 상자와 둥근 기둥 안을 지나는 구간. 지나지 않으면 null */
export function span(e: ArrayLike<number>, d: ArrayLike<number>): [number, number] | null {
	let a = 0, b = Infinity;
	for (let i = 0; i < 3; i++) {
		const v = Math.abs(d[i]) < 1e-9 ? 1e-9 : d[i], p = (BOUNDS.lo[i] - e[i]) / v, q = (BOUNDS.hi[i] - e[i]) / v;
		a = Math.max(a, Math.min(p, q)); b = Math.min(b, Math.max(p, q));
	}
	const A = d[0] * d[0] + d[1] * d[1], B = e[0] * d[0] + e[1] * d[1], D = B * B - A * (e[0] * e[0] + e[1] * e[1] - 1.02 ** 2);
	if (D <= 0) return null;
	const s = Math.sqrt(D);
	a = Math.max(a, (-B - s) / A); b = Math.min(b, (-B + s) / A);
	return b > a ? [a, b] : null;
}

/** 빛줄기 위의 한 자리 */
export interface Stop { /** 카메라에서의 거리 */ t: number; /** 여기서 막히는 비율 0…1 */ a: number; /** 여기까지 와 닿은 빛의 비율 */ left: number; c: readonly [number, number, number] }
export interface Beam { stops: Stop[]; /** 다 더한 색 */ color: [number, number, number]; /** 끝까지 막히지 않고 남은 빛의 비율 */ rest: number; /** 빛의 절반이 막힌 거리. 절반이 그냥 지나가면 null */ half: number | null; from: number; to: number }
/** 빛줄기에서 신경망에 묻는 간격. 2 mm */
export const PACE = 0.02;

/** 그림의 한 점 (가로 0…1, 세로 0…1) 에서 나간 빛줄기를 따라 묻고 색 하나를 만든다 */
export function beam(net: Net, cam: Cam, sx: number, sy: number, gap = PACE): Beam {
	const d = rayAt(cam, sx, sy), s = span(cam.e, d), stops: Stop[] = [], color: [number, number, number] = [0, 0, 0];
	let rest = 1, half: number | null = null;
	if (s) {
		const n = Math.max(1, Math.floor((s[1] - s[0]) / gap)), p = new Float32Array(3 * n);
		for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) p[c * n + i] = cam.e[c] + d[c] * (s[0] + (i + 0.5) * gap);
		const v = ask(net, p, n);
		for (let i = 0; i < n; i++) {
			const a = 1 - Math.exp(-dense(v[i]) * gap), c = [tint(v[n + i]), tint(v[2 * n + i]), tint(v[3 * n + i])] as const, t = s[0] + (i + 0.5) * gap;
			stops.push({ t, a, left: rest, c });
			for (let k = 0; k < 3; k++) color[k] += rest * a * c[k];
			rest *= 1 - a;
			if (half === null && rest < 0.5) half = t;
		}
	}
	for (let k = 0; k < 3; k++) color[k] += rest * BACKDROP[k];
	return { stops, color, rest, half, from: s?.[0] ?? 0, to: s?.[1] ?? 0 };
}

/** 화소마다 신경망에 바로 물어 그린다. 빛줄기마다 n 곳. out 은 RGBA 네 칸(0…255). y0…y1 줄만 그릴 수 있다. 물은 횟수를 돌려준다 */
export function trace(net: Net, cam: Cam, w: number, h: number, out: Uint8ClampedArray, n = 96, y0 = 0, y1 = h): number {
	const LOT = 6, p = new Float32Array(3 * n * LOT);
	let asked = 0;
	for (let y = y0; y < y1; y++) for (let x0 = 0; x0 < w; x0 += LOT) {
		const m = Math.min(LOT, w - x0), gaps = new Float64Array(m);
		for (let j = 0; j < m; j++) {
			const d = rayAt(cam, (x0 + j + 0.5) / w, (y + 0.5) / h), s = span(cam.e, d);
			gaps[j] = s ? (s[1] - s[0]) / n : 0;
			for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) p[c * n * LOT + j * n + i] = s ? cam.e[c] + d[c] * (s[0] + (i + 0.5) * gaps[j]) : 0;
		}
		const v = gaps.some((g) => g > 0) ? ask(net, p, n * LOT) : null, N = n * LOT;
		if (v) asked += n * m;
		for (let j = 0; j < m; j++) {
			const o = (y * w + x0 + j) * 4, q = [0, 0, 0];
			let rest = 1;
			if (v && gaps[j]) for (let i = j * n; i < (j + 1) * n && rest > 1e-3; i++) { const a = rest * (1 - Math.exp(-dense(v[i]) * gaps[j])); for (let c = 0; c < 3; c++) q[c] += a * tint(v[(c + 1) * N + i]); rest -= a; }
			for (let c = 0; c < 3; c++) out[o + c] = 255 * (q[c] + rest * BACKDROP[c]);
			out[o + 3] = 255;
		}
	}
	return asked;
}


