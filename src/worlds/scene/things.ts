/* 배경과 물건: 하늘·언덕·운동장, 나무, 골대, 공, 강아지, 가방. 모두 납작한 도형 목록을 돌려준다. */
import type { Rng } from '../../kit/rng.ts';
import { blend, blob, darker, ellipse, hull, lighter, limb, Pen, polygon, rect, ribbon, roundRect, smooth, type Outline, type Pt } from './raster.ts';

export interface Piece {
	out: Outline;
	fill: string;
	/** 물체 안의 부분 번호 */
	part: number;
	opacity?: number;
	/** 색만 입히는 것 (그림자) */
	ghost?: boolean;
}
const at = (out: Outline, fill: string, part = 0, opacity = 1): Piece => ({ out, fill, part, opacity });

/* ---------- 배경 ---------- */
export const GROUNDS = ['#e6d5b4', '#bccb9f', '#d9bd9d', '#c9cfb0'] as const;
export interface Backdrop { horizon: number; ground: number; look: number }
export function backdrop(b: Backdrop, r: Rng): Piece[] {
	const H = b.horizon, ps: Piece[] = [], sky = r.pick(['#d6e5ee', '#dfe9ec', '#cfe0ea', '#e6e9e4']), g = GROUNDS[b.ground];
	ps.push(at(rect(0, 0, 96, 96), sky), at(rect(0, H * 0.55, 96, H * 0.5), lighter(sky, 0.4)));
	if (r.next() < 0.5) ps.push(at(ellipse(r.range(10, 86), r.range(7, 15), r.range(3.2, 5)), '#f6e7bd'));
	for (let i = 0, n = 1 + r.int(3); i < n; i++) {
		const x = r.range(4, 92), y = r.range(5, H * 0.52), s = r.range(0.7, 1.35);
		const p = new Pen().M(x - 7 * s, y + 2 * s).arc(x - 5 * s, y, 2.1 * s, 2.1 * s, Math.PI * 0.62, Math.PI * 1.55).arc(x - 1.2 * s, y - 1.6 * s, 3 * s, 3 * s, Math.PI * 1.12, Math.PI * 1.86).arc(x + 4 * s, y - 0.2 * s, 2.4 * s, 2.4 * s, Math.PI * 1.35, Math.PI * 2.42).Z();
		ps.push(at(p.done(), '#f8faf9', 0, 0.9));
	}
	/* 먼 언덕 두 겹 */
	const hill = (amp: number, base: number, c: string) => {
		const n = 7, pts: Pt[] = Array.from({ length: n + 2 }, (_, i) => [((i - 0.5) / n) * 104 - 4, base - amp * r.range(0.15, 1)] as const), pen = smooth(pts, new Pen(), false);
		ps.push(at(pen.L(104, H + 2).L(-8, H + 2).Z().done(), c));
	};
	hill(9, H - 1, blend('#b3c8c2', sky, r.range(0.15, 0.4)));
	if (r.next() < 0.45) {
		/* 학교 건물 */
		const w = r.range(26, 40), h = r.range(9, 13), x = r.range(-4, 96 - w * 0.7), wall = r.pick(['#ecdfca', '#e6d3c4', '#dfe0d8']), roof = r.pick(['#b98a76', '#8296a3', '#a7988a']), y = H - h, n = Math.round(w / 6.2);
		ps.push(at(rect(x, y, w, h + 1), wall), at(rect(x - 0.8, y - 1.5, w + 1.6, 1.7), roof));
		for (let k = 0; k < 2; k++) for (let i = 0; i < n; i++) ps.push(at(rect(x + 2 + (i * (w - 3)) / n, y + 1.6 + k * (h * 0.44), 2.7, h * 0.25), '#a9bfca'));
	}
	hill(4.5, H + 0.4, r.pick(['#9cb69a', '#a8bd98', '#93afa0']));
	ps.push(at(rect(0, H, 96, 96 - H), g), at(rect(0, H, 96, 1), darker(g, 0.1)));
	/* 땅의 옅은 무늬와 그어 놓은 선 */
	for (let i = 0; i < 2; i++) { const y = r.range(H + 6, 90); ps.push(at(ellipse(r.range(0, 96), y, r.range(20, 44), r.range(2.5, 6)), i ? darker(g, 0.05) : lighter(g, 0.22))); }
	const chalk = lighter(g, 0.62), kind = r.next();
	if (kind < 0.4) { const x = r.range(12, 84), y = r.range(H + 16, 84), a = r.range(20, 40), k = r.range(0.24, 0.32); ps.push(at(new Pen().arc(x, y, a, a * k, 0, Math.PI).arc(x, y, a, a * k, Math.PI, Math.PI * 2).Z().arc(x, y, a - 0.85, a * k - 0.6, Math.PI * 2, Math.PI).arc(x, y, a - 0.85, a * k - 0.6, Math.PI, 0).Z().done(), chalk)); }
	else if (kind < 0.85) { const y = r.range(H + 7, 86), d = r.range(-9, 9), w = 0.5 + ((y - H) / (96 - H)) * 0.9; ps.push(at(ribbon([[-2, y], [98, y + d]], w), chalk)); if (r.next() < 0.5) { const x = r.range(20, 76), e = y + (d * x) / 96; ps.push(at(ribbon([[x, e], [x + r.range(-26, 26), 98]], (t) => w * (0.8 + t * 0.6)), chalk)); } }
	for (let i = 0, n = 4 + r.int(6); i < n; i++) { const y = r.range(H + 4, 94), x = r.range(2, 94), s = 0.4 + ((y - H) / (96 - H)) * 0.7; ps.push(at(ellipse(x, y, 0.9 * s, 0.4 * s), darker(g, 0.16))); }
	return ps;
}
/** 땅에 드리운 그림자 */
export const shadow = (x: number, y: number, rx: number, ry = rx * 0.24, k = 0.16): Piece => ({ out: ellipse(x, y, rx, ry), fill: '#3a4254', part: 0, opacity: k, ghost: true });

/* ---------- 나무 ---------- */
export const TREE_PARTS = ['잎', '줄기'] as const;
export function tree(x: number, y: number, h: number, r: Rng): Piece[] {
	const kind = r.next(), leaf = r.pick(['#7fa27c', '#6c9783', '#92ab72', '#5f8a72', '#c39c58', '#88a98c']), bark = r.pick(['#8b6d55', '#7a6252', '#9a7b5f']), lo = darker(leaf, 0.16), hi = lighter(leaf, 0.16), w = h * r.range(0.027, 0.04), ps: Piece[] = [];
	if (kind < 0.2) {
		/* 침엽수 */
		ps.push(at(limb([x, y - h * 0.22], [x, y - w * 0.4], w * 0.9), bark, 1));
		const a = h * r.range(0.2, 0.25);
		for (let i = 0; i < 3; i++) { const t = y - h * (0.12 + i * 0.235), k = 1 - i * 0.23, tip = t - h * 0.4; ps.push(at(hull([x - a * k, t, 0.7], [x + a * k, t, 0.7], [x, tip, 0.6]), [lo, leaf, hi][i])); }
		return ps;
	}
	const top = y - h, R = h * r.range(0.25, 0.31), cy = top + R * 1.05, bend = r.range(-0.03, 0.03) * h;
	ps.push(at(hull([x + bend, cy + R * 0.3, w * 0.7], [x, y - w * 0.5, w * 1.15]), bark, 1));
	ps.push(at(limb([x + bend * 0.5, y - h * 0.4], [x + bend + R * 0.5, cy + R * 0.42], w * 0.5, w * 0.35), bark, 1));
	if (kind < 0.45) { ps.push(at(ellipse(x + bend, cy + R * 0.12, R * 0.94, R * 1.18), leaf), at(ellipse(x + bend + R * 0.2, cy + R * 0.4, R * 0.7, R * 0.84), lo), at(ellipse(x + bend + R * 0.1, cy + R * 0.18, R * 0.8, R * 0.98), leaf)); return ps; }
	/* 뭉게뭉게 */
	const n = 5 + r.int(3), a0 = r.range(0, 6), lobes = Array.from({ length: n }, (_, i) => { const a = a0 + (i / n) * Math.PI * 2; return [x + bend + Math.cos(a) * R * 0.66, cy + Math.sin(a) * R * 0.5, R * r.range(0.46, 0.6)] as const; });
	for (const [a, b, c] of lobes) ps.push(at(ellipse(a, b, c), b > cy + R * 0.1 ? lo : leaf));
	ps.push(at(ellipse(x + bend, cy, R * 0.72, R * 0.6), leaf), at(ellipse(x + bend - R * 0.26, cy - R * 0.26, R * 0.42, R * 0.32), hi));
	return ps;
}

/* ---------- 골대 ---------- */
export const GOAL_PARTS = ['그물', '기둥'] as const;
/** w 는 가로 너비, 높이는 그 0.46배 */
export function goal(x: number, y: number, w: number, r: Rng): Piece[] {
	const h = w * 0.46, t = Math.max(0.75, w * 0.026), s = r.next() < 0.5 ? 1 : -1, dx = w * 0.07 * s, dy = h * 0.16, post = r.pick(['#fbfaf5', '#f7f3ea', '#e9eef2']), net = '#eef2f2', ps: Piece[] = [], [L, R, T] = [x - w / 2, x + w / 2, y - h];
	const a: Pt = [L + dx + w * 0.05, T + dy], b: Pt = [R + dx - w * 0.05, T + dy], c: Pt = [R + dx - w * 0.03, y - dy * 0.75], d: Pt = [L + dx + w * 0.03, y - dy * 0.75];
	ps.push(at(polygon([L, T], [R, T], [R, y], c, d, [L, y]), net, 0, 0.46));
	const line = (p: Pt, e: Pt) => ps.push(at(ribbon([p, e], Math.max(0.24, w * 0.008)), '#ffffff', 0, 0.8)), mix = (p: Pt, e: Pt, k: number): Pt => [p[0] + (e[0] - p[0]) * k, p[1] + (e[1] - p[1]) * k];
	for (let i = 0; i <= 7; i++) line(mix(a, b, i / 7), mix(d, c, i / 7));
	for (let i = 0; i <= 4; i++) line(mix(a, d, i / 4), mix(b, c, i / 4));
	line([L, T], a); line([R, T], b); line([L, y], d); line([R, y], c);
	ps.push(at(limb([L, T], [L, y - t * 0.6], t), post, 1), at(limb([R, T], [R, y - t * 0.6], t), post, 1), at(limb([L, T], [R, T], t), post, 1));
	return ps;
}

/* ---------- 공 ---------- */
export const BALLS = ['축구공', '농구공', '배구공', '고무공'] as const;
export function ball(x: number, cy: number, R: number, kind: number, r: Rng): Piece[] {
	const turn = r.range(0, 6.28), base = ['#f8f7f2', '#d58a4c', '#f1dfae', '#c95f58'][kind], ps: Piece[] = [at(ellipse(x, cy, R), base)], c = Math.cos, s = Math.sin;
	if (kind === 0) {
		const penta = (px: number, py: number, k: number, a: number) => polygon(...[0, 1, 2, 3, 4].map((i) => [px + c(a + i * 1.2566) * k, py + s(a + i * 1.2566) * k] as const));
		ps.push(at(penta(x, cy, R * 0.36, turn), '#39435c'));
		for (let i = 0; i < 5; i++) { const a = turn + i * 1.2566, p = new Pen().arc(x, cy, R, R, a - 0.3, a + 0.3).L(x + c(a) * R * 0.7, cy + s(a) * R * 0.7).Z(); ps.push(at(p.done(), '#39435c')); }
	} else if (kind === 1) {
		const k = '#8a4f2c', w = Math.max(0.16, R * 0.09);
		ps.push(at(ribbon([[x - c(turn) * R, cy - s(turn) * R], [x + c(turn) * R, cy + s(turn) * R]], w), k), at(ribbon([[x + s(turn) * R, cy - c(turn) * R], [x - s(turn) * R, cy + c(turn) * R]], w), k));
	} else if (kind === 2) ps.push(at(new Pen().arc(x, cy, R, R, turn, turn + 1.3).L(x + c(turn + 0.65) * R * 0.25, cy + s(turn + 0.65) * R * 0.25).Z().done(), '#5f86a8'), at(new Pen().arc(x, cy, R, R, turn + 3.1, turn + 4.4).L(x + c(turn + 3.75) * R * 0.25, cy + s(turn + 3.75) * R * 0.25).Z().done(), '#5f86a8'));
	else ps.push(at(ribbon([[x - c(turn) * R * 0.96, cy - s(turn) * R * 0.96], [x + c(turn) * R * 0.96, cy + s(turn) * R * 0.96]], R * 0.42), '#f3e7d2'));
	ps.push(at(ellipse(x - R * 0.34, cy - R * 0.38, R * 0.24, R * 0.18), '#ffffff', 0, 0.75));
	return ps;
}

/* ---------- 강아지 ---------- */
export const DOG_PARTS = ['몸', '머리'] as const;
export const DOG_POSES = ['서기', '달리기', '앉기'] as const;
/** h 는 땅에서 머리끝까지의 키. face 1 이면 오른쪽을 본다 */
export function dog(x: number, y: number, h: number, face: number, pose: number, r: Rng): Piece[] {
	const fur = r.pick(['#b07f55', '#e2caa4', '#75604f', '#f0e8da', '#c99a62', '#8d8a86']), dk = darker(fur, 0.2), ear = r.next() < 0.5 ? darker(fur, 0.38) : dk, belt = r.pick(['#c65f46', '#3c6f9c', '#4f8d74']), spot = r.next() < 0.4, k = r.range(0.92, 1.1), w = r.range(-0.06, 0.06), ps: Piece[] = [];
	const P = (u: number, v: number): Pt => [x + face * u * h * k, y - v * h], C = (u: number, v: number, q: number) => [...P(u, v), q * h] as const;
	const leg = (u: number, v: number, a: number, b: number, c: string) => { ps.push(at(hull(C(u, v, 0.075), C(u + a * 0.5, v * 0.5 + b * 0.1, 0.05)), c), at(hull(C(u + a * 0.5, v * 0.5 + b * 0.1, 0.05), C(u + a, 0.045 + b, 0.042)), c), at(hull(C(u + a, 0.045 + b, 0.042), C(u + a + 0.05, 0.04 + b, 0.036)), c)); };
	const tail = r.range(0.1, 0.3);
	if (pose === 2) {
		ps.push(at(hull(C(-0.3, 0.08, 0.045), C(-0.46, 0.14 + tail * 0.4, 0.03)), dk));
		leg(0.17, 0.4, 0.05, 0, dk);
		ps.push(at(hull(C(-0.14, 0.2, 0.19), C(0.1, 0.5, 0.14)), fur), at(hull(C(-0.12, 0.12, 0.115), C(0.06, 0.05, 0.05)), dk));
		leg(0.11, 0.42, 0.04, 0, fur);
	} else {
		const g = pose === 1 ? 1 : 0, up = g * 0.05, s = 0.05 + w * 0.6;
		ps.push(at(hull(C(-0.44, 0.5 + up, 0.05), C(-0.58, 0.62 + tail + up, 0.028)), dk));
		leg(0.24, 0.38 + up, g ? 0.24 : s, g * 0.13, dk); leg(-0.36, 0.38 + up, g ? 0.16 : -s, g * 0.05, dk);
		ps.push(at(hull(C(-0.36, 0.45 + up, 0.142), C(0.24, 0.47 + up, 0.165)), fur));
		if (spot) ps.push(at(ellipse(P(-0.16, 0.52 + up)[0], P(0, 0.52 + up)[1], h * 0.12, h * 0.075, face * -8), dk));
		leg(0.28, 0.36 + up, g ? 0.13 : -s, g * 0.02, fur); leg(-0.38, 0.36 + up, g ? -0.22 : s, g * 0.12, fur);
	}
	const [hx, hy] = pose === 2 ? [0.2, 0.79] : [0.44, 0.76 + (pose === 1 ? 0.03 : 0)], nod = r.range(-0.04, 0.04), bx = pose === 2 ? 0.11 : 0.27;
	ps.push(at(hull(C(bx, pose === 2 ? 0.54 : 0.54, 0.11), C(hx - 0.03, hy - 0.05, 0.095)), fur), at(hull(C(bx + 0.035, 0.605, 0.075), C(bx + 0.11, 0.655, 0.06)), belt));
	ps.push(at(hull(C(hx, hy, 0.138), C(hx + 0.17, hy - 0.05 + nod, 0.072)), fur, 1), at(hull(C(hx + 0.215, hy - 0.025 + nod, 0.032)), '#2f3a45', 1), at(hull(C(hx + 0.07, hy + 0.035, 0.019)), '#2f3a45', 1), at(hull(C(hx - 0.07, hy + 0.09, 0.055), C(hx - 0.13, hy - 0.06, 0.045)), ear, 1));
	return ps;
}

/* ---------- 가방 ---------- */
export const BAGS = ['배낭', '손가방'] as const;
/** (x, y) 는 바닥의 가운데, h 는 높이. rot 은 기운 각도 */
export function bag(x: number, y: number, h: number, kind: number, rot: number, r: Rng): Piece[] {
	const c = r.pick(['#3f7194', '#b9553f', '#cf9f3c', '#5a8068', '#7b6496', '#3f4a63']), dk = darker(c, 0.22), ca = Math.cos((rot * Math.PI) / 180), sa = Math.sin((rot * Math.PI) / 180), P = (u: number, v: number): Pt => [x + (u * ca + v * sa) * h, y + (u * sa - v * ca) * h], ps: Piece[] = [];
	const box = (u: number, v: number, w: number, t: number, q: number) => { const p = P(u, v); return roundRect(p[0], p[1], w * h, t * h, q * h, rot); };
	const ring = (u: number, v: number, a: number, b: number, w: number) => { const p = P(u, v); return new Pen().arc(p[0], p[1], a * h, b * h, Math.PI, Math.PI * 2, rot).arc(p[0], p[1], (a - w) * h, (b - w) * h, Math.PI * 2, Math.PI, rot).Z().done(); };
	if (kind === 0) {
		ps.push(at(ring(0, 0.86, 0.15, 0.16, 0.06), dk), at(box(0, 0.45, 0.76, 0.9, 0.24), c), at(box(0, 0.27, 0.54, 0.34, 0.09), dk), at(box(0, 0.62, 0.5, 0.07, 0.03), lighter(c, 0.35)), at(box(0, 0.33, 0.1, 0.07, 0.03), lighter(c, 0.45)));
	} else {
		ps.push(at(ring(0, 0.58, 0.3, 0.42, 0.075), dk), at(box(0, 0.32, 1.28, 0.64, 0.17), c), at(box(-0.37, 0.32, 0.09, 0.64, 0.02), lighter(c, 0.4)), at(box(0.37, 0.32, 0.09, 0.64, 0.02), lighter(c, 0.4)), at(box(0, 0.47, 0.5, 0.05, 0.02), dk));
	}
	return ps;
}
export { blob };
