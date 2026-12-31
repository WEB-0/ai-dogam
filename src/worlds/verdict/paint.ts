/* 이상한 정도를 바탕에 칠하는 법. 세 편 모두 파랑이 짙을수록 이상하다. */
import type { Scale } from '../../kit/scale.ts';
import { rgb, type Tone } from '../../kit/theme.svelte.ts';
import { DAYS } from './days.ts';
export type Draw = (g: CanvasRenderingContext2D, s: Scale) => void;

/** 오래 걸리는 바탕을 한 번만 그려 두고 다시 쓴다. key, 그림 크기, 색이 그대로면 그려 둔 것을 옮긴다 */
export function keep() {
	let last: { id: string; cv: HTMLCanvasElement } | null = null;
	return (g: CanvasRenderingContext2D, s: Scale, key: string, paint: Draw) => {
		const id = [key, s.w, s.h, s.xd, s.yd, s.c.paper, g.canvas.width].join('|');
		if (last?.id !== id) {
			const cv = document.createElement('canvas'); cv.width = g.canvas.width; cv.height = g.canvas.height;
			const q = cv.getContext('2d')!, k = g.canvas.width / s.w; q.setTransform(k, 0, 0, k, 0, 0);
			paint(q, s); last = { id, cv };
		}
		g.drawImage(last.cv, 0, 0, s.w, s.h);
	};
}
/** 바둑판으로 나눈 자리. 왼쪽 위 칸부터 한 줄씩 센다 */
export interface Cells { nx: number; ny: number; /** 한 칸의 px */ px: number; /** 칸 가운데의 값 */ x: (i: number) => number; y: (j: number) => number }
export function cells(s: Scale, px: number): Cells {
	return { nx: Math.ceil((s.r - s.l) / px), ny: Math.ceil((s.b - s.t) / px), px, x: (i) => s.ix(s.l + (i + 0.5) * px), y: (j) => s.iy(s.t + (j + 0.5) * px) };
}
/** 칸마다의 이상한 정도(0…1)를 파랑의 짙기로 칠한다 */
export function tint(g: CanvasRenderingContext2D, s: Scale, q: Cells, v: ArrayLike<number>, { smooth = false, max = 0.62 } = {}) {
	const cv = document.createElement('canvas'); cv.width = q.nx; cv.height = q.ny;
	const p = cv.getContext('2d')!, im = p.createImageData(q.nx, q.ny), [r, gr, b] = rgb(s.c.model);
	for (let i = 0, k = 0; i < q.nx * q.ny; i++, k += 4) { im.data[k] = r; im.data[k + 1] = gr; im.data[k + 2] = b; im.data[k + 3] = 255 * max * Math.max(0, Math.min(1, v[i])); }
	p.putImageData(im, 0, 0);
	g.save(); g.imageSmoothingEnabled = smooth; g.beginPath(); g.rect(s.l, s.t, s.r - s.l, s.b - s.t); g.clip();
	g.drawImage(cv, s.l, s.t, q.nx * q.px, q.ny * q.px); g.restore();
}

/** 그림 속에 적을 글. x, y 는 가리키는 자리(기온, 천 회) */
export interface Label { x: number; y: number; text: string; tone?: Tone }
const wide = (t: string) => [...t].reduce((w, c) => w + (c >= '가' ? 13 : c === ' ' ? 4 : 8.4), 0);
const AROUND = [[12, 0], [-12, 0], [9, -19], [-9, -19], [9, 19], [-9, 19], [14, -36], [-14, -36], [14, 36], [-14, 36], [26, -54], [-26, -54]];
/** 글마다 다른 날과 다른 글을 가장 적게 가리는 자리를 고른다. far 이면 점과 글을 가는 선으로 잇는다 */
export function place(s: Scale, labels: readonly Label[]) {
	const taken: number[][] = labels.map((l) => [s.x(l.x) - 9, s.y(l.y) - 9, s.x(l.x) + 9, s.y(l.y) + 9]);
	return labels.map((q) => {
		const w = wide(q.text), px = s.x(q.x), py = s.y(q.y);
		let best = { cost: Infinity, l: 0, t: 0, dx: 0, dy: 0 };
		for (const [dx, dy] of AROUND) {
			const l = dx > 0 ? px + dx : px + dx - w, t = py + dy - 9, hit = (x0: number, y0: number, x1: number, y1: number) => x0 < l + w + 2 && x1 > l - 2 && y0 < t + 19 && y1 > t - 1;
			let cost = Math.hypot(dx, dy) / 24;
			if (l < s.l + 2 || l + w > s.r + 6 || t < s.t - 6 || t + 18 > s.b + 2) cost += 99;
			for (const d of DAYS) { const a = s.x(d.x), b = s.y(d.y); if (hit(a - 3, b - 3, a + 3, b + 3)) cost++; }
			for (const o of taken) if (hit(o[0], o[1], o[2], o[3])) cost += 9;
			/* 이름표가 제 점보다 이름표가 달린 다른 점에 더 가까우면 어느 점의 것인지 헷갈린다 */
			const gap = (x: number, y: number) => Math.hypot(Math.max(l - x, 0, x - l - w), Math.max(t - y, 0, y - t - 18));
			for (const o of labels) if (o !== q && gap(s.x(o.x), s.y(o.y)) < gap(px, py) + 6) cost += 4;
			if (cost < best.cost) best = { cost, l, t, dx, dy };
		}
		/* 아주 좁은 화면에서는 어디에 놓아도 밖으로 나간다. 안으로 당기고, 그래서 제 점을 덮으면 위아래로 비킨다 */
		const inside = Math.max(2, Math.min(best.l, s.w - w - 3));
		if (inside !== best.l) { best.l = inside; if (inside < px + 8 && inside + w > px - 8 && Math.abs(best.dy) < 18) best.t = py + (best.dy < 0 || py > s.b - 40 ? -30 : 12); }
		taken.push([best.l, best.t, best.l + w, best.t + 18]);
		return { ...q, px, py, lx: best.l, ly: best.t + 14, far: Math.abs(best.dy) > 30, ex: best.dx > 0 ? best.l - 3 : best.l + w + 3, ey: best.t + 9 };
	});
}
