/* PPO 로 막대 세우기를 배운다. 문제도 곡선도 짝도 액터-크리틱(a2c/algo.ts)과 같다. 달라진 것은 곡선을 고치는 법이다.
   액터-크리틱은 걸음마다 한 번 배우고 버린다. 여기서는 한 판을 다 달린 뒤 그 판의 걸음을 여러 번 되풀이해 배운다. 그러면 한 판의 운에 곡선이 휩쓸리므로,
   민 쪽의 확률이 그 판을 달릴 때의 1−ε배와 1+ε배 사이를 벗어나면 그 걸음은 더 밀지 않는다(Schulman 외 2017 의 식 7). ε 이 Infinity 이면 묶지 않는다(식 6). */
import { rng, type Rng } from '../../kit/rng.ts';
import { Critic, FAR, foresee, gain } from '../../worlds/cartpole/critic.ts';
import { Curve, GAP, KNOTS, lean, Log, walk, type Round } from '../../worlds/cartpole/curve.ts';
import { exp } from '../../worlds/cartpole/exact.ts';
import { DT } from '../../worlds/cartpole/physics.ts';
import { STEPS, Trial } from '../../worlds/cartpole/trial.ts';
import { learned } from '../reinforce/algo.ts';

/** 고를 수 있는 폭 ε, 되풀이 횟수, 학습률 α 와 처음에 고른 것. 짝이 배우는 크기 β 는 액터-크리틱 편과 같다 */
export const WIDTHS = [0.05, 0.1, 0.2, 0.5, 1, Infinity], USUAL = 2;
export const TIMES = [1, 3, 10, 30], OFTEN = 3;
export const RATES = [0.003, 0.03, 0.3, 3, 30], CALM = 1, ALPHA = RATES[CALM], BETA = 0.3;
/** ‘스무 대씩의 기록’에 그리는 수레와 판의 수 */
export const SIZE = 20, TOTAL = 150;
export interface Rule { /** 묶는 폭 ε */ eps: number; /** 한 판을 되풀이하는 횟수 */ times: number; /** 학습률 α */ alpha?: number }

const N = KNOTS.length, END = KNOTS[N - 1];

/* 되풀이가 많아 확률을 1/32 간격의 표에서 찾고 나머지는 급수로 곱한다. exact.ts 의 exp 와 상대 오차 1e-15 안에서 같고, 더하기와 곱하기만 쓰니 어느 브라우저에서나 같다 */
const WIDE = 48, FINE = 32, E = Float64Array.from({ length: 2 * WIDE * FINE + 1 }, (_, i) => exp(i / FINE - WIDE));
function sigmoid(t: number): number {
	const x = t > WIDE ? -WIDE : t < -WIDE ? WIDE : -t, k = Math.round(x * FINE), r = x - k / FINE;
	return 1 / (1 + E[k + WIDE * FINE] * (1 + r * (1 + r * (1 / 2 + r * (1 / 6 + r * (1 / 24 + r * (1 / 120 + r / 720)))))));
}

/** 한 판에서 겪은 걸음들 */
export class Batch {
	n = 0;
	/** 걸음마다 가까운 매듭의 번호와 거기서 떨어진 정도, 민 쪽(오른쪽 1), 그때 그쪽을 고를 확률, 짝이 내다본 시간, 칭찬(+)과 꾸중(−) */
	readonly i = new Uint8Array(STEPS); readonly f = new Float64Array(STEPS); readonly a = new Uint8Array(STEPS); readonly p = new Float64Array(STEPS); readonly now = new Float64Array(STEPS); readonly d = new Float64Array(STEPS);
	add(u: number, a: number, p: number, now: number) {
		const n = this.n++, z = ((u > END ? END : u < -END ? -END : u) + END) / GAP, i = z >= N - 1 ? N - 2 : Math.floor(z);
		this.i[n] = i; this.f[n] = z - i; this.a[n] = a; this.p[n] = p; this.now[n] = now;
	}
	/** 걸음마다의 칭찬을 잰다: 그 뒤로 실제로 더 버틴 시간(먼 것일수록 덜 친다) − 짝이 내다본 시간. 그다음 판 안에서 평균 0, 표준편차 1로 고른다. end 는 판이 끝난 자리의 예상(넘어졌으면 0) */
	grade(end: number, real?: Float64Array) {
		const { n, now, d } = this; let g = end, m = 0, q = 0;
		for (let k = n - 1; k >= 0; k--) { g = DT + FAR * g; if (real) real[k] = g; d[k] = g - now[k]; m += d[k]; }
		m /= n; for (let k = 0; k < n; k++) q += (d[k] - m) * (d[k] - m);
		const s = Math.sqrt(q / n) + 1e-8; for (let k = 0; k < n; k++) d[k] = (d[k] - m) / s;
	}
	/** 곡선 h 에서 k 번째 걸음에 민 쪽의 확률이 그 판을 달릴 때의 몇 배인가 */
	ratio(h: ArrayLike<number>, k: number) { const i = this.i[k], p = sigmoid(h[i] * (1 - this.f[k]) + h[i + 1] * this.f[k]); return (this.a[k] ? p : 1 - p) / this.p[k]; }
}
const g = new Float64Array(N);
/** 모은 걸음을 한 번 훑고 곡선을 고친다. 칭찬받은 걸음은 확률이 1+ε배를 넘었으면, 꾸중 들은 걸음은 1−ε배 밑이면 건너뛴다 */
export function sweep(h: Float64Array, b: Batch, eps: number, alpha: number) {
	const { n, i, f, a, p, d } = b, hi = 1 + eps, lo = 1 - eps;
	g.fill(0);
	for (let k = 0; k < n; k++) {
		const j = i[k], w = f[k], q = sigmoid(h[j] * (1 - w) + h[j + 1] * w), r = (a[k] ? q : 1 - q) / p[k], x = d[k];
		if (x > 0 ? r > hi : r < lo) continue;
		const s = x * r * (a[k] - q); g[j] += s * (1 - w); g[j + 1] += s * w;
	}
	for (let j = 0; j < N; j++) h[j] += alpha * g[j];
}

export interface Shot {
	/** 이 판을 배운 뒤 매듭마다의 θ 와, 짝의 예상(초) */
	h: Float64Array; v: Float64Array;
	/** 방금 배운 판. 배우기 전에는 없다 */
	round: Round | null;
}

export class Ppo {
	readonly trial: Trial; readonly curve = new Curve(); readonly critic = new Critic(); readonly rule: Rule;
	private r: Rng; private log = new Log(); private b = new Batch(); private small = 0;
	doubt = 0.5;
	constructor(seed: number, rule: Rule) { this.trial = new Trial(rng(seed)); this.r = rng(seed + 50000); this.rule = rule; }
	get out() { return this.trial.out; }
	/** 한 걸음 민다. 한 판이 끝나면 배우고 true */
	go(): boolean {
		const { trial, curve, critic, log, b, rule } = this;
		if (!b.n) { log.begin(trial.s); this.small = 0; }
		const u = lean(trial.s), p = curve.at(u), a = this.r.next() < p ? 1 : 0, now = critic.at(u), o = trial.push(a), next = o.fell ? 0 : foresee(critic.v, lean(o.s));
		critic.fix(BETA * gain(now, next)); this.small += p < 0.5 ? p : 1 - p; log.add(a, o.dw); b.add(u, a, a ? p : 1 - p, now);
		if (!o.over) return false;
		b.grade(o.fell ? 0 : foresee(critic.v, lean(o.s)));
		for (let k = 0; k < rule.times; k++) sweep(curve.h, b, rule.eps, rule.alpha ?? ALPHA);
		this.doubt = this.small / b.n; b.n = 0;
		return true;
	}
	save(): Shot { return { h: this.curve.h.slice(), v: this.critic.v.slice(), round: this.trial.out.length ? this.log.end() : null }; }
}

export interface Trace {
	b: Batch; u: Float64Array;
	/** 걸음마다 그 뒤로 실제로 더 버틴 시간(먼 앞날은 덜 쳐서) */
	real: Float64Array;
	/** 되풀이를 0번, 1번, … 한 뒤의 θ */
	h: Float64Array[];
	/** 넘어져서 끝났는가. 아니면 10초에서 끊겼다 */
	fell: boolean;
}
/** 적어 둔 판을 배우기 직전의 둘(before)에서 다시 배우며 되풀이할 때마다의 곡선을 적는다. 그 판을 배울 때와 끝자리까지 같다 */
export function trace(before: Shot, round: Round, rule: Rule): Trace {
	const n = round.push.length, { s } = walk(round), critic = new Critic(before.v), curve = new Curve(before.h), b = new Batch(), fell = n < STEPS || Math.abs(s[n][2]) > Math.PI / 15, u = Float64Array.from({ length: n }, (_, k) => lean(s[k])), real = new Float64Array(n);
	for (let k = 0; k < n; k++) { const p = curve.at(u[k]), a = round.push[k], now = critic.at(u[k]); critic.fix(BETA * gain(now, k === n - 1 && fell ? 0 : foresee(critic.v, lean(s[k + 1])))); b.add(u[k], a, a ? p : 1 - p, now); }
	b.grade(fell ? 0 : foresee(critic.v, lean(s[n])), real);
	return { b, u, real, fell, h: again(b, before.h, rule) };
}
/** 같은 판을 다른 폭으로 배웠다면 */
export function again(b: Batch, from: ArrayLike<number>, rule: Rule): Float64Array[] {
	const h = Float64Array.from(from), all = [h.slice()];
	for (let k = 0; k < rule.times; k++) { sweep(h, b, rule.eps, rule.alpha ?? ALPHA); all.push(h.slice()); }
	return all;
}

/* 스무 대의 기록은 화면에서 계산하면 느린 휴대전화에서 20초가 넘게 걸려, 미리 구해 실었다(records.ts). 싸고 푸는 법은 worlds/cartpole/crew.ts */
/** 기록의 이름. 한 번만 배우면 폭이 얼마든 결과가 같아 하나로 적는다 */
export const nameOf = (r: Rule) => `${r.times === 1 ? '-' : r.eps} ${r.times} ${r.alpha ?? ALPHA}`;
/** 무너진 판: 막대 세우는 법을 배운 뒤에(다섯 판을 내리 10초, learned) 최근 열 판의 평균이 5초 밑으로 처음 떨어진 판의 번호. n 판까지 그런 일이 없으면 0 */
export function broke(out: readonly number[], n = out.length): number {
	const w = learned(out); let s = 0;
	if (!w || w >= n) return 0;
	for (let i = 0; i < n; i++) { s += out[i] - (i >= 10 ? out[i - 10] : 0); if (i >= w && s / Math.min(10, i + 1) < 5) return i + 1; }
	return 0;
}
