/* 평면의 점을 직선에 내린 그림자. 직선은 언제나 점들의 한가운데를 지나고, 방향은 도(0…180)로 적는다. */
export type Pt = readonly [number, number];
export const RAD = Math.PI / 180;
/** 180도 돌리면 같은 직선이다 */
export const wrap = (deg: number) => ((deg % 180) + 180) % 180;

export interface Cloud {
	pts: readonly Pt[];
	mx: number; my: number;
	/** 가로로 퍼진 정도, 세로로 퍼진 정도, 함께 변하는 정도 */
	a: number; c: number; b: number;
}
export function cloud(pts: readonly Pt[]): Cloud {
	const n = pts.length, mx = pts.reduce((s, p) => s + p[0], 0) / n, my = pts.reduce((s, p) => s + p[1], 0) / n;
	let a = 0, b = 0, c = 0;
	for (const [x, y] of pts) { a += (x - mx) ** 2 / n; b += ((x - mx) * (y - my)) / n; c += (y - my) ** 2 / n; }
	return { pts, mx, my, a, b, c };
}
/** 점마다 그림자가 떨어지는 자리. 한가운데가 0 */
export function shadows(q: Cloud, deg: number): number[] {
	const x = Math.cos(deg * RAD), y = Math.sin(deg * RAD);
	return q.pts.map((p) => (p[0] - q.mx) * x + (p[1] - q.my) * y);
}
/** 점마다 직선에서 위아래로 벗어난 만큼. 곧추선 직선이면 잴 수 없다 */
export function misses(q: Cloud, deg: number): number[] {
	const t = Math.tan(deg * RAD);
	return q.pts.map((p) => p[1] - q.my - t * (p[0] - q.mx));
}
const meanSq = (v: readonly number[]) => v.reduce((s, x) => s + x * x, 0) / v.length;
/** 그림자가 퍼진 정도(분산) */
export const spread = (q: Cloud, deg: number) => meanSq(shadows(q, deg));
/** 위아래로 벗어난 만큼을 제곱한 것의 평균 */
export const missed = (q: Cloud, deg: number) => meanSq(misses(q, deg));
/** 어느 방향으로 재든 (그림자의 퍼진 정도) + (직선까지 거리 제곱의 평균) 은 이 값이다 */
export const whole = (q: Cloud) => q.a + q.c;
/** 그림자가 가장 넓게 퍼지는 방향 (주성분) */
export const widest = (q: Cloud) => wrap(Math.atan2(2 * q.b, q.a - q.c) / 2 / RAD);
/** 위아래로 벗어난 만큼이 가장 작은 방향 (회귀 직선) */
export const fitted = (q: Cloud) => wrap(Math.atan2(q.b, q.a) / RAD);

/**
 * 방향을 저절로 돌리는 한 걸음. 방향 u 에 공분산을 곱한 것을 조금 더하고 길이를 1로 맞춘다: u ← u + 조금·C·u.
 * 많이 퍼진 쪽이 더 길게 늘어나므로 그쪽으로 돌아간다. 방향 여러 개(axes)를 한꺼번에 돌릴 때는 앞의 것과 직각이 되게 다듬는다.
 */
export function turn(C: ArrayLike<number>, axes: readonly ArrayLike<number>[], rate: number): Float64Array[] {
	const d = axes[0].length, out: Float64Array[] = [];
	for (const u of axes) {
		const w = new Float64Array(d);
		for (let i = 0; i < d; i++) { let s = 0; for (let j = 0; j < d; j++) s += C[i * d + j] * u[j]; w[i] = u[i] + rate * s; }
		for (const v of out) { let s = 0; for (let i = 0; i < d; i++) s += w[i] * v[i]; for (let i = 0; i < d; i++) w[i] -= s * v[i]; }
		const L = Math.sqrt(w.reduce((s, x) => s + x * x, 0)) || 1;
		out.push(w.map((x) => x / L));
	}
	return out;
}
/** 방향 하나에 퍼진 정도: uᵀ·C·u */
export function along(C: ArrayLike<number>, u: ArrayLike<number>): number {
	const d = u.length; let s = 0;
	for (let i = 0; i < d; i++) for (let j = 0; j < d; j++) s += u[i] * C[i * d + j] * u[j];
	return s;
}
/** 숫자 하나만 보고 두 무리를 가를 때 가장 많이 맞는 수. 기준을 어디에 두면 좋을지 모두 해 본다 */
export function split(v: readonly number[], mine: readonly boolean[]): number {
	const at = [...v.keys()].sort((a, b) => v[a] - v[b]), n1 = mine.filter(Boolean).length, n0 = v.length - n1;
	let l1 = 0, best = Math.max(n1, n0);
	at.forEach((i, k) => { if (mine[i]) l1++; const l0 = k + 1 - l1; if (k + 1 < at.length && v[at[k + 1]] === v[i]) return; best = Math.max(best, l1 + n0 - l0, l0 + n1 - l1); });
	return best;
}
