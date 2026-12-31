/*
  139번 오토인코더. 가운데 숫자의 수만 다른 신경망 다섯 개에 같은 그림을 넣고 견준다. 층의 셈은 src/worlds/restore/net.ts 에 있다.
*/
import { back, fit, into, type Fit } from '../../worlds/restore/fit.ts';
import { restorer } from '../../worlds/restore/net.ts';
import { CELLS, differ, ODD, people, speckle } from '../../worlds/restore/sheets.ts';
import a32 from '../../worlds/restore/ae32.json';
import a16 from '../../worlds/restore/ae16.json';
import a8 from '../../worlds/restore/ae8.json';
import a4 from '../../worlds/restore/ae4.json';
import a2 from '../../worlds/restore/ae2.json';

/** 가운데 숫자의 수. 넓은 통로부터 */
export const WIDTHS = [32, 16, 8, 4, 2] as const;
export const nets = [a32, a16, a8, a4, a2].map(restorer);

/** 넣는 그림 한 장. 직접 쓰거나 그린 것(own)은 배운 그림과 같은 크기와 자리로 맞추어 넣고, 되살린 그림은 쓴 자리로 되돌린다 */
export interface Sheet { img: Float32Array; own: boolean; name?: string }
/** 0…9 는 저마다 다르게 쓴 그 숫자 네 장, 10 은 숫자가 아닌 그림 넷 */
export const NOT = 10;
export const sheetsOf = (set: number): Sheet[] => (set === NOT ? ODD.map((o) => ({ ...o, own: true })) : people(set).map((img) => ({ img, own: false })));
export const fitOf = (s: Sheet): Fit | null => (s.own ? fit(s.img) : null);

/**
 * 시험 그림 1만 장에서 가로줄을 그은 7(위에서 14–18번째 줄 가운데 짙은 칸이 여덟 넘게 이어진 줄이 있는 것)을 가운데 숫자 두 개로 줄였다가 되살렸을 때
 * CNN 이 7로 읽은 장 수와 9로 읽은 장 수. tools/train/restore_seven.py 가 쟀다
 */
export const BARRED = { n: 118, seven: 35, nine: 58 };

/** 잡음을 섞을 칸의 몫 */
export const SHARE = 0.1;
const dusty = new WeakMap<Float32Array, Float32Array>();
/** 잡음을 섞은 그림. 장마다 다른 잡음이지만 같은 그림이면 늘 같은 자리에 뿌린다 */
export function dust(img: Float32Array, i: number): Float32Array {
	let d = dusty.get(img);
	if (!d) dusty.set(img, (d = speckle(img, SHARE, 40 + i)));
	return d;
}

/** 그림을 j번째 신경망의 가운데 숫자로 줄인다 */
export const squeeze = (j: number, img: ArrayLike<number>, f: Fit | null): Float32Array => nets[j].encode(f ? into(img, f) : img);
/** 가운데 숫자에서 그림을 되살린다 */
export const revive = (j: number, z: ArrayLike<number>, f: Fit | null): Float32Array => { const o = nets[j].decode(z); return f ? back(o, f) : o; };
const kept = new WeakMap<Float32Array, Float32Array[]>();
/** 줄였다가 되살린 그림. 같은 그림은 다시 셈하지 않는다 */
export function redraw(j: number, img: Float32Array, f: Fit | null): Float32Array {
	let row = kept.get(img);
	if (!row) kept.set(img, (row = []));
	return (row[j] ??= revive(j, squeeze(j, img, f), f));
}

/** 틀린 정도: 칸마다 짙기가 다른 만큼을 제곱해 평균 낸 값 */
export function loss(x: ArrayLike<number>, y: ArrayLike<number>): number {
	let s = 0;
	for (let i = 0; i < CELLS; i++) s += (x[i] - y[i]) ** 2;
	return s / CELLS;
}
/** 여러 장을 두 장씩 견주어, 짙기가 절반 넘게 다른 칸이 평균 몇인지 */
export function apart(list: readonly ArrayLike<number>[]): number {
	let s = 0, n = 0;
	for (let i = 0; i < list.length; i++) for (let j = 0; j < i; j++) { s += differ(list[i], list[j]); n++; }
	return s / n;
}
