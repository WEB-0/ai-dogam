/* 답에 우연을 섞어 묻기.
   사람마다 확률 q 로는 사실과 상관없이 ‘예’와 ‘아니요’를 반반으로 답하고, 나머지는 사실대로 답한다.
   누구의 답도 믿을 수 없지만 ‘예’의 비율은 되살릴 수 있다. */
import { rng } from '../../kit/rng.ts';

/** 한 사람에게 물을 수 있는 횟수의 끝 */
export const MOST = 20;

/** ‘예’라고 답할 확률. 사실이 ‘예’인 사람과 ‘아니요’인 사람 */
export const sayYes = (truth: boolean, q: number): number => (truth ? 1 - q / 2 : q / 2);
/** 같은 답이 나올 확률이 사실에 따라 많아야 몇 배 다른가. 이 값이 e^ε 이다 */
export const times = (q: number): number => (2 - q) / q;
export const epsilon = (q: number): number => Math.log(times(q));

/** 모인 답에서 ‘예’의 비율 share 를 보고 진짜 비율을 되살린다. 0보다 작거나 1보다 크게 나오면 끝 값으로 둔다. 모두 아무렇게나 답했으면(q=1) 되살릴 수 없어 null */
export function restore(share: number, q: number): number | null {
	return q >= 1 ? null : Math.min(1, Math.max(0, (share - q / 2) / (1 - q)));
}

/** 사실 여부의 배당(예 : 아니요)에 답 하나마다 times 를 곱하거나 나눈다. p 는 전체에서 ‘예’의 비율, lead 는 ‘예’라고 답한 횟수에서 ‘아니요’라고 답한 횟수를 뺀 것 */
export function guess(p: number, q: number, lead: number): number {
	if (q <= 0) return lead > 0 ? 1 : lead < 0 ? 0 : p;
	let odds = p / (1 - p);
	const r = times(q);
	for (let i = Math.abs(lead); i > 0; i--) odds = lead > 0 ? odds * r : odds / r;
	return Number.isFinite(odds) ? odds / (1 + odds) : 1;
}
/** 답을 m번 들었을 때 짐작이 벗어날 수 없는 범위 */
export const reach = (p: number, q: number, m: number): [number, number] => [guess(p, q, -m), guess(p, q, m)];

/** n명이 앉은 자리와 저마다 던질 동전. 사람, 횟수가 같으면 언제나 같은 동전이 나온다 */
export interface Crowd { n: number; /** 앞에서부터 몇 번째로 ‘예’가 되는 사람인가. 진짜 비율을 올리면 이 차례로 ‘예’가 는다 */ rank: Int32Array; /** q 보다 작으면 아무렇게나 답한다. [횟수×n + 사람] */ coin: Float64Array; /** 아무렇게나 답할 때 나올 답 */ any: Uint8Array }
export function crowd(n: number, seed: number): Crowd {
	const r = rng(seed), order = r.shuffle(Array.from({ length: n }, (_, i) => i)), rank = new Int32Array(n), coin = new Float64Array(n * MOST), any = new Uint8Array(n * MOST);
	order.forEach((who, i) => (rank[who] = i));
	for (let i = 0; i < n * MOST; i++) { coin[i] = r.next(); any[i] = r.next() < 0.5 ? 1 : 0; }
	return { n, rank, coin, any };
}
export interface Answers { /** 사실 */ truth: Uint8Array; /** 마지막으로 물은 답 */ last: Uint8Array; /** 마지막에 아무렇게나 답했나 */ free: Uint8Array; /** 지금까지 ‘예’라고 답한 횟수 */ yes: Uint8Array; /** 모든 답 가운데 ‘예’ */ total: number; /** 마지막 답 가운데 ‘예’ */ now: number }
/** 사실이 ‘예’인 사람이 k명일 때 m번 물어 모은 답 */
export function ask(c: Crowd, k: number, q: number, m: number): Answers {
	const { n } = c, truth = new Uint8Array(n), last = new Uint8Array(n), free = new Uint8Array(n), yes = new Uint8Array(n);
	let total = 0, now = 0;
	for (let i = 0; i < n; i++) truth[i] = c.rank[i] < k ? 1 : 0;
	for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
		const at = j * n + i, any = c.coin[at] < q, a = any ? c.any[at] : truth[i];
		yes[i] += a; total += a;
		if (j === m - 1) { last[i] = a; free[i] = any ? 1 : 0; now += a; }
	}
	return { truth, last, free, yes, total, now };
}

/** 확률 p 인 일이 n번 가운데 몇 번 일어나는지 뽑는 함수. 동전 n개를 하나씩 던져 세는 것과 같은 분포(이항분포)이다 */
export function binomial(n: number, p: number): (u: number) => number {
	if (n <= 0 || p <= 0) return () => 0;
	if (p >= 1) return () => n;
	const mode = Math.min(n, Math.floor((n + 1) * p)), w = Math.ceil(9 * Math.sqrt(n * p * (1 - p))) + 12, lo = Math.max(0, mode - w), hi = Math.min(n, mode + w), f = new Float64Array(hi - lo + 1);
	f[mode - lo] = 1;
	for (let k = mode; k < hi; k++) f[k + 1 - lo] = (f[k - lo] * (n - k) * p) / ((k + 1) * (1 - p));
	for (let k = mode; k > lo; k--) f[k - 1 - lo] = (f[k - lo] * k * (1 - p)) / ((n - k + 1) * p);
	for (let i = 1; i < f.length; i++) f[i] += f[i - 1];
	const all = f[f.length - 1];
	return (u) => { const t = u * all; let a = 0, b = f.length - 1; while (a < b) { const c = (a + b) >> 1; if (f[c] > t) b = c; else a = c + 1; } return lo + a; };
}
/** 같은 방법의 조사를 여러 번 따로 해서 되살린 비율들. 조사마다 쓰는 난수를 붙들어 두어, 조작을 조금 바꾸면 결과도 조금 움직인다 */
export function surveys(n: number, k: number, q: number, m: number, count: number, seed: number): number[] {
	if (q >= 1) return [];
	const r = rng(seed), a = binomial(k * m, sayYes(true, q)), b = binomial((n - k) * m, sayYes(false, q));
	return Array.from({ length: count }, () => { const u = r.next(), v = r.next(); return restore((a(u) + b(v)) / (n * m), q)!; });
}
/** 되살린 비율이 진짜 비율과 평균 얼마나 다른가 */
export const missBy = (v: readonly number[], p: number): number => v.reduce((s, x) => s + Math.abs(x - p), 0) / v.length;
