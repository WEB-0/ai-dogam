/*
  모델이 찾은 상자를 정답과 견주어 맞음, 틀림, 놓침으로 나누고, 그것을 그림에 얹을 상자와 우리말로 바꾼다.
    const j = judge(found, truthOf(scene));      found 는 { box, cls, score } 의 목록 (worlds/scene 의 detect, rcnn 이 주는 것)
    j.list  찾은 것마다 { d, ok, of, iou, why }     j.missed  놓친 물체      j.right j.wrong j.total  개수
    <Photo {scene} marks={marksOf(j)} label="…" />
  맞음은 정답 상자와 절반 넘게 겹치고(IoU 0.5) 종류도 같을 때다. 한 물체에 상자를 둘 치면 점수가 높은 하나만 맞은 것으로 친다.
*/
import { centerOf, iou, match, type Det } from '../scene/geom.ts';
import { CLASSES, CLASS_KO, type Box, type Scene } from '../scene/scene.ts';
import type { Mark } from './marks.ts';

/** 종류의 우리말 이름. 번호는 CLASSES 의 차례 */
export const KO: readonly string[] = CLASSES.map((c) => CLASS_KO[c]);
export interface Truth { /** scene.objects 의 번호 */ i: number; cls: number; box: Box }
/** 정답. 3분의 1도 보이지 않는 물체는 세지 않는다 */
export const truthOf = (s: Scene): Truth[] => s.objects.filter((o) => o.visible > 0.33).map((o) => ({ i: o.i, cls: CLASSES.indexOf(o.cls), box: o.box }));

/** 틀린 까닭: 같은 물체에 또 쳤다, 이름이 틀렸다, 자리가 어긋났다, 물체가 없는 곳이다 */
export type Why = 'twice' | 'name' | 'shift' | 'none';
export interface Verdict<T extends Det = Det> { d: T; ok: boolean; /** 맞힌 물체의 번호. 틀렸으면 -1 */ of: number; iou: number; why: Why | null }
export interface Judged<T extends Det = Det> { list: Verdict<T>[]; missed: Truth[]; right: number; wrong: number; total: number }

export function judge<T extends Det>(found: readonly T[], truth: readonly Truth[]): Judged<T> {
	const m = match(found, truth), near = (d: T, same: boolean) => Math.max(0, ...truth.filter((t) => (t.cls === d.cls) === same).map((t) => iou(t.box, d.box)));
	const list = found.map((d, k): Verdict<T> => {
		const ok = m.of[k] >= 0;
		return { d, ok, of: ok ? truth[m.of[k]].i : -1, iou: m.iou[k], why: ok ? null : near(d, true) >= 0.5 ? 'twice' : near(d, false) >= 0.5 ? 'name' : near(d, true) >= 0.15 ? 'shift' : 'none' };
	});
	const right = list.filter((v) => v.ok).length;
	return { list, missed: m.missed.map((k) => truth[k]), right, wrong: list.length - right, total: truth.length };
}

export const percent = (v: number) => `${Math.round(v * 100)}%`;
/** 상자에 붙이는 이름: ‘강아지 89%’ */
export const tagOf = (d: Det) => `${KO[d.cls]} ${percent(d.score)}`;
/** 맞은 상자는 파랑, 틀린 상자는 자홍, 놓친 물체는 초록 점선 */
export const marksOf = (j: Judged): Mark[] => [
	...j.list.filter((v) => !v.ok).map((v): Mark => ({ box: v.d.box, kind: 'wrong', text: `${tagOf(v.d)} 틀림` })),
	...j.missed.map((t): Mark => ({ box: t.box, kind: 'missed', text: `놓친 ${KO[t.cls]}` })),
	...j.list.filter((v) => v.ok).map((v): Mark => ({ box: v.d.box, kind: 'right', text: tagOf(v.d) }))
];

/** 그림에서의 자리: ‘왼쪽 위’, ‘오른쪽’, ‘아래쪽’, ‘가운데’ */
export function placeOf(b: Box): string {
	const [x, y] = centerOf(b), side = x < 32 ? '왼쪽' : x > 64 ? '오른쪽' : '', row = y < 32 ? '위' : y > 64 ? '아래' : '';
	return side && row ? `${side} ${row}` : side || (row ? `${row}쪽` : '가운데');
}
/** 물체를 부르는 말. 같은 종류가 또 있으면 자리를 붙인다: ‘가방’, ‘왼쪽 위의 공’ */
export const nameOf = (t: Truth, all: readonly Truth[]): string => (all.some((q) => q.i !== t.i && q.cls === t.cls) ? `${placeOf(t.box)}의 ${KO[t.cls]}` : KO[t.cls]);
