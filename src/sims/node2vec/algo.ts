/* Node2Vec. 줄을 따라 걸은 길을 문장처럼 적고, 문장에서 곁에 나온 사람을 맞히도록 사람마다 숫자 두 개를 배운다.
   걷는 규칙은 Grover & Leskovec (2016)의 2차 산책이고 p 와 q 가 모두 1이면 DeepWalk 의 산책과 같다.
   배우기는 스킵그램(34명 모두와 견주는 소프트맥스). 문장 하나를 적을 때마다, 그때까지 적은 모든 문장을 보고 한 번씩 고친다. */
import { rng } from '../../kit/rng.ts';

type Near = readonly (readonly number[])[];
type Line = readonly [a: number, b: number];

/** 한 사람에게서 출발하는 횟수, 한 문장에 적는 사람 수, 앞뒤로 몇 칸까지 ‘곁’으로 볼지 */
export const ROUNDS = 10, LENGTH = 10, WINDOW = 3;
/** 한 번에 고치는 크기, 맨 처음 숫자의 퍼진 정도 */
export const RATE = 0.03, START = 0.35;
/** 화면이 쓰는 씨앗: 산책과 처음 자리. 결과가 씨앗 100개의 평균에 가깝고(tests/node2vec.test.ts), 동아리 그림처럼 사범 편이 왼쪽에 놓이는 것으로 골랐다 */
export const SEEDS = { seed: 120, start: 720 } as const;

/** 걷는 버릇. p 가 작으면 방금 온 곳으로 잘 되돌아가고, q 가 작으면 멀리 잘 나간다 */
export interface Habit { p: number; q: number }
/** 손잡이 하나로 묶은 버릇. −2 맴돌기 … 0 고르게(DeepWalk) … 2 멀리 */
export const habit = (t: number): Habit => ({ p: 2 ** t, q: 2 ** -t });

export interface Way { to: number; /** 확률로 바꾸기 전의 세기 */ weight: number; chance: number; kind: 'first' | 'back' | 'near' | 'far' }
/** 지금 now 에 있고 바로 앞에 prev 에 있었을 때(첫 걸음이면 −1) 다음에 갈 수 있는 곳과 확률 */
export function ways(near: Near, prev: number, now: number, { p, q }: Habit): Way[] {
	const out: Way[] = near[now].map((to) => {
		const kind = prev < 0 ? 'first' : to === prev ? 'back' : near[prev].includes(to) ? 'near' : 'far';
		return { to, kind, weight: kind === 'back' ? 1 / p : kind === 'far' ? 1 / q : 1, chance: 0 };
	});
	const all = out.reduce((s, w) => s + w.weight, 0);
	for (const w of out) w.chance = w.weight / all;
	return out;
}

/* 산책 번호·걸음·갈 곳마다 정해진 난수. 버릇이나 줄을 조금 바꾸면 산책도 조금만 바뀌어 견주기 쉽다 */
function dice(seed: number, a: number, b: number, c: number) {
	let h = Math.imul(seed + 1, 0x9e3779b1) ^ Math.imul(a + 1, 0x85ebca6b) ^ Math.imul(b + 1, 0xc2b2ae35) ^ Math.imul(c + 1, 0x27d4eb2f);
	h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); h ^= h >>> 15;
	return ((h >>> 0) + 0.5) / 4294967296;
}
/** 다음 갈 곳. log(세기) + 검벨 난수가 가장 큰 곳을 고르면 꼭 그 확률대로 뽑힌다 */
export function pick(list: readonly Way[], seed: number, walk: number, hop: number): number {
	let best = -Infinity, to = -1;
	for (const w of list) {
		const s = Math.log(w.weight) - Math.log(-Math.log(dice(seed, walk, hop, w.to)));
		if (s > best) { best = s; to = w.to; }
	}
	return to;
}
/** 번호가 walk 인 산책. walk 를 사람 수로 나눈 나머지가 출발하는 사람이다. 이어진 사람이 없으면 거기서 끝난다 */
export function stroll(near: Near, walk: number, h: Habit, seed: number, length = LENGTH): number[] {
	const out = [walk % near.length];
	while (out.length < length) {
		const list = ways(near, out[out.length - 2] ?? -1, out[out.length - 1], h);
		if (!list.length) break;
		out.push(pick(list, seed, walk, out.length));
	}
	return out;
}

/** 배우는 숫자: 지도 자리 v(사람마다 둘), 곁에 나올 때 쓰는 u(둘)와 b(하나). m 과 s 는 Adam 이 기억하는 값 */
export interface Model { n: number; t: number; v: Float64Array; u: Float64Array; b: Float64Array; m: Float64Array[]; s: Float64Array[] }
export function fresh(n: number, seed: number): Model {
	const r = rng(seed), draw = (len: number, sd: number) => Float64Array.from({ length: len }, () => r.normal(0, sd));
	const v = draw(2 * n, START), u = draw(2 * n, 0.1), b = new Float64Array(n), like = () => [2 * n, 2 * n, n].map((k) => new Float64Array(k));
	return { n, t: 0, v, u, b, m: like(), s: like() };
}
/** i 의 곁에 저마다가 나올 확률(모델의 짐작) */
export function guess({ n, v, u, b }: Model, i: number): number[] {
	const z = Array.from({ length: n }, (_, j) => v[2 * i] * u[2 * j] + v[2 * i + 1] * u[2 * j + 1] + b[j]), top = Math.max(...z), e = z.map((x) => Math.exp(x - top)), all = e.reduce((s, x) => s + x, 0);
	return e.map((x) => x / all);
}
/** 틀린 정도(짝 하나의 평균 −log 확률)와 기울기. C[i·n + j] 는 i 의 곁에 j 가 나온 횟수 */
export function slope(M: Model, C: Float64Array): { loss: number; g: Float64Array[] } {
	const { n, v, u, b } = M, gv = new Float64Array(2 * n), gu = new Float64Array(2 * n), gb = new Float64Array(n), z = new Float64Array(n);
	let all = 0, loss = 0;
	for (let k = 0; k < C.length; k++) all += C[k];
	if (!all) return { loss: 0, g: [gv, gu, gb] };
	for (let i = 0; i < n; i++) {
		const x = v[2 * i], y = v[2 * i + 1];
		let row = 0, top = -Infinity, sum = 0;
		for (let j = 0; j < n; j++) row += C[i * n + j];
		if (!row) continue;
		for (let j = 0; j < n; j++) { z[j] = x * u[2 * j] + y * u[2 * j + 1] + b[j]; if (z[j] > top) top = z[j]; }
		for (let j = 0; j < n; j++) sum += z[j] = Math.exp(z[j] - top);
		for (let j = 0; j < n; j++) {
			const c = C[i * n + j], q = z[j] / sum, e = (row * q - c) / all;
			if (c) loss -= (c / all) * Math.log(q);
			gv[2 * i] += e * u[2 * j]; gv[2 * i + 1] += e * u[2 * j + 1];
			gu[2 * j] += e * x; gu[2 * j + 1] += e * y;
			gb[j] += e;
		}
	}
	return { loss, g: [gv, gu, gb] };
}
/** 숫자를 한 번 고친다 (Adam). M 을 바로 바꾸고, 고치기 전의 틀린 정도를 돌려준다 */
export function improve(M: Model, C: Float64Array): number {
	const { loss, g } = slope(M, C), c1 = 1 - 0.9 ** ++M.t, c2 = 1 - 0.999 ** M.t;
	[M.v, M.u, M.b].forEach((x, h) => {
		const d = g[h], m = M.m[h], s = M.s[h];
		for (let i = 0; i < x.length; i++) { m[i] = 0.9 * m[i] + 0.1 * d[i]; s[i] = 0.999 * s[i] + 0.001 * d[i] * d[i]; x[i] -= (RATE * (m[i] / c1)) / (Math.sqrt(s[i] / c2) + 1e-8); }
	});
	return loss;
}

/** 지금까지 적은 문장, 곁에 나온 횟수 C[i·n + j], 배운 숫자 */
export interface Book { walks: number[][]; C: Float64Array; M: Model }
export const begin = (n: number, start: number): Book => ({ walks: [], C: new Float64Array(n * n), M: fresh(n, start) });
/** 문장 하나를 적고 한 번 배운다. b 를 바로 바꾼다 */
export function write(b: Book, w: number[]): void {
	const { C, M: { n } } = b;
	b.walks.push(w);
	for (let i = 0; i < w.length; i++) for (let j = Math.max(0, i - WINDOW); j <= Math.min(w.length - 1, i + WINDOW); j++) if (i !== j) C[w[i] * n + w[j]]++;
	improve(b.M, C);
}
/** 처음부터 문장 count 개까지 */
export function learn(near: Near, h: Habit, o: { seed: number; start: number; count?: number }): Book {
	const b = begin(near.length, o.start), all = o.count ?? near.length * ROUNDS;
	for (let w = 0; w < all; w++) write(b, stroll(near, w, h, o.seed));
	return b;
}

export type Spot = readonly [number, number];
export const spots = (M: Model): Spot[] => Array.from({ length: M.n }, (_, i) => [M.v[2 * i], M.v[2 * i + 1]] as const);
const gap = (p: Spot, q: Spot) => Math.hypot(p[0] - q[0], p[1] - q[1]);
/** who 에게서 지도의 거리가 가까운 차례 */
export const closest = (at: readonly Spot[], who: number): number[] => at.map((_, j) => j).filter((j) => j !== who).sort((a, b) => gap(at[a], at[who]) - gap(at[b], at[who]));
/** 지도에서 같은 편까지의 평균 거리, 다른 편까지의 평균 거리와 그 비, 가장 가까운 사람이 같은 편인 사람 수 */
export function measure(at: readonly Spot[], side: readonly number[]) {
	let same = 0, ns = 0, other = 0, no = 0;
	at.forEach((p, i) => at.forEach((q, j) => { if (i === j) return; if (side[i] === side[j]) { same += gap(p, q); ns++; } else { other += gap(p, q); no++; } }));
	return { same: same / ns, other: other / no, ratio: other / no / (same / ns), near: at.filter((_, i) => side[closest(at, i)[0]] === side[i]).length };
}
/** 두 지도에서 가장 가까운 k 명이 겹치는 수. 사람마다 세어 평균 낸다 */
export function overlap(p: readonly Spot[], q: readonly Spot[], k = 5): number {
	return p.reduce((s, _, i) => { const a = closest(p, i).slice(0, k); return s + closest(q, i).slice(0, k).filter((j) => a.includes(j)).length; }, 0) / p.length;
}

/** 두 편 사이에 새로 이을 짝. 건너편에 친구가 없는 사람끼리 먼저, 그 가운데서는 친구가 적은 사람부터 */
export function bridge(near: Near, side: readonly number[]): Line {
	const over = near.map((v, i) => v.filter((j) => side[j] !== side[i]).length);
	let best: Line = [0, 0], low = Infinity;
	near.forEach((v, a) => near.forEach((w, b) => {
		const k = (over[a] + over[b]) * 1e4 + Math.max(v.length, w.length) * 100 + v.length + w.length;
		if (side[a] < side[b] && !v.includes(b) && k < low) { low = k; best = [a, b]; }
	}));
	return best;
}
/** 두 편을 잇는 줄이 k 개가 되도록 아무 줄이나 더 긋거나 끊은 연결망 */
export function crossing(lines: readonly Line[], side: readonly number[], k: number, seed: number): Line[] {
	const r = rng(seed), over = lines.filter(([a, b]) => side[a] !== side[b]), rest = lines.filter(([a, b]) => side[a] === side[b]), free: Line[] = [];
	side.forEach((s, a) => side.forEach((t, b) => { if (a < b && s !== t && !over.some(([p, q]) => p === a && q === b)) free.push([a, b]); }));
	return [...rest, ...(k <= over.length ? r.shuffle(over).slice(0, k) : [...over, ...r.shuffle(free).slice(0, k - over.length)])];
}
/** 두 편을 잇는 줄이 k 개인 연결망을 줄 수마다 runs 개씩 만들어 끝까지 배운 결과: [k, 다른 편까지의 거리 ÷ 같은 편까지의 거리의 평균, 아래 10%, 위 10%].
    crossing(…, s) 와 learn(…, { seed: s, start: s }) 를 s = 1 … runs 로 돌렸다 */
export const CURVE = { runs: 100, rows: [[0, 3.481, 3.278, 3.671], [3, 2.482, 2.337, 2.646], [6, 2.231, 2.103, 2.401], [8, 2.123, 2.008, 2.245], [11, 1.992, 1.888, 2.098], [14, 1.822, 1.726, 1.942], [17, 1.69, 1.595, 1.79], [20, 1.593, 1.501, 1.693], [23, 1.504, 1.397, 1.602], [26, 1.422, 1.324, 1.551], [30, 1.313, 1.14, 1.456], [35, 1.221, 1.063, 1.368]] } as const;
/** 씨앗 100개에서, 가장 가까운 다섯 명 가운데 그대로인 사람 수의 평균. again 은 같은 버릇으로 다시 걸었을 때, 나머지는 버릇을 −2, 2 로 바꿨을 때 */
export const KEPT = { again: 3.96, stay: 3.71, roam: 3.84 } as const;
