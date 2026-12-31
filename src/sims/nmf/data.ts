/* 나눌 글씨 200장과, 화면에 놓을 본보기·그림. 28×28 그림에서 잉크가 거의 없는 가장자리 세 줄을 떼고 22×22칸만 쓴다. */
import { train28 } from '../../worlds/digits/data.ts';
import { stroke } from '../../worlds/digits/brush.ts';
import { rng } from '../../kit/rng.ts';
import { begin, gather, improve, type Parts, type Sheets } from './algo.ts';
import { START } from './start.ts';

/** 한 변의 칸 수, 한 장의 칸 수, 떼어 낸 가장자리, 글씨의 수 */
export const W = 22, M = W * W, EDGE = 3, N = 200;
/** 처음 값을 뽑는 씨앗과 고치는 횟수 */
export const SEED = 4, ROUNDS = 100;

const D = train28();
/** 28×28 그림의 가운데 22×22칸 */
export const crop = (img: ArrayLike<number>): Float64Array => Float64Array.from({ length: M }, (_, j) => img[(Math.floor(j / W) + EDGE) * 28 + (j % W) + EDGE]);
export const full = (i: number): Float32Array => D.images.slice(i * 784, (i + 1) * 784);
export const digitOf = (i: number): number => D.labels[i];

let all: Sheets | undefined;
export function sheets(): Sheets {
	if (all) return all;
	const X = new Float64Array(N * M);
	for (let i = 0; i < N; i++) X.set(crop(full(i)), i * M);
	return (all = gather(X, N, M));
}
/** 배우기 앞의 값. 두 방법이 똑같은 잡음에서 출발한다 */
export const noise = (r: number, seed = SEED): Parts => { const g = rng(seed); return begin(sheets(), r, () => g.normal()); };
/** 끝까지 배운 값 */
export function learned(r: number, plus: boolean, seed = SEED, rounds = ROUNDS): Parts { let s = noise(r, seed); for (let t = 0; t < rounds; t++) s = improve(sheets(), s, plus); return s; }

/** 처음 화면에 놓을 조각 16개. learned(16, true) 를 미리 셈해 둔 것과 같다 */
export function startPieces(): Float64Array[] {
	const b = atob(START), r = b.length / M;
	return Array.from({ length: r }, (_, k) => Float64Array.from({ length: M }, (_, j) => b.charCodeAt(k * M + j) / 255));
}

/* 숫자마다 처음에 보일 한 장. 같은 숫자를 또 누르면 나머지 19장이 차례로 나온다 */
const FIRST = [120, 157, 182, 23, 24, 65, 178, 152, 66, 190];
export const SAMPLES: readonly (readonly number[])[] = FIRST.map((f, d) => [f, ...D.labels.flatMap((l, i) => (l === d && i !== f ? [i] : []))]);

type Line = readonly (readonly [number, number])[];
function draw(lines: readonly Line[]): Float32Array {
	const img = new Float32Array(784);
	for (const p of lines) for (let i = 1; i < p.length; i++) stroke(img, p[i - 1][0], p[i - 1][1], p[i][0], p[i][1]);
	return img;
}
/** 4의 가로획이 지나는 자리에 그은 선 하나 */
export const bar = (): Float32Array => draw([[[8, 15.5], [20, 15.5]]]);
/** 숫자가 아닌 그림 */
export const heart = (): Float32Array => draw([Array.from({ length: 41 }, (_, i) => { const t = (i / 40) * 2 * Math.PI; return [14 + 8.3 * Math.sin(t) ** 3, 13.4 - 0.54 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))] as const; })]);
