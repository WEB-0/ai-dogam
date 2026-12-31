/* 어느 브라우저에서나 마지막 자리까지 같은 값이 나오는 sin, cos, exp, log 와 정규 난수.
   Math.sin 따위는 마지막 자리를 브라우저마다 다르게 내도 된다. 막대 세우기에서는 그 작은 차이가 판을 거듭하며 커져서, 같은 씨앗으로 배워도 몇십 판 뒤에는 다른 그래프가 나온다.
   여기서는 어디서나 값이 똑같은 셈(더하기, 곱하기, 나누기, 제곱근)만 쓴다. 배우는 계산에는 Math 대신 이것을 쓴다(** 도 쓰지 않는다). */
import type { Rng } from '../../kit/rng.ts';

const TAU = 2 * Math.PI;
export function sin(x: number): number {
	x -= TAU * Math.round(x / TAU);
	const y = x * x; let s = 1;
	for (let k = 26; k >= 2; k -= 2) s = 1 - (s * y) / (k * (k + 1));
	return x * s;
}
export function cos(x: number): number {
	x -= TAU * Math.round(x / TAU);
	const y = x * x; let s = 1;
	for (let k = 27; k >= 1; k -= 2) s = 1 - (s * y) / (k * (k + 1));
	return s;
}
/** −700…700 밖은 그 끝의 값으로 본다 */
export function exp(x: number): number {
	x = x > 700 ? 700 : x < -700 ? -700 : x;
	const k = Math.round(x / Math.LN2), r = x - k * 0.6931471803691238 - k * 1.9082149292705877e-10;
	let s = 1, b = k < 0 ? 0.5 : 2;
	for (let i = 14; i >= 1; i--) s = 1 + (s * r) / i;
	for (let n = Math.abs(k); n > 0; n >>= 1) { if (n & 1) s *= b; b *= b; }
	return s;
}
export function log(x: number): number {
	if (!(x > 0) || x === Infinity) return x === 0 ? -Infinity : x > 0 ? Infinity : NaN;
	let k = 0;
	while (x > Math.SQRT2) { x /= 2; k++; }
	while (x < Math.SQRT1_2) { x *= 2; k--; }
	const t = (x - 1) / (x + 1), y = t * t; let s = 0;
	for (let i = 23; i >= 1; i -= 2) s = 1 / i + y * s;
	return 2 * t * s + k * Math.LN2;
}
/** 평균 0, 표준편차 1 인 정규 난수 */
export const normal = (r: Rng) => { const u = 1 - r.next(), v = r.next(); return Math.sqrt(-2 * log(u)) * cos(TAU * v); };
