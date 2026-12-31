/* 마르코프 연쇄. P[오늘][내일] 은 넘어갈 확률이고, 가로로 더하면 언제나 1이다. */
import { solve } from '../../kit/math.ts';
import type { Rng } from '../../kit/rng.ts';

export type Table = readonly (readonly number[])[];

/** 처음에 쓰는 표. 모이는 비율이 정확히 맑음 50%, 흐림 25%, 비 25%다 */
export const HOME: Table = [
	[0.8, 0.1, 0.1],
	[0.3, 0.6, 0.1],
	[0.1, 0.2, 0.7]
];
/** 맑음이나 비에 한번 들면 나오지 못하는 표 */
export const TRAP: Table = [
	[1, 0, 0],
	[0.3, 0.4, 0.3],
	[0, 0, 1]
];

/** 확률 하나를 v 로 바꾼 표. 달라진 만큼은 ‘그대로 있을 확률’에서 덜고, 모자라면 남은 칸에서 던다.
    그대로 있을 확률을 바꿀 때는 나머지 두 칸이 지금의 비율대로 나누어 갖는다. */
export function put(P: Table, i: number, j: number, v: number): Table {
	const row = P[i].slice(), others = row.map((_, k) => k).filter((k) => k !== j);
	const rest = 1 - v;
	if (i === j) {
		const s = others.reduce((a, k) => a + P[i][k], 0);
		for (const k of others) row[k] = s > 1e-9 ? (P[i][k] / s) * rest : rest / others.length;
	} else {
		const k = others.find((q) => q !== i)!;
		row[k] = Math.min(P[i][k], rest);
		row[i] = rest - row[k];
	}
	row[j] = v;
	return P.map((r, k) => (k === i ? row : r));
}
/** 하루 뒤의 비율 */
export const tomorrow = (q: readonly number[], P: Table): number[] => P[0].map((_, j) => q.reduce((s, v, i) => s + v * P[i][j], 0));

/** 한번 들면 나오지 못하는 무리의 수. 둘 이상이면 시작에 따라 끝이 달라진다 */
export function traps(P: Table): number {
	const n = P.length, go = P.map((r, i) => r.map((v, j) => v > 1e-12 || i === j));
	for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (go[i][k] && go[k][j]) go[i][j] = true;
	const seen = new Set<string>();
	for (let i = 0; i < n; i++) {
		const out = go[i].map((v, j) => (v ? j : -1)).filter((j) => j >= 0);
		if (out.every((j) => go[j][i])) seen.add(out.join());
	}
	return seen.size;
}
/** 모이는 비율: 하루가 지나도 그대로인 비율 π = πP. 하나로 정해지지 않으면 null */
export function settle(P: Table): number[] | null {
	if (traps(P) !== 1) return null;
	const n = P.length;
	const A = Array.from({ length: n }, (_, j) => Array.from({ length: n }, (_, i) => (j === n - 1 ? 1 : P[i][j] - (i === j ? 1 : 0))));
	return solve(A, Array.from({ length: n }, (_, j) => (j === n - 1 ? 1 : 0))).map((v) => (Math.abs(v) < 1e-12 ? 0 : v));
}
/** 두 시작이 남긴 차이가 백 곳 가운데 한 곳보다 작아지는 날. 끝내 좁혀지지 않으면 null */
export function meet(P: Table, a: readonly number[], b: readonly number[], gap = 0.01, max = 400): number | null {
	let p = a.slice() as number[], q = b.slice() as number[];
	for (let d = 0; d <= max; d++) {
		if (p.every((v, i) => Math.abs(v - q[i]) < gap)) return d;
		p = tomorrow(p, P); q = tomorrow(q, P);
	}
	return null;
}
/** 마을마다 오늘 날씨만 보고 내일 날씨를 뽑는다 */
export const pass = (now: ArrayLike<number>, P: Table, r: Rng): Uint8Array => Uint8Array.from(now, (s) => r.weighted(P[s]));
export function share(now: ArrayLike<number>, n = 3): number[] {
	const c = new Array(n).fill(0);
	for (let i = 0; i < now.length; i++) c[now[i]]++;
	return c.map((v) => v / now.length);
}
