/* 28×28 칸에 붓으로 긋기. 그림판(Pad.svelte)과 검사가 같은 붓과 같은 본보기를 쓴다. */
import { clamp } from '#kit/math.ts';

/** 그림 한 변의 칸 수 */
export const SIDE = 28;
/** 붓의 반지름(칸). 이 거리에서 먹이 절반으로 옅어진다 */
export const BRUSH = 1.3;

/** (x0, y0)에서 (x1, y1)까지 긋는다. 좌표는 칸 단위의 소수(왼쪽 위가 0, 0)이고, img 를 바로 고친다 */
export function stroke(img: Float32Array, x0: number, y0: number, x1: number, y1: number, r = BRUSH, soft = 0.7): void {
	const dx = x1 - x0, dy = y1 - y0, len = dx * dx + dy * dy, R = r + soft;
	const l = Math.max(0, Math.floor(Math.min(x0, x1) - R)), e = Math.min(SIDE - 1, Math.floor(Math.max(x0, x1) + R));
	const t = Math.max(0, Math.floor(Math.min(y0, y1) - R)), b = Math.min(SIDE - 1, Math.floor(Math.max(y0, y1) + R));
	for (let y = t; y <= b; y++) for (let x = l; x <= e; x++) {
		const px = x + 0.5 - x0, py = y + 0.5 - y0, k = len ? clamp((px * dx + py * dy) / len, 0, 1) : 0;
		const v = clamp((R - Math.hypot(px - k * dx, py - k * dy)) / (2 * soft), 0, 1), i = y * SIDE + x;
		if (v > img[i]) img[i] = v;
	}
}

export type Point = readonly [x: number, y: number];
/** 획의 목록. 획마다 지나가는 점이 차례로 들어 있다 */
export type Strokes = readonly (readonly Point[])[];

/*
  본보기 숫자. 숫자마다 쓰는 버릇이 다른 세 가지를 직접 적었다 (MNIST 에서 베낀 것이 아니다).
  좌표는 100×100 상자이고 점 사이는 매끄러운 곡선으로 잇는다. 같은 점을 두 번 적으면 거기서 꺾인다.
*/
const G: readonly (readonly string[])[] = [
	['52 2,30 12,18 38,20 68,34 92,54 98,74 86,84 60,80 28,66 8,50 2', '62 0,40 14,28 42,28 74,42 98,60 92,74 66,78 34,70 8,58 1', '70 12,48 2,26 16,14 48,20 80,44 98,72 90,88 58,82 24,60 4'],
	['50 0,50 100', '28 22,28 22,54 0,54 0,54 100', '30 20,30 20,52 2,52 2,50 98/24 98,80 98'],
	['20 24,30 6,52 0,74 12,76 34,58 60,36 82,16 98,16 98,84 98', '18 22,34 4,60 2,76 22,68 48,46 74,22 94,14 86,28 78,50 90,68 98,86 90', '14 16,30 4,62 0,80 10,72 34,18 98,18 98,88 94'],
	['20 12,42 0,68 6,74 26,60 42,40 47,40 47,66 52,82 72,72 92,46 100,18 88', '18 3,18 3,76 3,76 3,42 42,42 42,68 46,82 68,72 90,46 100,18 90', '24 8,50 0,72 14,68 36,44 46,44 46,74 56,78 82,54 98,20 92'],
	['30 2,24 34,16 62,16 62,88 60/66 30,64 100', '62 100,62 100,62 0,62 0,12 66,12 66,90 66', '26 4,20 30,22 54,44 58,74 50/78 2,72 48,66 100'],
	['26 4,26 4,22 44,22 44,48 36,74 48,80 72,66 94,40 100,16 90/26 4,78 4', '78 4,78 4,28 5,28 5,24 42,24 42,54 38,78 56,74 86,48 99,18 92', '74 6,48 4,30 12,28 34,48 46,70 58,74 80,56 98,20 92'],
	['66 2,40 18,24 46,20 74,34 96,58 98,76 80,70 60,48 54,26 66', '58 0,38 30,26 60,28 88,48 100,68 88,68 68,50 60,30 70', '74 8,50 6,26 28,16 62,28 92,56 99,80 82,78 58,54 48,28 58,18 72'],
	['16 4,16 4,82 4,82 4,56 48,40 100', '16 6,16 6,82 4,82 4,60 46,46 100/34 50,78 48', '18 30,18 30,18 6,18 6,80 6,80 6,74 40,60 100'],
	['74 14,52 0,28 10,28 30,50 46,74 62,78 84,54 100,26 88,24 66,48 48,72 32,74 14', '50 0,30 10,30 32,50 44,70 32,70 10,50 0/50 44,24 58,22 84,50 100,78 84,76 58,50 44', '68 8,46 0,30 14,38 36,60 54,70 78,52 98,28 90,26 68,48 48,68 30,68 8'],
	['74 22,54 4,30 10,20 30,32 50,54 50,72 34,76 14,76 14,74 60,70 100', '72 18,50 2,28 14,24 36,44 50,66 40,74 18,74 18,76 56,64 88,40 100,20 90', '70 26,56 6,34 8,24 28,36 46,58 42,72 14,72 14,46 100']
];
const parse = (s: string): Strokes => s.split('/').map((p) => p.split(',').map((q) => { const [x, y] = q.split(' '); return [Number(x) / 100, Number(y) / 100] as const; }));

/** 숫자마다 몇 가지 본보기가 있나 */
export const STYLES = 3;
/** 본보기 숫자의 획 (0…1 상자). style 은 0…2 */
export const glyph = (digit: number, style = 0): Strokes => parse(G[digit][style % STYLES]);

/** 점 사이를 매끄럽게 잇는다 (캣멀-롬 곡선) */
export function smooth(p: readonly Point[], n = 8): Point[] {
	if (p.length < 3) return p.slice();
	const out: Point[] = [p[0]];
	for (let i = 0; i < p.length - 1; i++) {
		const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)];
		if (b[0] === c[0] && b[1] === c[1]) continue;
		for (let k = 1; k <= n; k++) {
			const t = k / n, f = (j: 0 | 1) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
			out.push([f(0), f(1)]);
		}
	}
	return out;
}
/** 획을 그림으로 칠한다. 상자의 왼쪽 위 (x, y)와 높이 h(칸), 가로 비율 */
export function paint(s: Strokes, { x = 6, y = 3, h = 22, wide = 0.72, r = BRUSH } = {}): Float32Array {
	const img = new Float32Array(SIDE * SIDE), X = (p: Point) => x + p[0] * h * wide, Y = (p: Point) => y + p[1] * h;
	for (const line of s) {
		const p = smooth(line);
		if (p.length === 1) stroke(img, X(p[0]), Y(p[0]), X(p[0]), Y(p[0]), r);
		for (let i = 1; i < p.length; i++) stroke(img, X(p[i - 1]), Y(p[i - 1]), X(p[i]), Y(p[i]), r);
	}
	return img;
}
