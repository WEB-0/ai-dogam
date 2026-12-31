/* 서로 다른 모델 여럿과, 그 답을 모으는 두 가지 방법(투표, 스태킹).
   모델마다 네 가지 잰 값 가운데 두 가지만 본다. 답은 모두 “수컷일 확률”로 받는다. */
import { rng } from '../../kit/rng.ts';
import { solve } from '../../kit/math.ts';
import { grow, leafOf, type Data } from '../../worlds/trees/tree.ts';

export type Kind = 'near' | 'line' | 'tree';
export interface Spec {
	kind: Kind;
	/** 보는 특징 두 가지의 번호 */
	see: readonly [number, number];
	/** near: 물어볼 이웃의 수, tree: 깊이 */
	k?: number;
}
export type Judge = (x: ArrayLike<number>) => number;
const WIDE = [-1e9, 1e9, -1e9, 1e9] as const;
const sig = (z: number) => 1 / (1 + Math.exp(-z));

/** 규제가 있는 로지스틱 회귀. 뉴턴법. lam 은 계수 제곱에 거는 벌점의 세기이고 절편에는 걸지 않는다.
    keep 이면 계수가 0 아래로 내려가지 않게 한다. 돌려주는 값의 마지막이 절편 */
export function logistic(X: readonly (readonly number[])[], y: readonly number[], lam = 1, keep = false): number[] {
	const d = X[0].length;
	const fit = (use: readonly number[]) => {
		const m = use.length, w = new Array(m + 1).fill(0);
		for (let it = 0; it < 60; it++) {
			const g = new Array(m + 1).fill(0), H = Array.from({ length: m + 1 }, () => new Array(m + 1).fill(0));
			X.forEach((r, i) => {
				let z = w[m]; for (let j = 0; j < m; j++) z += w[j] * r[use[j]];
				const p = sig(z), e = p - y[i], h = p * (1 - p);
				for (let a = 0; a <= m; a++) { const xa = a < m ? r[use[a]] : 1; g[a] += e * xa; for (let b = 0; b <= m; b++) H[a][b] += h * xa * (b < m ? r[use[b]] : 1); }
			});
			for (let j = 0; j < m; j++) { g[j] += lam * w[j]; H[j][j] += lam; }
			const s = solve(H, g); let big = 0;
			for (let j = 0; j <= m; j++) { w[j] -= s[j]; big = Math.max(big, Math.abs(s[j])); }
			if (big < 1e-10) break;
		}
		return w;
	};
	let use = Array.from({ length: d }, (_, j) => j), w = fit(use);
	/* 0보다 작은 계수는 0으로 묶고 나머지로 다시 맞춘다 */
	while (keep) { const neg = use.filter((_, j) => w[j] < 0); if (!neg.length) break; const low = use.reduce((b, _, j) => (w[j] < w[b] ? j : b), 0); use = use.filter((_, j) => j !== low); w = fit(use); }
	const out = new Array(d + 1).fill(0); use.forEach((j, k) => { out[j] = w[k]; }); out[d] = w[use.length];
	return out;
}
export function train(s: Spec, d: Data, rows: readonly number[]): Judge {
	const [a, b] = s.see, n = rows.length;
	if (s.kind === 'tree') {
		const root = grow({ x: [d.x[a], d.x[b]], y: d.y }, rows, { depth: s.k, box: WIDE });
		return (x) => { const l = leafOf(root, (f) => x[s.see[f]]); return l.n1 / (l.n0 + l.n1); };
	}
	/* 눈금이 다른 두 값을 평균 0, 표준편차 1로 맞춘다 */
	const norm = [a, b].map((f) => { let m = 0, v = 0; for (const i of rows) m += d.x[f][i]; m /= n; for (const i of rows) v += (d.x[f][i] - m) ** 2; return [m, Math.sqrt(v / n)]; });
	const U = rows.map((i) => (d.x[a][i] - norm[0][0]) / norm[0][1]), V = rows.map((i) => (d.x[b][i] - norm[1][0]) / norm[1][1]), y = rows.map((i) => d.y[i]);
	if (s.kind === 'line') { const w = logistic(U.map((u, i) => [u, V[i]]), y); return (x) => sig(w[0] * ((x[a] - norm[0][0]) / norm[0][1]) + w[1] * ((x[b] - norm[1][0]) / norm[1][1]) + w[2]); }
	const k = s.k ?? 5, near = new Float64Array(k), who = new Int32Array(k);
	return (x) => {
		const u = (x[a] - norm[0][0]) / norm[0][1], v = (x[b] - norm[1][0]) / norm[1][1];
		near.fill(Infinity);
		for (let i = 0; i < n; i++) {
			const q = (U[i] - u) ** 2 + (V[i] - v) ** 2;
			if (q >= near[k - 1]) continue;
			let j = k - 1; while (j > 0 && near[j - 1] > q) { near[j] = near[j - 1]; who[j] = who[j - 1]; j--; }
			near[j] = q; who[j] = y[i];
		}
		let c = 0; for (let j = 0; j < k; j++) c += who[j];
		return c / k;
	};
}
const point = (d: Data, i: number) => d.x.map((x) => x[i]);
export const judge = (m: Judge, d: Data, rows: readonly number[]) => rows.map((i) => m(point(d, i)));

/** 자료를 folds 묶음으로 나누어, 자기가 들지 않은 묶음으로 배운 모델의 답만 모은다. 암수의 비율은 묶음마다 고르게 */
export function outOfFold(s: Spec, d: Data, rows: readonly number[], folds = 5, seed = 1): number[] {
	const r = rng(seed), part = new Map<number, number>();
	for (const v of [0, 1]) r.shuffle(rows.filter((i) => d.y[i] === v)).forEach((i, k) => part.set(i, k % folds));
	const p = new Map<number, number>();
	for (let f = 0; f < folds; f++) { const m = train(s, d, rows.filter((i) => part.get(i) !== f)); for (const i of rows) if (part.get(i) === f) p.set(i, m(point(d, i))); }
	return rows.map((i) => p.get(i)!);
}
/** 한 표씩. 표가 갈려 같으면 확률을 더해 큰 쪽 */
export function vote(ps: readonly number[]): number {
	let up = 0, sum = 0;
	for (const p of ps) { if (p > 0.5) up++; sum += p; }
	return 2 * up > ps.length ? 1 : 2 * up < ps.length ? 0 : sum > ps.length / 2 ? 1 : 0;
}
/** 스태킹: 모델들의 답을 다시 자료로 삼아, 누구의 답에 무게를 얼마나 둘지 배운다. 무게는 0보다 작아지지 않는다 */
export const learnTrust = (oof: readonly (readonly number[])[], y: readonly number[]) => logistic(y.map((_, i) => oof.map((p) => 2 * p[i] - 1)), y, 1, true);
export const weigh = (w: readonly number[], ps: readonly number[]) => (ps.reduce((s, p, j) => s + w[j] * (2 * p - 1), w[w.length - 1]) > 0 ? 1 : 0);
/** 두 모델 가운데 하나라도 틀린 자료 중에서 둘 다 틀린 자료의 비율 */
export function overlap(a: readonly boolean[], b: readonly boolean[]): number {
	let both = 0, any = 0;
	a.forEach((v, i) => { if (v && b[i]) both++; if (v || b[i]) any++; });
	return any ? both / any : 0;
}
/** 점수가 p 인 모델들이 서로 상관없이 틀린다고 할 때 투표가 맞을 확률. 표가 반으로 갈리면 절반만 맞은 것으로 센다 */
export function alone(p: readonly number[]): number {
	let k = [1];
	for (const v of p) { const next = new Array(k.length + 1).fill(0); k.forEach((q, i) => { next[i] += q * (1 - v); next[i + 1] += q * v; }); k = next; }
	return k.reduce((s, q, i) => s + (2 * i > p.length ? q : 2 * i === p.length ? q / 2 : 0), 0);
}
