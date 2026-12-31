/*
  겹쳐 선 물체를 오려 내는 두 방법.
    종류만 칠하기      lead(prob, k) 로 칸마다 종류 k 가 이겼는지 보고, blobs(…) 로 이어진 칸을 한 덩어리로 묶는다
    상자마다 칠하기    Faster R-CNN 이 찾은 상자마다 cutOf(…) 가 28×28칸의 답을 내어 그림 자리에 놓는다 (Mask R-CNN)
    채점               shareOf(…) 는 조각이 누구를 얼마나 담았는지, apart(…) 는 두 사람을 따로 오려 냈는지
    겹쳐 선 두 사람    duoOf, setGap, rangeOf 로 앞사람을 옆으로 옮긴다
  신경망(rcnn, maskHead, unet)은 worlds/scene/model.ts, 상자의 채점은 worlds/boxes/judge.ts 에 있다.
*/
import { CROWD } from '../../worlds/boxes/pictures.ts';
import { centerOf, iou, paste, type Det } from '../../worlds/scene/geom.ts';
import type { Grid } from '../../worlds/scene/fast.ts';
import { snapBox, type Feat, type RoiOut, type SceneModel } from '../../worlds/scene/model.ts';
import { buildScene, makeScene, moveItem, SIZE, type Box, type Scene, type SceneOpt, type SceneSpec } from '../../worlds/scene/scene.ts';

const ALL: Box = [0, 0, SIZE, SIZE];

/* ---------- 종류만 칠하기 ---------- */
export interface Blob { /** side×side. 0.5 를 넘는 칸이 이 덩어리다 */ map: Float32Array; side: number; box: Box }
/** 칸마다 종류 k 의 확률이 나머지 가운데 가장 큰 것을 얼마나 앞서는가를 0…1 로. 0.5 를 넘으면 그 칸의 답이 k 다 */
export function lead(prob: Grid, k: number): Float32Array {
	const n = prob.h * prob.w, o = new Float32Array(n);
	for (let i = 0; i < n; i++) { let top = 0; for (let c = 0; c < prob.c; c++) if (c !== k) top = Math.max(top, prob.data[c * n + i]); o[i] = (prob.data[k * n + i] - top + 1) / 2; }
	return o;
}
/** 위아래와 양옆으로 이어진 칸을 한 덩어리로 묶는다. 큰 것부터. 그림 넓이의 0.5% 가 안 되는 부스러기는 세지 않는다 */
export function blobs(on: ArrayLike<number>, side: number): Blob[] {
	const seen = new Uint8Array(side * side), out: (Blob & { size: number })[] = [], k = SIZE / side, least = 0.005 * side * side;
	for (let s = 0; s < seen.length; s++) {
		if (seen[s] || !(on[s] > 0.5)) continue;
		const mine: number[] = [s]; let x0 = side, y0 = side, x1 = 0, y1 = 0;
		seen[s] = 1;
		for (let at = 0; at < mine.length; at++) {
			const i = mine[at], x = i % side, y = (i - x) / side;
			x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
			for (const j of [x > 0 ? i - 1 : -1, x < side - 1 ? i + 1 : -1, i - side, i + side]) if (j >= 0 && j < seen.length && !seen[j] && on[j] > 0.5) { seen[j] = 1; mine.push(j); }
		}
		if (mine.length < least) continue;
		/* 다른 덩어리의 칸은 0 으로 지우고, 바깥 칸의 값은 남겨 경계를 매끄럽게 긋는다 */
		const map = Float32Array.from({ length: side * side }, (_, i) => (on[i] > 0.5 ? 0 : on[i]));
		for (const i of mine) map[i] = on[i];
		out.push({ map, side, size: mine.length, box: [x0 * k, y0 * k, (x1 + 1) * k, (y1 + 1) * k] });
	}
	return out.sort((a, b) => b.size - a.size);
}
/** 덩어리를 96×96 그림 자리에 놓는다 */
export const spread = (b: Blob): Float32Array => (b.side === SIZE ? b.map : paste(b.map, b.side, ALL));

/* ---------- 상자마다 따로 칠하기 ---------- */
export interface Cut { box: Box; cls: number; /** 28×28칸의 답: 상자의 주인일 확률 */ prob: Float32Array; /** 특징을 읽은 자리. 반올림하면 box 와 다르다 */ read: Box; /** 96×96 그림 자리에 놓은 것 */ map: Float32Array }
export function cutOf(m: SceneModel, f: Feat, d: { box: Box; cls: number }, snap = false): Cut {
	const o = m.maskHead(f, d.box, d.cls, { snap });
	return { box: d.box, cls: d.cls, prob: o.prob, read: snap ? snapBox(d.box) : d.box, map: o.paste(SIZE) };
}
/** 늘어놓는 차례: 사람을 왼쪽부터, 그다음 나머지를 점수가 높은 것부터 */
export const line = <T extends Det>(ds: readonly T[]): T[] => ds.slice().sort((a, b) => Number(a.cls !== 0) - Number(b.cls !== 0) || (a.cls === 0 && b.cls === 0 ? centerOf(a.box)[0] - centerOf(b.box)[0] : b.score - a.score));

/* ---------- 채점 ---------- */
export interface Share {
	/** 조각이 가장 많이 담은 물체의 번호 (scene.objects). 아무것도 담지 않았으면 -1 */ own: number;
	/** 그 물체의 보이는 부분과 겹친 비율 (겹친 넓이 ÷ 합친 넓이) */ iou: number;
	/** 그 물체의 보이는 부분 가운데 조각에 든 비율 */ cover: number;
	/** 조각 가운데 같은 종류의 다른 물체가 차지한 비율 */ mixed: number;
}
/** map 은 96×96 확률, inst 는 화소마다의 물체 번호 + 1 (scene.inst()). who 를 주면 그 물체와 견준다 */
export function shareOf(map: ArrayLike<number>, inst: ArrayLike<number>, s: Scene, who = -1): Share {
	const inside = new Int32Array(s.objects.length + 1), whole = new Int32Array(s.objects.length + 1);
	let size = 0, own = who;
	for (let i = 0; i < inst.length; i++) { whole[inst[i]]++; if (map[i] > 0.5) { inside[inst[i]]++; size++; } }
	if (own < 0) for (let k = 1, top = 0; k < inside.length; k++) if (inside[k] > top) { top = inside[k]; own = k - 1; }
	if (own < 0 || !size || !whole[own + 1]) return { own, iou: 0, cover: 0, mixed: 0 };
	const got = inside[own + 1], mate = s.objects.reduce((a, o, k) => a + (k !== own && o.cls === s.objects[own].cls ? inside[k + 1] : 0), 0);
	return { own, iou: got / (size + whole[own + 1] - got), cover: got / whole[own + 1], mixed: mate / size };
}
/** 두 사람을 따로 오려 냈는가: 저마다 절반 넘게 겹치는 조각이 있다. 한 조각이 두 사람 모두와 절반 넘게 겹칠 수는 없다 */
export const apart = (maps: readonly ArrayLike<number>[], inst: ArrayLike<number>, s: Scene, d: Duo): boolean => [d.back, d.front].every((who) => maps.some((m) => shareOf(m, inst, s, who).iou > 0.5));

/* ---------- 겹쳐 선 두 사람 ---------- */
/** 뒤에 선 사람과 앞에 선 사람의 번호. side 는 앞사람이 서 있는 쪽 */
export interface Duo { back: number; front: number; side: 1 | -1 }
/** 그림에서 가장 많이 겹친 두 사람. 사람이 하나뿐이면 null */
export function duoOf(s: Scene): Duo | null {
	const ps = s.objects.filter((o) => o.cls === 'person');
	let best: Duo | null = null, most = -1;
	for (const a of ps) for (const b of ps) {
		if (a.z > b.z || (a.z === b.z && a.i >= b.i)) continue;
		const v = iou(a.full, b.full);
		if (v > most) { most = v; best = { back: a.i, front: b.i, side: b.item.x < a.item.x ? -1 : 1 }; }
	}
	return best;
}
/** 앞사람을 옆으로 옮겨 두 사람 사이를 gap 화소로 맞춘 설명서 */
export const setGap = (spec: SceneSpec, d: Duo, gap: number): SceneSpec => moveItem(spec, d.front, spec.items[d.back].x + d.side * gap - spec.items[d.front].x, 0);
/** 뒷사람의 몸 가운데 앞사람에게 가려진 비율 */
export function hiddenOf(s: Scene, d: Duo): number { const b = s.objects[d.back].fullMask(), f = s.objects[d.front].fullMask(); let all = 0, c = 0; for (let i = 0; i < b.length; i++) if (b[i]) { all++; if (f[i]) c++; } return all ? c / all : 0; }
/** 정답에서 두 사람이 닿아 있는가. people 은 사람인 화소만 1 인 96×96 지도 */
export const touching = (people: ArrayLike<number>, inst: ArrayLike<number>, s: Scene, d: Duo): boolean => blobs(people, SIZE).some((b) => [d.back, d.front].every((who) => shareOf(b.map, inst, s, who).cover > 0));
/** 재어 둔 비율(rates.ts)의 몇째 칸인가. 0 은 닿지 않을 때, 1…6 은 가려진 비율 0–10%, 10–20% … */
export const binOf = (touch: boolean, hidden: number) => (touch ? Math.max(1, Math.min(6, Math.ceil(hidden * 10 - 1e-9))) : 0);
/** 사이가 gap 일 때 뒷사람이 가려질 비율. 그림을 다시 그리지 않고 앞사람의 모양만 옆으로 밀어 센다 */
function slide(s: Scene, d: Duo) {
	const at = Math.round(d.side * (s.spec.items[d.front].x - s.spec.items[d.back].x)), q = buildScene(setGap(s.spec, d, at)), B = q.objects[d.back], F = q.objects[d.front], b = B.fullMask(), f = F.fullMask(), whole = b.reduce((x, v) => x + v, 0);
	const cover = (gap: number) => { const k = d.side * (gap - at); let c = 0; for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) { const u = x - k; if (b[y * SIZE + x] && u >= 0 && u < SIZE && f[y * SIZE + u]) c++; } return c / whole; };
	return { at, B, F, cover };
}
/** 사이를 바꿀 수 있는 범위. near 에서는 뒷사람이 60% 까지 가려지고, far 는 앞사람이 그림 안에 있으면서 두 상자가 떨어지는 곳까지 */
export function rangeOf(s: Scene, d: Duo, { at, B, F, cover } = slide(s, d)): { near: number; far: number } {
	const room = d.side > 0 ? SIZE - F.full[2] : F.full[0], clear = d.side > 0 ? B.full[2] - F.full[0] : F.full[2] - B.full[0];
	let near = 1;
	while (near < at && cover(near) > 0.6) near++;
	return { near, far: at + Math.max(1, Math.floor(Math.min(room, clear + 3))) };
}
/** 알아보고도 지운 상자: 잃은 사람(box)과 절반 넘게 겹치고, 옆 사람(mate)보다 그 사람에 더 가까운 것 */
export function wiped(seen: readonly RoiOut[], found: readonly { from: number }[], box: Box, mate: Box): RoiOut | undefined {
	return seen.filter((o, i) => o.cls === 0 && o.score > 0.5 && iou(o.box, box) >= 0.5 && iou(o.box, box) > iou(o.box, mate) && !found.some((d) => d.from === i)).sort((x, y) => iou(y.box, box) - iou(x.box, box))[0];
}

/* ---------- 그림 ---------- */
export interface Pair { seed: number; opt?: SceneOpt; /** 두 사람 사이 (화소) */ gap: number }
/** 사람 둘, 강아지, 공이 있는 그림. 사람은 바짝 모여 선다 */
const TWO: SceneOpt = { crowd: true, people: 2, goals: 0, dogs: 1, balls: 1, bags: 0 };
/** 잘 나누는 그림과 잘 못 나누는 그림을 번갈아 둔다 */
export const PAIRS: readonly Pair[] = [{ seed: 63, opt: TWO, gap: 13 }, { seed: 246, opt: TWO, gap: 12 }, { ...CROWD, gap: 4 }, { seed: 37, opt: TWO, gap: 4 }, { seed: 311, opt: TWO, gap: 8 }, { seed: 275, opt: TWO, gap: 4 }];
export const sceneOf = (p: Pair): Scene => { const s = makeScene(p.seed, p.opt), d = duoOf(s); return d ? buildScene(setGap(s.spec, d, p.gap)) : s; };
/** searchPair(6)…searchPair(35) 가 찾은 [시드, 사이]. 느린 전화기에서는 찾는 데 1초 넘게 걸리기도 해서 적어 둔다 */
export const MORE: readonly (readonly [number, number])[] = [[7242, 11], [7292, 12], [7321, 8], [7367, 5], [7402, 10], [7451, 8], [7481, 13], [7527, 6], [7560, 13], [7612, 10], [7642, 13], [7681, 12], [7720, 10], [7761, 10], [7800, 6], [7846, 10], [7880, 8], [7928, 10], [7965, 9], [8001, 10], [8043, 9], [8082, 7], [8125, 7], [8183, 7], [8201, 3], [8247, 17], [8287, 6], [8323, 12], [8363, 8], [8404, 14]];
/** ‘다른 그림’ 단추. 골라 둔 그림, 찾아 둔 그림을 차례로 쓰고, 다 쓰면 새로 찾는다 */
export function pairAt(n: number): Pair {
	const at = MORE[n - PAIRS.length];
	return n < PAIRS.length ? PAIRS[n] : at ? { seed: at[0], opt: TWO, gap: at[1] } : searchPair(n);
}
/** 시드로 새 그림을 찾는다. 두 사람이 다 크고 나머지 물체는 잘 보이며, 뒷사람이 20% 쯤 가려지는 자리에서 시작한다 */
export function searchPair(n: number): Pair {
	for (let seed = 7000 + 40 * n; ; seed++) {
		const s = makeScene(seed, TWO), d = duoOf(s);
		if (!d || [d.back, d.front].some((i) => s.objects[i].full[3] - s.objects[i].full[1] < 40) || !['dog', 'ball'].every((c) => s.objects.some((o) => o.cls === c))) continue;
		const row = slide(s, d), { near, far } = rangeOf(s, d, row);
		if (far - near < 14) continue;
		let gap = near;
		while (gap < far && row.cover(gap) > 0.22) gap++;
		if (buildScene(setGap(s.spec, d, gap)).objects.every((o) => o.i === d.back || o.visible > 0.7)) return { seed, opt: TWO, gap };
	}
}
