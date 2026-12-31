/* 표로 된 Dyna-Q. 실제로 한 걸음 걷고, 겪은 일을 적어 두고, 적어 둔 일을 머릿속에서 n번 되풀이한다.
   실제 걸음과 머릿속 연습은 서로 다른 난수를 쓴다. 그래서 목표를 처음 찾을 때까지는 n이 달라도 똑같이 걷는다. */
import { rng, type Rng } from '../../kit/rng.ts';
import { ends, next, parse, pay, type Kind, type Room } from '../../worlds/room/room.ts';

/** 서튼과 바토의 책에 나오는 Dyna 미로. 가장 짧은 길은 14걸음이다 */
export const HOME = parse(['.......#G', '..#....#.', 'S.#....#.', '..#......', '.....#...', '.........']);
/** 위쪽 벽 한 칸을 허문 방. 10걸음짜리 지름길이 생긴다 */
export const SHORT = parse(['........G', '..#....#.', 'S.#....#.', '..#......', '.....#...', '.........']);
/** 늘 다니던 아래쪽을 막고 위쪽을 연 방 */
export const MOVED = parse(['........G', '..#....#.', 'S.#....#.', '..#....#.', '.....#.#.', '.......#.']);

export interface Rate { /** 한 번에 고치는 비율 */ alpha: number; /** 할인율 */ gamma: number; /** 아무 데나 가 보는 비율 */ eps: number; /** 이보다 적게 다르면 같은 값으로 본다 */ same: number }
export const RATE: Rate = { alpha: 0.5, gamma: 0.95, eps: 0.1, same: 0.05 };

/** 값을 고친 기록 하나 */
export interface Fix { i: number; a: number; to: number; pay: number; end: boolean; old: number; best: number; now: number }

export class Dyna {
	room: Room;
	readonly n: number;
	readonly o: Rate;
	/** 점수표: 칸마다 네 방향의 값 */
	readonly q: Float64Array;
	/** 머릿속 지도: 칸 i 에서 a 쪽으로 갔더니 닿은 칸. 아직 해 보지 않았으면 −1 */
	readonly to: Int16Array;
	readonly got: Float64Array;
	readonly over: Uint8Array;
	/** 겪어 본 칸, 그리고 칸마다 해 본 방향 */
	readonly been: number[] = [];
	readonly tried: number[][];
	i: number;
	/** 이번 판에 지나온 칸 */
	trail: number[];
	/** 끝난 판마다 걸린 걸음 수 */
	readonly steps: number[] = [];
	/** 그 판까지 벽에 부딪친 횟수를 모두 더한 것 */
	readonly bumps: number[] = [];
	walked = 0; bumped = 0; dreamt = 0;
	/** 방금 실제로 걸은 걸음과 방금 머릿속에서 되풀이한 걸음들(칸·4 + 방향) */
	real: Fix | null = null;
	dream: Int32Array;
	last: Fix | null = null;
	#act: Rng; #mind: Rng;

	constructor(room: Room, n: number, seed: number, o: Rate = RATE) {
		const N = room.cell.length;
		this.room = room; this.n = n; this.o = o; this.i = room.start; this.trail = [room.start];
		this.q = new Float64Array(4 * N); this.to = new Int16Array(4 * N).fill(-1); this.got = new Float64Array(4 * N); this.over = new Uint8Array(4 * N);
		this.tried = room.cell.map(() => []); this.dream = new Int32Array(0);
		this.#act = rng(seed); this.#mind = rng(seed + 50000);
	}
	/** 칸의 값: 네 방향 가운데 가장 큰 값 */
	top(i: number) { const q = this.q, k = 4 * i; return Math.max(q[k], q[k + 1], q[k + 2], q[k + 3]); }
	/** 칸에서 가장 좋다고 여기는 방향. 값이 모두 같으면 −1 */
	best(i: number) {
		const m = this.top(i); let b = -1, low = Infinity;
		for (let a = 0; a < 4; a++) { const v = this.q[4 * i + a]; if (v < low) low = v; if (b < 0 && v === m) b = a; }
		return m - low > this.o.same ? b : -1;
	}
	#choose(i: number) {
		const u = this.#act.next(), v = this.#act.next();
		if (u < this.o.eps) return Math.floor(v * 4);
		const m = this.top(i) - this.o.same, good = [0, 1, 2, 3].filter((a) => this.q[4 * i + a] >= m);
		return good[Math.floor(v * good.length)];
	}
	/** Q-러닝의 고치기. 실제 걸음에도, 머릿속 걸음에도 똑같이 쓴다 */
	#fix(i: number, a: number, to: number, got: number, end: boolean): Fix {
		const k = 4 * i + a, old = this.q[k], best = end ? 0 : this.top(to), now = old + this.o.alpha * (got + this.o.gamma * best - old);
		this.q[k] = now;
		return { i, a, to, pay: got, end, old, best, now };
	}
	/** 실제로 한 걸음, 이어서 머릿속에서 n걸음. 판이 끝났으면 true */
	step(): boolean {
		const i = this.i, a = this.#choose(i), j = next(this.room, i, a), end = ends(this.room, j), got = pay(this.room, j), k = 4 * i + a;
		this.real = this.#fix(i, a, j, got, end);
		if (this.to[k] < 0) { if (!this.tried[i].length) this.been.push(i); this.tried[i].push(a); }
		this.to[k] = j; this.got[k] = got; this.over[k] = end ? 1 : 0;
		const dream = new Int32Array(this.n);
		for (let t = 0; t < this.n; t++) {
			const c = this.been[this.#mind.int(this.been.length)], b = this.tried[c][this.#mind.int(this.tried[c].length)], m = 4 * c + b;
			this.last = this.#fix(c, b, this.to[m], this.got[m], this.over[m] === 1);
			dream[t] = m;
		}
		this.dream = dream; this.dreamt += this.n; this.walked++; if (j === i) this.bumped++;
		this.trail.push(j);
		if (end) { this.steps.push(this.trail.length - 1); this.bumps.push(this.bumped); this.i = this.room.start; this.trail = [this.i]; return true; }
		this.i = j;
		return false;
	}
	/** 이번 판을 끝까지. most 걸음 안에 끝나지 않으면 false */
	finish(most = 200000): boolean { for (let k = 0; k < most; k++) if (this.step()) return true; return false; }
}

/** 방을 고친 일: at 판을 마친 뒤에 방이 이렇게 바뀌었다 */
export interface Edit { at: number; cell: readonly Kind[] }
/** 같은 운으로 처음부터 다시 걸어 판 수가 같아질 때까지 간 모습 */
export function replay(n: number, seed: number, rounds: number, edits: readonly Edit[], o: Rate = RATE): Dyna {
	const d = new Dyna(HOME, n, seed, o);
	for (let e = 0; e <= rounds; e++) {
		for (const x of edits) if (x.at === e) d.room = { ...d.room, cell: x.cell };
		if (e < rounds && !d.finish()) break;
	}
	return d;
}
/** 머릿속 지도에 적힌 것과 지금 방이 다른 곳 (칸·4 + 방향) */
export function stale(d: Dyna): number[] {
	const out: number[] = [];
	for (let k = 0; k < d.to.length; k++) if (d.to[k] >= 0 && d.room.cell[k >> 2] !== 1 && d.to[k] !== next(d.room, k >> 2, k & 3)) out.push(k);
	return out;
}
