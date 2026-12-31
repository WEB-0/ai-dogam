/* 당첨 확률을 모르는 뽑기 기계 다섯 대. 고르는 방법 셋이 같은 기계와 같은 운을 만난다. */
import { rng, type Rng } from '../../kit/rng.ts';
import { lgamma } from '../../kit/math.ts';

/** 한 판에 뽑는 횟수 */
export const LAST = 300;
/** 다섯 기계의 당첨 확률. 자리는 판마다 섞는다 */
export const CHANCES = [0.15, 0.25, 0.3, 0.45, 0.6] as const;
export const BEST = 0.6;

/** eps: 가끔 아무거나, ucb: 덜 뽑은 기계에 덤, ts: 믿는 범위에서 하나씩 뽑아 견주기 */
export type How = 'eps' | 'ucb' | 'ts';
/** 고른 까닭. mine: 손으로, first: 아직 안 뽑아 본 기계, any: 아무거나 뽑을 차례, top: 값이 가장 커서 */
export type Why = 'mine' | 'first' | 'any' | 'top';
export interface Machines { p: readonly number[]; /** luck[k][j]: 기계 k 를 j번째 뽑을 때의 운. p[k] 보다 작으면 당첨 */ luck: readonly (readonly number[])[] }

export function machines(seed: number, p: readonly number[] = CHANCES): Machines {
	const r = rng(seed);
	return { p: r.shuffle(p), luck: p.map(() => Array.from({ length: LAST }, () => r.next())) };
}

/** 감마 분포에서 하나 뽑기 (마르살리아·창의 방법, a ≥ 1) */
function gamma(r: Rng, a: number): number {
	const d = a - 1 / 3, c = 1 / Math.sqrt(9 * d);
	for (;;) {
		let x = 0, v = 0;
		do { x = r.normal(); v = 1 + c * x; } while (v <= 0);
		v = v * v * v;
		const u = r.next();
		if (u < 1 - 0.0331 * x ** 4 || Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
	}
}
/** 베타 분포에서 하나 뽑기 */
export function beta(r: Rng, a: number, b: number): number { const x = gamma(r, a), y = gamma(r, b); return x / (x + y); }

/** 베타 분포의 높이 (가장 높은 곳이 1이 되게). n번 가운데 w번 당첨된 기계의 확률을 어디쯤으로 믿는지 */
export function belief(w: number, n: number, x: number): number {
	const l = n - w, m = n ? w / n : 0.5, g = (v: number) => (w ? w * Math.log(v) : 0) + (l ? l * Math.log(1 - v) : 0);
	return x <= 0 || x >= 1 ? (n === 0 || (x <= 0 ? w === 0 : l === 0) ? 1 : 0) : Math.exp(g(x) - (n && m > 0 && m < 1 ? g(m) : 0));
}
/** 믿는 범위: 진짜 확률이 90% 안에 드는 가운데 구간 */
export function span(w: number, n: number, keep = 0.9): [number, number] {
	const a = w + 1, b = n - w + 1, k = lgamma(a + b) - lgamma(a) - lgamma(b), N = 2000, side = (1 - keep) / 2;
	let c = 0, lo = 0, hi = 1, seen = false;
	for (let i = 0; i < N; i++) {
		const x = (i + 0.5) / N; c += Math.exp(k + (a - 1) * Math.log(x) + (b - 1) * Math.log(1 - x)) / N;
		if (!seen && c >= side) { lo = x; seen = true; }
		if (c >= 1 - side) { hi = x; break; }
	}
	return [lo, hi];
}

/** 덤을 더한 점수: 당첨률 + c·√(ln t / n) */
export const bonus = (n: number, t: number, c: number) => c * Math.sqrt(Math.log(Math.max(1, t)) / n);

/** 한 번 뽑기. look 은 고를 때 기계마다 견준 값 (아직 안 뽑아 본 기계와 손으로 뽑을 때는 NaN) */
export interface Pull { k: number; why: Why; look: readonly number[]; win: boolean }
/** 지금까지의 뽑은 수 n 과 당첨 수 w 를 보고 다음 기계를 고른다 */
export function choose(how: How, dial: number, n: readonly number[], w: readonly number[], r: Rng): Omit<Pull, 'win'> {
	const t = n.reduce((a, b) => a + b, 0), u = r.next(), v = r.next();
	const look = n.map((m, k) => (how === 'ts' ? beta(r, w[k] + 1, m - w[k] + 1) : m ? w[k] / m + (how === 'ucb' ? bonus(m, t, dial) : 0) : NaN));
	const fresh = how === 'ts' ? -1 : n.indexOf(0);
	if (fresh >= 0) return { k: fresh, why: 'first', look };
	if (how === 'eps' && u < dial) return { k: Math.floor(v * n.length), why: 'any', look };
	/* 가장 큰 값. 똑같으면 그 가운데 아무거나 */
	const top = Math.max(...look), tie = look.map((_, k) => k).filter((k) => look[k] > top - 1e-12);
	return { k: tie[Math.floor(v * tie.length)], why: 'top', look };
}
const NONE = CHANCES.map(() => NaN);
/** 손으로 뽑은 것(prefix)에 이어 방법이 마지막까지 뽑은 기록. 씨앗이 같으면 언제나 같다 */
export function play(m: Machines, prefix: readonly number[], how: How, dial: number, seed: number, last = LAST): Pull[] {
	const n = m.p.map(() => 0), w = m.p.map(() => 0), out: Pull[] = [], r = rng(seed * 31 + 7);
	while (out.length < last) {
		const c = out.length < prefix.length ? { k: prefix[out.length], why: 'mine' as const, look: NONE } : choose(how, dial, n, w, r);
		const win = m.luck[c.k][n[c.k]] < m.p[c.k];
		n[c.k]++; if (win) w[c.k]++;
		out.push({ ...c, win });
	}
	return out;
}
/** 앞에서부터 t번까지 뽑았을 때 기계마다의 뽑은 수와 당첨 수 */
export function count(pulls: readonly Pull[], t: number): { n: number[]; w: number[] } {
	const n = CHANCES.map(() => 0), w = CHANCES.map(() => 0);
	for (let i = 0; i < t; i++) { n[pulls[i].k]++; if (pulls[i].win) w[pulls[i].k]++; }
	return { n, w };
}
/** 놓친 당첨: 뽑을 때마다 (가장 좋은 기계의 확률 − 고른 기계의 확률)을 더해 간 것 */
export function missed(m: Machines, pulls: readonly { k: number }[]): number[] {
	const top = Math.max(...m.p), out = [0];
	for (const q of pulls) out.push(out[out.length - 1] + top - m.p[q.k]);
	return out;
}
/** 새 기계로 여러 판 돌려 더해 가는 결과. lost[t] 는 t번 뽑을 때까지 놓친 당첨의 합, wrong 은 가장 많이 뽑은 기계가 가장 좋은 기계가 아니었던 판의 수 */
export interface Tally { how: How; dial: number; runs: number; lost: Float64Array; wrong: number }
export const tally = (how: How, dial: number): Tally => ({ how, dial, runs: 0, lost: new Float64Array(LAST + 1), wrong: 0 });

const K = CHANCES.length, luck = new Float64Array(K * LAST), look = new Float64Array(K), n = new Int32Array(K), w = new Int32Array(K);
/** runs 판을 더 돌린다. play 와 똑같은 차례로 뽑되 기록을 남기지 않아 훨씬 빠르다 (시험에서 두 결과가 같은지 확인한다) */
export function more(a: Tally, runs: number): Tally {
	const { how, dial } = a;
	for (let s = 0; s < runs; s++, a.runs++) {
		const seed = 1000 + a.runs, d = rng(seed), p = d.shuffle(CHANCES), r = rng(seed * 31 + 7);
		for (let i = 0; i < luck.length; i++) luck[i] = d.next();
		n.fill(0); w.fill(0);
		let lost = 0;
		for (let t = 0; t < LAST; t++) {
			const u = r.next(), v = r.next(), ln = how === 'ucb' ? Math.log(Math.max(1, t)) : 0;
			let k = -1, top = -Infinity;
			for (let i = 0; i < K; i++) {
				if (how === 'ts') look[i] = beta(r, w[i] + 1, n[i] - w[i] + 1);
				else if (!n[i]) { k = i; break; }
				else look[i] = w[i] / n[i] + (ln ? dial * Math.sqrt(ln / n[i]) : 0);
				if (look[i] > top) top = look[i];
			}
			if (k < 0 && how === 'eps' && u < dial) k = Math.floor(v * K);
			if (k < 0) {
				let ties = 0;
				for (let i = 0; i < K; i++) if (look[i] > top - 1e-12) ties++;
				let at = Math.floor(v * ties);
				for (k = 0; ; k++) if (look[k] > top - 1e-12 && at-- === 0) break;
			}
			if (luck[k * LAST + n[k]] < p[k]) w[k]++;
			n[k]++;
			a.lost[t + 1] += lost += BEST - p[k];
		}
		let most = 0;
		for (let i = 1; i < K; i++) if (n[i] > n[most]) most = i;
		if (p[most] !== BEST) a.wrong++;
	}
	return a;
}
