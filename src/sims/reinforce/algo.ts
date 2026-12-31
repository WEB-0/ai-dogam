/* 정책 경사(REINFORCE)로 막대 세우기를 배운다. 한 판을 끝까지 달린 뒤, 그 판의 점수만큼 그 판에서 민 쪽의 확률을 모두 함께 올린다. */
import { rng, type Rng } from '../../kit/rng.ts';
import { Curve, KNOTS, lean, Log, type Round } from '../../worlds/cartpole/curve.ts';
import { Trial } from '../../worlds/cartpole/trial.ts';

/** 고를 수 있는 ‘한 번에 고치는 크기’ α */
export const ALPHAS = [0.01, 0.03, 0.1, 0.3, 1];

export interface Shot {
	/** 이 판을 배운 뒤 매듭마다의 θ */
	h: Float32Array;
	/** 매듭마다 모은 Σ(민 쪽 − 확률). 여기에 α 와 점수를 곱한 만큼 θ 가 움직였다 */
	sum: Float32Array;
	/** 방금 배운 판. 배우기 전에는 없다 */
	round: Round | null;
	/** 그 판에서 걸음마다 반대쪽으로 밀 뻔한 확률(둘 가운데 작은 확률)의 평균 */
	doubt: number;
}

export class Reinforce {
	readonly trial: Trial; readonly curve: Curve; readonly alpha: number;
	private r: Rng; private log = new Log(); private fresh = true; private small = 0; private k = 0;
	private sum = new Float32Array(KNOTS.length);
	doubt = 0.5;
	/** from: 배우기 전의 θ. 없으면 어디서나 반반 */
	constructor(seed: number, alpha: number, from?: ArrayLike<number>) { this.trial = new Trial(rng(seed)); this.r = rng(seed + 50000); this.alpha = alpha; this.curve = new Curve(from); }
	get out() { return this.trial.out; }
	/** 한 걸음 민다. 한 판이 끝나면 배우고 true */
	go(): boolean {
		const { trial, curve, log } = this;
		if (this.fresh) { log.begin(trial.s); this.fresh = false; this.small = this.k = 0; }
		const p = curve.at(lean(trial.s)), a = this.r.next() < p ? 1 : 0;
		curve.pull(a - p); this.small += p < 0.5 ? p : 1 - p; this.k++;
		const o = trial.push(a);
		log.add(a, o.dw);
		if (!o.over) return false;
		this.sum.set(curve.g); this.doubt = this.small / this.k; this.fresh = true;
		curve.move(this.alpha * trial.out[trial.out.length - 1]);
		return true;
	}
	save(): Shot { return { h: Float32Array.from(this.curve.h), sum: this.sum.slice(), round: this.trial.out.length ? this.log.end() : null, doubt: this.doubt }; }
}

/** 막대가 기우는 쪽의 반대로 민 걸음의 수 */
export function against(u: ArrayLike<number>, push: ArrayLike<number>): number { let m = 0; for (let k = 0; k < u.length; k++) if (u[k] > 0 !== push[k] > 0) m++; return m; }
/** 막대 세우는 법을 배운 판: 처음으로 다섯 판을 내리 10초 버틴 판의 번호. 없으면 0 */
export function learned(out: readonly number[]): number {
	for (let good = 0, i = 0; i < out.length; i++) { good = out[i] > 9.99 ? good + 1 : 0; if (good === 5) return i + 1; }
	return 0;
}
