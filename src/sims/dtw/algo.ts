/*
  동적 시간 워핑(DTW). 두 소리를 0.02초씩 잘라, 어느 순간과 어느 순간을 짝지을지 찾는다.
    cut      소리 → 말이 시작하는 때부터 0.8초. 0.02초마다 높낮이 20칸의 진하기(0…100)를 적은 세로줄 40개
    compare  두 소리의 모든 순간을 견준 표. 가로 i 는 앞 소리의 순간, 세로 j 는 뒤 소리의 순간
    fill     왼쪽 아래부터 칸마다 ‘여기까지 오는 가장 싼 값’을 적는다. 시간 차이가 band 칸을 넘는 칸은 지나지 못한다
    trace    오른쪽 위 끝 칸에서 온 쪽을 거슬러 길을 찾는다
  진하기를 정수로 맞추어 두어 셈이 모두 정수다. 어느 브라우저에서나 같은 길, 같은 값이 나온다. 화면에 적을 때만 UNIT 으로 나눈다.
  걸음은 옆, 위, 비스듬히 셋이고 무게는 모두 1 이다. dtw-python 의 symmetric1 걸음과 sakoechiba 창에 해당한다.
*/
import { HOP, logMel, RATE, speechSpan } from '../../worlds/sound/dsp.ts';

/** 세로줄의 수, 세로줄 하나의 길이(초), 높낮이 칸의 수, 가장 센 곳보다 몇 dB 작은 소리까지 볼지, 가장 진한 값 */
export const N = 40, STEP = 0.02, BANDS = 20, RANGE = 60, FULL = 100;
/** 표의 값을 화면에 적을 때 나누는 수. 진하기를 0…1 로 볼 때, 높낮이 20칸의 차이를 더한 값이 된다 */
export const UNIT = FULL;

export interface Cut {
	/** S[시간][높이] 0…100 */
	S: Uint8Array[];
	/** 들려줄 소리 0.8초 */
	x: Float32Array;
}
/** 말이 시작하는 때부터 0.8초를 자른다. 말이 먼저 끝나면 남는 자리는 조용하다 */
export function cut(x: ArrayLike<number>): Cut {
	const M = logMel(x, BANDS), [a] = speechSpan(x), per = Math.round((STEP * RATE) / HOP), from = a * HOP - HOP / 2;
	/* logMel 의 1 은 가장 센 곳, 0 은 그보다 80dB 작은 곳이다. 60dB 안쪽만 0…1 로 다시 편다 */
	const S = Array.from({ length: N }, (_, t) => Uint8Array.from({ length: BANDS }, (_, k) => {
		let v = 0;
		for (let p = 0; p < per; p++) v += (M[a + t * per + p]?.[k] ?? 0) / per;
		return Math.round(FULL * Math.max(0, (v * 80 - 80 + RANGE) / RANGE));
	}));
	/* 잘라 낸 자리에서 딱 소리가 나지 않게 양 끝을 0.01초씩 줄인다 */
	const n = N * STEP * RATE, edge = RATE / 100;
	return { S, x: Float32Array.from({ length: n }, (_, i) => (x[from + i] ?? 0) * Math.min(1, i / edge, (n - 1 - i) / edge)) };
}

/** 모든 순간끼리 견준다. c[i·N + j] 는 a 의 i번째 세로줄과 b 의 j번째 세로줄에서 높낮이 칸마다 진하기의 차이를 더한 값 */
export function compare(a: readonly Uint8Array[], b: readonly Uint8Array[]): Int32Array {
	const n = b.length, c = new Int32Array(a.length * n);
	for (let i = 0; i < a.length; i++) for (let j = 0; j < n; j++) { let s = 0; const p = a[i], q = b[j]; for (let k = 0; k < p.length; k++) s += Math.abs(p[k] - q[k]); c[i * n + j] = s; }
	return c;
}

/** 지나지 못하는 칸 */
export const SHUT = 2 ** 30;
export interface Filled {
	/** 왼쪽 아래 칸에서 이 칸까지 오는 가장 싼 값 */
	D: Int32Array;
	/** 어디에서 왔나. 1 비스듬히, 2 왼쪽, 3 아래, 0 시작하는 칸 */
	from: Uint8Array;
}
/** n×n 표를 채운다. 값이 같으면 비스듬히 온 쪽을 고른다 */
export function fill(c: ArrayLike<number>, n: number, band: number): Filled {
	const D = new Int32Array(n * n).fill(SHUT), from = new Uint8Array(n * n);
	for (let i = 0; i < n; i++) for (let j = Math.max(0, i - band), z = Math.min(n - 1, i + band); j <= z; j++) {
		const p = i * n + j;
		if (!p) { D[0] = c[0]; continue; }
		const slant = i && j ? D[p - n - 1] : SHUT, left = i ? D[p - n] : SHUT, down = j ? D[p - 1] : SHUT, best = Math.min(slant, left, down);
		D[p] = best + c[p]; from[p] = best === slant ? 1 : best === left ? 2 : 3;
	}
	return { D, from };
}
export type Pair = readonly [number, number];
/** 길. 왼쪽 아래 칸부터 오른쪽 위 칸까지 [i, j] */
export function trace(from: Uint8Array, n: number): Pair[] {
	const out: Pair[] = [];
	for (let p = n * n - 1; ; ) { out.push([Math.floor(p / n), p % n]); const k = from[p]; if (!k) break; p -= k === 1 ? n + 1 : k === 2 ? n : 1; }
	return out.reverse();
}
/** 두 소리의 거리. 가장 싼 길이 지나는 칸을 모두 더한 값 */
export const distance = (c: ArrayLike<number>, n: number, band: number) => fill(c, n, band).D[n * n - 1];

/** 길을 따라 a 를 늘이고 줄여 b 의 시간에 맞춘 것. b 의 한 순간에 a 의 여러 순간이 이어졌으면 평균 낸다 */
export function warp(a: readonly Uint8Array[], path: readonly Pair[]): number[][] {
	const sum = Array.from({ length: a.length }, () => new Array<number>(a[0].length).fill(0)), many = new Array<number>(a.length).fill(0);
	for (const [i, j] of path) { many[j]++; a[i].forEach((v, k) => (sum[j][k] += v)); }
	return sum.map((r, j) => r.map((v) => v / Math.max(1, many[j])));
}
/** 가장 작은 값의 자리 */
export const least = (v: readonly number[]) => v.indexOf(Math.min(...v));
