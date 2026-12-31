/*
  YOLO 의 뒤처리: 144칸이 낸 상자 → 점수가 문턱을 넘은 것 → 겹친 것을 지우고 남긴 것.
  번호는 모두 칸의 번호(줄 × 12 + 칸)다. 신경망은 worlds/scene/model.ts, 정답과 견주기는 worlds/boxes/judge.ts 에 있다.
*/
import type { Truth } from '../../worlds/boxes/judge.ts';
import { centerOf, iou, nmsSteps } from '../../worlds/scene/geom.ts';
import { CELL, GRID, type Cell } from '../../worlds/scene/model.ts';

/** 겹친 상자 지우기의 한 차례: keep 을 남기고 drop 을 지운 뒤 left 개가 남아 기다린다 */
export interface Round { keep: number; drop: { i: number; iou: number }[]; left: number }
export interface Sift { /** 문턱을 넘은 칸 */ over: number[]; rounds: Round[]; /** 끝까지 남은 칸. 점수가 높은 차례 */ kept: number[] }

export function sift(cells: readonly Cell[], conf: number, thr = 0.5): Sift {
	const over = cells.map((_, i) => i).filter((i) => cells[i].score > conf);
	const rounds = nmsSteps(over.map((i) => cells[i]), thr).map((s) => ({ keep: over[s.keep], drop: s.drop.map((d) => ({ i: over[d.i], iou: d.iou })), left: s.stay.length }));
	return { over, rounds, kept: rounds.map((r) => r.keep) };
}

/** 재생의 k번째 장면. 1 은 지우기 전, 2 는 첫 차례를 마친 뒤, … */
export interface Frame { round: Round | null; kept: number[]; gone: number[]; wait: number[] }
export function frame(s: Sift, k: number): Frame {
	const done = s.rounds.slice(0, k - 1), out = new Set(done.flatMap((r) => [r.keep, ...r.drop.map((d) => d.i)])), round = done.at(-1) ?? null;
	return { round, kept: done.map((r) => r.keep), gone: round?.drop.map((d) => d.i) ?? [], wait: s.over.filter((i) => !out.has(i)) };
}

/** 칸 하나가 낸 상자의 끝: 문턱을 못 넘음, 남음, 다른 상자와 겹쳐 지워짐 */
export type Fate = { how: 'low' } | { how: 'kept'; beat: number } | { how: 'gone'; by: number; iou: number };
export function fateOf(s: Sift, i: number): Fate {
	for (const r of s.rounds) {
		if (r.keep === i) return { how: 'kept', beat: r.drop.length };
		const d = r.drop.find((q) => q.i === i);
		if (d) return { how: 'gone', by: r.keep, iou: d.iou };
	}
	return { how: 'low' };
}

const clamp = (v: number) => Math.max(0, Math.min(GRID - 1, v));
/** 점 (x, y) 가 놓인 칸 */
export const cellAt = (x: number, y: number) => clamp(Math.floor(y / CELL)) * GRID + clamp(Math.floor(x / CELL));
/** 이 물체의 한가운데가 놓인 칸 */
export const homeOf = (t: Truth) => cellAt(...centerOf(t.box));

/** 놓친 물체 t 에 맞는 상자가 있기는 했는가. low 는 점수가 문턱 아래, gone 은 겹쳐서 지워짐, none 은 어느 칸도 제대로 두르지 못함.
    같은 종류의 다른 물체에 더 잘 맞는 상자는 그 물체의 것으로 본다 */
export function lost(cells: readonly Cell[], s: Sift, t: Truth, all: readonly Truth[]): { how: 'low' | 'gone' | 'none'; i: number } {
	let i = -1;
	cells.forEach((c, k) => {
		if (c.cls !== t.cls || (i >= 0 && c.score <= cells[i].score)) return;
		const v = iou(c.box, t.box);
		if (v >= 0.5 && all.every((q) => q.i === t.i || q.cls !== t.cls || iou(c.box, q.box) < v)) i = k;
	});
	return { i, how: i < 0 ? 'none' : s.over.includes(i) ? 'gone' : 'low' };
}
