/* 액터-크리틱으로 막대 세우기를 배운다. 정책 경사(reinforce/algo.ts)와 문제도 곡선도 같다. 달라진 것은 걸음마다 무엇을 곱해 고치느냐뿐이다.
   정책 경사는 판이 끝난 뒤 그 판의 점수를 모든 걸음에 똑같이 곱한다. 여기서는 짝이 한 걸음마다 예상보다 얼마나 나았는지(δ)를 재어 그것을 곱하고, 그 자리에서 고친다. 짝의 예상도 같은 δ 로 고친다. */
import { rng, type Rng } from '../../kit/rng.ts';
import { Critic, FAR, foresee, gain } from '../../worlds/cartpole/critic.ts';
import { Curve, KNOTS, lean, Log, walk, type Round } from '../../worlds/cartpole/curve.ts';
import { DT } from '../../worlds/cartpole/physics.ts';
import { STEPS, Trial } from '../../worlds/cartpole/trial.ts';

/** 정책을 한 번에 고치는 크기 α. 앞 편에서 가장 큰 크기였다 */
export const ALPHA = 1;
/** 짝 없이 배울 때의 크기. 앞 편에서 막대를 세운 수레가 가장 많았다 */
export const LONE = 0.03;
/** 고를 수 있는 ‘짝이 배우는 크기’ β 와 처음에 고른 것 */
export const BETAS = [0, 0.001, 0.01, 0.1, 0.3, 1], USUAL = 4;
/** ‘스무 대씩의 기록’에 그리는 수레와 판의 수. 그 기록은 미리 구해 실었다(records.ts) */
export const SIZE = 20, TOTAL = 400;

export interface Shot {
	/** 이 판을 배운 뒤 매듭마다의 θ 와, 짝의 예상(초) */
	h: Float64Array; v: Float64Array;
	/** 방금 배운 판. 배우기 전에는 없다 */
	round: Round | null;
}

/** 한 걸음을 배운다: 곡선에서 pa 로 뽑은 쪽(a)으로 밀어 u 도에서 다음 자리로 갔을 때 둘을 함께 고치고 δ 를 돌려준다 */
function learn(curve: Curve, critic: Critic, u: number, a: number, next: number | null, alpha: number, beta: number): number {
	const p = curve.at(u), now = critic.at(u), d = gain(now, next === null ? 0 : foresee(critic.v, next));
	critic.fix(beta * d); curve.pull((a - p) * d); curve.move(alpha);
	return d;
}

export class ActorCritic {
	readonly trial: Trial; readonly curve: Curve; readonly critic: Critic; readonly alpha: number; readonly beta: number;
	private r: Rng; private log = new Log(); private fresh = true; private small = 0; private k = 0;
	doubt = 0.5;
	/** v: 짝의 첫 예상(매듭마다 초). 없으면 모두 0 */
	constructor(seed: number, beta: number, v?: ArrayLike<number>, alpha = ALPHA) { this.trial = new Trial(rng(seed)); this.r = rng(seed + 50000); this.alpha = alpha; this.beta = beta; this.curve = new Curve(); this.critic = new Critic(v); }
	get out() { return this.trial.out; }
	/** 한 걸음 밀고 바로 배운다. 한 판이 끝나면 true */
	go(): boolean {
		const { trial, curve, log } = this;
		if (this.fresh) { log.begin(trial.s); this.fresh = false; this.small = this.k = 0; }
		const u = lean(trial.s), p = curve.at(u), a = this.r.next() < p ? 1 : 0, o = trial.push(a);
		this.small += p < 0.5 ? p : 1 - p; this.k++; log.add(a, o.dw);
		learn(curve, this.critic, u, a, o.fell ? null : lean(o.s), this.alpha, this.beta);
		if (!o.over) return false;
		this.doubt = this.small / this.k; this.fresh = true;
		return true;
	}
	save(): Shot { return { h: this.curve.h.slice(), v: this.critic.v.slice(), round: this.trial.out.length ? this.log.end() : null }; }
}

export interface Trace {
	/** 걸음마다의 ‘0.1초 뒤 기울기’, 예상보다 나았던 만큼 δ, 그때 짝이 내다본 시간, 실제로 더 버틴 시간(같은 법으로 먼 앞날을 덜 쳐서 센 것) */
	u: Float64Array; d: Float64Array; now: Float64Array; real: Float64Array;
	/** k 걸음을 배운 뒤의 θ 와 예상 */
	h(k: number): Float64Array; v(k: number): Float64Array;
	/** 넘어져서 끝났는가. 아니면 10초에서 끊겼다 */
	fell: boolean;
}
/** 적어 둔 판을 배우기 직전의 둘(before)에서 다시 배우며 걸음마다의 모습을 적는다. 그 판을 배울 때와 끝자리까지 같다 */
export function trace(before: Shot, round: Round, beta: number, alpha = ALPHA): Trace {
	const n = round.push.length, K = KNOTS.length, { s } = walk(round), curve = new Curve(before.h), critic = new Critic(before.v), fell = n < STEPS || Math.abs(s[n][2]) > Math.PI / 15;
	const u = Float64Array.from({ length: n }, (_, k) => lean(s[k])), d = new Float64Array(n), now = new Float64Array(n), real = new Float64Array(n), H = new Float64Array((n + 1) * K), V = new Float64Array((n + 1) * K);
	H.set(curve.h); V.set(critic.v);
	for (let k = 0; k < n; k++) {
		now[k] = critic.at(u[k]);
		d[k] = learn(curve, critic, u[k], round.push[k], k === n - 1 && fell ? null : lean(s[k + 1]), alpha, beta);
		H.set(curve.h, (k + 1) * K); V.set(critic.v, (k + 1) * K);
	}
	let g = fell ? 0 : foresee(critic.v, lean(s[n]));
	for (let k = n - 1; k >= 0; k--) real[k] = g = DT + FAR * g;
	const cut = (a: Float64Array, k: number) => a.subarray(k * K, (k + 1) * K);
	return { u, d, now, real, fell, h: (k) => cut(H, k), v: (k) => cut(V, k) };
}
