/* 배울 때 이은 곧은 선들과, 배운 화살표를 따라간 길 */
import { rng } from '../../kit/rng.ts';
import type { Shape } from '../../worlds/dots/shapes.ts';

export type P2 = readonly [number, number];
export interface Line { from: P2; to: P2 }
/**
 * 배울 때는 잡음 점과 진짜 점을 아무렇게나 짝지어 곧은 선으로 잇는다. 그 가운데 시각 t 에 (x, y) 를 지나는 선만 n 개 뽑는다.
 * 짝을 수없이 만들어 놓고 여기를 지나는 것만 고른 것과 같은 결과를, 확률 계산으로 바로 얻는다.
 */
export function lines(shape: Shape, x: number, y: number, t: number, n: number, seed = 7): Line[] {
	const r = rng(seed), s = 1 - t, m = shape.x.length, cum = new Float64Array(m), lw = new Float64Array(m);
	let top = -Infinity, all = 0;
	for (let k = 0; k < m; k++) { const v = t * t * shape.s[k] ** 2 + s * s; lw[k] = Math.log(shape.w[k] / v) - ((x - t * shape.x[k]) ** 2 + (y - t * shape.y[k]) ** 2) / (2 * v); top = Math.max(top, lw[k]); }
	for (let k = 0; k < m; k++) cum[k] = all += Math.exp(lw[k] - top);
	return Array.from({ length: n }, (_, i) => {
		const u = ((i + r.next()) / n) * all, k = Math.min(m - 1, cum.findIndex((c) => c > u) < 0 ? m - 1 : cum.findIndex((c) => c > u)), v = t * t * shape.s[k] ** 2 + s * s, g = (t * shape.s[k] ** 2) / v, sd = (shape.s[k] * s) / Math.sqrt(v);
		const to: P2 = [shape.x[k] + g * (x - t * shape.x[k]) + sd * r.normal(), shape.y[k] + g * (y - t * shape.y[k]) + sd * r.normal()];
		return { from: [(x - t * to[0]) / s, (y - t * to[1]) / s], to };
	});
}

const gap = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** 지나온 길이 처음과 끝을 곧게 이은 것의 몇 배인가 */
export function detour(way: readonly P2[]): number {
	let len = 0; for (let i = 1; i < way.length; i++) len += gap(way[i - 1], way[i]);
	return len / (gap(way[0], way[way.length - 1]) || 1);
}
/** 두 방향 사이의 각 (도) */
export function turn(a: P2, b: P2): number { return (Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1]) / (Math.hypot(...a) * Math.hypot(...b) || 1)))) * 180) / Math.PI; }

/** 걸음 수 1…20 마다 하트 위에 앉은 점의 비율(%). 점 4,000개로 미리 재었다 (tools/train/dots_fields.py pack) */
export const ON = {
	flow: [0, 22, 72, 89, 94, 96, 97, 98, 98, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99],
	noise: [0, 6, 14, 35, 58, 73, 83, 90, 93, 95, 96, 97, 97, 97, 98, 98, 98, 98, 98, 98]
};
