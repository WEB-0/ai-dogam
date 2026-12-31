/* 계단 모양의 답을 그리는 붓. 그래디언트 부스팅과 XGBoost 두 편이 함께 쓴다 */
import type { Stairs } from './regress.ts';
interface Room { l: number; r: number; x: (v: number) => number; y: (v: number) => number }
/** 계단의 길. 그림의 왼쪽 끝에서 시작해 오른쪽 끝에서 끝난다 */
export function trace(g: CanvasRenderingContext2D, s: Room, p: Stairs) {
	let x = s.l;
	p.v.forEach((v, k) => { const q = p.to[k] === Infinity ? s.r : Math.max(s.l, Math.min(s.r, s.x(p.to[k]))), y = s.y(v); if (k) g.lineTo(x, y); else g.moveTo(x, y); g.lineTo(q, y); x = q; });
}
export function strokeStairs(g: CanvasRenderingContext2D, s: Room, p: Stairs, color: string, width = 2.5, dash: number[] = []) {
	g.strokeStyle = color; g.lineWidth = width; g.lineJoin = 'miter'; g.setLineDash(dash);
	g.beginPath(); trace(g, s, p); g.stroke(); g.setLineDash([]);
}
/** 0 과 계단 사이를 옅게 칠한다 */
export function fillStairs(g: CanvasRenderingContext2D, s: Room, p: Stairs, color: string) {
	g.fillStyle = color; g.beginPath(); trace(g, s, p); g.lineTo(s.r, s.y(0)); g.lineTo(s.l, s.y(0)); g.closePath(); g.fill();
}
