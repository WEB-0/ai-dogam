/* 버스의 자리 짐작하기. 움직임으로 어림한 자리와 떨리는 GPS 신호를 칼만 필터로 섞는다.
   길이의 단위는 m. 동서와 남북은 서로 상관없고 떨리는 정도가 같아서, 분산 하나로 함께 셈한다. */
import type { Rng } from '../../kit/rng.ts';

export type P2 = readonly [number, number];
export const MAP = { x0: -24, x1: 414, y0: 5, y1: 197 };
/** 한 번에 가는 거리 */
export const STRIDE = 12;
/** 어림셈이 한 번에 빗나가는 정도(표준편차, m)와 GPS 가 빗나가는 정도 */
export const DRIFT = 4, NOISE = 15;

/** 화면에서 쓰는 난수 씨앗. 오차가 천 번 평균과 비슷하고, 어림셈이 길에서 눈에 띄게 벗어난다 */
export const SEED = 33283;
/** 슬라이더(0 어림셈만, 1 신호만)를 ‘GPS 가 몇 m 빗나간다고 볼 것인가’로. 가운데가 진짜 값 15 m 다 */
export const trustOf = (v: number) => Number((300 * 0.0025 ** v).toPrecision(2));

/* 길: 모서리를 둥글린 꺾은선 */
const CORNER: P2[] = [[14, 42], [128, 42], [128, 160], [262, 160], [262, 46], [388, 46]];
export const ROAD: P2[] = (() => {
	const out: P2[] = [], R = 26;
	CORNER.forEach((c, i) => {
		if (!i || i === CORNER.length - 1) { out.push(c); return; }
		const a = CORNER[i - 1], b = CORNER[i + 1], ua = Math.hypot(a[0] - c[0], a[1] - c[1]), ub = Math.hypot(b[0] - c[0], b[1] - c[1]);
		const p: P2 = [c[0] + ((a[0] - c[0]) / ua) * R, c[1] + ((a[1] - c[1]) / ua) * R], q: P2 = [c[0] + ((b[0] - c[0]) / ub) * R, c[1] + ((b[1] - c[1]) / ub) * R];
		for (let k = 0; k <= 10; k++) { const t = k / 10, u = 1 - t; out.push([u * u * p[0] + 2 * u * t * c[0] + t * t * q[0], u * u * p[1] + 2 * u * t * c[1] + t * t * q[1]]); }
	});
	return out;
})();
const LONG = ROAD.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - ROAD[i][0], p[1] - ROAD[i][1]), 0);
export const STEPS = Math.floor(LONG / STRIDE);
/** 출발점에서 길을 따라 d m 간 자리 */
export function along(d: number): P2 {
	for (let i = 1; i < ROAD.length; i++) { const a = ROAD[i - 1], b = ROAD[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (d <= L || i === ROAD.length - 1) { const t = Math.min(1, d / L); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; } d -= L; }
	return ROAD[ROAD.length - 1];
}

export type Way = 'open' | 'tunnel' | 'towers';
/** 터널이나 높은 건물 사이를 지나는 걸음 [처음, 끝] */
export const ZONE = { tunnel: [15, 31], towers: [15, 31] } as const;
export const inZone = (way: Way, t: number) => way !== 'open' && t >= ZONE[way][0] && t <= ZONE[way][1];
/** 높은 건물에 부딪쳐 돌아온 신호가 한쪽으로 밀리는 만큼 */
export const PUSH: P2 = [0, -45];

export interface Drive { truth: P2[]; /** 속도계와 나침반으로 어림한 움직임. [0]은 쓰지 않는다 */ moves: P2[]; /** GPS 신호. 끊기면 null. [0]은 출발할 때 받은 신호이고, 첫 짐작이 된다 */ gps: (P2 | null)[] }
export function drive(r: Rng, way: Way = 'open', n = STEPS): Drive {
	const s = along(0), truth: P2[] = [s], moves: P2[] = [[0, 0]], gps: (P2 | null)[] = [[s[0] + NOISE * r.normal(), s[1] + NOISE * r.normal()]];
	for (let t = 1; t <= n; t++) {
		const p = along(t * STRIDE), o = truth[t - 1]; truth.push(p);
		moves.push([p[0] - o[0] + DRIFT * r.normal(), p[1] - o[1] + DRIFT * r.normal()]);
		const z: P2 = [p[0] + NOISE * r.normal(), p[1] + NOISE * r.normal()], far = way === 'towers' && inZone(way, t);
		gps.push(way === 'tunnel' && inZone(way, t) ? null : far ? [z[0] + PUSH[0], z[1] + PUSH[1]] : z);
	}
	return { truth, moves, gps };
}

export interface Track { /** 움직임만큼 옮겨 어림한 자리 */ guess: P2[]; /** 어림한 뒤의 분산 */ wide: number[]; /** 신호 쪽으로 당긴 비율 */ gain: number[]; /** 섞은 자리 */ at: P2[]; /** 섞은 뒤의 분산 */ tight: number[] }
/** 칼만 필터. trust 는 GPS 가 몇 m 빗나간다고 볼 것인가. 첫 짐작은 출발할 때 받은 신호라서 15 m 빗나갈 수 있다고 본다 */
export function kalman(d: Drive, trust: number): Track {
	const s = d.gps[0]!, P = NOISE * NOISE, guess: P2[] = [s], wide = [P], gain = [0], at: P2[] = [s], tight = [P], R = trust * trust;
	for (let t = 1; t < d.moves.length; t++) {
		const o = at[t - 1], m = d.moves[t], g: P2 = [o[0] + m[0], o[1] + m[1]], w = tight[t - 1] + DRIFT * DRIFT, z = d.gps[t];
		const k = z ? w / (w + R) : 0;
		guess.push(g); wide.push(w); gain.push(k);
		at.push(z ? [g[0] + k * (z[0] - g[0]), g[1] + k * (z[1] - g[1])] : g);
		tight.push((1 - k) * w);
	}
	return { guess, wide, gain, at, tight };
}
export const far = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** 1–t걸음의 평균 오차(m). 신호가 없던 걸음은 뺀다 */
export function miss(path: readonly (P2 | null)[], truth: readonly P2[], t: number, from = 1): number {
	let s = 0, n = 0;
	for (let i = from; i <= t; i++) { const p = path[i]; if (p) { s += far(p, truth[i]); n++; } }
	return n ? s / n : NaN;
}
/** 첫 짐작에서 어림한 움직임만 이어 붙인 자리 */
export function reckon(d: Drive): P2[] { const out: P2[] = [d.gps[0]!]; for (let t = 1; t < d.moves.length; t++) out.push([out[t - 1][0] + d.moves[t][0], out[t - 1][1] + d.moves[t][1]]); return out; }
/** 진짜 자리가 열에 아홉 반(95%) 들어갈 동그라미의 반지름 = 2.4477 × 표준편차 */
export const REACH = Math.sqrt(-2 * Math.log(0.05));
