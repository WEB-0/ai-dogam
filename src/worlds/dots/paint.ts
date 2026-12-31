/* 점 묶음을 캔버스에 그리는 법. 확산 모델과 플로 매칭이 함께 쓴다 */
import { mark } from '../../kit/canvas.ts';
import type { Scale } from '../../kit/scale.ts';
import type { Dots } from './shapes.ts';

/** 판의 범위. 가로 7, 세로 5.4 */
export const FRAME = { x: [-3.5, 3.5] as [number, number], y: [-2.7, 2.7] as [number, number], aspect: 1.3 };
/** 큰 그림의 점 */
export function cloud(g: CanvasRenderingContext2D, s: Scale, p: Dots, color: string, r = 3.2, ring?: string) { for (let i = 0; i < p.length; i += 2) mark(g, s.x(p[i]), s.y(p[i + 1]), r, color, ring); }
/** 작은 그림의 점 */
export function specks(g: CanvasRenderingContext2D, s: Scale, p: Dots, color: string) { const w = s.w < 125 ? 1.7 : s.w < 200 ? 2 : 2.4; g.fillStyle = color; for (let i = 0; i < p.length; i += 2) g.fillRect(s.x(p[i]) - w / 2, s.y(p[i + 1]) - w / 2, w, w); }
/** 여러 자리를 곧은 토막으로 잇는다 */
export function track(g: CanvasRenderingContext2D, s: Scale, way: readonly (readonly [number, number])[], color: string, width = 2) {
	if (way.length < 2) return;
	g.strokeStyle = color; g.lineWidth = width; g.lineJoin = g.lineCap = 'round'; g.beginPath();
	way.forEach((w, i) => (i ? g.lineTo(s.x(w[0]), s.y(w[1])) : g.moveTo(s.x(w[0]), s.y(w[1])))); g.stroke();
}
/** 독자가 고른 점: 점 둘레의 주황 고리 */
export function chosen(g: CanvasRenderingContext2D, s: Scale, x: number, y: number, fill: string, r = 4.5) {
	const u = s.x(x), v = s.y(y);
	mark(g, u, v, r, fill, s.c.paper); g.lineWidth = 2.5; g.strokeStyle = s.c.hand; g.beginPath(); g.arc(u, v, r + 3.5, 0, 7); g.stroke();
}
