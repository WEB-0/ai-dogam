/*
  글과 그림이 짝을 이루는 작은 그림 세상. ‘밤의 노란 우산’처럼 배경 4가지 × 색 6가지 × 물건 6가지 = 144가지 글이 있고,
  같은 글이라도 자리, 크기, 생김새, 하늘의 장식이 그릴 때마다 다르다.

    const spec = draft(rng(7), { kind: 2, color: 2, place: 2 });   // 정하지 않은 것은 난수가 고른다
    const s = draw(spec, 64);   // s.rgb 64×64×3 (0…1), s.line 64×64 (물건의 선만 모은 밑그림, 1 이 선)
    caption(spec);              // '밤의 노란 우산'

  그림은 벡터라 32, 48, 64, 128 어느 크기로도 그릴 수 있다. 출처: 직접 만든 그림 (이 파일의 코드가 그린다). CC0
*/
import type { Rng } from '../../kit/rng.ts';
import { box, ellipse, mix, place, rgb255, rounded, Sheet, smooth, type Pt, type RGB } from './brush.ts';

export const ICON_SOURCE = '직접 만든 그림 (CC0)';
export const KINDS = ['house', 'tree', 'umbrella', 'fish', 'car', 'flower'] as const;
export const COLORS = ['red', 'orange', 'yellow', 'green', 'blue', 'purple'] as const;
export const PLACES = ['day', 'dusk', 'night', 'snow'] as const;
export const KIND_KO = ['집', '나무', '우산', '물고기', '자동차', '꽃'] as const;
export const COLOR_KO = ['빨간', '주황', '노란', '초록', '파란', '보라'] as const;
export const PLACE_KO = ['맑은 날', '노을', '밤', '눈 오는 날'] as const;

export interface Spec {
	/** KINDS, COLORS, PLACES 의 번호 */
	kind: number; color: number; place: number;
	/** 물건의 자리(0…64)와 크기. 땅에 서는 것은 바닥 가운데, 물고기와 우산은 몸의 가운데 */
	x: number; y: number; s: number;
	flip: boolean;
	/** 생김새를 정하는 숫자 여섯 개 0…1 (물건마다 뜻이 다르다) */
	look: number[];
	/** 지평선의 높이와 하늘 장식의 자리 */
	horizon: number; sky: number[];
}
export const caption = (s: Pick<Spec, 'kind' | 'color' | 'place'>) => `${PLACE_KO[s.place]}의 ${COLOR_KO[s.color]} ${KIND_KO[s.kind]}`;

export const INK = rgb255(38, 36, 52);
const WHITE: RGB = [1, 1, 1], WOOD = rgb255(140, 92, 62), GLASS = rgb255(214, 238, 247), CREAM = rgb255(255, 240, 190), LEAF = rgb255(96, 160, 92), TYRE = rgb255(66, 64, 82);
export const PAINT: readonly RGB[] = [rgb255(226, 74, 68), rgb255(242, 140, 52), rgb255(247, 205, 62), rgb255(92, 178, 98), rgb255(62, 132, 218), rgb255(150, 100, 204)];
const dark = (c: RGB, t = 0.24) => mix(c, INK, t), light = (c: RGB, t = 0.38) => mix(c, WHITE, t), span = (a: number, b: number, t: number) => a + (b - a) * t;

/** 물건마다 대략의 반너비와 높이(크기 1일 때). 그림 밖으로 나가지 않게 자리를 잡는 데 쓴다 */
const HALF = [21, 18, 21, 23, 24, 15];
export function draft(r: Rng, fix: Partial<Spec> = {}): Spec {
	const kind = fix.kind ?? r.int(6), color = fix.color ?? r.int(6), pl = fix.place ?? r.int(4), s = r.range(0.7, 1.12), half = Math.min(31, HALF[kind] * s), look = Array.from({ length: 6 }, () => r.next()), sky = Array.from({ length: 26 }, () => r.next());
	const x = r.range(half + 1, 63 - half), floats = kind === 3, y = floats ? r.range(15 + 8 * s, 47 - 6 * s) : kind === 2 ? r.range(22 + 6 * s, 33) : r.range(51, 60);
	return { kind, color, place: pl, x, y, s, flip: r.next() < 0.5, look, horizon: r.range(42, 49), sky, ...fix };
}

/* ---------- 배경 ---------- */
const cloud = (x: number, y: number, s: number, c: RGB, g: Sheet) => { for (const [dx, dy, rx, ry] of [[-5, 1, 4.5, 3], [0, -1, 5, 4.2], [5, 1, 4.8, 3.2]] as const) g.wash(ellipse(x + dx * s, y + dy * s, rx * s, ry * s), c); };
function backdrop(g: Sheet, p: Spec) {
	const H = p.horizon, q = p.sky, ground = (c: RGB, far: RGB) => {
		g.wash(smooth([[-6, 70], [-6, H - span(1, 5, q[0])], [span(8, 24, q[1]), H - span(3, 7, q[2])], [span(34, 50, q[3]), H - span(0, 3, q[4])], [70, H - span(2, 6, q[5])], [70, 70]]), far);
		g.wash(box(-2, H + 2, 68, 30), c);
	};
	if (p.place === 0) {
		g.wash(box(-2, -2, 68, 68), rgb255(170, 220, 244));
		const left = q[6] < 0.5;
		g.wash(ellipse(left ? span(8, 14, q[7]) : span(50, 56, q[7]), span(8, 13, q[8]), 5.4), rgb255(255, 226, 110));
		cloud(left ? span(42, 54, q[9]) : span(10, 22, q[9]), span(8, 16, q[10]), span(0.8, 1.15, q[11]), rgb255(250, 253, 255), g);
		ground(rgb255(150, 205, 108), rgb255(181, 220, 128));
	} else if (p.place === 1) {
		g.wash(box(-2, -2, 68, 68), rgb255(240, 138, 100)); g.wash(box(-2, 14, 68, 60), rgb255(248, 170, 112)); g.wash(box(-2, 28, 68, 60), rgb255(253, 204, 136));
		g.wash(ellipse(span(8, 56, q[6]), H - span(2, 6, q[7]), 9), rgb255(255, 243, 200));
		ground(rgb255(134, 98, 134), rgb255(170, 116, 140));
	} else if (p.place === 2) {
		g.wash(box(-2, -2, 68, 68), rgb255(48, 62, 118));
		const left = q[6] < 0.5, mx = left ? span(9, 16, q[7]) : span(48, 55, q[7]), my = span(9, 14, q[8]);
		for (let i = 0; i < 6; i++) { const sx = 6 + (i % 3) * 21 + 11 * q[9 + 2 * i], sy = 4 + (i > 2 ? 17 : 0) + 12 * q[10 + 2 * i]; if (Math.hypot(sx - mx, sy - my) > 9) g.wash(ellipse(sx, sy, 1.15, 1.15, 0, 12), rgb255(255, 250, 225)); }
		g.wash(ellipse(mx, my, 5.6), rgb255(255, 236, 170)); g.wash(ellipse(mx + 2.8, my - 1.8, 4.9), rgb255(48, 62, 118));
		ground(rgb255(44, 92, 98), rgb255(38, 74, 104));
	} else {
		g.wash(box(-2, -2, 68, 68), rgb255(176, 194, 218));
		ground(rgb255(246, 249, 253), rgb255(218, 228, 241));
		for (let i = 0; i < 9; i++) g.wash(ellipse(5 + (i % 3) * 20 + 14 * q[7 + 2 * i], 4 + Math.floor(i / 3) * 14 + 10 * q[8 + 2 * i], 1.5, 1.5, 0, 14), WHITE);
	}
}

/* ---------- 물건. 바닥 가운데(우산, 물고기는 몸 가운데)를 (0, 0) 으로 두고 그린다 ---------- */
type T = (p: readonly Pt[]) => Pt[];
const PART: readonly ((g: Sheet, t: T, c: RGB, a: number[]) => void)[] = [
	/* 집: 너비, 벽 높이, 지붕 높이, 지붕 모양, 굴뚝, 문 자리 */
	(g, t, c, a) => {
		const w = span(26, 38, a[0]) / 2, h = span(14, 23, a[1]), top = h + span(11, 19, a[2]), flat = a[3] < 0.68 ? 0 : w * 0.45, roof = dark(c), chim = a[4] < 0.62 ? (a[4] < 0.31 ? -1 : 1) * (w * 0.55) : null;
		if (chim !== null) g.fill([t(box(chim - 2.6, -top + 1, 5.2, 14))], rgb255(170, 120, 104));
		g.fill([t(box(-w, -h, 2 * w, h))], c);
		g.tint(t(box(-w, -h, 2 * w, 3.4)), roof, 0.55);
		g.fill([t(rounded(flat ? [[-w - 4, -h], [-flat, -top], [flat, -top], [w + 4, -h]] : [[-w - 4, -h], [0, -top], [w + 4, -h]], 1.6))], roof);
		const dx = a[5] < 0.33 ? -w * 0.5 : a[5] < 0.67 ? 0 : w * 0.5, dh = Math.min(h - 3.5, 12), wy = -h + 5.4;
		g.fill([t(box(dx - 3.3, -dh, 6.6, dh, 1))], WOOD, 1.1);
		for (const x of dx === 0 ? [-w * 0.6, w * 0.6] : [dx < 0 ? w * 0.05 : -w * 0.05, dx < 0 ? w * 0.6 : -w * 0.6]) g.fill([t(box(x - 2.8, wy, 5.6, 5.6))], CREAM, 1.1);
	},
	/* 나무: 모양, 줄기 높이, 잎 크기, 울퉁불퉁한 정도 */
	(g, t, c, a) => {
		const h = span(9, 15, a[1]), R = span(13, 17.5, a[2]), L = light(c, 0.26);
		g.rod(t([[0, -0.5], [0, -h - 5]]), 4.4, WOOD);
		if (a[0] < 0.36) {
			const p = smooth(Array.from({ length: 9 }, (_, i) => { const u = (i / 9) * Math.PI * 2, r = R * (1 + 0.09 * a[3] * Math.sin(i * 5.3 + a[4] * 9)); return [r * Math.cos(u), -h - R * 0.82 + r * 0.98 * Math.sin(u)] as const; }));
			g.fill([t(p)], c); g.tint(t(ellipse(-R * 0.3, -h - R * 1.12, R * 0.62, R * 0.55)), L);
		} else if (a[0] < 0.68) {
			const W = R * 0.98, n = 3, tri = (i: number) => { const w = W * (1 - i * 0.2), y = -h + 1 - i * 9.4; return t(rounded([[-w, y], [0, y - 15.5], [w, y]], 2)); };
			g.fill([tri(0)], dark(c, 0.14)); g.fill([tri(1)], c); g.fill([tri(n - 1)], L);
		} else {
			const b = (x: number, y: number, r: number) => t(ellipse(x * R, -h - R * 0.62 + y * R, r * R)), k = 0.52 + 0.1 * a[3];
			g.fill([b(-0.56, 0.08, k), b(0.56, 0.1, k), b(-0.28, -0.6, k), b(0.32, -0.56, k), b(0, -0.1, k)], c);
			g.tint(b(-0.32, -0.62, 0.4), L); g.tint(b(-0.66, 0, 0.26), L);
		}
	},
	/* 우산: 기울기, 폭, 높이, 갈래 수 */
	(g, t0, c, a) => {
		const turn = place(0, 0, 1, span(-0.5, 0.5, a[0])), t: T = (p) => t0(turn(p)), R = span(17, 22, a[1]), H = span(13, 18, a[2]), n = a[3] < 0.5 ? 4 : 5, len = span(19, 24, a[4]);
		g.rod(t(smooth([[0, -4], [0, len - 5], [0, len], [2.6, len + 3.4], [5.6, len + 0.6]], false)), 1.5, rgb255(122, 86, 70), 1.1);
		g.rod(t([[0, -H], [0, -H - 3]]), 1.2, rgb255(122, 86, 70), 1.1);
		const X = (i: number) => -R + (2 * R * i) / n, dome: Pt[] = Array.from({ length: 23 }, (_, i) => { const u = Math.PI * (1 - i / 22); return [R * Math.cos(u), -H * Math.sin(u) ** 0.86] as const; }), edge: Pt[] = [];
		for (let i = n - 1; i >= 0; i--) for (let j = 1; j <= 6; j++) { const u = j / 6; edge.push([X(i + 1) + (X(i) - X(i + 1)) * u, -3.6 * Math.sin(Math.PI * u) ** 0.8]); }
		g.fill([t([...dome, ...edge])], c);
		const rib = (i: number): Pt[] => Array.from({ length: 9 }, (_, j) => { const u = j / 8; return [X(i) * Math.sin((u * Math.PI) / 2), -H * Math.cos((u * Math.PI) / 2) ** 0.95] as const; });
		for (let i = 0; i < n; i += 2) g.tint(t([...rib(i).map(([x, y]): Pt => (i ? [x, y] : [x - 3, y])), ...rib(i + 1).reverse()]), light(c, 0.42));
		for (let i = 1; i < n; i++) g.stroke(t(rib(i)), 1.1, INK, { inside: true });
	},
	/* 물고기: 몸 길이, 몸 높이, 기울기, 무늬 */
	(g, t0, c, a) => {
		const turn = place(0, 0, 1, span(-0.2, 0.2, a[2])), t: T = (p) => t0(turn(p)), L = span(14, 18, a[0]), H = span(7.5, 12, a[1]), D = dark(c, 0.16);
		g.fill([t(smooth([[L - 4, 0], [L + 7, -8.5], [L + 5, 0], [L + 7, 8.5]]))], D);
		g.fill([t(smooth([[-L * 0.25, -H + 1.5], [L * 0.2, -H - 4.6], [L * 0.55, -H * 0.62]]))], D);
		g.fill([t(smooth([[-L - 1, 0.6], [-L * 0.55, -H * 0.82], [0.5, -H], [L * 0.62, -H * 0.48], [L, 0], [L * 0.62, H * 0.5], [0.5, H], [-L * 0.55, H * 0.82]]))], c);
		g.tint(t(ellipse(-L * 0.1, H * 0.98, L * 0.95, H * 0.62)), light(c, 0.5));
		if (a[3] < 0.5) for (const x of [0.12, 0.5]) g.tint(t(smooth([[L * x - 1.4, -H - 2], [L * x + 2, -H - 2], [L * x + 3.2, 0], [L * x + 1, H + 2], [L * x - 2, H + 2], [L * x + 0.2, 0]])), D);
		g.fill([t(ellipse(-L * 0.56, -H * 0.22, 2.9))], WHITE, 1);
		g.wash(t(ellipse(-L * 0.6, -H * 0.2, 1.5)), INK);
		g.stroke(t(smooth([[-L * 0.2, -H * 0.5], [-L * 0.08, 0], [-L * 0.2, H * 0.5]], false)), 1.1);
	},
	/* 자동차: 생김새, 길이, 높이 */
	(g, t, c, a) => {
		const W = span(18, 22.5, a[1]), h = span(8.5, 11, a[2]), y = -3.6, top = y - h;
		if (a[0] < 0.6) {
			const p = span(-3, 1, a[3]), roof = top - span(8, 11, a[4]);
			g.fill([t(rounded([[p - 12, top + 1], [p - 7.5, roof], [p + 6, roof], [p + 12.5, top + 1]], 2.4)), t(box(-W, top, 2 * W, h, 3.6))], c);
			g.tint(t(box(-W - 1, y - h * 0.42, 2 * W + 2, h)), dark(c, 0.18));
			g.fill([t(rounded([[p - 9, top + 0.6], [p - 6, roof + 2.6], [p - 1.4, roof + 2.6], [p - 1.4, top + 0.6]], 0.8))], GLASS, 1);
			g.fill([t(rounded([[p + 1.2, top + 0.6], [p + 1.2, roof + 2.6], [p + 5, roof + 2.6], [p + 9.2, top + 0.6]], 0.8))], GLASS, 1);
		} else {
			const roof = top - span(8, 12, a[4]);
			g.fill([t(rounded([[-W, y], [-W, roof + 3], [-W + 3, roof], [W - 4, roof], [W, top - 1], [W, y]], 2.4))], c);
			g.tint(t(box(-W - 1, y - h * 0.5, 2 * W + 2, h)), dark(c, 0.18));
			for (let i = 0; i < 3; i++) g.fill([t(box(-W + 3.2 + i * 11.6, roof + 3.2, i === 2 ? 9 : 8.6, top - roof - 0.8, 0.8))], GLASS, 1);
		}
		g.fill([t(ellipse(W - 1.2, y - h * 0.62, 1.7, 2))], CREAM, 0.9);
		for (const x of [-W * 0.55, W * 0.55]) { g.fill([t(ellipse(x, -4.6, 5))], TYRE, 1.2); g.wash(t(ellipse(x, -4.6, 2.2)), rgb255(222, 226, 232)); }
	},
	/* 꽃: 꽃잎 수, 꽃잎 길이, 줄기 길이, 휜 정도, 잎 */
	(g, t, c, a) => {
		const n = 5 + Math.floor(a[0] * 3.99), R = span(8, 11, a[1]), h = span(24, 33, a[2]), bend = span(-4, 4, a[3]), hx = bend * 0.6, hy = -h, yellow = c === PAINT[2], leaf = (d: number, y: number) => t(smooth([[0.6 * d, y], [d * 5.5, y - 5.6], [d * 12, y - 6.4], [d * 7, y + 0.6]]));
		g.rod(t(smooth([[0, 0], [bend, -h * 0.45], [hx, hy]], false)), 2, LEAF, 1.2);
		if (a[4] < 0.75) g.fill([leaf(1, -h * 0.22)], LEAF, 1.2);
		if (a[4] > 0.25) g.fill([leaf(-1, -h * 0.34)], LEAF, 1.2);
		const u = a[5] * 2, petal = (i: number) => { const w = u + (i / n) * Math.PI * 2; return t(ellipse(hx + Math.cos(w) * R * 0.86, hy + Math.sin(w) * R * 0.86, R * 0.74, R * (n < 7 ? 0.56 : 0.44), w)); };
		g.fill([...Array.from({ length: n }, (_, i) => petal(i)), t(ellipse(hx, hy, R * 0.7))], c);
		for (let i = 0; i < n; i++) { const w = u + ((i + 0.5) / n) * Math.PI * 2; g.stroke(t([[hx, hy], [hx + Math.cos(w) * R * 1.02, hy + Math.sin(w) * R * 1.02]]), 1, INK, { inside: true }); }
		g.fill([t(ellipse(hx, hy, R * 0.42))], yellow ? rgb255(176, 104, 52) : rgb255(255, 218, 96), 1.1);
	}
];

/** 그림과 밑그림을 함께 그린다. n 은 한 변의 칸 수 */
export function draw(p: Spec, n = 64): Sheet {
	const g = new Sheet(n, WHITE, INK), t = place(p.x, p.y, p.s, 0, p.flip);
	backdrop(g, p);
	if (p.kind !== 3 && p.kind !== 2) g.wash(ellipse(p.x, p.y, [22, 13, 0, 0, 23, 9][p.kind] * p.s, 2.6 * p.s), INK, 0.2);
	PART[p.kind](g, t, PAINT[p.color], p.look);
	return g;
}

/** 배운 그림에서 일부러 뺀 글 12가지 [물건, 색, 배경]. 처음 보는 짝도 그려 내는지 볼 때 쓴다 */
export const UNSEEN: readonly (readonly [kind: number, color: number, place: number])[] = [[0, 5, 1], [0, 3, 3], [1, 4, 3], [1, 5, 0], [2, 2, 2], [2, 4, 0], [3, 3, 1], [3, 0, 3], [4, 5, 3], [4, 1, 2], [5, 4, 2], [5, 2, 1]];
export const isUnseen = (s: Pick<Spec, 'kind' | 'color' | 'place'>) => UNSEEN.some((u) => u[0] === s.kind && u[1] === s.color && u[2] === s.place);
