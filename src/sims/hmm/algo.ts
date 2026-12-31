/* 숨은 마르코프 모형과 비터비 셈법. 숨은 날씨는 맑음 0, 비 1. 보이는 것은 우산을 들었는지(1) 안 들었는지(0)뿐이다. */
import type { Rng } from '../../kit/rng.ts';

export const DAYS = 10;
export interface Model { /** 오늘과 내일 날씨가 같을 확률 */ stay: number; /** 비 온 날 우산을 들 확률 */ wet: number; /** 맑은 날 우산을 들 확률 */ dry: number }
export const HOME: Model = { stay: 0.8, wet: 0.9, dry: 0.2 };
/** 처음 화면: 3일째에 우산 하나, 8일째에 우산 없는 하루 */
export const START = [0, 0, 1, 0, 0, 1, 1, 0, 1, 1];
export const TRUE = [0, 0, 0, 0, 0, 1, 1, 1, 1, 1];

/** 날씨가 x 인 날 우산이 u 로 보일 확률 */
export const sees = (m: Model, x: number, u: number) => { const p = x ? m.wet : m.dry; return u ? p : 1 - p; };
export const turns = (m: Model, a: number, b: number) => (a === b ? m.stay : 1 - m.stay);

export interface Table { /** v[t][x]: t일째가 x 로 끝나는 길 가운데 가장 그럴듯한 길의 확률 */ v: number[][]; /** 그 길이 전날 어느 칸에서 왔는가 */ from: number[][] }
/** 비터비 셈법. 하루에 칸 두 개, 칸마다 두 갈래만 견준다 */
export function viterbi(m: Model, obs: readonly number[]): Table {
	const v: number[][] = [], from: number[][] = [];
	obs.forEach((u, t) => {
		if (!t) { v.push([0, 1].map((x) => 0.5 * sees(m, x, u))); from.push([-1, -1]); return; }
		const back = [0, 1].map((x) => (v[t - 1][0] * turns(m, 0, x) >= v[t - 1][1] * turns(m, 1, x) ? 0 : 1));
		from.push(back);
		v.push(back.map((b, x) => v[t - 1][b] * turns(m, b, x) * sees(m, x, u)));
	});
	return { v, from };
}
/** t일째까지 가장 그럴듯한 길을 끝에서부터 거꾸로 따라간다 */
export function trace(q: Table, t = q.v.length - 1): number[] {
	const path = new Array<number>(t + 1); path[t] = q.v[t][0] >= q.v[t][1] ? 0 : 1;
	for (let i = t; i > 0; i--) path[i - 1] = q.from[i][path[i]];
	return path;
}
/** 하루만 보고 고른 답. 그 우산이 더 나올 법한 날씨 */
export const alone = (m: Model, obs: readonly number[]) => obs.map((u) => (sees(m, 0, u) >= sees(m, 1, u) ? 0 : 1));

/** 날씨가 path 이면서 우산이 obs 로 보일 확률 */
export function joint(m: Model, path: readonly number[], obs: readonly number[]): number {
	let p = 0.5;
	for (let t = 0; t < obs.length; t++) p *= (t ? turns(m, path[t - 1], path[t]) : 1) * sees(m, path[t], obs[t]);
	return p;
}
export const pathOf = (code: number, n = DAYS) => Array.from({ length: n }, (_, t) => (code >> (n - 1 - t)) & 1);
/** 가능한 날씨 2ⁿ가지를 모두 셈한다. list 는 그럴듯한 차례이고 p 는 다 더해 1 */
export function every(m: Model, obs: readonly number[]): { path: number[]; p: number }[] {
	const n = obs.length, all = Array.from({ length: 1 << n }, (_, c) => { const path = pathOf(c, n); return { path, p: joint(m, path, obs) }; });
	const sum = all.reduce((s, a) => s + a.p, 0);
	for (const a of all) a.p /= sum;
	return all.sort((a, b) => b.p - a.p);
}
/** t일째가 비였을 확률. 앞뒤 우산을 모두 보고 셈한다 */
export function rainy(m: Model, obs: readonly number[]): number[] {
	const n = obs.length, f: number[][] = [], b: number[][] = new Array(n);
	for (let t = 0; t < n; t++) {
		const a = [0, 1].map((x) => (t ? f[t - 1][0] * turns(m, 0, x) + f[t - 1][1] * turns(m, 1, x) : 0.5) * sees(m, x, obs[t])), s = a[0] + a[1];
		f.push(a.map((v) => v / s));
	}
	b[n - 1] = [1, 1];
	for (let t = n - 2; t >= 0; t--) { const a = [0, 1].map((x) => turns(m, x, 0) * sees(m, 0, obs[t + 1]) * b[t + 1][0] + turns(m, x, 1) * sees(m, 1, obs[t + 1]) * b[t + 1][1]), s = a[0] + a[1]; b[t] = a.map((v) => v / s); }
	return f.map((a, t) => { const x = a[0] * b[t][0], y = a[1] * b[t][1]; return y / (x + y); });
}
/** d일째만은 답과 다르다고 했을 때 가장 그럴듯한 길보다, 고른 길이 몇 배 그럴듯한가 */
export function lead(m: Model, obs: readonly number[], d: number): number {
	const q = viterbi(m, obs), path = trace(q), best = Math.max(...q.v[obs.length - 1]);
	let w: number[] = [];
	obs.forEach((u, t) => { w = [0, 1].map((x) => (t === d && x === path[d] ? 0 : (t ? Math.max(w[0] * turns(m, 0, x), w[1] * turns(m, 1, x)) : 0.5) * sees(m, x, u))); });
	return best / Math.max(...w);
}
/** 날씨 열흘과 우산 열흘을 새로 뽑는다 */
export function draw(m: Model, r: Rng, n = DAYS): { sky: number[]; obs: number[] } {
	const sky: number[] = [];
	for (let t = 0; t < n; t++) sky.push(t ? (r.next() < m.stay ? sky[t - 1] : 1 - sky[t - 1]) : r.next() < 0.5 ? 0 : 1);
	return { sky, obs: sky.map((x) => (r.next() < sees(m, x, 1) ? 1 : 0)) };
}
/** 우산 1,024가지를 모두 따져 구한, 하루를 맞힐 확률. 뽑기 없이 정확하다 */
export function skill(m: Model, n = DAYS): { alone: number; joined: number } {
	let a = 0, j = 0;
	for (let c = 0; c < 1 << n; c++) {
		const obs = pathOf(c, n), r = rainy(m, obs), one = alone(m, obs), all = trace(viterbi(m, obs));
		/* 이 우산이 나올 확률 */
		let f = [0.5, 0.5], p = 1;
		obs.forEach((u, t) => { if (t) f = [f[0] * turns(m, 0, 0) + f[1] * turns(m, 1, 0), f[0] * turns(m, 0, 1) + f[1] * turns(m, 1, 1)]; f = f.map((v, x) => v * sees(m, x, u)); const s = f[0] + f[1]; p *= s; f = f.map((v) => v / s); });
		for (let t = 0; t < n; t++) { a += (p * (one[t] ? r[t] : 1 - r[t])) / n; j += (p * (all[t] ? r[t] : 1 - r[t])) / n; }
	}
	return { alone: a, joined: j };
}
/** 열흘을 하나도 안 틀리고 맞힐 확률. 우산 1,024가지를 모두 더한다 */
export function allRight(m: Model, n = DAYS): { alone: number; joined: number } {
	let a = 0, j = 0;
	const go = (t: number, v0: number, v1: number, p: number, last: number) => {
		if (t === n) { j += Math.max(v0, v1); a += p; return; }
		for (const u of [0, 1]) {
			const s0 = sees(m, 0, u), s1 = sees(m, 1, u), x = s0 >= s1 ? 0 : 1;
			go(t + 1, (t ? Math.max(v0 * m.stay, v1 * (1 - m.stay)) : 0.5) * s0, (t ? Math.max(v0 * (1 - m.stay), v1 * m.stay) : 0.5) * s1, p * (t ? turns(m, last, x) : 0.5) * (x ? s1 : s0), x);
		}
	};
	go(0, 0, 0, 1, 0);
	return { alone: a, joined: j };
}
