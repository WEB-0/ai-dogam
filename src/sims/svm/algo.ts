/* 서포트 벡터 머신. 두 무리(+1, −1) 사이에 가장 넓은 길을 낸다.
     ½|w|² + C × (길 안으로 들어온 만큼의 합) 을 가장 작게.
   풀이는 두 점의 몫(α)을 짝지어 조금씩 고치는 SMO 이고, 고칠 짝은 libsvm 과 같은 방법으로 고른다.
   γ 가 0 이면 곧은 길, 0 보다 크면 가까운 정도 exp(−γ·거리²) 로 재는 휜 길이다. */
import { rng } from '../../kit/rng.ts';

/** 무리마다 each 마리씩 고른다. 씨앗 187 은 두 종 사이가 넓게 비어 있는 40마리를 고른다 */
export function sample<T>(groups: readonly (readonly T[])[], each = 20, seed = 187): T[] {
	const r = rng(seed);
	return groups.flatMap((g) => r.shuffle([...g]).slice(0, each));
}
export interface Dots { x: Float64Array; y: Float64Array; /** 어느 무리 +1 | −1 */ s: Int8Array; n: number }
export function dots(rows: readonly (readonly [number, number, 1 | -1])[]): Dots {
	return { x: Float64Array.from(rows, (r) => r[0]), y: Float64Array.from(rows, (r) => r[1]), s: Int8Array.from(rows, (r) => r[2]), n: rows.length };
}

export interface Street {
	/** 점마다 길에 쓰는 힘. 0 이면 길과 상관없는 점, C 면 길 안에 들어와 봐준 점 */ a: Float64Array;
	/** 곧은 길의 방향. 휜 길이면 [0, 0] */ w: [number, number]; b: number; C: number; gamma: number; dots: Dots; turns: number;
}
export function solve(d: Dots, C: number, gamma = 0, tol = 1e-5): Street {
	const { n, s } = d;
	let mx = 0, my = 0;
	for (let i = 0; i < n; i++) { mx += d.x[i] / n; my += d.y[i] / n; }
	const X = d.x.map((v) => v - mx), Y = d.y.map((v) => v - my); // 가운데로 옮겨 셈하면 반올림이 덜 쌓인다
	const K = new Float64Array(n * n);
	for (let i = 0; i < n; i++) for (let j = i; j < n; j++) K[i * n + j] = K[j * n + i] = gamma ? Math.exp(-gamma * ((X[i] - X[j]) ** 2 + (Y[i] - Y[j]) ** 2)) : X[i] * X[j] + Y[i] * Y[j];
	const a = new Float64Array(n), G = new Float64Array(n).fill(-1); // G: 저마다 힘을 조금 늘리면 값이 얼마나 바뀌는가
	const up = (t: number) => (s[t] > 0 ? a[t] < C : a[t] > 0), low = (t: number) => (s[t] > 0 ? a[t] > 0 : a[t] < C);
	let turns = 0;
	for (; turns < 300000; turns++) {
		let i = -1, j = -1, hi = -Infinity, lo = Infinity, best = Infinity;
		for (let t = 0; t < n; t++) if (up(t) && -s[t] * G[t] >= hi) { hi = -s[t] * G[t]; i = t; }
		for (let t = 0; t < n; t++) if (low(t)) {
			const v = -s[t] * G[t], gap = hi - v;
			if (v < lo) lo = v;
			if (gap > 0) { const q = Math.max(1e-12, K[i * n + i] + K[t * n + t] - 2 * K[i * n + t]), o = (-gap * gap) / q; if (o <= best) { best = o; j = t; } }
		}
		if (i < 0 || j < 0 || hi - lo < tol) break;
		/* 두 점의 몫을 함께 옮긴다. 0 과 C 를 넘지 않게 자른다 */
		const q = Math.max(1e-12, K[i * n + i] + K[j * n + j] - 2 * K[i * n + j]), ai = a[i], aj = a[j];
		if (s[i] !== s[j]) {
			const t = (-G[i] - G[j]) / q, gap = ai - aj; a[i] += t; a[j] += t;
			if (gap > 0) { if (a[j] < 0) { a[j] = 0; a[i] = gap; } } else if (a[i] < 0) { a[i] = 0; a[j] = -gap; }
			if (gap > 0) { if (a[i] > C) { a[i] = C; a[j] = C - gap; } } else if (a[j] > C) { a[j] = C; a[i] = C + gap; }
		} else {
			const t = (G[i] - G[j]) / q, total = ai + aj; a[i] -= t; a[j] += t;
			if (total > C) { if (a[i] > C) { a[i] = C; a[j] = total - C; } } else if (a[j] < 0) { a[j] = 0; a[i] = total; }
			if (total > C) { if (a[j] > C) { a[j] = C; a[i] = total - C; } } else if (a[i] < 0) { a[i] = 0; a[j] = total; }
		}
		const di = (a[i] - ai) * s[i], dj = (a[j] - aj) * s[j];
		for (let t = 0; t < n; t++) G[t] += s[t] * (K[i * n + t] * di + K[j * n + t] * dj);
	}
	/* 경계의 자리. 길가에 딱 닿은 점들의 평균 */
	let sum = 0, free = 0, hi = Infinity, lo = -Infinity;
	for (let t = 0; t < n; t++) {
		const v = s[t] * G[t];
		if (a[t] > 0 && a[t] < C) { sum += v; free++; }
		else if ((a[t] >= C) === s[t] < 0) hi = Math.min(hi, v);
		else lo = Math.max(lo, v);
	}
	let b = -(free ? sum / free : (hi + lo) / 2), u = 0, v = 0;
	if (!gamma) { for (let t = 0; t < n; t++) { u += a[t] * s[t] * X[t]; v += a[t] * s[t] * Y[t]; } b -= u * mx + v * my; }
	return { a, w: [u, v], b, C, gamma, dots: d, turns };
}

/** 경계에서 얼마나 어느 쪽에 있는가. 0 이 경계, ±1 이 길의 두 가장자리 */
export function scorer(m: Street): (x: number, y: number) => number {
	if (!m.gamma) { const [u, v] = m.w, b = m.b; return (x, y) => u * x + v * y + b; }
	const at = Array.from(m.a, (v, i) => i).filter((i) => m.a[i] > 0), n = at.length, X = Float64Array.from(at, (i) => m.dots.x[i]), Y = Float64Array.from(at, (i) => m.dots.y[i]), W = Float64Array.from(at, (i) => m.a[i] * m.dots.s[i]), g = m.gamma, b = m.b;
	return (x, y) => { let t = b; for (let k = 0; k < n; k++) { const p = x - X[k], q = y - Y[k]; t += W[k] * Math.exp(-g * (p * p + q * q)); } return t; };
}
/** 곧은 길의 폭 */
export const width = (m: Street) => 2 / Math.hypot(m.w[0], m.w[1]);
/** 길을 정하는 점(서포트 벡터) */
export const holds = (m: Street, i: number) => m.a[i] > 1e-7 * m.C;
