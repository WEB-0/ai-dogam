/*
  괴물 얼굴. 큰 모양(얼굴형, 기운 자세, 뿔과 귀, 눈의 수)과 잔무늬(몸 색, 점과 줄, 바탕색)를 서로 상관없이 고른다.
  StyleGAN 편의 작은 생성기가 이 그림을 보고 배웠다 (tools/train/icons_stylegan.py). 출처: 직접 만든 그림 (CC0)
*/
import type { Rng } from '../../kit/rng.ts';
import { ellipse, mix, place, rgb255, rounded, Sheet, smooth, type Pt, type RGB } from './brush.ts';
import { INK } from './icons.ts';

export interface Monster {
	/** 큰 모양: 너비, 높이, 각진 정도, 위가 좁은 정도 */
	w: number; h: number; m: number; taper: number;
	/** 자세: 기울기, 옆으로 옮긴 양, 얼굴을 돌린 정도(-1…1) */
	tilt: number; x: number; turn: number;
	/** 0 뿔, 1 둥근 귀, 2 뾰족한 귀, 3 더듬이 */
	top: number;
	/** 눈의 수 1…3 과 크기, 입 0…2 */
	eyes: number; eye: number; mouth: number;
	/** 몸 색, 바탕색, 무늬(0 민무늬 1 점 2 줄), 무늬를 밝게 할지 */
	skin: number; back: number; mark: number; pale: boolean;
	/** 무늬의 자리 */
	at: number[];
}
export const SKINS: readonly RGB[] = [rgb255(238, 96, 88), rgb255(246, 158, 62), rgb255(248, 210, 74), rgb255(112, 190, 104), rgb255(64, 176, 176), rgb255(74, 136, 224), rgb255(154, 110, 214), rgb255(240, 130, 172)];
export const BACKS: readonly RGB[] = [rgb255(255, 240, 208), rgb255(206, 236, 224), rgb255(204, 226, 246), rgb255(226, 214, 244), rgb255(58, 70, 118), rgb255(250, 206, 190)];
const CREAM = rgb255(255, 238, 200), WHITE: RGB = [1, 1, 1], MOUTH = rgb255(128, 40, 62);

export function monster(r: Rng, fix: Partial<Monster> = {}): Monster {
	return {
		w: r.range(16, 25), h: r.range(21, 33), m: r.range(1.7, 4.2), taper: r.range(-0.18, 0.42), tilt: r.range(-0.34, 0.34), x: r.range(-4, 4), turn: r.range(-1, 1), top: r.int(4),
		eyes: 1 + r.weighted([0.3, 0.5, 0.2]), eye: r.next(), mouth: r.int(3), skin: r.int(8), back: r.int(6), mark: r.weighted([0.3, 0.35, 0.35]), pale: r.next() < 0.5, at: Array.from({ length: 12 }, () => r.next()), ...fix
	};
}
export function drawMonster(p: Monster, n = 64): Sheet {
	const g = new Sheet(n, BACKS[p.back], INK), t = place(32 + p.x + Math.sin(p.tilt) * 8, 48, 1, p.tilt), c = SKINS[p.skin], mark = p.pale ? mix(c, WHITE, 0.52) : mix(c, INK, 0.36), { w, h } = p;
	const edge = (a: number): Pt => { const x = Math.cos(a), y = Math.sin(a), q = (Math.abs(x / w) ** p.m + Math.abs(y / h) ** p.m) ** (-1 / p.m), Y = y * q; return [x * q * (1 + (p.taper * Y) / h), Y]; }, body = Array.from({ length: 48 }, (_, i) => edge((i / 48) * Math.PI * 2));
	/* 머리 위에 달린 것은 몸보다 먼저 그려 뿌리를 가린다 */
	for (const d of [-1, 1]) {
		const [ex, ey] = edge(-Math.PI / 2 + d * (p.top === 3 ? 0.3 : 0.62));
		if (p.top === 0) g.fill([t(smooth([[ex - d * 4, ey + 4], [ex - d * 1.5, ey - 5], [ex + d * 5.5, ey - 12], [ex + d * 5, ey - 3], [ex + d * 3.5, ey + 5]]))], CREAM);
		else if (p.top === 1) { g.fill([t(ellipse(ex + d * 1.6, ey - 1.6, 6.6))], c); g.tint(t(ellipse(ex + d * 1.6, ey - 1.2, 3.4)), mix(c, INK, 0.3)); }
		else if (p.top === 2) { g.fill([t(rounded([[ex - d * 6, ey + 4], [ex + d * 3.5, ey - 12], [ex + d * 6, ey + 6]], 2.4))], c); g.tint(t(rounded([[ex - d * 2, ey + 3], [ex + d * 2.8, ey - 6], [ex + d * 3.6, ey + 4]], 1)), mix(c, INK, 0.3)); }
		else { g.rod(t(smooth([[ex, ey + 2], [ex + d * 1.5, ey - 5], [ex + d * 5, ey - 9]], false)), 1.2, c, 1.2); g.fill([t(ellipse(ex + d * 5, ey - 9.5, 3.2))], mark); }
	}
	g.fill([t(body)], c);
	if (p.mark === 1) for (let i = 0; i < 9; i++) { const u = (i % 3) - 1, v = Math.floor(i / 3), x = u * w * 0.72 + (p.at[i] - 0.5) * 5, y = -h * 0.8 + v * h * 0.62 + (p.at[(i * 5 + 3) % 12] - 0.5) * 5; g.tint(t(ellipse(x, y, 2.3 + 1.5 * p.at[(i * 7 + 1) % 12])), mark); }
	if (p.mark === 2) for (let i = 0; i < 4; i++) { const y = -h * 0.92 + i * 9.4 + p.at[0] * 5; g.tint(t(smooth([[-w * 1.5, y + 3], [0, y - 1], [w * 1.5, y + 3], [w * 1.5, y + 6.4], [0, y + 2.4], [-w * 1.5, y + 6.4]])), mark); }
	/* 얼굴: 고개를 돌린 쪽으로 눈과 입이 함께 쏠린다 */
	const fx = p.turn * w * 0.3, R = p.eyes === 1 ? 6.8 + 2 * p.eye : p.eyes === 2 ? 4.8 + 1.3 * p.eye : 3.9 + 0.7 * p.eye, ey = -h * 0.34;
	const spots: Pt[] = p.eyes === 1 ? [[0, 0]] : p.eyes === 2 ? [[-R - 0.9, 0], [R + 0.9, 0]] : [[-2 * R - 1, 1.6], [0, -1.6], [2 * R + 1, 1.6]];
	for (const [x, y] of spots) { g.fill([t(ellipse(fx + x, ey + y, R))], WHITE, 1.2); g.wash(t(ellipse(fx + x + p.turn * R * 0.38, ey + y + R * 0.12, R * 0.48)), INK); g.wash(t(ellipse(fx + x + p.turn * R * 0.38 + R * 0.16, ey + y - R * 0.08, R * 0.15, R * 0.15, 0, 10)), WHITE); }
	const mx = fx * 1.1, my = ey + R + 5.2;
	if (p.mouth === 0) g.stroke(t(smooth([[mx - 6, my - 0.6], [mx, my + 2.8], [mx + 6, my - 0.6]], false)), 1.7);
	else if (p.mouth === 1) { g.fill([t(smooth([[mx - 7, my - 1.4], [mx, my - 0.6], [mx + 7, my - 1.4], [mx + 4.4, my + 4.6], [mx, my + 6], [mx - 4.4, my + 4.6]]))], MOUTH, 1.2); for (const d of [-1, 1]) g.tint(t([[mx + d * 4.8, my - 2], [mx + d * 1.4, my - 2], [mx + d * 3, my + 2.6]]), WHITE); }
	else g.fill([t(ellipse(mx, my + 1.4, 3, 3.4))], MOUTH, 1.2);
	return g;
}
