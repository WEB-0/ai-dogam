/*
  사람: 관절 14개의 3차원 뼈대를 세우고, 돌려서 평면에 비춘 다음, 먼 쪽부터 납작한 도형으로 그린다.
  몸의 색은 옷 색에서 나온 옅은 색이고 얼굴이 없다 (인종·성별을 나타내지 않는다).
*/
import type { Rng } from '../../kit/rng.ts';
import { blend, darker, hull, limb, ribbon, type Circle, type Outline, type Pt } from './raster.ts';

/** 관절 이름. 왼쪽·오른쪽은 그림 속 사람의 왼쪽·오른쪽이다 */
export const JOINTS = ['head', 'neck', 'shoulderL', 'elbowL', 'wristL', 'shoulderR', 'elbowR', 'wristR', 'hipL', 'kneeL', 'ankleL', 'hipR', 'kneeR', 'ankleR'] as const;
export type Joint = (typeof JOINTS)[number];
export const JOINT_KO: Record<Joint, string> = {
	head: '머리', neck: '목', shoulderL: '왼쪽 어깨', elbowL: '왼쪽 팔꿈치', wristL: '왼쪽 손목', shoulderR: '오른쪽 어깨', elbowR: '오른쪽 팔꿈치', wristR: '오른쪽 손목',
	hipL: '왼쪽 엉덩이', kneeL: '왼쪽 무릎', ankleL: '왼쪽 발목', hipR: '오른쪽 엉덩이', kneeR: '오른쪽 무릎', ankleR: '오른쪽 발목'
};
/** 뼈: 이어 그릴 관절 번호의 짝 */
export const BONES: readonly (readonly [number, number])[] = [[0, 1], [1, 2], [2, 3], [3, 4], [1, 5], [5, 6], [6, 7], [1, 8], [8, 9], [9, 10], [1, 11], [11, 12], [12, 13]];
/** 좌우를 뒤집었을 때 짝이 되는 관절 번호 */
export const MIRROR: readonly number[] = [0, 1, 5, 6, 7, 2, 3, 4, 11, 12, 13, 8, 9, 10];

/** 팔다리 하나: 윗마디의 [앞으로 든 각, 옆으로 벌린 각], 아랫마디의 [앞으로, 옆으로]. 0 이면 곧게 아래로 (도) */
export type Limb = readonly [number, number, number, number];
export interface Pose {
	/** 몸이 향한 쪽. 0 정면, 90 보는 이의 오른쪽, -90 왼쪽 */
	yaw: number;
	/** 앞으로 숙임, 옆으로 기울임 */
	lean: number;
	tilt: number;
	armL: Limb; armR: Limb; legL: Limb; legR: Limb;
	/** 화면 안에서 통째로 돌린 각도. 물구나무는 180 */
	spin: number;
	/** 땅에서 뜬 높이 (키의 몇 배) */
	lift: number;
}
type Base = Omit<Pose, 'yaw' | 'spin'> & { yaw: readonly [number, number]; spin?: number };
/** 학습 자료에 나오는 자세. yaw 는 [가장 작은 각, 가장 큰 각] 이고 왼쪽·오른쪽을 고르게 쓴다 */
export const POSES: Record<string, Base> = {
	stand: { yaw: [0, 80], lean: 0, tilt: 0, armL: [4, 9, 14, 5], armR: [4, 9, 14, 5], legL: [2, 5, 0, 4], legR: [-2, 5, -4, 4], lift: 0 },
	walk: { yaw: [40, 90], lean: 4, tilt: 0, armL: [-26, 6, -4, 4], armR: [28, 6, 56, 2], legL: [27, 2, 14, 1], legR: [-14, 2, -38, 1], lift: 0 },
	run: { yaw: [50, 90], lean: 14, tilt: 0, armL: [-48, 8, 38, 2], armR: [44, 8, 128, 0], legL: [62, 3, -12, 1], legR: [-18, 3, -84, 1], lift: 0.05 },
	kick: { yaw: [35, 90], lean: -6, tilt: 0, armL: [38, 38, 50, 32], armR: [-36, 42, -20, 46], legL: [-8, 4, -14, 2], legR: [58, 6, 44, 4], lift: 0 },
	wave: { yaw: [0, 40], lean: 0, tilt: 0, armL: [6, 104, 10, 158], armR: [2, 12, 12, 6], legL: [0, 6, 0, 5], legR: [0, 6, 0, 5], lift: 0 },
	cheer: { yaw: [0, 45], lean: -3, tilt: 0, armL: [8, 138, 6, 162], armR: [8, 138, 6, 162], legL: [0, 10, 0, 8], legR: [0, 10, 0, 8], lift: 0 },
	hips: { yaw: [0, 35], lean: 0, tilt: 0, armL: [-8, 50, 22, -46], armR: [-8, 50, 22, -46], legL: [0, 10, 0, 7], legR: [0, 10, 0, 7], lift: 0 },
	star: { yaw: [0, 30], lean: 0, tilt: 0, armL: [2, 116, 0, 122], armR: [2, 116, 0, 122], legL: [2, 30, 0, 28], legR: [2, 30, 0, 28], lift: 0.12 },
	point: { yaw: [35, 90], lean: 3, tilt: 0, armL: [2, 8, 12, 4], armR: [86, 8, 88, 4], legL: [8, 5, 4, 4], legR: [-8, 5, -12, 4], lift: 0 },
	throw: { yaw: [35, 85], lean: -4, tilt: 0, armL: [74, 14, 84, 4], armR: [-52, 74, -20, 142], legL: [30, 4, 16, 2], legR: [-16, 4, -26, 3], lift: 0 },
	crouch: { yaw: [30, 90], lean: 32, tilt: 0, armL: [58, 10, 78, 2], armR: [50, 10, 74, 2], legL: [104, 10, -28, 6], legR: [92, 10, -36, 6], lift: 0 },
	sit: { yaw: [35, 90], lean: -8, tilt: 0, armL: [-30, 10, -14, 6], armR: [30, 10, 66, 4], legL: [96, 8, 50, 5], legR: [84, 8, 72, 5], lift: 0 },
	side: { yaw: [0, 30], lean: 0, tilt: 22, armL: [4, 40, 16, -30], armR: [6, 146, 4, 196], legL: [0, 12, 0, 10], legR: [0, 12, 0, 10], lift: 0 },
	catch: { yaw: [20, 85], lean: 4, tilt: 0, armL: [118, 12, 142, 6], armR: [112, 12, 138, 6], legL: [12, 8, 2, 5], legR: [-8, 8, -16, 5], lift: 0.03 }
};
/** 학습 자료에 한 번도 나오지 않은 자세 (어려운 장면을 만들 때만 쓴다) */
export const ODD_POSES: Record<string, Base> = {
	handstand: { yaw: [0, 50], lean: 0, tilt: 0, armL: [6, 164, 4, 172], armR: [6, 164, 4, 172], legL: [16, 14, 8, 10], legR: [-12, 14, -30, 8], lift: 0, spin: 180 },
	cartwheel: { yaw: [0, 25], lean: 0, tilt: 0, armL: [2, 140, 0, 146], armR: [2, 140, 0, 146], legL: [2, 40, 0, 38], legR: [2, 40, 0, 38], lift: 0, spin: 118 },
	lying: { yaw: [60, 90], lean: 0, tilt: 0, armL: [16, 8, 30, 4], armR: [150, 10, 164, 6], legL: [8, 4, 4, 3], legR: [30, 4, -28, 3], lift: 0, spin: -88 },
	bridge: { yaw: [70, 90], lean: 96, tilt: 0, armL: [8, 8, 4, 5], armR: [2, 8, -2, 5], legL: [6, 6, 2, 4], legR: [-6, 6, -10, 4], lift: 0 }
};
export type PoseName = keyof typeof POSES | keyof typeof ODD_POSES;
/** 기본 자세를 조금씩 흔들어 하나 뽑는다. side: 1 오른쪽, -1 왼쪽을 본다 */
export function drawPose(r: Rng, name: string, side: number, wobble = 1): Pose {
	const b = POSES[name] ?? ODD_POSES[name], j = (sd: number) => Math.max(-2, Math.min(2, r.normal())) * sd * wobble;
	const arm = (a: Limb): Limb => [a[0] + j(11), a[1] + j(9), a[2] + j(14), a[3] + j(10)], leg = (a: Limb): Limb => [a[0] + j(8), a[1] + j(4), a[2] + j(9), a[3] + j(4)];
	const flip = r.next() < 0.5, [aL, aR, lL, lR] = [arm(b.armL), arm(b.armR), leg(b.legL), leg(b.legR)];
	const yaw = side * Math.max(0, Math.min(90, r.range(b.yaw[0], b.yaw[1])));
	return { yaw: Math.round(yaw), lean: b.lean + j(5), tilt: (flip ? -1 : 1) * b.tilt + j(3), armL: flip ? aR : aL, armR: flip ? aL : aR, legL: flip ? lR : lL, legR: flip ? lL : lR, spin: b.spin ? b.spin + j(8) : j(3), lift: Math.max(0, b.lift + (b.lift ? j(0.03) : 0)) };
}

type V3 = [number, number, number];
const D = Math.PI / 180;
/** 몸의 앞(f)·왼쪽(s)·위(u) 방향으로 적은 뼈의 방향 */
const dir = (a: number, b: number, side: 1 | -1): V3 => [Math.sin(a * D) * Math.cos(b * D), side * Math.sin(b * D), -Math.cos(a * D) * Math.cos(b * D)];
const go = (p: V3, d: V3, len: number): V3 => [p[0] + d[0] * len, p[1] + d[1] * len, p[2] + d[2] * len];
/** 키를 1로 볼 때 뼈의 길이 */
const LEN = { spine: 0.315, shoulder: 0.112, hip: 0.062, upper: 0.16, fore: 0.15, thigh: 0.225, shin: 0.215, neck: 0.115 };
/** 키를 1로 볼 때의 굵기(반지름) */
const FAT = { head: 0.092, neck: 0.033, chest: 0.066, waist: 0.062, arm: 0.034, hand: 0.031, thigh: 0.047, shin: 0.034, shoe: 0.033 };

export interface Skeleton {
	/** 관절 14개의 평면 위치. 발이 닿는 땅이 y=0, 위가 음수. 키가 1 */
	xy: Pt[];
	/** 보는 이에게 가까울수록 큰 값 */
	near: number[];
	/** 몸이 향한 쪽(화면 좌표)과 발끝 방향 */
	front: Pt;
	toeL: Pt; toeR: Pt;
}
export function skeleton(p: Pose): Skeleton {
	const L = p.lean * D, M = p.tilt * D, up: V3 = [Math.sin(L) * Math.cos(M), Math.sin(M), Math.cos(L) * Math.cos(M)];
	const k = up[1], sh0: V3 = [-up[0] * k, 1 - up[1] * k, -up[2] * k], sn = Math.hypot(...sh0), sh: V3 = [sh0[0] / sn, sh0[1] / sn, sh0[2] / sn];
	const neck = go([0, 0, 0], up, LEN.spine), chest = go([0, 0, 0], up, LEN.spine - 0.028);
	/* 고개는 몸보다 조금 덜 숙인다 */
	const hd: V3 = [up[0] * 0.75 + 0.06, up[1] * 0.8, up[2]], hn = Math.hypot(...hd), head = go(neck, [hd[0] / hn, hd[1] / hn, hd[2] / hn], LEN.neck);
	const arm = (a: Limb, s: 1 | -1) => { const S = go(chest, sh, s * LEN.shoulder), E = go(S, dir(a[0], a[1], s), LEN.upper), W = go(E, dir(a[2], a[3], s), LEN.fore); return [S, E, W]; };
	const leg = (a: Limb, s: 1 | -1) => { const H: V3 = [0, s * LEN.hip, 0], K = go(H, dir(a[0], a[1], s), LEN.thigh), A = go(K, dir(a[2], a[3], s), LEN.shin); return [H, K, A]; };
	const toe = (a: Limb, s: 1 | -1): V3 => { const t = Math.max(-50, Math.min(40, a[2] * 0.75)); return dir(90 + t, s * 0 + 10, s); };
	const all = [head, neck, ...arm(p.armL, 1), ...arm(p.armR, -1), ...leg(p.legL, 1), ...leg(p.legR, -1)];
	const th = p.yaw * D, c = Math.cos(th), s = Math.sin(th), a = p.spin * D, ca = Math.cos(a), sa = Math.sin(a);
	const flat = (v: V3): Pt => { const x = v[0] * s + v[1] * c, y = -v[2]; return [x * ca - y * sa, x * sa + y * ca]; };
	const xy = all.map(flat), low = Math.max(...xy.map((v) => v[1])) + FAT.shoe;
	return { xy: xy.map((v) => [v[0], v[1] - low - p.lift] as const), near: all.map((v) => v[0] * c - v[1] * s), front: flat([1, 0, 0]), toeL: flat(toe(p.legL, 1)), toeR: flat(toe(p.legR, -1)) };
}

/* ---------- 그리기 ---------- */
/** 사람의 부분. SAM 의 '작은 조각' 후보와 분할 정답에 쓴다 */
export const PERSON_PARTS = ['머리', '윗옷', '바지', '왼팔', '오른팔', '왼다리', '오른다리'] as const;
export interface Wear { top: string; bottom: string; skin: string; shoe: string; cap: string | null; band: string; long: boolean; sleeve: boolean }
const TOPS = ['#c65f46', '#3c6f9c', '#d6a23e', '#4f8d74', '#7f68a6', '#d98a6a', '#46507a', '#9c4f5e', '#5fa0a6', '#e3dccb'], BOTTOMS = ['#39435c', '#6a6f63', '#efe9dc', '#8a5a4a', '#4d6b7d', '#2f3a45'];
export function wear(r: Rng): Wear {
	const top = r.pick(TOPS), bottom = r.pick(BOTTOMS.filter((c) => c !== top));
	/* 몸은 모두 같은 푸른 회색 계열. 사람마다 밝기만 조금 다르다 */
	return { top, bottom, skin: blend('#b9c6d6', '#8fa1b8', r.next()), shoe: r.pick(['#2f3a45', '#f3efe6', '#a4563f']), cap: r.next() < 0.6 ? r.pick(['#39435c', '#c65f46', '#d6a23e', '#efe9dc', '#4f8d74']) : null, band: r.pick(['#39435c', '#c65f46', '#f3efe6', '#4f8d74']), long: r.next() < 0.4, sleeve: r.next() < 0.3 };
}
export interface Part { out: Outline; fill: string; part: number }
/** 관절 위치에서 사람의 도형을 만든다. at(k) 는 화면 좌표의 관절, H 는 키 */
export function drawPerson(at: readonly Pt[], near: readonly number[], H: number, w: Wear, front: Pt, toeL: Pt, toeR: Pt): Part[] {
	const f = (k: keyof typeof FAT) => FAT[k] * H, mid = (a: Pt, b: Pt, t = 0.5): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
	/* 먼 쪽 팔다리는 조금 어둡게: 앞뒤를 가리는 실마리 */
	const shade = (c: string, d: number, base = 0) => darker(c, Math.max(0, Math.min(0.3, base - d * 1.5)));
	const layers: { z: number; parts: Part[] }[] = [];
	const leg = (h: number, part: number, toe: Pt) => {
		const [H0, K, A] = [at[h], at[h + 1], at[h + 2]], d = Math.min(0, (near[h] + near[h + 1]) / 2), z = (near[h + 1] + near[h + 2]) / 2, pants = shade(w.bottom, d), skin = shade(w.skin, d), ps: Part[] = [];
		const tip: Pt = [A[0] + toe[0] * 0.072 * H, A[1] + toe[1] * 0.072 * H + 0.012 * H];
		ps.push({ out: limb([A[0], A[1] + 0.006 * H], tip, f('shoe'), f('shoe') * 0.82), fill: shade(w.shoe, d), part });
		if (w.long) ps.push({ out: limb(K, A, f('shin') * 1.12, f('shin') * 0.98), fill: pants, part: 2 }, { out: limb(H0, K, f('thigh') * 1.05, f('shin') * 1.15), fill: pants, part: 2 });
		else ps.push({ out: limb(K, A, f('shin'), f('shin') * 0.86), fill: skin, part }, { out: limb(mid(H0, K, 0.4), K, f('thigh') * 0.86, f('shin')), fill: skin, part }, { out: limb(H0, mid(H0, K, 0.62), f('thigh') * 1.08, f('thigh') * 1.02), fill: pants, part: 2 });
		layers.push({ z: z > 0.1 ? 0.2 + z : z - 0.5, parts: ps });
	};
	const arm = (s: number, part: number) => {
		const [S, E, W] = [at[s], at[s + 1], at[s + 2]], z = (near[s + 1] + near[s + 2]) / 2 - near[1], d = Math.min(0, z), skin = shade(w.skin, d), cloth = shade(w.top, d, 0.1), ps: Part[] = [];
		ps.push({ out: limb(E, W, f('arm') * 0.94, f('arm') * 0.8), fill: skin, part }, { out: hull([W[0] + (W[0] - E[0]) * 0.14, W[1] + (W[1] - E[1]) * 0.14, f('hand')]), fill: skin, part });
		if (w.sleeve) ps.push({ out: limb(S, E, f('arm') * 1.12, f('arm') * 1.02), fill: cloth, part: 1 }, { out: limb(E, mid(E, W, 0.72), f('arm') * 1.02, f('arm') * 0.94), fill: cloth, part: 1 });
		else ps.push({ out: limb(S, E, f('arm') * 1.02, f('arm') * 0.94), fill: skin, part }, { out: limb(S, mid(S, E, 0.62), f('arm') * 1.16, f('arm') * 1.14), fill: cloth, part: 1 });
		layers.push({ z: z >= -0.03 ? 1 + z : z - 0.3, parts: ps });
	};
	leg(8, 5, toeL); leg(11, 6, toeR); arm(2, 3); arm(5, 4);
	const [hd, nk] = [at[0], at[1]], [sL, sR, hL, hR] = [at[2], at[5], at[8], at[11]], inn = (a: Pt, b: Pt, k: number): Pt => mid(a, b, k), c = f('chest'), wa = f('waist');
	const body: Circle[] = [[...inn(sL, sR, 0.1), c * 0.8], [...inn(sR, sL, 0.1), c * 0.8], [...hL, wa * 0.92], [...hR, wa * 0.92]] as Circle[];
	/* 허리: 바지가 윗옷 아래로 조금 보인다 */
	layers.push({ z: -0.2, parts: [{ out: hull([hL[0], hL[1], wa * 0.9], [hR[0], hR[1], wa * 0.9]), fill: w.bottom, part: 2 }] });
	const up: Pt = [nk[0] - (hL[0] + hR[0]) / 2, nk[1] - (hL[1] + hR[1]) / 2], hem = 0.1;
	const lift = (h: Pt): readonly [number, number, number] => [h[0] + up[0] * hem, h[1] + up[1] * hem, wa * 0.96];
	layers.push({ z: 0, parts: [{ out: limb(nk, hd, f('neck')), fill: darker(w.skin, 0.1), part: 0 }, { out: hull(body[0], body[1], lift(hL), lift(hR)), fill: w.top, part: 1 }] });
	/* 머리. 옆을 보면 코가 조금 나와서 어느 쪽을 보는지 알 수 있다 */
	const R = f('head'), hp: Part[] = [], nose = Math.abs(front[0]) > 0.35 || Math.abs(front[1]) > 0.35;
	if (nose) hp.push({ out: limb([hd[0] + front[0] * R * 0.7, hd[1] + front[1] * R * 0.7], [hd[0] + front[0] * R * 1.08, hd[1] + front[1] * R * 1.08 + R * 0.08], R * 0.26, R * 0.14), fill: w.skin, part: 0 });
	hp.push({ out: hull([hd[0], hd[1], R]), fill: w.skin, part: 0 });
	if (w.cap) {
		/* 모자: 머리 위쪽 반을 덮고, 챙이 얼굴이 향한 쪽을 가리킨다 */
		const ux = hd[0] - nk[0], uy = hd[1] - nk[1], un = Math.hypot(ux, uy) || 1, ua = Math.atan2(uy, ux), fx = front[0], a0 = ua - Math.PI / 2 + 0.12, a1 = ua + Math.PI / 2 - 0.12, n = 14, pts: Pt[] = [];
		for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n; pts.push([hd[0] + Math.cos(a) * R * 1.07, hd[1] + Math.sin(a) * R * 1.07]); }
		const e: Pt = [hd[0] + (ux / un) * R * 0.16, hd[1] + (uy / un) * R * 0.16], vx = front[0], vy = front[1];
		hp.push({ out: hull(...pts.map((p) => [p[0], p[1], 0.01] as const)), fill: w.cap, part: 0 });
		const side = Math.min(1, Math.abs(fx) * 1.2), len = R * (0.72 + 0.68 * side), b0: Pt = [e[0] + vx * R * 0.3, e[1] + vy * R * 0.3 + (1 - side) * R * 0.02], b1: Pt = [e[0] + vx * (R * 0.55 + len), e[1] + vy * (R * 0.55 + len) + R * 0.12];
		hp.push({ out: side > 0.45 ? limb(b0, b1, R * 0.2, R * 0.13) : hull([e[0] - R * 0.62 + vx * R * 0.5, e[1] + R * 0.06, R * 0.16], [e[0] + R * 0.62 + vx * R * 0.5, e[1] + R * 0.06, R * 0.16]), fill: darker(w.cap, 0.22), part: 0 });
	} else {
		/* 머리띠 */
		const ux = hd[0] - nk[0], uy = hd[1] - nk[1], un = Math.hypot(ux, uy) || 1, cx = hd[0] + (ux / un) * R * 0.3, cy = hd[1] + (uy / un) * R * 0.3, px = -uy / un, py = ux / un, h = R * 0.93;
		hp.push({ out: ribbon([[cx - px * h, cy - py * h], [cx + px * h, cy + py * h]], R * 0.34), fill: w.band, part: 0 });
	}
	layers.push({ z: 0.9, parts: hp });
	layers.sort((a, b) => a.z - b.z);
	return layers.flatMap((l) => l.parts);
}
