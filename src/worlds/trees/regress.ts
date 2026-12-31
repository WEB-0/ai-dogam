/* 수를 맞히는 한 축짜리 나무. 그래디언트 부스팅과 XGBoost 두 편이 함께 쓴다.
   자료를 축의 값 차례로 한 번 세워 두면, 잎 하나는 그 차례의 [a, b) 구간이 된다.
   lam 은 잎의 답을 0 쪽으로 당기는 세기(λ). 0 이면 잎의 답이 남은 오차의 평균이다. */
export interface Twig {
	/** 뿌리 1, 왼쪽 아이 2k, 오른쪽 아이 2k+1 */
	id: number; depth: number;
	a: number; b: number;
	/** 남은 오차의 합 G 와 자료의 수 H */
	G: number; H: number;
	/** 잎이라면 낼 답 G/(H+λ) */
	v: number;
	/** 가장 좋은 자리에서 갈랐을 때 줄어드는 제곱오차와 그 자리(cut 번째 앞). 가를 수 없으면 0 과 −1 */
	gain: number; cut: number;
	/** 기준값. 이 값보다 작으면 왼쪽 */
	t: number;
	/** 몇 번째로 갈랐나. 잎이면 0 */
	q: number;
	L: Twig | null; R: Twig | null;
}
export interface Growth {
	/** 잎을 몇 개까지 */
	leaves: number;
	lam?: number;
	/** leaf: 가장 많이 줄어드는 잎부터, level: 위층부터 왼쪽부터 */
	order?: 'leaf' | 'level';
	/** 갈라도 되는 자리. 없으면 모든 자리 */
	open?: (cut: number) => boolean;
}
export interface Lined { x: Float64Array; who: Int32Array }
/** 값의 차례로 세운다. who[k] 는 k 번째에 선 자료의 원래 번호 */
export function lineUp(v: ArrayLike<number>): Lined {
	const who = Int32Array.from({ length: v.length }, (_, i) => i).sort((p, q) => v[p] - v[q] || p - q);
	return { x: Float64Array.from(who, (i) => v[i]), who };
}
export const worth = (G: number, H: number, lam: number) => (G * G) / (H + lam);

/** [a, b) 를 가를 가장 좋은 자리. 값이 같은 자료 사이는 가르지 않는다 */
export function seek(x: Float64Array, pre: Float64Array, a: number, b: number, lam = 0, open?: (cut: number) => boolean): { gain: number; cut: number } {
	const all = pre[b] - pre[a], whole = worth(all, b - a, lam);
	let gain = 1e-9 * (1 + whole), cut = -1;
	for (let i = a + 1; i < b; i++) {
		if (x[i] === x[i - 1] || (open && !open(i))) continue;
		const g = pre[i] - pre[a], s = worth(g, i - a, lam) + worth(all - g, b - i, lam) - whole;
		if (s > gain) { gain = s; cut = i; }
	}
	return cut < 0 ? { gain: 0, cut } : { gain, cut };
}
/** 남은 오차 r(차례로 세운 것)를 맞히도록 나무를 키운다 */
export function sprout(x: Float64Array, r: ArrayLike<number>, { leaves, lam = 0, order = 'leaf', open }: Growth): Twig {
	const n = x.length, pre = new Float64Array(n + 1);
	for (let i = 0; i < n; i++) pre[i + 1] = pre[i] + r[i];
	const make = (id: number, depth: number, a: number, b: number): Twig => {
		const { gain, cut } = seek(x, pre, a, b, lam, open), G = pre[b] - pre[a];
		return { id, depth, a, b, G, H: b - a, v: G / (b - a + lam), gain, cut, t: cut < 0 ? NaN : (x[cut - 1] + x[cut]) / 2, q: 0, L: null, R: null };
	};
	const root = make(1, 0, 0, n), edge = [root];
	for (let q = 1; q < leaves; q++) {
		let j = -1;
		edge.forEach((l, i) => { if (l.cut >= 0 && (j < 0 || (order === 'leaf' ? l.gain > edge[j].gain : l.depth < edge[j].depth || (l.depth === edge[j].depth && l.a < edge[j].a)))) j = i; });
		if (j < 0) break;
		const l = edge[j];
		l.q = q; l.L = make(2 * l.id, l.depth + 1, l.a, l.cut); l.R = make(2 * l.id + 1, l.depth + 1, l.cut, l.b);
		edge.splice(j, 1, l.L, l.R);
	}
	return root;
}
export const twigs = (r: Twig): Twig[] => (r.L ? [r, ...twigs(r.L), ...twigs(r.R!)] : [r]);
/** 왼쪽부터 차례로 선 잎 */
export const tips = (r: Twig): Twig[] => (r.L ? [...tips(r.L), ...tips(r.R!)] : [r]);

/** 나무의 답은 계단이다. to[k] 까지의 답이 v[k] */
export interface Stairs { to: number[]; v: number[] }
export function stairs(root: Twig, x: Float64Array): Stairs {
	const l = tips(root);
	return { to: l.map((p, k) => (k < l.length - 1 ? (x[p.b - 1] + x[p.b]) / 2 : Infinity)), v: l.map((p) => p.v) };
}
export function stepAt(s: Stairs, at: number): number { let k = 0; while (at > s.to[k]) k++; return s.v[k]; }

export interface Boosted {
	/** 처음 답. 배운 자료의 평균 */
	base: number;
	/** m 번째 나무(0부터)와 그 계단 */
	roots: Twig[]; trees: Stairs[];
	/** left[m] 은 나무 m 그루를 더한 뒤 남은 오차. 차례로 세운 것 */
	left: Float64Array[];
}
/** 남은 오차를 배운 나무를 rate 만큼씩 더해 간다. 다음에 더할 나무까지 rounds+1 그루를 돌려준다 */
export function boost(d: Lined, y: ArrayLike<number>, rounds: number, rate: number, how: Growth): Boosted {
	const n = d.x.length; let base = 0;
	for (let i = 0; i < n; i++) base += y[i] / n;
	let r = Float64Array.from(d.who, (i) => y[i] - base);
	const roots: Twig[] = [], trees: Stairs[] = [], left = [r];
	for (let m = 0; m <= rounds; m++) {
		const root = sprout(d.x, r, how), s = stairs(root, d.x);
		roots.push(root); trees.push(s);
		if (m === rounds) break;
		const next = Float64Array.from(r);
		for (const l of tips(root)) for (let i = l.a; i < l.b; i++) next[i] -= rate * l.v;
		left.push((r = next));
	}
	return { base, roots, trees, left };
}
/** 나무 m 그루를 더한 답 하나 */
export function answer(b: Boosted, m: number, rate: number, at: number): number { let s = b.base; for (let k = 0; k < m; k++) s += rate * stepAt(b.trees[k], at); return s; }
/** 나무를 0, 1, 2, … 그루 더했을 때 새 자료에서 틀린 정도(제곱해 평균 내고 제곱근) */
export function errors(b: Boosted, rate: number, x: ArrayLike<number>, y: ArrayLike<number>): number[] {
	const f = new Float64Array(x.length).fill(b.base), size = () => { let s = 0; for (let i = 0; i < f.length; i++) s += (y[i] - f[i]) ** 2; return Math.sqrt(s / f.length); }, out = [size()];
	for (let m = 0; m < b.trees.length - 1; m++) { for (let i = 0; i < f.length; i++) f[i] += rate * stepAt(b.trees[m], x[i]); out.push(size()); }
	return out;
}
/** 나무 m 그루를 더한 답 전체를 계단 하나로 */
export function pile(b: Boosted, m: number, rate: number): Stairs {
	const to = [...new Set(b.trees.slice(0, m).flatMap((s) => s.to.slice(0, -1)))].sort((p, q) => p - q);
	return { to: [...to, Infinity], v: [...to, Infinity].map((t, k) => answer(b, m, rate, t === Infinity ? (to[k - 1] ?? 0) + 1 : t)) };
}
