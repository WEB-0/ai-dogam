/* 펭귄 평면에 점과 네모를 그리는 붓. 암컷은 동그라미(무리 1), 수컷은 세모(무리 2) */
import { alpha, mark, type Scale } from '#kit';
import { ALL } from './sexed.ts';
import type { Box } from './tree.ts';

export const TINT = ['c1', 'c2'] as const;
export interface DotStyle {
	/** 점의 반지름. 마리마다 다르게 할 수도 있다 */
	r?: number | ((i: number) => number);
	/** 틀린 점. 자홍 테를 두른다 */
	wrong?: (i: number) => boolean;
	/** 이름표를 바꾸어 그릴 때 */
	sex?: (i: number) => number;
}
export function dots(g: CanvasRenderingContext2D, s: Scale, rows: readonly number[], o: DotStyle = {}) {
	const { r = 4, wrong, sex } = o;
	for (const i of rows) {
		const v = sex ? sex(i) : ALL.y[i], q = typeof r === 'number' ? r : r(i), x = s.x(ALL.x[0][i]), y = s.y(ALL.x[1][i]);
		mark(g, x, y, q, s.c[TINT[v]], s.c.paper, v ? 'tri' : 'dot');
		if (wrong?.(i)) { g.strokeStyle = s.c.err; g.lineWidth = 1.75; g.beginPath(); g.arc(x, y, q + 3, 0, 7); g.stroke(); }
	}
}
/** 네모 하나를 그쪽 답의 색으로 옅게 칠한다 */
export function wash(g: CanvasRenderingContext2D, s: Scale, b: Box, v: number, a = 0.2) {
	const x0 = Math.max(s.l, s.x(b[0])), x1 = Math.min(s.r, s.x(b[1])), y0 = Math.max(s.t, s.y(b[3])), y1 = Math.min(s.b, s.y(b[2]));
	if (x1 <= x0 || y1 <= y0) return;
	g.fillStyle = alpha(s.c[TINT[v]], a);
	g.fillRect(x0, y0, x1 - x0, y1 - y0);
}
/** 네모 안을 가르는 선. f 0 이면 세로줄, 1 이면 가로줄 */
export function slash(g: CanvasRenderingContext2D, s: Scale, b: Box, f: number, t: number, color: string, width = 1.5) {
	g.strokeStyle = color; g.lineWidth = width; g.beginPath();
	if (f === 0) { g.moveTo(s.x(t), Math.max(s.t, s.y(b[3]))); g.lineTo(s.x(t), Math.min(s.b, s.y(b[2]))); }
	else { g.moveTo(Math.max(s.l, s.x(b[0])), s.y(t)); g.lineTo(Math.min(s.r, s.x(b[1])), s.y(t)); }
	g.stroke();
}
export function frame(g: CanvasRenderingContext2D, s: Scale, b: Box, color: string, width = 2) {
	const x0 = Math.max(s.l, s.x(b[0])), x1 = Math.min(s.r, s.x(b[1])), y0 = Math.max(s.t, s.y(b[3])), y1 = Math.min(s.b, s.y(b[2]));
	g.strokeStyle = color; g.lineWidth = width; g.strokeRect(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0));
}
