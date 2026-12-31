/* 벌점을 매기는 최소제곱: 릿지와 라쏘. 화면 없이 쓰는 순수 함수.
     릿지  Σ(실제 − 답)² + λ Σ w²
     라쏘  Σ(실제 − 답)² + λ Σ |w|
   항은 z, z², …, z⁹ (z = toZ(기온)) 이고 배우는 날들에서 평균 0, 표준편차 1이 되도록 맞춘다(표준화).
   대여 수는 1만 회를 1로 센다. 그래야 λ가 읽기 좋은 크기가 된다. 늘 더하는 값 w₀ 에는 벌점을 매기지 않는다. */
import { solve } from '../../kit/math.ts';
import type { Ride } from '../../worlds/bike/days.ts';
import { fitCurves, toZ } from '../../worlds/bike/fit.ts';

export const UNIT = 10000, TERMS = 9;
export type Kind = 'ridge' | 'lasso';

export interface Terms {
	days: readonly Ride[];
	/** 항마다의 평균과 표준편차 (배우는 날에서) */
	mid: number[]; sd: number[];
	/** 표준화한 항끼리 곱해 더한 표 XᵀX, 대여 수와 곱해 더한 값 Xᵀy (y 는 평균을 뺀 것) */
	G: number[][]; c: number[];
	/** 대여 수의 평균 (만 회) */
	base: number;
}
const powers = (temp: number) => { const z = toZ(temp), out: number[] = []; for (let j = 1, p = z; j <= TERMS; j++, p *= z) out.push(p); return out; };

export function terms(days: readonly Ride[]): Terms {
	const n = days.length, P = days.map((d) => powers(d.temp)), base = days.reduce((s, d) => s + d.count, 0) / n / UNIT;
	const mid = P[0].map((_, j) => P.reduce((s, p) => s + p[j], 0) / n);
	const sd = mid.map((m, j) => Math.sqrt(P.reduce((s, p) => s + (p[j] - m) ** 2, 0) / n));
	const X = P.map((p) => p.map((v, j) => (v - mid[j]) / sd[j]));
	const G = mid.map((_, a) => mid.map((_, b) => X.reduce((s, x) => s + x[a] * x[b], 0)));
	const c = mid.map((_, a) => X.reduce((s, x, i) => s + x[a] * (days[i].count / UNIT - base), 0));
	return { days, mid, sd, G, c, base };
}
/** 벌점이 없을 때. 다항회귀의 9차 곡선과 같은 곡선이다 */
export function free(t: Terms): number[] { return fitCurves(t.days, TERMS).weights(TERMS).slice(1).map((v, j) => (v * t.sd[j]) / UNIT); }

export function ridge(t: Terms, lam: number): number[] {
	return lam > 0 ? solve(t.G.map((r, a) => r.map((v, b) => (a === b ? v + lam : v))), t.c) : free(t);
}

/** λ가 from 이하일 때(다음 마디까지) 0이 아닌 항과 그 부호 */
export interface Stretch { from: number; on: number[]; sign: number[] }
/** 라쏘의 답은 λ를 줄여 가면 꺾인 직선을 따라 움직인다. 꺾이는 자리를 하나씩 정확하게 따라간다.
    0이던 항이 살아나거나 살아 있던 항이 0이 되는 순간이 꺾이는 자리다 (에프론 등, 2004). */
export function lassoPath(t: Terms, floor = 1e-5): Stretch[] {
	const { G, c } = t, p = c.length, out: Stretch[] = [];
	/* 안에서는 Σ(…)²/2 + μ Σ|w| 로 셈한다. μ = λ/2 */
	let mu = Math.max(...c.map(Math.abs));
	const k0 = c.findIndex((v) => Math.abs(v) === mu);
	let on = [k0], sign = [Math.sign(c[k0])], gone = -1;
	for (let guard = 0; guard < 400 && mu > floor / 2; guard++) {
		out.push({ from: 2 * mu, on: [...on], sign: [...sign] });
		const w = weightsAt(t, on, sign, mu), d = solve(on.map((a) => on.map((b) => G[a][b])), sign);
		let step = mu, what = -1, leave = false, s = 0;
		on.forEach((_, i) => { const q = -w[i] / d[i]; if (q > 1e-12 && q < step) { step = q; what = i; leave = true; } });
		for (let j = 0; j < p; j++) {
			if (on.includes(j)) continue;
			let r = c[j], a = 0;
			on.forEach((b, i) => { r -= G[j][b] * w[i]; a += G[j][b] * d[i]; });
			for (const side of [1, -1]) {
				const q = (mu - side * r) / (1 - side * a);
				/* 방금 0이 된 항은 그 자리에서 바로 되살리지 않는다 */
				if (q > (j === gone ? 1e-9 * mu + 1e-12 : 1e-14) && q < step) { step = q; what = j; leave = false; s = side; }
			}
		}
		if (what < 0) break;
		mu -= step; gone = -1;
		if (leave) { gone = on[what]; on = on.filter((_, i) => i !== what); sign = sign.filter((_, i) => i !== what); }
		else { on = [...on, what]; sign = [...sign, s]; }
	}
	return out;
}
const weightsAt = (t: Terms, on: readonly number[], sign: readonly number[], mu: number) => solve(on.map((a) => on.map((b) => t.G[a][b])), on.map((a, i) => t.c[a] - mu * sign[i]));

export function lasso(t: Terms, path: readonly Stretch[], lam: number): number[] {
	const w = new Array(t.c.length).fill(0);
	if (lam <= 0) return free(t);
	if (lam >= path[0].from) return w;
	let k = path.length - 1;
	while (path[k].from < lam) k--;
	const q = path[k];
	weightsAt(t, q.on, q.sign, lam / 2).forEach((v, i) => (w[q.on[i]] = v));
	return w;
}
/** 표준화한 계수(만 회)로 기온마다의 답(회)을 낸다 */
export function answer(t: Terms, w: readonly number[]): (temp: number) => number {
	const raw = w.map((v, j) => v / t.sd[j]), at0 = t.base - raw.reduce((s, v, j) => s + v * t.mid[j], 0);
	return (temp) => { const z = toZ(temp); let y = 0; for (let j = raw.length - 1; j >= 0; j--) y = (y + raw[j]) * z; return (at0 + y) * UNIT; };
}
/** 배우는 날에서 틀린 만큼을 제곱해 더한 값 (만 회를 1로) */
export const misfit = (t: Terms, w: readonly number[]) => { const f = answer(t, w); return t.days.reduce((s, d) => s + ((d.count - f(d.temp)) / UNIT) ** 2, 0); };
export const penalty = (kind: Kind, w: readonly number[]) => w.reduce((s, v) => s + (kind === 'ridge' ? v * v : Math.abs(v)), 0);
