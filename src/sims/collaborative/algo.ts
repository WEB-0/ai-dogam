/* 닮은 사람을 찾아 빈칸을 채운다. 별점 한 줄은 책 차례대로 1…5 를 적은 것이고 빈칸은 0이다. */
import { average, type Row } from '../../worlds/taste/table.ts';

/** 닮은 정도: 함께 읽은 책만 놓고, 저마다의 평균을 뺀 두 줄의 코사인(피어슨 상관). −1…1 */
export function alike(a: Row, b: Row): { /** 함께 읽은 책 수 */ n: number; /** 한쪽이 똑같은 별점만 주었거나 함께 읽은 책이 두 권이 안 되면 알 수 없다 */ r: number | null } {
	let n = 0, sa = 0, sb = 0;
	for (let i = 0; i < a.length; i++) if (a[i] && b[i]) { n++; sa += a[i]; sb += b[i]; }
	if (n < 2) return { n, r: null };
	const ma = sa / n, mb = sb / n;
	let ab = 0, aa = 0, bb = 0;
	for (let i = 0; i < a.length; i++) if (a[i] && b[i]) { const x = a[i] - ma, y = b[i] - mb; ab += x * y; aa += x * x; bb += y * y; }
	return { n, r: aa < 1e-9 || bb < 1e-9 ? null : ab / Math.sqrt(aa * bb) };
}
/** 함께 읽은 책이 적을수록 덜 믿는다. 다섯 권이면 절반만 */
export const trust = (n: number): number => n / (n + 5);

export interface Near { /** 표에서 몇 번째 독자인가 */ v: number; n: number; r: number | null; /** 실제로 곱하는 무게 */ w: number }
/* 셈의 마지막 자리 오차로 차례가 바뀌지 않도록 소수 아홉째 자리까지만 견준다 */
const cut = (p: Near) => (p.r === null ? -9 : Math.round(p.w * 1e9) / 1e9);
/** 모든 독자를 닮은 차례로 늘어놓는다. 똑같이 닮았으면 번호가 앞선 사람부터, 알 수 없는 사람은 맨 뒤 */
export function rank(me: Row, table: readonly Row[], careful: boolean, skip = -1): Near[] {
	return table
		.flatMap((row, v) => { if (v === skip) return []; const { n, r } = alike(me, row); return [{ v, n, r, w: r === null ? 0 : careful ? r * trust(n) : r }]; })
		.sort((p, q) => cut(q) - cut(p) || p.v - q.v);
}
/** 이웃: 닮은 차례로 앞의 k명. 닮은 정도가 0보다 큰 사람만 */
export const nearest = (order: readonly Near[], k: number): Near[] => order.slice(0, k).filter((p) => p.w > 1e-9);

export interface Part { v: number; w: number; /** 그 사람이 이 책에 준 별점 */ gave: number; /** 그 사람의 평균보다 얼마나 높게 주었나 */ d: number }
export interface Guess { value: number; parts: Part[] }
/** 책 i 의 예상 별점 = 내 평균 + 이웃들이 저마다의 평균보다 더 준 만큼을 닮은 정도로 섞은 값. 읽은 이웃이 없으면 null */
export function guess(me: Row, table: readonly Row[], near: readonly Near[], i: number): Guess | null {
	const parts = near.flatMap((p) => (table[p.v][i] ? [{ v: p.v, w: p.w, gave: table[p.v][i], d: table[p.v][i] - average(table[p.v]) }] : []));
	const sum = parts.reduce((s, p) => s + p.w, 0);
	if (!parts.length || !sum) return null;
	return { value: average(me) + parts.reduce((s, p) => s + p.w * p.d, 0) / sum, parts };
}
