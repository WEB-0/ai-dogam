/* 나눌 사진 네 장. 벽돌담 하나는 비스듬히 찍은 그대로, 하나는 컴퓨터로 편 것이다. */
import { gray96 } from '../../data/photos.ts';
import { split, straighten, type Layers } from './algo.ts';

export const N = 96;
export type Shot = 'cat' | 'rocket' | 'brick' | 'wall';
export const SHOTS: readonly { value: Shot; label: string; short: string }[] = [
	{ value: 'cat', label: '고양이', short: '고양이' },
	{ value: 'rocket', label: '로켓', short: '로켓' },
	{ value: 'brick', label: '벽돌담', short: '벽돌담' },
	{ value: 'wall', label: '똑바로 편 벽돌담', short: '편 벽돌담' }
];
export const shoot = (s: Shot): Float64Array => (s === 'wall' ? straighten(gray96('brick'), N) : Float64Array.from(gray96(s)));

const kept = new Map<Shot, { A: Float64Array; L: Layers }>();
/** 사진과 그 겹. 한 번 나눈 것은 다시 나누지 않는다 */
export function photo(s: Shot): { A: Float64Array; L: Layers } {
	let v = kept.get(s);
	if (!v) { const A = shoot(s); v = { A, L: split(A, N) }; kept.set(s, v); }
	return v;
}
