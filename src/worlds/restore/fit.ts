/*
  직접 쓴 글씨를 신경망이 배운 그림과 같은 크기와 자리로 맞추고, 되살린 그림은 쓴 자리로 되돌린다.
  배운 그림은 모두 글씨의 긴 쪽이 20칸이고 무게중심이 한가운데(15번째 칸)에 있다. MNIST 를 만든 이들이 그렇게 맞추어 두었다.

    const f = fit(img);                                  // 빈 종이면 null
    const out = f ? back(net.decode(net.encode(into(img, f))), f) : net.decode(net.encode(img));
*/
import { SIDE } from '../digits/brush.ts';

/** k 배로 키우고, 글씨의 무게중심 (cx, cy) 를 한가운데로 옮긴다 */
export interface Fit { k: number; cx: number; cy: number }
const MID = 14.5;

export function fit(img: ArrayLike<number>): Fit | null {
	let l = SIDE, r = -1, t = SIDE, b = -1, m = 0, cx = 0, cy = 0;
	for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
		const v = img[y * SIDE + x];
		m += v; cx += v * (x + 0.5); cy += v * (y + 0.5);
		if (v > 0.1) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); }
	}
	/* 점 하나처럼 아주 작은 그림은 2.5배까지만 키운다 */
	return r < 0 ? null : { k: Math.min(2.5, 20 / Math.max(r - l + 1, b - t + 1)), cx: cx / m, cy: cy / m };
}
/** 새 그림의 (x, y) 에 원래 그림의 (a·x + u, a·y + v) 를 옮겨 놓는다. 칸 하나를 4×4 로 잘게 나누어 읽고 평균 낸다 */
function move(img: ArrayLike<number>, a: number, u: number, v: number): Float32Array {
	const out = new Float32Array(SIDE * SIDE), S = 4, at = (x: number, y: number) => (x < 0 || y < 0 || x >= SIDE || y >= SIDE ? 0 : img[y * SIDE + x]);
	for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
		let s = 0;
		for (let i = 0; i < S; i++) for (let j = 0; j < S; j++) {
			const p = a * (x + (j + 0.5) / S) + u - 0.5, q = a * (y + (i + 0.5) / S) + v - 0.5, x0 = Math.floor(p), y0 = Math.floor(q), fx = p - x0, fy = q - y0;
			s += (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
		}
		out[y * SIDE + x] = s / (S * S);
	}
	return out;
}
/** 쓴 그림 → 배운 그림과 같은 크기와 자리. 줄이거나 키우면서 옅어진 먹은 다시 짙게 한다 */
export function into(img: ArrayLike<number>, f: Fit): Float32Array {
	const out = move(img, 1 / f.k, f.cx - MID / f.k, f.cy - MID / f.k), top = out.reduce((a, v) => Math.max(a, v), 0);
	return top > 0 ? out.map((v) => v / top) : out;
}
/** 맞춘 자리의 그림 → 쓴 자리 */
export const back = (img: ArrayLike<number>, f: Fit): Float32Array => move(img, f.k, MID - f.cx * f.k, MID - f.cy * f.k);
