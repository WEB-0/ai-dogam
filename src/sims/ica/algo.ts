/*
  ICA. 두 마이크에 섞여 들어온 물결 두 줄만 보고, 따로 난 두 소리를 되찾는다.
    hear  방에서 듣기. 거리에 반비례하는 크기로 두 소리를 더하고, 마이크 저마다의 작은 잡음을 얹는다.
          echo 를 켜면 멀수록 늦게 닿는 것과 벽에서 되돌아온 것까지 더한다
    ica   펴기: 점들이 어느 쪽으로나 고르게 퍼지게 한다. 퍼진 정도를 적은 2×2 표의 −1/2 제곱을 곱한다
          돌리기: 두 축에 비친 값이 가장 뾰족해질 때까지 돌린다. scikit-learn 의 FastICA(fun='cube')와 같은 셈이다
  ica 에는 섞인 물결만 넘긴다. parts 와 owners 는 맞게 나누었는지 사람에게 보여 주는 데만 쓴다.
*/
import { rng } from '../../kit/rng.ts';
import { RATE } from '../../worlds/sound/dsp.ts';

export type Pair<T> = readonly [T, T];
export interface Point { x: number; y: number }
/** 2×2 표. 윗줄 둘, 아랫줄 둘 */
export type Mat2 = readonly [number, number, number, number];
/** 두 값이 함께 퍼진 정도: x끼리, x와 y, y끼리 곱한 값의 평균 */
export type Sym = readonly [number, number, number];

/** 방 한 변의 길이(m)와, 두 소리가 나는 자리 */
export const ROOM = 4, SPOTS: Pair<Point> = [{ x: 0.9, y: 3.1 }, { x: 3.1, y: 3.1 }];
/** 마이크 둘을 놓는 자리: 처음, 둘 다 첫째 소리 곁, 두 소리의 한가운데 줄 */
export const HOME: Pair<Point> = [{ x: 1, y: 2.2 }, { x: 2.3, y: 1.6 }], CLOSE: Pair<Point> = [{ x: 0.6, y: 2.3 }, { x: 1.5, y: 2.2 }], MIDDLE: Pair<Point> = [{ x: 2, y: 2.4 }, { x: 2, y: 1 }];
/** 마이크의 잡음. 1 m 앞에서 들은 소리의 1% */
export const HISS = 0.01;
/** 소리의 빠르기(m/s), 벽에서 한 번 되돌아올 때 남는 크기, 몇 번 되돌아온 것까지 셀지 */
export const SPEED = 340, BOUNCE = 0.6, TIMES = 4;
/** 섞인 물결의 가장 큰 값. 녹음기처럼 마이크마다 크기를 맞춘다 */
export const PEAK = 0.92;

/* ---------- 소리 ---------- */
/** 평균 0, 퍼진 정도 1 로 맞춘다. 두 소리가 같은 크기로 나게 한다 */
export function unit(x: ArrayLike<number>): Float32Array {
	let m = 0, v = 0;
	for (let i = 0; i < x.length; i++) m += x[i];
	m /= x.length;
	for (let i = 0; i < x.length; i++) v += (x[i] - m) ** 2;
	return Float32Array.from(x, (q) => (q - m) / Math.sqrt(v / x.length));
}
const hiss = (seed: number) => { const r = rng(seed); return Float64Array.from({ length: RATE }, () => r.normal()); };
/** 빗소리(높은 쉬 소리)와 폭포 소리(낮은 쏴 소리). 어느 쪽이나 값이 종 모양(정규분포)으로 퍼지는 잡음이다. 앞 값의 절반을 빼 가면 높은 소리만, 더해 가면 낮은 소리만 남는다 */
const drone = (seed: number, keep: number) => { let y = 0; return unit(hiss(seed).map((v) => (y = keep * y + v))); };
export const rain = (seed = 567) => drone(seed, -0.5), falls = (seed = 568) => drone(seed, 0.5);
/** 소리를 sec 초 뒤로 민다 */
export function later(x: Float32Array, sec: number): Float32Array { const k = Math.round(sec * RATE), o = new Float32Array(x.length); o.set(x.subarray(0, x.length - k), k); return o; }
/** 때마다 어느 소리가 들리는가. 0 함께 또는 둘 다 조용함, 1 첫째 소리만, 2 둘째 소리만 (다른 쪽보다 times 배 넘게 클 때) */
export function owners([a, b]: Pair<Float32Array>, times = 15, half = 48): Uint8Array {
	const loud = (x: Float32Array) => { const o = new Float64Array(x.length); let s = 0; for (let i = -half; i < x.length; i++) { if (i + half < x.length) s += x[i + half] ** 2; if (i - half > 0) s -= x[i - half - 1] ** 2; if (i >= 0) o[i] = Math.sqrt(Math.max(0, s) / (2 * half + 1)); } return o; };
	const p = loud(a), q = loud(b);
	return Uint8Array.from(p, (v, i) => (v > times * q[i] ? 1 : q[i] > times * v ? 2 : 0));
}

/* ---------- 방 ---------- */
export const far = (p: Point, q: Point) => Math.sqrt((p.x - q.x) ** 2 + (p.y - q.y) ** 2);
/** p 에서 듣는 두 소리 가운데 첫째 소리의 몫(0…1). 소리는 멀어질수록 거리에 반비례해 작아진다 */
export function share(p: Point): number { const a = far(p, SPOTS[0]), b = far(p, SPOTS[1]); return b / (a + b); }
/** 첫째 소리의 몫이 h 로 똑같은 자리들. 두 소리까지 거리의 비가 같은 점을 모으면 원이 된다. 반반이면 가운데의 곧은 줄(null) */
export function ring(h: number): { x: number; y: number; r: number } | null {
	const [a, b] = SPOTS, k = (h / (1 - h)) ** 2;
	return Math.abs(k - 1) < 2e-3 ? null : { x: (k * a.x - b.x) / (k - 1), y: (k * a.y - b.y) / (k - 1), r: (Math.sqrt(k) * far(a, b)) / Math.abs(k - 1) };
}
/** p 에서 가장 가까운, 첫째 소리의 몫이 h 인 자리 */
export function onto(p: Point, h: number): Point {
	const c = ring(h);
	if (!c) return { x: (SPOTS[0].x + SPOTS[1].x) / 2, y: p.y };
	const d = far(p, c) || 1;
	return { x: c.x + ((p.x - c.x) * c.r) / d, y: c.y + ((p.y - c.y) * c.r) / d };
}

/* 벽에서 되돌아온 소리는, 벽 너머에 거울처럼 놓인 자리에서 온 소리와 같다 */
function mirrors(p: Point): [Point, number][] {
	const at = (k: number, v: number) => k * ROOM + (k % 2 ? ROOM - v : v), out: [Point, number][] = [];
	for (let i = -TIMES; i <= TIMES; i++) for (let j = -TIMES; j <= TIMES; j++) { const n = Math.abs(i) + Math.abs(j); if (n <= TIMES) out.push([{ x: at(i, p.x), y: at(j, p.y) }, BOUNCE ** n]); }
	return out;
}
function reach(s: Float32Array, from: Point, to: Point, echo: boolean): Float64Array {
	const out = new Float64Array(s.length);
	for (const [q, g] of echo ? mirrors(from) : [[from, 1] as const]) {
		const d = far(q, to), late = echo ? Math.round((d / SPEED) * RATE) : 0, k = g / d;
		for (let i = late; i < s.length; i++) out[i] += k * s[i - late];
	}
	return out;
}
export interface Heard {
	/** 두 마이크에 들어온 물결 */
	x: Pair<Float32Array>;
	/** 첫째 소리, 둘째 소리, 잡음만 들었을 때 두 마이크의 값이 퍼진 정도 */
	parts: readonly [Sym, Sym, Sym];
}
const own = [hiss(11), hiss(12)].map((n) => n.map((v) => v * HISS));
/** 마이크 하나에 들어온 것: 첫째 소리, 둘째 소리, 잡음과, 셋을 더해 크기를 맞춘 물결 */
interface Ear { src: Pair<Float32Array>; at: Point; echo: boolean; raw: readonly Float64Array[]; g: number; x: Float32Array }
/* 마이크마다 마지막으로 셈한 것을 적어 둔다. 하나를 끄는 동안 다른 하나는 다시 셈하지 않는다 */
const ears: (Ear | undefined)[] = [];
function ear(src: Pair<Float32Array>, m: 0 | 1, at: Point, echo: boolean): Ear {
	const old = ears[m];
	if (old && old.src[0] === src[0] && old.src[1] === src[1] && old.at.x === at.x && old.at.y === at.y && old.echo === echo) return old;
	const p = reach(src[0], SPOTS[0], at, echo), q = reach(src[1], SPOTS[1], at, echo), r = own[m], n = p.length, x = new Float32Array(n);
	let top = 1e-9;
	for (let i = 0; i < n; i++) { x[i] = p[i] + q[i] + r[i]; const v = Math.abs(x[i]); if (v > top) top = v; }
	const g = PEAK / top;
	for (let i = 0; i < n; i++) x[i] *= g;
	return (ears[m] = { src, at, echo, raw: [p, q, r], g, x });
}
/** 두 마이크로 듣는다. 돌려준 물결은 고치지 않는다 */
export function hear(src: Pair<Float32Array>, mics: Pair<Point>, echo = false): Heard {
	const one = ear(src, 0, mics[0], echo), two = ear(src, 1, mics[1], echo), n = src[0].length;
	const part = (k: number): Sym => { const p = one.raw[k], q = two.raw[k]; let a = 0, b = 0, d = 0; for (let i = 0; i < n; i++) { a += p[i] * p[i]; b += p[i] * q[i]; d += q[i] * q[i]; } return [(a * one.g * one.g) / n, (b * one.g * two.g) / n, (d * two.g * two.g) / n]; };
	return { x: [one.x, two.x], parts: [part(0), part(1), part(2)] };
}
/** 두 마이크의 값에 a, b 를 곱해 더한 물결에서 첫째 소리, 둘째 소리, 잡음이 차지하는 몫. 모두 더하면 1 */
export function made(a: number, b: number, parts: Heard['parts']): [number, number, number] {
	const v = parts.map(([p, q, r]) => Math.sqrt(Math.max(0, a * a * p + 2 * a * b * q + b * b * r))), all = v[0] + v[1] + v[2] || 1;
	return [v[0] / all, v[1] / all, v[2] / all];
}

/* ---------- 나누기 ---------- */
export const mul = (A: Mat2, B: Mat2): Mat2 => [A[0] * B[0] + A[1] * B[2], A[0] * B[1] + A[1] * B[3], A[2] * B[0] + A[3] * B[2], A[2] * B[1] + A[3] * B[3]];
export const inv = ([a, b, c, d]: Mat2): Mat2 => { const k = a * d - b * c; return [d / k, -b / k, -c / k, a / k]; };
/** 점들을 시계 방향으로 deg 도 돌린다(축을 시계 반대 방향으로 돌리는 것과 같다) */
export const spin = (deg: number): Mat2 => { const t = (deg * Math.PI) / 180; return [Math.cos(t), Math.sin(t), -Math.sin(t), Math.cos(t)]; };
/** 대칭 2×2 표의 −1/2 제곱 */
function invRoot([a, b, d]: Sym): Mat2 { const r = Math.sqrt(a * d - b * b), k = r * Math.sqrt(a + d + 2 * r); return [(d + r) / k, -b / k, -b / k, (a + r) / k]; }

export interface Unmixed {
	mean: Pair<number>;
	/** 펴기: 섞인 값에 곱하면 어느 쪽으로나 퍼진 정도가 1 이 되는 표 */
	V: Mat2;
	/** 돌린 각도(도). 첫 값은 0(펴기만 한 것), 마지막 값이 답 */
	path: number[];
	/** 펴고 돌리기를 합친 표. 섞인 값에 곱하면 나눈 값이 된다 */
	M: Mat2;
	/** 편 값 z 의 네제곱 평균들: z₁⁴, z₁³z₂, z₁²z₂², z₁z₂³, z₂⁴ */
	m: readonly [number, number, number, number, number];
}
/** 섞인 물결 두 줄 → 나누는 표. tol 은 scikit-learn 과 같은 뜻이고, 1e-6 이면 축이 0.08도 안쪽으로 움직일 때 멈춘다 */
export function ica([x, y]: Pair<Float32Array>, tol = 1e-6, max = 60): Unmixed {
	const n = x.length;
	let mx = 0, my = 0, a = 0, b = 0, d = 0;
	for (let i = 0; i < n; i++) { mx += x[i]; my += y[i]; }
	mx /= n; my /= n;
	for (let i = 0; i < n; i++) { const p = x[i] - mx, q = y[i] - my; a += p * p; b += p * q; d += q * q; }
	const V = invRoot([a / n, b / n, d / n]);
	let e = 0, f = 0, g = 0, h = 0, k = 0;
	for (let i = 0; i < n; i++) { const p = x[i] - mx, q = y[i] - my, u = V[0] * p + V[1] * q, v = V[2] * p + V[3] * q, uu = u * u, vv = v * v, uv = u * v; e += uu * uu; f += uu * uv; g += uv * uv; h += uv * vv; k += vv * vv; }
	const m = [e / n, f / n, g / n, h / n, k / n] as const;
	/* 축 w 를 평균((w·z)³z) − 3w 로 바꾸고, 두 축이 다시 직각이 되게 고르게 나누어 고친다. 더하고 곱하고 제곱근만 쓰므로 어느 브라우저에서나 같은 값이 나온다 */
	const next = (p: number, q: number) => [p * p * p * m[0] + 3 * p * p * q * m[1] + 3 * p * q * q * m[2] + q * q * q * m[3] - 3 * p, p * p * p * m[1] + 3 * p * p * q * m[2] + 3 * p * q * q * m[3] + q * q * q * m[4] - 3 * q];
	let c = 1, s = 0, deg = 0; const path = [0];
	for (let t = 0; t < max; t++) {
		const [p, q] = next(c, s), [u, v] = next(-s, c), G = invRoot([p * p + q * q, p * u + q * v, u * u + v * v]);
		let c1 = G[0] * p + G[1] * u, s1 = G[0] * q + G[1] * v;
		const turn = c * c1 + s * s1;
		if (turn < 0) { c1 = -c1; s1 = -s1; }
		const still = 1 - Math.abs(turn) < tol;
		/* 두 마이크가 한자리에 있으면 펴기만 해도 축이 가장 덜 뾰족한 각도에 놓인다. 거기서는 어느 쪽으로도 움직이지 않으므로, 한 번 비스듬히(16도쯤) 돌려놓고 다시 찾는다 */
		if (still && !t && pointed(m, 45)[0] + pointed(m, 45)[1] > pointed(m, 0)[0] + pointed(m, 0)[1] + 0.1) { c1 = 0.96; s1 = 0.28; }
		else if (still) t = max;
		deg += (Math.atan2(c * s1 - s * c1, c * c1 + s * s1) * 180) / Math.PI; path.push(deg); c = c1; s = s1;
	}
	/* 축은 순서도 앞뒤도 없으므로 90도씩 돌려도 같은 답이다. 덜 돌아간 쪽을 고르고, 거쳐 온 각도도 거기에 맞춘다 */
	const back = Math.abs(deg) < 48 ? 0 : Math.round(deg / 90), end = deg - 90 * back;
	for (let i = 0; i < Math.abs(back); i++) [c, s] = back > 0 ? [s, -c] : [-s, c];
	return { mean: [mx, my], V, path: path.map((v, i) => (i ? v - 90 * Math.round((v - end) / 90) : 0)), M: mul([c, s, -s, c], V), m };
}
/** 섞인 물결에 표를 곱한다 */
export function apply([x, y]: Pair<Float32Array>, M: Mat2, [mx, my]: Pair<number> = [0, 0]): Pair<Float32Array> {
	const p = new Float32Array(x.length), q = new Float32Array(x.length);
	for (let i = 0; i < x.length; i++) { const u = x[i] - mx, v = y[i] - my; p[i] = M[0] * u + M[1] * v; q[i] = M[2] * u + M[3] * v; }
	return [p, q];
}
/** 편 점들을 deg 도 돌렸을 때 두 축에 비친 값이 저마다 얼마나 뾰족한가(첨도: 네제곱의 평균 − 3). 종 모양이면 0 */
export function pointed(m: Unmixed['m'], deg: number): Pair<number> {
	const t = (deg * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t), f = (p: number, q: number) => p ** 4 * m[0] + 4 * p ** 3 * q * m[1] + 6 * p * p * q * q * m[2] + 4 * p * q ** 3 * m[3] + q ** 4 * m[4] - 3;
	return [f(c, s), f(-s, c)];
}
