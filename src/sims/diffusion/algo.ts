/* 진짜 점에 잡음을 조금씩 섞기(앞으로)와, 새로 뿌린 점에서 n 번에 나누어 걷기(뒤로)에서 지금 시각의 자리를 찾는 일 */
import type { Rng } from '../../kit/rng.ts';
import type { Dots } from '../../worlds/dots/shapes.ts';
import { ddpm, when, type Trip } from '../../worlds/dots/field.ts';

/** 몇 번에 나누어 걷을까 */
export const SPLITS = [1, 2, 5, 20, 100] as const;
/** 섞는 과정을 이만큼 나누어 적어 둔다 */
export const LEVELS = 48;

/**
 * 진짜 점에 잡음을 조금씩 섞는다. m 번째 자리의 잡음 세기는 m / LEVELS.
 * 한 번 섞을 때마다 자리를 조금 줄이고 새 잡음을 조금 보태므로 점이 갈팡질팡 흩어진다.
 */
export function mixing(real: Dots, r: Rng): Dots[] {
	const out = [real];
	for (let m = 1; m <= LEVELS; m++) {
		const s0 = (m - 1) / LEVELS, s1 = m / LEVELS, keep = Math.sqrt((1 - s1 * s1) / (1 - s0 * s0)), add = Math.sqrt(1 - keep * keep);
		out.push(out[m - 1].map((v) => keep * v + add * r.normal()));
	}
	return out;
}
export function mixed(list: Dots[], s: number): Dots {
	const m = Math.min(LEVELS - 1, Math.floor(s * LEVELS)), part = s * LEVELS - m, p = list[m], q = list[m + 1];
	return p.map((v, i) => v + (q[i] - v) * part);
}

/** n 번에 나누어 걷을 때, 잡음의 세기가 s 까지 줄었다면 몇 번째 걷기의 어디쯤인가 */
export function placeOf(n: number, s: number): { k: number; part: number } {
	if (s >= ddpm(1)[1]) return { k: 0, part: 0 };
	if (s <= 0) return { k: n, part: 0 };
	const k = Math.min(n - 1, Math.floor((1 - when(s)) * n + 1e-9)), from = ddpm(1 - k / n)[1], to = ddpm(1 - (k + 1) / n)[1];
	return { k, part: Math.min(1, Math.max(0, (from - s) / (from - to))) };
}
export const cloudAt = (trip: Trip, s: number): Dots => { const { k, part } = placeOf(trip.n, s); return trip.between(k, part); };

/**
 * k 번째 걷기에서 모델이 짐작한 원래 자리. 지금 자리 = a × 짐작한 자리 + s × 짐작한 잡음이고 다음 자리도 같은 두 짐작을 다른 몫으로 섞은 것이라,
 * 앞뒤 두 자리를 알면 신경망을 다시 부르지 않고 짐작을 되찾는다.
 */
export function asked(trip: Trip, k: number): Dots {
	const p = trip.get(k), q = trip.get(k + 1), [a, s] = ddpm(1 - k / trip.n), [b, t] = ddpm(1 - (k + 1) / trip.n), d = b * s - a * t;
	return p.map((v, i) => (q[i] * s - v * t) / d);
}
/** 점들이 평균에서 얼마나 퍼져 있나 (평균 거리의 제곱근) */
export function breadth(p: Dots): number {
	let x = 0, y = 0, v = 0; const n = p.length / 2;
	for (let i = 0; i < p.length; i += 2) { x += p[i] / n; y += p[i + 1] / n; }
	for (let i = 0; i < p.length; i += 2) v += ((p[i] - x) ** 2 + (p[i + 1] - y) ** 2) / n;
	return Math.sqrt(v);
}

/** 하트의 어디쯤인지 말로 */
export function whereabouts(x: number, y: number): string {
	const h = x < -0.7 ? '왼쪽' : x > 0.7 ? '오른쪽' : '', v = y > 0.6 ? '위' : y < -0.6 ? '아래' : '';
	return h && v ? `${h} ${v}` : h || (v ? `가운데 ${v}` : '한가운데');
}
