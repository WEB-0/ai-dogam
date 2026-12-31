/*
  그림에 얹는 상자의 종류와, 이름표를 서로 겹치지 않게 놓는 셈. Photo.svelte 가 쓴다.
    right  맞은 상자 (파랑)              wrong   틀린 상자 (자홍)          missed  놓친 물체의 정답 상자 (초록 점선)
    plain  아직 채점하지 않은 모델의 상자   wait    차례를 기다리는 상자 (가는 파랑)   gone  이번에 지운 상자 (먹색 점선)
    pick   독자가 고른 상자 (주황)
*/
import type { Box } from '../scene/scene.ts';

export type Kind = 'right' | 'wrong' | 'missed' | 'plain' | 'wait' | 'gone' | 'pick';
export interface Mark { box: Box; kind: Kind; /** 이름표. 없으면 상자만 그린다 */ text?: string; /** 물체를 칠한 색이 따로 있으면 그 색 이름 (c2, c4 …). 상자와 이름표를 같은 색으로 맞춘다 */ tone?: string; /** 지금 이야기하는 상자. 더 굵게 */ strong?: boolean; /** 상자는 그리지 않고 이름표만 단다 */ bare?: boolean }

export interface Seat { x: number; y: number; w: number; h: number }
/** 글자의 너비(px)를 넉넉히 어림한다 */
export const widthOf = (t: string, size: number) => [...t].reduce((w, c) => w + (c >= '가' ? 0.9 : c === ' ' ? 0.27 : c === '%' ? 0.9 : 0.64) * size, 0);
const shared = (a: Seat, b: Seat) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/**
 * 상자(px)마다 이름표를 둘 자리. 앞에 적은 것이 좋은 자리를 먼저 갖는다.
 * 다른 이름표와 겹치지 않고 작은 물체를 덜 가리는 자리를 고른다. 자리가 없거나 max 개를 넘으면 null.
 * avoid 는 이름표는 없지만 되도록 가리지 않을 상자들.
 */
export function seats(list: readonly { box: Box; text: string }[], W: number, H: number, { size = 14, max = 12, avoid = [] as readonly Box[] } = {}): (Seat | null)[] {
	const h = Math.round(size * 1.5), use = list.slice(0, max), at: (Seat | null)[] = use.map(() => null);
	const area = [...use.map((t) => t.box), ...avoid].map((b) => ({ x: b[0], y: b[1], w: Math.max(4, b[2] - b[0]), h: Math.max(4, b[3] - b[1]) }));
	const options = use.map((t, i): (Seat & { cost: number })[] => {
		const w = Math.ceil(widthOf(t.text, size) + size * 0.8), [x0, y0, x1, y1] = t.box, out: (Seat & { cost: number })[] = [];
		const add = (x: number, y: number, cost: number) => {
			const cx = Math.max(0, Math.min(W - w, x)), slide = Math.abs(cx - x);
			if (y < 0 || y + h > H || slide > w * 0.8) return;
			const s = { x: cx, y, w, h }; let c = cost + slide / 40;
			area.forEach((b, k) => { const o = shared(s, b); if (o > 0) c += (k === i ? 4 : 6) * (o / (b.w * b.h)) + (k === i ? 0.4 : 1.1) * (o / (w * h)); });
			out.push({ ...s, cost: c });
		};
		for (const [x, a] of [[x0 - 1, 0], [x1 - w + 1, 0.15], [(x0 + x1 - w) / 2, 0.3]] as const) { add(x, y0 - h, a); add(x, y1, 0.5 + a); add(x, y0, 1.3 + a); add(x, y1 - h, 1.5 + a); }
		for (const [y, a] of [[y0 - 1, 0], [y1 - h + 1, 0.15]] as const) { add(x1, y, 0.9 + a); add(x0 - w, y, 0.9 + a); }
		return out;
	});
	/* 하나씩 놓은 뒤, 나머지를 그대로 두고 저마다 더 나은 자리가 있는지 세 번 다시 본다 */
	for (let turn = 0; turn < 4; turn++) use.forEach((_, i) => {
		let best = Infinity;
		for (const o of options[i]) { let c = o.cost; at.forEach((q, k) => { if (q && k !== i && shared(o, q) > 0) c += k < i ? 60 : turn ? 30 : 0; }); if (c < best) { best = c; at[i] = o; } }
	});
	at.forEach((s, i) => { if (s && at.some((q, k) => q && k < i && shared(s, q) > 0)) at[i] = null; });
	return list.map((_, i) => { const s = at[i]; return s ? { x: s.x, y: s.y, w: s.w, h: s.h } : null; });
}
