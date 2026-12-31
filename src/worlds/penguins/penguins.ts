/* 펭귄 그림을 함께 쓰는 시뮬레이션들의 약속.
   특징(무엇을 쟀는가), 종의 색과 모양, 한 번 그린 바탕을 간직하는 법.
   그림은 Scatter.svelte, 독자가 옮기는 새 펭귄은 Newcomer.svelte. */
import { PENGUINS, SPECIES, type PenguinRow } from '../../data/penguins.ts';
import type { Mark } from '../../kit/canvas.ts';
import type { Scale } from '../../kit/scale.ts';
import type { Tone } from '../../kit/theme.svelte.ts';

export { PENGUINS, PENGUIN_SOURCE, SPECIES, type PenguinRow } from '../../data/penguins.ts';

/** 0 아델리, 1 턱끈, 2 젠투 */
export type Species = 0 | 1 | 2;
export const SP_TONE: readonly Tone[] = ['c1', 'c2', 'c3'];
export const SP_MARK: readonly Mark[] = ['dot', 'tri', 'square'];

export interface Feature {
	key: 'bill' | 'depth' | 'flipper' | 'mass';
	/** PenguinRow 에서 몇 번째 칸인가 */
	at: 1 | 2 | 3 | 4;
	name: string; unit: string;
	/** 모든 점이 여유 있게 들어가는 그림 범위 */
	range: [number, number];
	/** 읽을 때 쓰는 소수 자리 */
	digits: number;
}
export const BILL: Feature = { key: 'bill', at: 1, name: '부리 길이', unit: 'mm', range: [31, 61], digits: 1 };
export const DEPTH: Feature = { key: 'depth', at: 2, name: '부리 두께', unit: 'mm', range: [12.4, 22.2], digits: 1 };
export const FLIPPER: Feature = { key: 'flipper', at: 3, name: '날개 길이', unit: 'mm', range: [169, 234], digits: 0 };
export const MASS: Feature = { key: 'mass', at: 4, name: '몸무게', unit: 'g', range: [2550, 6450], digits: 0 };
export const FEATURES = [BILL, DEPTH, FLIPPER, MASS] as const;
/** 축에 적는 이름: 부리 길이 (mm) */
export const axisName = (f: Feature) => `${f.name} (${f.unit})`;

/** 고른 종만. 차례는 자료의 차례 그대로 */
export const only = (...kinds: Species[]): PenguinRow[] => PENGUINS.filter((p) => kinds.includes(p[0] as Species));
/** 그림 위 설명(legend)에 넣을 종 */
export const speciesLegend = (...kinds: Species[]) => (kinds.length ? kinds : ([0, 1, 2] as Species[])).map((k) => ({ tone: SP_TONE[k], text: SPECIES[k], mark: (['dot', 'tri', 'square'] as const)[k] }));

/** 오래 걸리는 바탕(경계 색칠 등)을 한 번만 그려 두고 다시 쓴다.
    const back = keep(); … draw 안에서 back(g, s, 바탕이 달라졌는지 알려 줄 열쇠, 그리는 함수) */
export function keep() {
	let last: { key: string; cv: HTMLCanvasElement } | null = null;
	return (g: CanvasRenderingContext2D, s: Scale, key: string, paint: (g: CanvasRenderingContext2D, s: Scale) => void) => {
		const id = [key, s.w, s.h, s.xd, s.yd, s.c.paper, g.canvas.width].join('|');
		if (last?.key !== id) {
			const cv = document.createElement('canvas');
			cv.width = g.canvas.width; cv.height = g.canvas.height;
			const q = cv.getContext('2d')!, k = g.canvas.width / s.w;
			q.setTransform(k, 0, 0, k, 0, 0);
			paint(q, s);
			last = { key: id, cv };
		}
		g.drawImage(last.cv, 0, 0, s.w, s.h);
	};
}

type Rgba = readonly [number, number, number, number];
/** 평면의 자리마다 ask 의 답(무리 번호)에 따라 색칠하고, 답이 갈리는 자리에 line 색으로 경계를 긋는다.
    답이 갈리는 곳만 잘게 나누어 다시 물어보므로 경계가 또렷하고 빠르다.
    fine 은 가장 작은 칸(px), coarse 는 처음에 훑는 칸(px)으로 fine 의 2, 4, 8… 배 */
export function paintRegions(g: CanvasRenderingContext2D, s: Scale, ask: (x: number, y: number) => number, colors: readonly Rgba[], { line, fine = 2, coarse = 8 }: { line?: Rgba; fine?: number; coarse?: number } = {}) {
	let step = coarse, nx = Math.ceil((s.r - s.l) / step), ny = Math.ceil((s.b - s.t) / step);
	const at = (i: number, j: number) => ask(s.ix(Math.min(s.r, s.l + (i + 0.5) * step)), s.iy(Math.min(s.b, s.t + (j + 0.5) * step)));
	let now = new Int8Array(nx * ny);
	for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) now[j * nx + i] = at(i, j);
	while (step > fine) {
		const px = nx, py = ny, old = now;
		step /= 2; nx = px * 2; ny = py * 2; now = new Int8Array(nx * ny);
		for (let j = 0; j < py; j++) for (let i = 0; i < px; i++) {
			const v = old[j * px + i];
			let edge = false;
			for (let b = Math.max(0, j - 1); b <= Math.min(py - 1, j + 1) && !edge; b++) for (let a = Math.max(0, i - 1); a <= Math.min(px - 1, i + 1); a++) if (old[b * px + a] !== v) { edge = true; break; }
			for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) now[(j * 2 + b) * nx + i * 2 + a] = edge ? at(i * 2 + a, j * 2 + b) : v;
		}
	}
	const cv = document.createElement('canvas');
	cv.width = nx; cv.height = ny;
	const q = cv.getContext('2d')!, im = q.createImageData(nx, ny);
	now.forEach((v, i) => im.data.set(line && ((i % nx < nx - 1 && now[i + 1] !== v) || (i + nx < now.length && now[i + nx] !== v)) ? line : colors[v], i * 4));
	q.putImageData(im, 0, 0);
	g.save();
	g.imageSmoothingEnabled = false;
	g.beginPath(); g.rect(s.l, s.t, s.r - s.l, s.b - s.t); g.clip();
	g.drawImage(cv, s.l, s.t, nx * step, ny * step);
	g.restore();
}
