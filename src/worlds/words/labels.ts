/*
  낱말 지도에서 이름이 서로 겹치지 않게 자리를 찾는다. 점이 뭉쳐 있으면 이름을 바깥으로 밀어내고 가는 줄로 잇는다.
  화면(px) 좌표로 셈한다. 그리는 것은 Tags.svelte 가 한다.
*/
import { roughWidth } from '#kit/scale.ts';

export interface Tag {
	id: string; text: string;
	/** 점의 자리(px) */ x: number; y: number;
	/** 점의 반지름 */ r?: number;
	/** 글자 크기 */ size?: number;
	/** hand 고른 것, main 굵게, plain 보통, soft 흐리게, model 모델이 셈한 것 */ look?: 'hand' | 'main' | 'plain' | 'soft' | 'model';
	/** 빈자리가 없으면 그리지 않아도 된다 */ may?: boolean;
}
export interface Box { l: number; r: number; t: number; b: number }
export interface Spot extends Tag { /** 글자의 가운데 */ tx: number; ty: number; w: number; h: number; /** 점과 이을 줄의 끝. 바로 곁이면 없다 */ line?: [number, number] }

const TURNS = 16, RINGS = [0, 12, 24, 38, 54, 72, 92, 114];
const DIR = Array.from({ length: TURNS }, (_, i) => { const a = (i / TURNS) * Math.PI * 2; return [Math.cos(a), Math.sin(a)] as const; });

/** 앞에 적은 이름부터 자리를 잡는다. last 를 주면 지난번 자리를 되도록 지켜, 점이 움직이는 동안 이름이 덜 튄다 */
export function spread(tags: readonly Tag[], box: Box, dots: readonly { x: number; y: number; r?: number }[], last?: Map<string, number>): Spot[] {
	const done: Spot[] = [];
	for (const t of tags) {
		const size = t.size ?? 14, r = t.r ?? 5, w = roughWidth(t.text, size) + 4, h = size * 1.18;
		/* 가까운 점들의 반대쪽을 먼저 본다 */
		let ox = 0, oy = 0;
		for (const d of dots) { const dx = t.x - d.x, dy = t.y - d.y, q = Math.hypot(dx, dy); if (q > 0.5 && q < 70) { ox += dx / q / (q + 12); oy += dy / q / (q + 12); } }
		const o = Math.hypot(ox, oy) || 1, old = last?.get(t.id);
		let best = Infinity, spot: Spot | undefined, code = -1;
		for (let k = 0; k < RINGS.length; k++) {
			for (let a = 0; a < TURNS; a++) {
				const [cx, cy] = DIR[a], reach = r + 3 + RINGS[k], tx = t.x + cx * (reach + w / 2), ty = t.y + cy * (reach + h / 2);
				if (tx - w / 2 < box.l || tx + w / 2 > box.r || ty - h / 2 < box.t || ty + h / 2 > box.b) continue;
				let cost = RINGS[k] + 9 * (1 - (cx * ox + cy * oy) / o) + (cx < 0 ? 1.5 : 0) + (Math.abs(cy) > 0.9 ? 1 : 0) - (old === k * TURNS + a ? 14 : 0);
				if (cost >= best) continue;
				for (const q of done) { const gx = (w + q.w) / 2 - Math.abs(tx - q.tx), gy = (h + q.h) / 2 - Math.abs(ty - q.ty); if (gx > 0 && gy > 0) { cost += 400 + gx * gy; if (cost >= best) break; } }
				if (cost >= best) continue;
				for (const d of dots) if (Math.abs(d.x - tx) < w / 2 + (d.r ?? 4) && Math.abs(d.y - ty) < h / 2 + (d.r ?? 4) - 1 && (d.x !== t.x || d.y !== t.y)) cost += (d.r ?? 4) >= 8 ? 160 : (d.r ?? 4) >= 5 ? 24 : 9;
				if (cost < best) { best = cost; code = k * TURNS + a; spot = { ...t, tx, ty, w, h, line: k > 0 ? [tx - Math.max(-w / 2, Math.min(w / 2, tx - t.x)), ty - Math.max(-h / 2, Math.min(h / 2, ty - t.y))] : undefined }; }
			}
			if (best < RINGS[k + 1]) break;
		}
		if (!spot || (t.may && best >= 400)) { last?.delete(t.id); continue; }
		last?.set(t.id, code); done.push(spot);
	}
	return done;
}
/** 겹친 이름의 쌍 수. 시험할 때 쓴다 */
export const clashes = (s: readonly Spot[]): number => s.reduce((n, a, i) => n + s.slice(0, i).filter((b) => Math.abs(a.tx - b.tx) < (a.w + b.w) / 2 - 1 && Math.abs(a.ty - b.ty) < (a.h + b.h) / 2 - 1).length, 0);
