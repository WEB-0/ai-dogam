/* 자전거 그림 위에 캔버스로 그리는 것들: 곡선, 위아래로 잰 어긋남, 그것을 한 변으로 하는 정사각형. */
import type { Scale } from '../../kit/scale.ts';
import type { Ride } from './days.ts';
type G = CanvasRenderingContext2D;

/** 좌표축 안쪽에만 그린다 */
export function inside(g: G, s: Scale, paint: () => void) {
	g.save();
	g.beginPath(); g.rect(s.l, s.t, s.r - s.l, s.b - s.t); g.clip();
	paint();
	g.restore();
}
/** 기온마다의 예측을 이은 선. 그림 밖으로 튀어 나가는 곡선도 가장자리에서 깨끗하게 잘린다 */
export function curve(g: G, s: Scale, f: (temp: number) => number, color: string, width = 2.5, dash: number[] = []) {
	inside(g, s, () => {
		g.strokeStyle = color; g.lineWidth = width; g.lineJoin = 'round'; g.setLineDash(dash);
		g.beginPath();
		const far = s.h * 3;
		for (let x = s.l; x <= s.r + 1; x += 1.5) { const y = Math.max(-far, Math.min(far, s.y(f(s.ix(x))))); if (x === s.l) g.moveTo(x, y); else g.lineTo(x, y); }
		g.stroke();
	});
}
/** 점에서 선까지 위아래로 잰 차이 */
export function misses(g: G, s: Scale, days: readonly Ride[], f: (temp: number) => number, color: string, width = 2) {
	inside(g, s, () => {
		g.strokeStyle = color; g.lineWidth = width;
		g.beginPath();
		for (const d of days) { const x = s.x(d.temp); g.moveTo(x, s.y(d.count)); g.lineTo(x, s.y(f(d.temp))); }
		g.stroke();
	});
}
/** 어긋남을 한 변으로 하는 정사각형. 오른쪽에 자리가 없으면 왼쪽에 그린다 */
export function tiles(g: G, s: Scale, days: readonly Ride[], f: (temp: number) => number, fill: string, stroke: string) {
	inside(g, s, () => {
		g.fillStyle = fill; g.strokeStyle = stroke; g.lineWidth = 1.2;
		for (const d of days) {
			const x = s.x(d.temp), a = s.y(d.count), b = s.y(f(d.temp)), side = Math.abs(a - b);
			g.beginPath(); g.rect(x + side > s.r ? x - side : x, Math.min(a, b), side, side); g.fill(); g.stroke();
		}
	});
}
