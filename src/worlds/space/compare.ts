/*
  두 그림이 얼마나 다른지. 그림은 모두 화소마다 RGBA 네 칸(0…255)이고 크기가 같다.
    differ(a, b)   색이 뚜렷이 다른 화소를 찾는다. share 는 모형이 그려진 화소 가운데 다른 화소의 비율(0…1)
    psnr(a, b)     논문에서 쓰는 잣대(dB). 클수록 닮았다. 30이면 비슷하고 20이면 한눈에 다르다
*/
import { BACKDROP } from './scene.ts';

/** 빨강·초록·파랑의 차이를 합친 거리가 이보다 크면 뚜렷이 다르다고 본다. 세 색이 저마다 12%쯤 다를 때다 */
export const PLAIN = 0.2;
const WALL = BACKDROP.map((v) => v * 255), apart2 = (r: number, g: number, b: number) => r * r + g * g + b * b;

export interface Gap { /** 다른 화소는 255 */ mask: Uint8Array; share: number }
export function differ(a: Uint8ClampedArray, b: Uint8ClampedArray): Gap {
	const n = a.length / 4, mask = new Uint8Array(n), big = (PLAIN * 255) ** 2, bare = (0.06 * 255) ** 2;
	let wrong = 0, seen = 0;
	for (let i = 0; i < n; i++) {
		const o = 4 * i, d = apart2(a[o] - b[o], a[o + 1] - b[o + 1], a[o + 2] - b[o + 2]);
		if (d > big) { mask[i] = 255; wrong++; seen++; continue; }
		if (apart2(a[o] - WALL[0], a[o + 1] - WALL[1], a[o + 2] - WALL[2]) > bare || apart2(b[o] - WALL[0], b[o + 1] - WALL[1], b[o + 2] - WALL[2]) > bare) seen++;
	}
	return { mask, share: seen ? wrong / seen : 0 };
}
export function psnr(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
	let s = 0;
	for (let i = 0; i < a.length; i++) if (i % 4 < 3) s += (a[i] - b[i]) ** 2;
	return -10 * Math.log10(s / ((a.length / 4) * 3) / 255 ** 2);
}
