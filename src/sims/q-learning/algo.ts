/* 절벽 옆길을 부딪혀 보며 익히는 두 방법. 다음 칸의 점수로 무엇을 옮겨 적느냐만 다르다. */
import { rng, type Rng } from '../../kit/rng.ts';
import { follow, GOAL, open, parse, PIT, walk, type Room } from '../../worlds/room/room.ts';

/** 한 걸음마다 1점을 잃고, 절벽에 떨어지면 모두 100점을 잃는다. 목표나 절벽에 들어가면 그 판이 끝난다 */
export const CLIFF: Room = parse([
	'..........',
	'..........',
	'..........',
	'SxxxxxxxxG'
], { goal: 0, pit: -99, step: -1 });
export const ALPHA = 0.1;
/** 배우는 판 수 */
export const LAST = 800;
/** 끝없이 헤매는 판이 없도록 둔 한도 */
const LONG = 2000;

export type Kind = 'q' | 'sarsa';
/** 한 걸음: 칸 s 에서 a 쪽으로 가서 t 에 섰다. 적힌 점수를 from 에서 to 로 고쳤다. b 는 이어서 고른 방향(판이 끝나면 −1), seen 은 다음 칸에서 옮겨 적은 점수, top 은 다음 칸에서 가장 큰 점수 */
export interface Step { s: number; a: number; t: number; b: number; pay: number; end: boolean; from: number; to: number; seen: number; top: number }
export interface Learner {
	kind: Kind; eps: number; r: Rng;
	/** 칸 × 4 방향의 점수. 처음에는 모두 0 */
	Q: Float64Array;
	/** 판마다 받은 점수 */
	score: number[];
	falls: number;
}
export const create = (kind: Kind, eps: number, seed: number): Learner => ({ kind, eps, r: rng(seed), Q: new Float64Array(CLIFF.cell.length * 4), score: [], falls: 0 });

/** 점수가 가장 큰 방향. 같으면 뽑아 둔 수로 고른다 */
function top(Q: Float64Array, s: number, u: number): number {
	const i = s * 4, m = Math.max(Q[i], Q[i + 1], Q[i + 2], Q[i + 3]);
	let n = 0;
	for (let a = 0; a < 4; a++) if (Q[i + a] === m) n++;
	let k = Math.floor(u * n);
	for (let a = 0; a < 4; a++) if (Q[i + a] === m && k-- === 0) return a;
	return 0;
}
/** 대개 점수가 가장 큰 쪽으로, eps 의 비율로는 아무 쪽으로나 */
function choose(L: Learner, s: number): number {
	const x = L.r.next(), u = L.r.next();
	return x < L.eps ? Math.floor(u * 4) : top(L.Q, s, u);
}
/** 한 판을 걸으며 배운다. 걸은 차례를 돌려준다 */
export function episode(L: Learner, room = CLIFF): Step[] {
	const { Q } = L, out: Step[] = [];
	let s = room.start, a = choose(L, s), sum = 0;
	for (let n = 0; n < LONG; n++) {
		const o = walk(room, s, a), t = o.to, i = s * 4 + a, from = Q[i];
		let b = -1, seen = 0, most = 0;
		if (!o.end) {
			/* 두 방법이 갈리는 곳. SARSA 는 실제로 고른 다음 걸음의 점수를, Q-러닝은 다음 칸에서 가장 큰 점수를 본다 */
			most = Math.max(Q[t * 4], Q[t * 4 + 1], Q[t * 4 + 2], Q[t * 4 + 3]);
			if (L.kind === 'sarsa') { b = choose(L, t); seen = Q[t * 4 + b]; }
			else seen = most;
		}
		Q[i] = from + ALPHA * (o.pay + seen - from);
		if (L.kind === 'q' && !o.end) b = choose(L, t);
		out.push({ s, a, t, b, pay: o.pay, end: o.end, from, to: Q[i], seen, top: most });
		sum += o.pay;
		if (o.end) { if (room.cell[t] === PIT) L.falls++; break; }
		s = t; a = b;
	}
	L.score.push(sum);
	return out;
}

/** 칸마다 점수가 가장 큰 방향. 가장 큰 점수가 둘 이상이면 아직 정하지 못한 것으로 보아 −1 */
export const arrows = (Q: ArrayLike<number>, room = CLIFF) => room.cell.map((_, s) => {
	if (!open(room, s)) return -1;
	const q = [0, 1, 2, 3].map((a) => Q[s * 4 + a]), top = Math.max(...q), a = q.indexOf(top);
	return q.lastIndexOf(top) === a ? a : -1;
});
/** 배운 대로만 걸을 때의 길. 목표에 닿지 못하면 done 이 거짓 */
export function route(Q: ArrayLike<number>, room = CLIFF): { path: number[]; done: boolean } {
	const w = follow(room, arrows(Q, room), room.start);
	return { path: w.path, done: w.done && room.cell[w.path[w.path.length - 1]] === GOAL };
}
/** 길이 절벽에서 몇 칸 떨어져 지나는가. 0 은 바로 붙은 길, 목표에 닿지 못하면 −1 */
export function gapOf(Q: ArrayLike<number>, room = CLIFF): number {
	const w = route(Q, room);
	if (!w.done) return -1;
	const c = room.cols, mid = w.path.filter((i) => { const x = i % c; return x > 0 && x < c - 1; });
	return Math.min(...mid.map((i) => room.rows - 2 - Math.floor(i / c)));
}

/** 다 배운 뒤 탐험만 끄고 더 걷는 판 수 */
export const QUIET = 200, ALL = LAST + QUIET;
/** 그래프에서 한 점으로 묶는 판 수 */
export const BIN = 50;
/** 한 걸음 중간이 아니라 그 판이 끝난 모습 */
export const END = 9999;
const mean = (a: readonly number[], from: number, to: number) => { let t = 0; for (let i = from; i < to; i++) t += a[i]; return t / (to - from); };

export interface View {
	Q: Float64Array;
	/** 이 판에서 지금까지 걸은 칸, 이 판의 걸음 수, 이 판이 끝났는지 */
	trail: number[]; long: number; done: boolean;
	/** 가장 최근 걸음, 그리고 다음 칸의 점수를 옮겨 적은 가장 최근 걸음 */
	last?: Step; copied?: Step;
	arrows: number[]; path: number[]; found: boolean;
	/** 길이 절벽에서 떨어진 칸 수. 길이 없으면 −1 */
	gap: number;
	falls: number;
	/** 배우는 동안의 마지막 100판 평균, 탐험을 끈 뒤의 평균. 아직 없으면 null */
	during: number | null; after: number | null;
	bins: [number, number][];
}
/** 씨앗과 비율이 정해지면 배우는 과정도 하나로 정해진다. n 번째 판의 k 걸음째 모습을 물으면 이어서 계산하고, 되돌아가야 하면 처음부터 다시 한다 */
export class Tape {
	#L: Learner; #before: Float64Array; #steps: Step[] = [];
	readonly kind: Kind; readonly eps: number; readonly seed: number;
	constructor(kind: Kind, eps: number, seed: number) { this.kind = kind; this.eps = eps; this.seed = seed; this.#L = create(kind, eps, seed); this.#before = this.#L.Q.slice(); }
	#to(n: number) {
		if (n < this.#L.score.length) { this.#L = create(this.kind, this.eps, this.seed); this.#before = this.#L.Q.slice(); this.#steps = []; }
		while (this.#L.score.length < n) { this.#before.set(this.#L.Q); if (this.#L.score.length === LAST) this.#L.eps = 0; this.#steps = episode(this.#L); }
	}
	/** n 번째 판이 몇 걸음인가 */
	long(n: number) { this.#to(n); return this.#steps.length; }
	at(n: number, k: number): View {
		this.#to(n);
		const L = this.#L, steps = this.#steps.slice(0, k), done = steps.length === this.#steps.length, last = steps[steps.length - 1];
		const Q = this.#before.slice();
		for (const o of steps) Q[o.s * 4 + o.a] = o.to;
		const w = route(Q), full = done ? n : n - 1, m = Math.min(full, LAST), bins: [number, number][] = [];
		for (let i = BIN; i <= full; i += BIN) bins.push([i, mean(L.score, i - BIN, i)]);
		return {
			Q, trail: [CLIFF.start, ...steps.map((o) => o.t)], long: this.#steps.length, done, last, copied: steps.findLast((o) => !o.end), arrows: arrows(Q), path: w.done ? w.path : [], found: w.done, gap: gapOf(Q),
			falls: L.falls - (!done && CLIFF.cell[this.#steps[this.#steps.length - 1].t] === PIT ? 1 : 0),
			during: m > 0 ? mean(L.score, Math.max(0, m - 100), m) : null, after: full > LAST ? mean(L.score, LAST, full) : null, bins
		};
	}
}

/** SARSA 로봇이 다음 걸음으로 절벽 쪽을 고르는 바람에 떠난 칸의 점수가 가장 많이 깎인 걸음. 몇 번째 판의 몇 걸음째인지 돌려준다 */
export function turn(eps: number, seed: number, from = 100): { n: number; k: number } {
	const L = create('sarsa', eps, seed);
	let at = { n: from, k: 1 }, most = 0;
	for (let n = 1; n <= LAST; n++) episode(L).forEach((o, i) => { if (n >= from && o.b === 2 && CLIFF.cell[o.t + CLIFF.cols] === PIT && o.from - o.to > most) { most = o.from - o.to; at = { n, k: i + 1 }; } });
	return at;
}

/** 로봇 여러 대를 같은 조건으로 가르쳐 배운 길을 센 것. 차례대로 절벽에 붙은 길, 한 칸, 두 칸 떨어진 길, 길을 못 찾음 */
export interface Survey { eps: number; robots: number; q: number[]; sarsa: number[] }
export const survey = (eps: number): Survey => ({ eps, robots: 0, q: [0, 0, 0, 0], sarsa: [0, 0, 0, 0] });
export function one(s: Survey): void {
	s.robots++;
	for (const kind of ['q', 'sarsa'] as const) {
		const L = create(kind, s.eps, s.robots);
		for (let n = 0; n < LAST; n++) episode(L);
		const g = gapOf(L.Q);
		s[kind][g < 0 ? 3 : g]++;
	}
}
