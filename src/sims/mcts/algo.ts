/*
  몬테카를로 트리 탐색 자체는 src/worlds/boardgame/uct.ts 에 있다.
  여기에는 이 쪽에서만 쓰는 것: 시작 국면, 슬라이더가 멈추는 횟수, 그리고
  같은 국면에서 운만 바꿔 되풀이하며 정답을 고르는 비율을 재는 일.
*/
import { after, ended, moves, play, type Pos } from '../../worlds/boardgame/four.ts';
import { rightMoves } from '../../worlds/boardgame/solve.ts';
import { Uct } from '../../worlds/boardgame/uct.ts';

/** 다섯 열의 결과가 짐·비김·이김·비김·짐으로 갈리는 판 */
export const START = after('142440');
/** 승률이 가장 높은 열이 실제로는 지는 판. 상대가 이기는 대답은 하나뿐이다 */
export const TRAP = after('323340');

export const MAX = 3000;
/** 슬라이더가 멈추는 횟수 */
export const STOPS = [0, 1, 2, 3, 4, 5, 6, 8, 10, 15, 20, 30, 40, 50, 70, 100, 150, 200, 300, 400, 500, 700, 1000, 1500, 2000, MAX];
/** 횟수 n 이 슬라이더의 어디인가. 사이의 횟수는 비례로 나눈 자리 */
export function stopOf(n: number): number {
	let i = 0; while (i < STOPS.length - 1 && STOPS[i + 1] <= n) i++;
	return i === STOPS.length - 1 ? i : i + (n - STOPS[i]) / (STOPS[i + 1] - STOPS[i]);
}

/** 기계의 한 수. 모의 대국을 n번 두고 고른다. 적어도 한 번은 둔다 */
export function answer(p: Pos, n: number, seed: number, c: number): number {
	const m = Math.max(1, n);
	return new Uct(p, seed, m, c).run(m).pick();
}

/** 정답을 고른 비율을 재는 자리 */
export const CHECKS = [10, 20, 50, 100, 200, 500, 1000];
/** 같은 판에서 운만 바꿔 가며 되풀이한다. step 한 번에 모의 대국 slice 번쯤만 두어 화면이 멎지 않게 한다 */
export class Trial {
	readonly right: number[];
	/** 횟수마다 정답을 고른 번수 */
	ok = CHECKS.map(() => 0);
	/** 끝낸 되풀이의 수 */
	done = 0;
	readonly p: Pos; readonly reps: number; readonly c: number;
	#u: Uct | null = null; #at = 0; #now = CHECKS.map(() => 0);
	constructor(p: Pos, reps: number, c: number) { this.p = p; this.reps = reps; this.c = c; this.right = rightMoves(p); }
	get over() { return this.done >= this.reps || ended(this.p) !== null; }
	step(slice = 400): boolean {
		for (let left = slice; left > 0 && !this.over;) {
			const u = (this.#u ??= new Uct(this.p, 1000 + this.done, CHECKS[CHECKS.length - 1], this.c));
			const goal = CHECKS[this.#at], to = Math.min(goal, u.games + left);
			left -= to - u.games; u.run(to);
			if (to < goal) continue;
			this.#now[this.#at] = this.right.includes(u.pick()) ? 1 : 0;
			if (++this.#at === CHECKS.length) { this.ok = this.ok.map((v, i) => v + this.#now[i]); this.done++; this.#u = null; this.#at = 0; }
		}
		return !this.over;
	}
	rates(): [number, number][] { return this.done ? CHECKS.map((n, i) => [Math.log10(n), this.ok[i] / this.done]) : []; }
}
/** 아무 열이나 찍을 때 정답일 비율 */
export const chance = (p: Pos) => { const m = moves(p).length; return m ? rightMoves(p).length / m : 1; };
/** 독자가 c 열에 두고 기계가 응수한 뒤의 판. 돌의 주인을 잃지 않게 누구 차례인지 함께 돌려준다 */
export function turn(p: Pos, c: number, n: number, seed: number, bonus: number): { p: Pos; mine: boolean; reply: number } {
	const a = play(p, c);
	if (ended(a) !== null) return { p: a, mine: false, reply: -1 };
	const r = answer(a, n, seed, bonus);
	return { p: play(a, r), mine: true, reply: r };
}
