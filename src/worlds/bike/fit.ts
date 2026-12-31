/* 최소제곱으로 직선과 다항식 곡선을 맞춘다. 화면 없이 쓰는 순수 함수.
   기온은 toZ 로 −1…1 사이로 바꾸어 넣는다. 큰 수를 아홉 번 곱하면 셈이 부정확해지기 때문이고, 답은 바뀌지 않는다. */
import { toZ } from '../../data/bike-fit.ts';
import type { Ride } from './days.ts';

export { toZ } from '../../data/bike-fit.ts';

/** 직선 a + b·기온 */
export interface Line { a: number; b: number }
export function bestLine(days: readonly Ride[]): Line {
	let mx = 0, my = 0, xy = 0, xx = 0;
	for (const d of days) { mx += d.temp / days.length; my += d.count / days.length; }
	for (const d of days) { xy += (d.temp - mx) * (d.count - my); xx += (d.temp - mx) ** 2; }
	const b = xx > 0 ? xy / xx : 0;
	return { a: my - b * mx, b };
}
/** 위아래로 어긋난 만큼을 제곱해서 모두 더한 값 (회²) */
export const squares = (days: readonly Ride[], f: (temp: number) => number) => { let s = 0; for (const d of days) s += (d.count - f(d.temp)) ** 2; return s; };
/** 한 날에 어긋난 정도: 제곱을 평균 내고 제곱근을 씌운 값 (회) */
export const rmse = (days: readonly Ride[], f: (temp: number) => number) => Math.sqrt(squares(days, f) / days.length);

/** 한 번에 맞춘 0차부터 top 차까지의 곡선 */
export interface Curves {
	top: number;
	/** d차 곡선이 기온 temp 에서 내는 예측 */
	at(temp: number, d: number): number;
	/** 0차부터 top 차까지의 예측을 한꺼번에 */
	all(temp: number): number[];
	/** d차 곡선의 계수. w[0] + w[1]·z + w[2]·z² + …, z = toZ(기온) */
	weights(d: number): number[];
}
/** 다항식 맞춤. 배우는 날들 위에서 서로 직교하는 다항식 p₀, p₁, …을 차례로 만들면(포사이스의 방법)
    차수를 하나 올릴 때 앞의 계수가 바뀌지 않아 모든 차수를 한 번에 정확하게 구한다. */
export function fitCurves(days: readonly Ride[], top: number): Curves {
	const n = days.length, z = days.map((d) => toZ(d.temp)), r = days.map((d) => d.count);
	const A: number[] = [], B: number[] = [], C: number[] = [];
	let p: number[] = new Array(n).fill(1), q: number[] = new Array(n).fill(0), size = n;
	for (let k = 0; k <= top; k++) {
		/* 서로 다른 기온이 k 개뿐이면 k 차 항은 정할 수 없다. 0으로 둔다 */
		if (k >= n || size < 1e-18) { A.push(0); B.push(0); C.push(0); continue; }
		let c = 0, a = 0;
		for (let i = 0; i < n; i++) { c += r[i] * p[i]; a += z[i] * p[i] * p[i]; }
		c /= size; a /= size;
		for (let i = 0; i < n; i++) r[i] -= c * p[i];
		C.push(c); A.push(a);
		const b = B.length ? B[B.length - 1] : 0;
		const next = p.map((v, i) => (z[i] - a) * v - b * q[i]);
		let s = 0;
		for (const v of next) s += v * v;
		B.push(s / size); q = p; p = next; size = s;
	}
	const all = (temp: number) => {
		const x = toZ(temp), out: number[] = [];
		let u = 1, v = 0, y = 0;
		for (let k = 0; k <= top; k++) { y += C[k] * u; out.push(y); const w = (x - A[k]) * u - (k ? B[k - 1] : 0) * v; v = u; u = w; }
		return out;
	};
	return {
		top, all,
		at: (temp, d) => all(temp)[d],
		weights(d) {
			const w: number[] = new Array(d + 1).fill(0);
			let u = [1], v: number[] = [];
			for (let k = 0; k <= d; k++) {
				u.forEach((c, i) => (w[i] += C[k] * c));
				const next = new Array(k + 2).fill(0);
				u.forEach((c, i) => { next[i + 1] += c; next[i] -= A[k] * c; });
				v.forEach((c, i) => (next[i] -= (k ? B[k - 1] : 0) * c));
				v = u; u = next;
			}
			return w;
		}
	};
}
/** 차수마다의 어긋난 정도(회). out[d] */
export function errors(c: Curves, days: readonly Ride[]): number[] {
	const s = new Array(c.top + 1).fill(0);
	for (const d of days) c.all(d.temp).forEach((v, k) => (s[k] += (d.count - v) ** 2));
	return s.map((v) => Math.sqrt(v / days.length));
}
