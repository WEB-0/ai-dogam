/* 숫자 하나를 보고 어느 쪽으로 밀지 확률로 정하는 방침(정책)과, 그 방침으로 달린 한 판의 기록. REINFORCE, A2C, PPO 가 함께 쓴다.

   그 숫자는 ‘0.1초 뒤의 기울기’(도)다. 지금 기울기에 0.1초 동안 더 기울 만큼을 더한 값이고, 이 문제에서는 이것 하나로 막대를 세울 수 있다(trial.ts 머리말).
   오른쪽으로 밀 확률은 p = 1 / (1 + e^−θ). θ 는 −12, −8, … 12도에 놓은 매듭 일곱 개에 적고 그 사이는 곧은 선으로 잇는다. 매듭 밖은 끝 매듭의 값이다. θ 가 모두 0이면 어디서나 반반이다.

   const c = new Curve();                    θ 는 c.h, 모아 둔 기울기는 c.g
   const p = c.at(lean(s));                  그 자리의 확률
   c.pull(a - p);                            방금 at 한 자리에서 a(오른쪽 1, 왼쪽 0)를 고른 걸음의 ∇log π 를 g 에 더한다. pull((a - p) * 무게) 로 걸음마다 다르게 곱해도 된다
   c.move(alpha * 점수);                     θ 에 그만큼 곱한 g 를 더하고 g 를 비운다
   chance(θ들, 도), theta(θ들, 도)           베껴 둔 매듭들로 그 자리의 확률과 θ 를 셈할 때(그림, 글)

   const log = new Log();  log.begin(trial.s) → log.add(a, trial.push(a).dw) … → log.end()   한 판을 적는다(한 판에 0.5 KB)
   walk(round)                               적어 둔 판을 끝자리까지 똑같이 되살린 걸음마다의 ‘0.1초 뒤 기울기’와 모습
   ride.replay(round)                        수레 그림이 그 판을 다시 달린다 (ride.svelte.ts)
   <Chance …> <Carts …>                      곡선 그림, 수레 여러 대의 곡선을 작게 늘어놓은 그림 (Chance.svelte, Carts.svelte) */
import { exp, log } from './exact.ts';
import { DEG, FORCE, poke, step, type State } from './physics.ts';
import { STEPS } from './trial.ts';

/** 몇 초 뒤의 기울기를 볼까 */
export const SOON = 0.1;
/** 매듭 사이(도)와 매듭들의 자리(도) */
export const GAP = 4, KNOTS = [-12, -8, -4, 0, 4, 8, 12] as const;
const N = KNOTS.length, END = KNOTS[N - 1];

/** 0.1초 뒤의 기울기(도). 오른쪽이 + */
export const lean = (s: State) => (s[2] + SOON * s[3]) * DEG;
export const sigmoid = (t: number) => 1 / (1 + exp(-t));
/** 확률 p 가 되는 θ */
export const logit = (p: number) => log(p / (1 - p));

export class Curve {
	readonly h: Float64Array; readonly g = new Float64Array(N);
	private i = 0; private f = 0;
	constructor(h?: ArrayLike<number>) { this.h = Float64Array.from(h ?? { length: N }, (v) => v ?? 0); }
	at(u: number): number {
		const z = ((u > END ? END : u < -END ? -END : u) + END) / GAP, i = (this.i = z >= N - 1 ? N - 2 : Math.floor(z)), f = (this.f = z - i);
		return sigmoid(this.h[i] * (1 - f) + this.h[i + 1] * f);
	}
	pull(d: number) { this.g[this.i] += d * (1 - this.f); this.g[this.i + 1] += d * this.f; }
	move(k: number) { for (let j = 0; j < N; j++) { this.h[j] += k * this.g[j]; this.g[j] = 0; } }
}
/** 베껴 둔 매듭들로 u 도에서의 θ */
export function theta(h: ArrayLike<number>, u: number): number {
	const z = ((u > END ? END : u < -END ? -END : u) + END) / GAP, i = z >= N - 1 ? N - 2 : Math.floor(z), f = z - i;
	return h[i] * (1 - f) + h[i + 1] * f;
}
export const chance = (h: ArrayLike<number>, u: number) => sigmoid(theta(h, u));

/** 한 판의 기록 */
export interface Round {
	/** 첫 모습 */
	readonly s: State;
	/** 걸음마다 민 쪽: 1 오른쪽, 0 왼쪽 */
	readonly push: Uint8Array;
	/** 바람이 분 걸음과 막대가 도는 빠르기가 바뀐 만큼을 번갈아 */
	readonly gust: readonly number[];
}
export class Log {
	private s: State = [0, 0, 0, 0]; private a = new Uint8Array(STEPS); private gust: number[] = []; private k = 0;
	begin(s: State) { this.s = s; this.gust = []; this.k = 0; }
	add(a: number, dw: number) { if (dw) this.gust.push(this.k, dw); this.a[this.k++] = a; }
	end(): Round { return { s: this.s, push: this.a.slice(0, this.k), gust: this.gust }; }
}
export function walk(r: Round): { u: Float32Array; s: State[] } {
	const n = r.push.length, u = new Float32Array(n), all: State[] = [];
	let s = r.s, g = 0;
	for (let k = 0; k < n; k++) {
		all.push(s); u[k] = lean(s);
		s = step(s, r.push[k] ? FORCE : -FORCE);
		if (r.gust[g] === k) { s = poke(s, r.gust[g + 1]); g += 2; }
	}
	all.push(s);
	return { u, s: all };
}
