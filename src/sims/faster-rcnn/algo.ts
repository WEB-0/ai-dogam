/*
  Faster R-CNN 의 두 단계를 잇는 셈. 첫째 단계가 앵커 432개에 매긴 점수에서 볼 만한 자리를 고르고, 둘째 단계가 그 자리마다 낸 답을 모아 겹친 것을 지운다.
  신경망(rpn, roi)은 worlds/scene/model.ts, 정답과 견주기는 worlds/boxes/judge.ts 에 있다.
*/
import { judge, type Judged, type Truth } from '../../worlds/boxes/judge.ts';
import { iou, nmsSteps } from '../../worlds/scene/geom.ts';
import type { Proposal, RoiOut } from '../../worlds/scene/model.ts';
import type { Box } from '../../worlds/scene/scene.ts';

/** 둘째 단계에 넘길 수 있는 가장 많은 자리와, 조작부에서 고를 수 있는 수 */
export const MOST = 100, STEPS: readonly number[] = [1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 16, 24, 36, 50, 75, MOST];
/** 자리와 물체가 이만큼은 겹쳐야 그 물체를 짚은 것으로 친다 */
export const TOUCH = 0.3;

/** 첫째 단계의 마무리: 점수가 높은 차례로 고르되, 이미 고른 자리와 thr 보다 많이 겹치면 건너뛴다 */
export function choose(all: readonly Proposal[], most = MOST, thr = 0.7): Proposal[] {
	const out: Proposal[] = [];
	for (const p of all.slice().sort((a, b) => b.score - a.score)) {
		if (out.length >= most) break;
		if (p.box[2] - p.box[0] > 1 && p.box[3] - p.box[1] > 1 && out.every((q) => iou(q.box, p.box) <= thr)) out.push(p);
	}
	return out;
}

/** 둘째 단계가 본 자리 하나와 그 답 */
export interface Look { /** 첫째 단계가 매긴 차례(0부터). 손으로 놓은 자리는 -1 */ rank: number; box: Box; out: RoiOut }
/** 본 자리의 끝: 문턱을 넘지 못해 버림, 답으로 남음, 같은 물체를 더 확신한 자리가 있어 지움 */
export type Fate = { how: 'low' } | { how: 'kept' } | { how: 'gone'; by: number; iou: number };
export interface Settled { fate: Fate[]; /** 남은 자리의 번호. 점수가 높은 차례 */ kept: number[] }
export function settle(looks: readonly Look[], conf = 0.5, thr = 0.5): Settled {
	const over = looks.map((_, i) => i).filter((i) => looks[i].out.score > conf), fate: Fate[] = looks.map(() => ({ how: 'low' })), kept: number[] = [];
	for (const s of nmsSteps(over.map((i) => looks[i].out), thr)) {
		const k = over[s.keep];
		kept.push(k); fate[k] = { how: 'kept' };
		for (const d of s.drop) fate[over[d.i]] = { how: 'gone', by: k, iou: d.iou };
	}
	return { fate, kept };
}
/** 본 자리들로 낸 답을 채점한다 */
export const grade = (looks: readonly Look[], truth: readonly Truth[], s = settle(looks)): Judged<RoiOut> => judge(s.kept.map((i) => looks[i].out), truth);

/** 둘째 단계의 답에서 가장 큰 것: 0 은 배경, 1… 은 KO 의 차례에 1 을 더한 것 */
export const topOf = (o: RoiOut) => (o.probs[0] >= o.score ? 0 : o.cls + 1);

/**
 * 놓친 물체 t 를 왜 놓쳤는가. i 는 그 까닭이 된 자리의 번호.
 *   never 넘어온 자리 가운데 이 물체를 짚은 것이 없다     low  알아보았지만 문턱을 넘지 못했다
 *   gone  알아보았지만 다른 상자와 겹쳐 지워졌다          saw  자리는 보았는데 다른 답을 하거나 상자가 어긋났다
 */
export type Lost = { how: 'never' } | { how: 'low' | 'saw'; i: number } | { how: 'gone'; i: number; by: number; iou: number };
export function lost(looks: readonly Look[], s: Settled, t: Truth, all: readonly Truth[]): Lost {
	let i = -1, near = -1, most = 0;
	looks.forEach((l, k) => {
		const v = iou(l.box, t.box), w = iou(l.out.box, t.box);
		if (v >= TOUCH && v > most) { most = v; near = k; }
		if (l.out.cls === t.cls && w >= 0.5 && all.every((q) => q.i === t.i || q.cls !== t.cls || iou(l.out.box, q.box) < w) && (i < 0 || l.out.score > looks[i].out.score)) i = k;
	});
	const f = i < 0 ? null : s.fate[i];
	if (f?.how === 'gone') return { how: 'gone', i, by: f.by, iou: f.iou };
	if (f?.how === 'low') return { how: 'low', i };
	return near < 0 ? { how: 'never' } : { how: 'saw', i: near };
}
/** 앞에서부터 몇 곳을 보아야 이 물체를 찾는가. 끝까지 보아도 못 찾으면 0 */
export function needs(ranked: readonly Look[], t: Truth, truth: readonly Truth[]): number {
	for (let k = 1; k <= ranked.length; k++) if (iou(ranked[k - 1].box, t.box) >= TOUCH && !grade(ranked.slice(0, k), truth).missed.some((q) => q.i === t.i)) return k;
	return 0;
}
