import type { Colors } from './theme.svelte';

export interface Scale {
	/** 그림 전체 크기(px) */
	w: number; h: number;
	/** 좌표축 안쪽 네 변의 위치(px) */
	l: number; r: number; t: number; b: number;
	/** 값 → 화면 */
	x: (v: number) => number; y: (v: number) => number;
	/** 화면 → 값 */
	ix: (px: number) => number; iy: (px: number) => number;
	/** 실제로 보이는 값의 범위 */
	xd: [number, number]; yd: [number, number];
	/** 값 1이 몇 px 인지 */
	ux: number; uy: number;
	c: Colors;
	/** 칸에 맞춰 움직일 때의 간격 (Board) */
	grid?: number;
}

/** 읽기 좋은 눈금 */
export function ticks(lo: number, hi: number, n = 5): number[] {
	const span = hi - lo;
	if (!(span > 0)) return [lo];
	const raw = span / n, p = 10 ** Math.floor(Math.log10(raw)), m = raw / p;
	const step = (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p;
	const out: number[] = [];
	for (let v = Math.ceil(lo / step - 1e-9) * step; v <= hi + step * 1e-6; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
	return out;
}
export function tickText(v: number, step: number): string {
	const a = Math.abs(v);
	if (a >= 10000) return (v / 10000).toLocaleString('en-US', { maximumFractionDigits: 1 }).replace('-', '−') + '만';
	const d = Math.max(0, Math.min(4, -Math.floor(Math.log10(step) + 1e-9)));
	return v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }).replace('-', '−');
}
/** 13px 글자로 썼을 때의 어림 폭(px). 눈금 글자가 그림 밖으로 삐져나오지 않게 할 때 쓴다 */
export function roughWidth(text: string, px = 13): number {
	let w = 0;
	for (const ch of text) w += /[가-힣]/.test(ch) ? 0.9 : /[\s.,:·°]/.test(ch) ? 0.3 : 0.62;
	return w * px;
}
/** 폭에 넘치는 짧은 글을 가운데에 가장 가까운 빈칸에서 두 줄로 나눈다 */
export function fold(text: string, width: number, px = 13): string[] {
	const words = text.split(' ');
	if (roughWidth(text, px) <= width || words.length < 2) return [text];
	const cut = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')]), gap = (l: string[]) => Math.abs(roughWidth(l[0], px) - roughWidth(l[1], px));
	return cut.reduce((a, b) => (gap(b) < gap(a) ? b : a));
}
