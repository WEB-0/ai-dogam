/* 층마다의 값을 그림으로 옮기는 셈. look(train.ts) 이 돌려준 것을 columns 로 바꾸어 Layers.svelte 에 넘긴다. */
import { fmt, int } from '#kit/format.ts';
import { CELLS, type Act } from './net.ts';
import type { Look } from './train.ts';

/** 값을 그리는 세로 눈금. tanh 는 −1…1 을 벗어날 수 없다. ReLU 는 위로 끝이 없어 5까지만 그리고 넘친 것은 따로 센다.
    크기가 1쯤이면 5를 넘는 값은 거의 없으니, 넘쳤다는 표시가 보이면 값이 커진 것이다 */
export const SPAN: Record<Act, readonly [number, number]> = { tanh: [-1, 1], relu: [0, 5] };
/** 세로 눈금을 몇 칸으로 나누어 세나. 홀수라서 tanh 의 0이 한 칸의 한가운데에 온다 */
export const BINS = 33;

/** 층 하나 */
export interface Column {
	/** 값의 크기: 제곱해 평균 낸 것의 제곱근. 0에서 보통 얼마나 떨어져 있나 */
	size: number;
	/** 눈금 칸마다 그 안에 든 값의 비율. 꼭 0인 ReLU 칸과 눈금 위로 넘친 것은 뺀다 */
	bins: Float32Array;
	/** ReLU 가 0으로 끈 비율. 그림에는 나오지 않는다 */
	off: number;
	/** 눈금 위로 넘친 비율 */
	over: number;
	/** 값이 −1이나 1에 붙은(0.95를 넘은) 비율. tanh 만 */
	edge: number;
	/** 돌아온 탓의 크기. 맨 뒤층을 1로 본다 */
	back: number;
}
export function columns({ h, g }: Pick<Look, 'h' | 'g'>, act: Act): Column[] {
	const last = g[g.length - 1], [lo, hi] = SPAN[act], relu = act === 'relu';
	return h.map((v, l) => {
		const bins = new Float32Array(BINS), n = v.length;
		let off = 0, over = 0, edge = 0, sq = 0;
		for (let i = 0; i < n; i++) {
			const x = v[i];
			sq += x * x;
			if (relu && x === 0) off++;
			else if (!(x <= hi)) over++;
			else if (relu) bins[Math.min(BINS - 1, Math.floor((x / hi) * BINS))]++;
			else { bins[Math.round(((x - lo) / (hi - lo)) * (BINS - 1))]++; if (x > 0.95 || x < -0.95) edge++; }
		}
		for (let i = 0; i < BINS; i++) bins[i] /= n;
		return { size: Math.sqrt(sq / n), bins, off: off / n, over: over / n, edge: edge / n, back: last > 0 ? g[l] / last : 0 };
	});
}
/** 넣은 그림 가운데 i번째 한 장이 층마다 낸 값 64개 */
export const one = ({ h }: Pick<Look, 'h'>, i: number) => h.map((v) => v.subarray(i * CELLS, (i + 1) * CELLS));

/** 아주 크거나 작은 크기를 짧게: 0.00086, 0.94, 28, 5.2만, 5300만, 10²⁹ */
export function sizeText(v: number): string {
	if (!Number.isFinite(v)) return '∞';
	if (v === 0) return '0';
	if (v >= 1e12) return '10' + String(Math.round(Math.log10(v))).replace(/\d/g, (d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[+d]);
	if (v >= 1e8) return int(v / 1e8) + '억';
	if (v >= 1e5) return Math.round(v / 1e4) + '만';
	if (v >= 1e4) return fmt(v / 1e4, 1) + '만';
	if (v >= 10) return int(v);
	if (v >= 0.1) return fmt(v);
	return fmt(v, Math.min(8, 1 - Math.floor(Math.log10(v))));
}
