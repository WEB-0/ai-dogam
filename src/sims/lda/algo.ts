/* 선형판별분석. 두 무리의 점을 비스듬한 벽에 비추어, ‘두 그림자 중심 사이의 거리 ÷ 무리 안에서 퍼진 정도’가
   가장 커지는 벽의 각도를 찾는다. 각도는 부리 길이 축에서 잰 도(°)이고 0–180° 면 모든 방향을 다 본다. */
import { rng } from '../../kit/rng.ts';

export interface Pair {
	x: Float64Array; y: Float64Array; /** 어느 무리인지 0 | 1 */ g: Uint8Array; n: number;
	/** 두 무리의 중심 */ m: readonly [readonly [number, number], readonly [number, number]];
	/** 무리 안에서 퍼진 모양 [길이의 분산, 함께 커지는 정도, 두께의 분산]. 두 무리를 마릿수대로 섞은 것 */
	s: readonly [number, number, number];
}
/** 점마다 [길이, 두께, 무리] */
export function pair(rows: readonly (readonly [number, number, number])[]): Pair {
	const n = rows.length, x = Float64Array.from(rows, (r) => r[0]), y = Float64Array.from(rows, (r) => r[1]), g = Uint8Array.from(rows, (r) => r[2]);
	const m: [number, number][] = [[0, 0], [0, 0]], c = [0, 0];
	for (let i = 0; i < n; i++) { m[g[i]][0] += x[i]; m[g[i]][1] += y[i]; c[g[i]]++; }
	m.forEach((v, k) => { v[0] /= c[k]; v[1] /= c[k]; });
	let a = 0, b = 0, d = 0;
	for (let i = 0; i < n; i++) { const u = x[i] - m[g[i]][0], v = y[i] - m[g[i]][1]; a += u * u; b += u * v; d += v * v; }
	return { x, y, g, n, m: [m[0], m[1]], s: [a / n, b / n, d / n] };
}

const RAD = Math.PI / 180;
const turn = (x: number, y: number) => (Math.atan2(y, x) / RAD + 180) % 180;
/** 벽을 따라가는 방향 */
export const along = (deg: number): [number, number] => [Math.cos(deg * RAD), Math.sin(deg * RAD)];

export interface Shadow { /** 두 그림자 중심 사이의 거리 */ gap: number; /** 무리 안에서 퍼진 정도(표준편차) */ wide: number; /** gap ÷ wide */ score: number; /** 두 중심의 한가운데 */ cut: number; /** 1번 무리가 놓인 쪽 */ side: 1 | -1 }
export function shadow(p: Pair, deg: number): Shadow {
	const [u, v] = along(deg), a = u * p.m[0][0] + v * p.m[0][1], b = u * p.m[1][0] + v * p.m[1][1];
	const wide = Math.sqrt(u * u * p.s[0] + 2 * u * v * p.s[1] + v * v * p.s[2]), gap = Math.abs(b - a);
	return { gap, wide, score: gap / wide, cut: (a + b) / 2, side: b >= a ? 1 : -1 };
}
/** 한가운데에서 둘로 나누었을 때 잘못 나뉘는 점 */
export function misses(p: Pair, deg: number): boolean[] {
	const [u, v] = along(deg), { cut, side } = shadow(p, deg);
	return Array.from(p.x, (x, i) => (side * (u * x + v * p.y[i] - cut) > 0 ? 1 : 0) !== p.g[i]);
}

/** LDA 가 고르는 벽. 퍼진 모양의 역행렬 × 두 중심의 차이 */
export function aim(p: Pair): { deg: number; w: [number, number] } {
	const [a, b, c] = p.s, dx = p.m[1][0] - p.m[0][0], dy = p.m[1][1] - p.m[0][1], det = a * c - b * b, w: [number, number] = [(c * dx - b * dy) / det, (a * dy - b * dx) / det];
	return { deg: turn(w[0], w[1]), w };
}
/** 두 중심을 잇는 방향 */
export const across = (p: Pair) => turn(p.m[1][0] - p.m[0][0], p.m[1][1] - p.m[0][1]);
/** 종을 가리지 않고 모든 점이 가장 넓게 퍼진 방향 */
export function widest(p: Pair) {
	let mx = 0, my = 0, a = 0, b = 0, c = 0;
	for (let i = 0; i < p.n; i++) { mx += p.x[i] / p.n; my += p.y[i] / p.n; }
	for (let i = 0; i < p.n; i++) { const u = p.x[i] - mx, v = p.y[i] - my; a += u * u; b += u * v; c += v * v; }
	return (Math.atan2(2 * b, a - c) / 2 / RAD + 180) % 180;
}

/** 벽에 떨어진 점들이 자리마다 모인 정도. 넓이는 언제나 1 이라 넓게 퍼지면 낮아진다 */
export function hump(z: ArrayLike<number>, at: ArrayLike<number>): Float64Array {
	const n = z.length, out = new Float64Array(at.length);
	let m = 0, s = 0;
	for (let i = 0; i < n; i++) m += z[i] / n;
	for (let i = 0; i < n; i++) s += (z[i] - m) ** 2 / n;
	const h = Math.max(1e-6, 0.85 * Math.sqrt(s) * n ** -0.2), c = 1 / (n * h * Math.sqrt(2 * Math.PI));
	for (let j = 0; j < out.length; j++) { let t = 0; for (let i = 0; i < n; i++) { const q = (at[j] - z[i]) / h; if (q > -4 && q < 4) t += Math.exp(-0.5 * q * q); } out[j] = c * t; }
	return out;
}

/** 중심과 마릿수는 그대로 두고, 어느 쪽으로나 똑같이 sd 만큼 퍼진 둥근 무리로 바꾼다 */
export function rounded(p: Pair, sd: number, seed = 1): [number, number, number][] {
	const r = rng(seed), out: [number, number, number][] = [];
	for (const k of [0, 1] as const) {
		const n = p.g.reduce((a, v) => a + (v === k ? 1 : 0), 0), q = Array.from({ length: n }, () => [r.normal(0, 1), r.normal(0, 1)]);
		/* 우연히 생긴 치우침을 없앤다: 평균 0, 두 방향의 분산 1, 서로 무관 */
		const mx = q.reduce((a, v) => a + v[0], 0) / n, my = q.reduce((a, v) => a + v[1], 0) / n;
		for (const v of q) { v[0] -= mx; v[1] -= my; }
		const a = Math.sqrt(q.reduce((t, v) => t + v[0] ** 2, 0) / n); for (const v of q) v[0] /= a;
		const b = q.reduce((t, v) => t + v[0] * v[1], 0) / n; for (const v of q) v[1] -= b * v[0];
		const c = Math.sqrt(q.reduce((t, v) => t + v[1] ** 2, 0) / n); for (const v of q) v[1] /= c;
		for (const v of q) out.push([p.m[k][0] + sd * v[0], p.m[k][1] + sd * v[1], k]);
	}
	return out;
}
