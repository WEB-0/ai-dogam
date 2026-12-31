/* 까닭에서 결과로 화살표를 그은 그물에서, 아는 사실에 맞는 경우만 남겨 나머지의 확률을 구한다.
   모든 경우를 하나씩 세므로 답이 정확하다. 마디가 n개면 경우는 2의 n제곱 가지다. */
export interface Rule { /** 화살표를 보내는 마디 번호 */ from: readonly number[]; /** 까닭의 조합마다 ‘그렇다’일 확률. 조합의 번호는 앞의 까닭을 윗자리로 하는 이진수 */ yes: readonly number[] }
export type Net = readonly Rule[];
/** 마디마다 아는 것: 1 그렇다, 0 아니다, null 모른다 */
export type Facts = readonly (0 | 1 | null)[];
export interface Case { /** 마디마다 그렇다(1) 아니다(0) */ v: readonly (0 | 1)[]; /** 이 경우가 일어날 확률 */ p: number }

/** 까닭들의 조합이 규칙표의 몇 번째 칸인지 */
export const cell = (from: readonly number[], v: readonly number[]): number => from.reduce((s, i) => s * 2 + v[i], 0);
/** 한 경우의 확률을 이루는 수들. 마디마다 자기 까닭만 보고 정한 확률이다 */
export const parts = (net: Net, v: readonly (0 | 1)[]): number[] => net.map((r, i) => { const y = r.yes[cell(r.from, v)]; return v[i] ? y : 1 - y; });

/** 모든 경우. order 에 적은 마디부터 ‘그렇다’가 위로 오게 늘어놓는다 */
export function cases(net: Net, order: readonly number[] = net.map((_, i) => i)): Case[] {
	const n = net.length;
	return Array.from({ length: 2 ** n }, (_, k) => {
		const v = new Array<0 | 1>(n).fill(0);
		order.forEach((i, at) => (v[i] = (k >> (n - 1 - at)) & 1 ? 0 : 1));
		return { v, p: parts(net, v).reduce((a, b) => a * b, 1) };
	});
}
export const fits = (v: readonly (0 | 1)[], facts: Facts): boolean => facts.every((f, i) => f === null || f === v[i]);

export interface Answer { /** 아는 사실에 맞는 경우를 모두 더한 확률 */ left: number; /** 마디마다 ‘그렇다’일 확률. 맞는 경우가 하나도 없으면 null */ p: readonly number[] | null }
export function ask(all: readonly Case[], facts: Facts): Answer {
	const yes = new Array<number>(facts.length).fill(0);
	let left = 0;
	for (const c of all) { if (!fits(c.v, facts)) continue; left += c.p; c.v.forEach((x, i) => { if (x) yes[i] += c.p; }); }
	return { left, p: left > 0 ? yes.map((y, i) => facts[i] ?? y / left) : null };
}
