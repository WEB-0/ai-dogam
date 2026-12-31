/*
  140번 VAE. 모으는 세기만 다르게 배운 신경망 다섯 개에 같은 그림을 넣고, 그 그림이 놓인 자리의 둘레를 지도로 펼친다. 층의 계산은 src/worlds/restore/net.ts 에 있다.

  신경망: 세기 0은 139번 오토인코더(ae32.json) 그대로다. 배운 그림을 되풀이해 본 횟수는 세기의 차례대로 14, 14, 14, 10, 8바퀴다. 나머지는 줄이기가 숫자 64개를 낸다. 앞의 32개가 구름의 평균, 뒤의 32개가 퍼짐을 제곱한 것의 로그다.
  눈금: 어느 신경망이든 가운데 숫자마다 평균 0, 퍼짐 1인 눈금으로 다룬다. 오토인코더는 배운 그림 6만 장에서 나온 평균과 퍼짐(clouds.json)으로 맞춘다.
  지도: 가운데 숫자가 32개라 온 지도는 32방향으로 펼쳐져 있다. 종이에는 넣은 그림의 자리를 한가운데 두고, 무작위로 뽑은 숫자 두 묶음(right, up) 쪽으로만 펼친다.
        한가운데 (0, 0) 은 넣은 그림의 자리 그대로이고, 변(가로나 세로가 ±1)에서는 넣은 그림이 하나도 남지 않고 무작위 숫자만 남는다.
        섞은 뒤에 크기를 맞추므로, 변에 놓인 자리는 어느 곳이든 평균 0, 퍼짐 1인 정규분포에서 뽑은 숫자 32개와 같다.
*/
import { rng } from '../../kit/rng.ts';
import { restorer } from '../../worlds/restore/net.ts';
import { differ } from '../../worlds/restore/sheets.ts';
import measured from '../../worlds/restore/clouds.json';
import auto from '../../worlds/restore/measured.json';
import a32 from '../../worlds/restore/ae32.json';
import v03 from '../../worlds/restore/vae0.3.json';
import v1 from '../../worlds/restore/vae1.json';
import v3 from '../../worlds/restore/vae3.json';
import v10 from '../../worlds/restore/vae10.json';

/** 가운데 숫자의 수 */
export const K = 32;
/** 모으는 세기 */
export const FORCE = [0, 0.3, 1, 3, 10] as const;
export const nets = [a32, v03, v1, v3, v10].map(restorer);

export interface Rates { read: number; cells: number; far: number | null; same: number; apart: number; cover: number; used: number[] }
/** 시험 그림 1만 장과 무작위로 짚은 1만 자리에서 잰 값. 세기의 차례대로 */
export const rates: readonly Rates[] = FORCE.map((b) => (measured.net as Record<string, Rates>)[String(b)]);
export const original = measured.same;
/** 가운데 숫자가 두 개뿐인 오토인코더에서 무작위로 짚은 그림을 둘이 같은 숫자로 읽은 비율 */
export const narrow = (measured.narrow as Record<string, number>)['2'];
/** 그 오토인코더에서 넣은 그림이 제 숫자로 되살아난 비율 (139번과 같은 값) */
export const tight = auto.ae['2'].read;
const { mean, std } = measured.net['0'];

/** 그림 한 장이 차지하는 자리. m 이 한가운데, s 가 숫자마다의 퍼짐이다. 오토인코더는 퍼짐이 0이라 점 하나다 */
export interface Cloud { m: Float32Array; s: Float32Array }
export function cloudOf(j: number, img: ArrayLike<number>): Cloud {
	const h = nets[j].encode(img);
	return j ? { m: h.slice(0, K), s: h.slice(K).map((l) => Math.exp(l / 2)) } : { m: h.map((v, i) => (v - mean[i]) / std[i]), s: new Float32Array(K) };
}
/** 숫자 32개에서 그림을 되살린다 */
export const revive = (j: number, z: Float32Array): Float32Array => nets[j].decode(j ? z : z.map((v, i) => v * std[i] + mean[i]));

/** 지도의 가로와 세로가 될 무작위 숫자 두 묶음 */
export interface Ways { right: Float32Array; up: Float32Array }
export function waysOf(seed: number): Ways {
	const r = rng(seed), one = () => Float32Array.from({ length: K }, () => r.normal());
	return { right: one(), up: one() };
}
/** 지도의 (x, y) 에 놓인 숫자 32개 */
export function place(m: Float32Array, w: Ways, x: number, y: number): Float32Array {
	const c = 1 - Math.max(Math.abs(x), Math.abs(y)), n = Math.hypot(c, x, y);
	return m.map((v, i) => (c * v + x * w.right[i] + y * w.up[i]) / n);
}
/** 왼쪽 위부터 n×n 칸의 자리 */
export const spots = (n: number): (readonly [number, number])[] => Array.from({ length: n * n }, (_, i) => [(2 * (i % n)) / (n - 1) - 1, 1 - (2 * Math.floor(i / n)) / (n - 1)] as const);
export const atlas = (j: number, c: Cloud, w: Ways, n: number): Float32Array[] => spots(n).map(([x, y]) => revive(j, place(c.m, w, x, y)));

/** 한가운데에서 오른쪽 변으로 나가, 변을 따라 왼쪽으로 한 바퀴 돌아오는 길. 한 걸음은 지도 너비의 32분의 1 */
export const TOUR: readonly (readonly [number, number])[] = [[0, 0], [1, 0], [1, 1], [-1, 1], [-1, -1], [1, -1], [1, 0]].flatMap(([x, y], i, p) => {
	const [a, b] = p[i - 1] ?? [x, y], n = Math.round(Math.hypot(x - a, y - b) * 16);
	return Array.from({ length: n }, (_, k) => [a + ((x - a) * (k + 1)) / n, b + ((y - b) * (k + 1)) / n] as const);
});

/** 구름에서 뽑은 자리 스물 가운데 열아홉이 드는 깊이. 자유도 32인 카이제곱 분포의 95% 자리 */
export const EDGE = 46.194;
/** 자리 z 가 구름의 한가운데에서 얼마나 떨어졌는지. 숫자마다 퍼짐의 몇 배인지를 제곱해 더한다 */
export function depth(c: Cloud, z: ArrayLike<number>): number {
	let d = 0;
	for (let i = 0; i < K; i++) d += ((z[i] - c.m[i]) / c.s[i]) ** 2;
	return d;
}
/** 지도에서 구름이 덮은 자리의 둘레. 한가운데에서 n 쪽으로 나가며 구름을 벗어나는 자리를 찾는다 */
export function rim(c: Cloud, w: Ways, n = 72): (readonly [number, number])[] {
	return Array.from({ length: n }, (_, i) => {
		const a = (2 * Math.PI * i) / n, dx = Math.cos(a), dy = Math.sin(a), far = 1 / Math.max(Math.abs(dx), Math.abs(dy)), out = (t: number) => depth(c, place(c.m, w, dx * t, dy * t)) > EDGE;
		let lo = 0, hi = far;
		if (!out(far)) return [dx * far, dy * far] as const;
		for (let k = 0; k < 14; k++) { const t = (lo + hi) / 2; if (out(t)) hi = t; else lo = t; }
		return [dx * lo, dy * lo] as const;
	});
}

/** 구름이 평균 0, 퍼짐 1인 구름에서 벗어난 만큼 (쿨백-라이블러 발산) */
export function stray(c: Cloud): number {
	let d = 0;
	for (let i = 0; i < K; i++) d += (c.m[i] ** 2 + c.s[i] ** 2 - 1) / 2 - Math.log(c.s[i]);
	return d;
}
/** 칸마다 틀린 만큼을 제곱해 더한 값 */
export function miss(x: ArrayLike<number>, y: ArrayLike<number>): number {
	let s = 0;
	for (let i = 0; i < x.length; i++) s += (x[i] - y[i]) ** 2;
	return s;
}
/** 두 장씩 견주어, 짙기가 절반 넘게 다른 칸이 평균 몇인지 */
export function apart(list: readonly ArrayLike<number>[]): number {
	let s = 0, n = 0;
	for (let i = 0; i < list.length; i++) for (let j = 0; j < i; j++) { s += differ(list[i], list[j]); n++; }
	return s / n;
}
