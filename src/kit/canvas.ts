import type { Scale } from './scale';
import { rgb } from './theme.svelte';

/** 화면 배율에 맞춰 캔버스 크기를 잡고, CSS px 단위로 그릴 수 있는 붓을 돌려준다 */
export function fit(cv: HTMLCanvasElement, w: number, h: number): CanvasRenderingContext2D {
	const k = Math.min(3, window.devicePixelRatio || 1);
	const W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
	if (cv.width !== W) cv.width = W;
	if (cv.height !== H) cv.height = H;
	const g = cv.getContext('2d')!;
	g.setTransform(k, 0, 0, k, 0, 0);
	g.clearRect(0, 0, w, h);
	return g;
}
export type Mark = 'dot' | 'tri' | 'square' | 'diamond' | 'cross';
/** 점 하나. 겹쳐도 구별되게 종이색 테두리를 두른다 */
export function mark(g: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, ring?: string, shape: Mark = 'dot') {
	g.beginPath();
	if (shape === 'dot') g.arc(x, y, r, 0, 7);
	else if (shape === 'tri') { g.moveTo(x, y - r * 1.2); g.lineTo(x + r * 1.1, y + r * 0.8); g.lineTo(x - r * 1.1, y + r * 0.8); g.closePath(); }
	else if (shape === 'square') g.rect(x - r * 0.88, y - r * 0.88, r * 1.76, r * 1.76);
	else if (shape === 'diamond') { g.moveTo(x, y - r * 1.25); g.lineTo(x + r * 1.25, y); g.lineTo(x, y + r * 1.25); g.lineTo(x - r * 1.25, y); g.closePath(); }
	else { g.moveTo(x - r, y - r); g.lineTo(x + r, y + r); g.moveTo(x + r, y - r); g.lineTo(x - r, y + r); g.strokeStyle = fill; g.lineWidth = Math.max(1.5, r * 0.45); g.lineCap = 'round'; g.stroke(); return; }
	if (ring) { g.strokeStyle = ring; g.lineWidth = 2; g.lineJoin = 'round'; g.stroke(); }
	g.fillStyle = fill;
	g.fill();
}
export const MARKS: Mark[] = ['dot', 'tri', 'square', 'diamond', 'dot', 'tri'];

/** 값의 평면을 색으로 칠한다. color 는 [r,g,b,a(0-255)] 를 돌려준다. step 은 칸 크기(px) */
export function paintField(g: CanvasRenderingContext2D, s: Scale, color: (x: number, y: number) => readonly [number, number, number, number], step = 3, smooth = false) {
	const nx = Math.max(1, Math.ceil((s.r - s.l) / step)), ny = Math.max(1, Math.ceil((s.b - s.t) / step));
	const off = document.createElement('canvas');
	off.width = nx; off.height = ny;
	const q = off.getContext('2d')!, im = q.createImageData(nx, ny);
	for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++, k += 4) {
		const p = color(s.ix(s.l + (i + 0.5) * step), s.iy(s.t + (j + 0.5) * step));
		im.data[k] = p[0]; im.data[k + 1] = p[1]; im.data[k + 2] = p[2]; im.data[k + 3] = p[3];
	}
	q.putImageData(im, 0, 0);
	g.save();
	g.imageSmoothingEnabled = smooth;
	g.beginPath(); g.rect(s.l, s.t, s.r - s.l, s.b - s.t); g.clip();
	g.drawImage(off, s.l, s.t, nx * step, ny * step);
	g.restore();
}
/** f 의 등고선. levels 의 값마다 한 줄. 지도의 등고선처럼 읽는다 */
export function contours(g: CanvasRenderingContext2D, s: Scale, f: (x: number, y: number) => number, levels: number[], stroke: string | ((level: number, i: number) => string), width = 1, cell = 6) {
	const nx = Math.ceil((s.r - s.l) / cell), ny = Math.ceil((s.b - s.t) / cell);
	const v = new Float64Array((nx + 1) * (ny + 1));
	const px = (i: number) => Math.min(s.r, s.l + i * cell), py = (j: number) => Math.min(s.b, s.t + j * cell);
	for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) v[j * (nx + 1) + i] = f(s.ix(px(i)), s.iy(py(j)));
	g.save();
	g.lineWidth = width;
	g.lineJoin = 'round';
	levels.forEach((lv, li) => {
		g.strokeStyle = typeof stroke === 'string' ? stroke : stroke(lv, li);
		g.beginPath();
		for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
			const a = v[j * (nx + 1) + i], b = v[j * (nx + 1) + i + 1], c = v[(j + 1) * (nx + 1) + i + 1], d = v[(j + 1) * (nx + 1) + i];
			const code = (a > lv ? 8 : 0) | (b > lv ? 4 : 0) | (c > lv ? 2 : 0) | (d > lv ? 1 : 0);
			if (code === 0 || code === 15) continue;
			const x0 = px(i), x1 = px(i + 1), y0 = py(j), y1 = py(j + 1);
			const T = [x0 + ((lv - a) / (b - a)) * (x1 - x0), y0] as const, R = [x1, y0 + ((lv - b) / (c - b)) * (y1 - y0)] as const;
			const B = [x0 + ((lv - d) / (c - d)) * (x1 - x0), y1] as const, L = [x0, y0 + ((lv - a) / (d - a)) * (y1 - y0)] as const;
			const seg = (p: readonly [number, number], q: readonly [number, number]) => { g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); };
			switch (code) {
				case 1: case 14: seg(L, B); break;
				case 2: case 13: seg(B, R); break;
				case 3: case 12: seg(L, R); break;
				case 4: case 11: seg(T, R); break;
				case 6: case 9: seg(T, B); break;
				case 7: case 8: seg(L, T); break;
				case 5: seg(L, T); seg(B, R); break;
				case 10: seg(T, R); seg(L, B); break;
			}
		}
		g.stroke();
	});
	g.restore();
}
/** 화살표 */
export function arrow(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, color: string, width = 2, head = 7) {
	const a = Math.atan2(y1 - y0, x1 - x0), len = Math.hypot(x1 - x0, y1 - y0), h = Math.min(head, len * 0.6);
	if (len < 0.5) return;
	g.save();
	g.strokeStyle = g.fillStyle = color; g.lineWidth = width; g.lineCap = 'round';
	g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1 - Math.cos(a) * h * 0.8, y1 - Math.sin(a) * h * 0.8); g.stroke();
	g.beginPath(); g.moveTo(x1, y1); g.lineTo(x1 - h * Math.cos(a - 0.45), y1 - h * Math.sin(a - 0.45)); g.lineTo(x1 - h * Math.cos(a + 0.45), y1 - h * Math.sin(a + 0.45)); g.closePath(); g.fill();
	g.restore();
}
export const rgba = (hex: string, a: number): [number, number, number, number] => { const [r, g, b] = rgb(hex); return [r, g, b, Math.round(a * 255)]; };
/** 캔버스에 글자. 사이트와 같은 글꼴 */
export function text(g: CanvasRenderingContext2D, s: string, x: number, y: number, color: string, o: { size?: number; weight?: number; align?: CanvasTextAlign; base?: CanvasTextBaseline; halo?: string } = {}) {
	g.save();
	g.font = `${o.weight ?? 500} ${o.size ?? 13}px Pretendard, sans-serif`;
	g.textAlign = o.align ?? 'left';
	g.textBaseline = o.base ?? 'middle';
	if (o.halo) { g.strokeStyle = o.halo; g.lineWidth = 4; g.lineJoin = 'round'; g.strokeText(s, x, y); }
	g.fillStyle = color;
	g.fillText(s, x, y);
	g.restore();
}
