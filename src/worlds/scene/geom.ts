/* 상자와 마스크 계산: 겹친 비율(IoU), 겹치는 상자 지우기(NMS), 맞힌 정도(AP), 확률 지도를 윤곽선으로 바꾸기 */
import type { Box } from './scene.ts';

export const area = (b: Box) => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
export const centerOf = (b: Box): [number, number] => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
export const clip = (b: Box, size = 96): Box => [Math.max(0, Math.min(size, b[0])), Math.max(0, Math.min(size, b[1])), Math.max(0, Math.min(size, b[2])), Math.max(0, Math.min(size, b[3]))];
/** 겹친 부분의 상자. 겹치지 않으면 넓이가 0 */
export const overlap = (a: Box, b: Box): Box => { const x = Math.max(a[0], b[0]), y = Math.max(a[1], b[1]); return [x, y, Math.max(x, Math.min(a[2], b[2])), Math.max(y, Math.min(a[3], b[3]))]; };
/** 겹친 넓이 ÷ 합친 넓이. 0 이면 떨어져 있고 1 이면 똑같다 */
export function iou(a: Box, b: Box): number { const i = area(overlap(a, b)), u = area(a) + area(b) - i; return u > 0 ? i / u : 0; }
/** 마스크 두 장의 IoU. at 보다 큰 화소를 안쪽으로 친다 */
export function maskIou(a: ArrayLike<number>, b: ArrayLike<number>, at = 0.5): number { let i = 0, u = 0; for (let k = 0; k < a.length; k++) { const p = a[k] > at, q = b[k] > at; if (p && q) i++; if (p || q) u++; } return u ? i / u : 0; }
/** 마스크에 꼭 맞춘 상자 (0…96 좌표). 비어 있으면 null */
export function maskBox(m: ArrayLike<number>, w: number, h = w, at = 0.5, size = 96): Box | null {
	let x0 = w, y0 = h, x1 = -1, y1 = -1;
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x] > at) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
	return x1 < 0 ? null : [(x0 * size) / w, (y0 * size) / h, ((x1 + 1) * size) / w, ((y1 + 1) * size) / h];
}

/** 찾은 상자 하나 */
export interface Det { box: Box; /** 0…1 */ score: number; /** CLASSES 의 번호 */ cls: number }
export interface NmsStep {
	/** 이번에 남기기로 한 상자의 번호 (남은 것 가운데 점수가 가장 높다) */
	keep: number;
	/** 그 상자와 많이 겹쳐서 지운 상자들 */
	drop: { i: number; iou: number }[];
	/** 견주어 보았지만 덜 겹쳐서 남겨 둔 상자들 */
	stay: { i: number; iou: number }[];
}
/** NMS 를 한 단계씩. 점수가 가장 높은 상자를 남기고, 그것과 thr 보다 많이 겹치는 상자를 지우는 일을 되풀이한다 */
export function nmsSteps(ds: readonly Det[], thr = 0.5, byClass = true): NmsStep[] {
	let left = ds.map((_, i) => i).sort((a, b) => ds[b].score - ds[a].score || a - b);
	const steps: NmsStep[] = [];
	while (left.length) {
		const keep = left[0], drop: NmsStep['drop'] = [], stay: NmsStep['stay'] = [];
		for (const i of left.slice(1)) { if (byClass && ds[i].cls !== ds[keep].cls) { stay.push({ i, iou: 0 }); continue; } const v = iou(ds[keep].box, ds[i].box); (v > thr ? drop : stay).push({ i, iou: v }); }
		steps.push({ keep, drop, stay });
		left = stay.map((s) => s.i);
	}
	return steps;
}
/** NMS 의 결과: 남긴 상자의 번호 (점수가 높은 차례) */
export const nms = (ds: readonly Det[], thr = 0.5, byClass = true): number[] => nmsSteps(ds, thr, byClass).map((s) => s.keep);

/** 찾은 상자를 정답과 짝짓는다. 점수가 높은 것부터, 아직 짝이 없는 같은 종류의 정답 가운데 가장 많이 겹치는 것과. 짝이 없으면 -1 */
export function match(ds: readonly Det[], truth: readonly { box: Box; cls: number }[], thr = 0.5): { of: number[]; iou: number[]; missed: number[] } {
	const of = ds.map(() => -1), best = ds.map(() => 0), used = new Set<number>();
	for (const i of ds.map((_, k) => k).sort((a, b) => ds[b].score - ds[a].score || a - b)) {
		let k = -1, v = 0;
		truth.forEach((t, j) => { if (used.has(j) || t.cls !== ds[i].cls) return; const q = iou(ds[i].box, t.box); if (q > v) { v = q; k = j; } });
		best[i] = v;
		if (k >= 0 && v >= thr) { of[i] = k; used.add(k); }
	}
	return { of, iou: best, missed: truth.map((_, j) => j).filter((j) => !used.has(j)) };
}
/** 정밀도-재현율 곡선과 그 아래 넓이(AP). hit[i] 는 i번째 예측이 맞았는가, total 은 정답의 수 */
export function averagePrecision(hit: readonly boolean[], score: readonly number[], total: number): { ap: number; curve: { recall: number; precision: number; score: number }[] } {
	const order = hit.map((_, i) => i).sort((a, b) => score[b] - score[a] || a - b), curve: { recall: number; precision: number; score: number }[] = [];
	let tp = 0, ap = 0, top = 0;
	order.forEach((i, n) => { if (hit[i]) tp++; curve.push({ recall: total ? tp / total : 0, precision: tp / (n + 1), score: score[i] }); });
	for (let n = curve.length - 1; n >= 0; n--) { top = Math.max(top, curve[n].precision); ap += (curve[n].recall - (n ? curve[n - 1].recall : 0)) * top; }
	return { ap, curve };
}

/** w×h 지도를 W×H 로 부드럽게 늘리거나 줄인다 (칸 한가운데 기준) */
export function resize(src: ArrayLike<number>, w: number, h: number, W: number, H = W): Float32Array {
	const o = new Float32Array(W * H);
	for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) o[y * W + x] = bilinear(src, w, h, ((x + 0.5) * w) / W - 0.5, ((y + 0.5) * h) / H - 0.5);
	return o;
}
/** 지도에서 소수 자리의 값을 네 칸을 섞어 읽는다. 바깥은 가장자리 값 */
export function bilinear(m: ArrayLike<number>, w: number, h: number, u: number, v: number, off = 0): number {
	u = Math.max(0, Math.min(w - 1, u)); v = Math.max(0, Math.min(h - 1, v));
	const x = Math.min(w - 1, Math.floor(u)), y = Math.min(h - 1, Math.floor(v)), a = u - x, b = v - y, x1 = Math.min(w - 1, x + 1), y1 = Math.min(h - 1, y + 1);
	return (m[off + y * w + x] * (1 - a) + m[off + y * w + x1] * a) * (1 - b) + (m[off + y1 * w + x] * (1 - a) + m[off + y1 * w + x1] * a) * b;
}
/** 상자 안 n×n 확률을 size×size 그림 자리에 되돌려 놓는다. 상자 밖은 0 */
export function paste(p: ArrayLike<number>, n: number, box: Box, size = 96): Float32Array {
	const o = new Float32Array(size * size), k = 96 / size;
	for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const u = ((x + 0.5) * k - box[0]) / (box[2] - box[0]), v = ((y + 0.5) * k - box[1]) / (box[3] - box[1]); if (u > 0 && u < 1 && v > 0 && v < 1) o[y * size + x] = bilinear(p, n, n, u * n - 0.5, v * n - 0.5); }
	return o;
}
/**
 * 확률 지도의 윤곽선을 SVG 경로로 바꾼다 (0…96 좌표). 큰 화면에서도 매끄럽다.
 * box 는 지도가 덮는 자리. 전체 그림이면 비워 둔다. <path d fill-rule="evenodd"> 로 그린다
 */
export function maskPath(m: ArrayLike<number>, w: number, h = w, level = 0.5, box: Box = [0, 0, 96, 96]): string {
	/* 둘레에 0 을 한 겹 둘러 윤곽이 반드시 닫히게 한다 */
	const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : m[y * w + x]);
	const next = new Map<number, number>(), pos = new Map<number, readonly [number, number]>(), W = w + 2, sx = (box[2] - box[0]) / w, sy = (box[3] - box[1]) / h;
	/* 모서리 번호: 가로 모서리(x,y)-(x+1,y) 는 짝수, 세로 모서리(x,y)-(x,y+1) 는 홀수 */
	const side = (x: number, y: number, down: 0 | 1) => {
		const id = ((y + 1) * W + x + 1) * 2 + down;
		if (!pos.has(id)) { const a = at(x, y), b = down ? at(x, y + 1) : at(x + 1, y), t = Math.max(0.02, Math.min(0.98, (level - a) / (b - a))); pos.set(id, [box[0] + Math.max(0, Math.min(w, x + 0.5 + (down ? 0 : t))) * sx, box[1] + Math.max(0, Math.min(h, y + 0.5 + (down ? t : 0))) * sy]); }
		return id;
	};
	for (let y = -1; y < h; y++) for (let x = -1; x < w; x++) {
		const a = at(x, y) > level, b = at(x + 1, y) > level, c = at(x + 1, y + 1) > level, d = at(x, y + 1) > level, code = (a ? 8 : 0) | (b ? 4 : 0) | (c ? 2 : 0) | (d ? 1 : 0);
		if (code === 0 || code === 15) continue;
		const T = () => side(x, y, 0), B = () => side(x, y + 1, 0), L = () => side(x, y, 1), R = () => side(x + 1, y, 1), go = (p: number, q: number) => next.set(p, q);
		/* 안쪽을 오른편에 두고 돈다 */
		if (code === 1) go(L(), B()); else if (code === 2) go(B(), R()); else if (code === 3) go(L(), R()); else if (code === 4) go(R(), T()); else if (code === 5) { go(L(), T()); go(R(), B()); } else if (code === 6) go(B(), T()); else if (code === 7) go(L(), T());
		else if (code === 8) go(T(), L()); else if (code === 9) go(T(), B()); else if (code === 10) { go(T(), R()); go(B(), L()); } else if (code === 11) go(T(), R()); else if (code === 12) go(R(), L()); else if (code === 13) go(R(), B()); else go(B(), L());
	}
	let d = '';
	const f = (v: number) => Math.round(v * 100) / 100;
	while (next.size) {
		const st = next.keys().next().value!;
		let k = st, first = true;
		do { const p = pos.get(k)!; d += `${first ? 'M' : 'L'}${f(p[0])} ${f(p[1])}`; first = false; const n = next.get(k); next.delete(k); if (n === undefined) break; k = n; } while (k !== st);
		d += 'Z';
	}
	return d;
}
