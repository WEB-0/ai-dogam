/*
  흩어진 점을 모아 만들 모양. GAN, 정규화 흐름, 확산 모델, 플로 매칭이 같은 모양을 두고 방법만 바꾼다.
  모양 하나는 작고 둥근 점무리(가우시안) 여러 개를 이어 붙인 것이다. 그래서 어느 자리에 점이 얼마나 빽빽해야 하는지 식으로 알 수 있고,
  배운 모델이 맞게 배웠는지를 그 식과 견줄 수 있다. 판은 가로세로 −3…3, 시작 잡음은 표준정규분포다.
*/
import { rng, type Rng } from '../../kit/rng.ts';

export type ShapeKey = 'ring' | 'moons' | 'heart' | 'moon';
export interface Shape {
	key: ShapeKey; name: string;
	/** 점무리마다 가운데 x, y, 퍼진 정도(표준편차), 몫 */
	x: Float64Array; y: Float64Array; s: Float64Array; w: Float64Array;
}
/** 점들. x, y 를 번갈아 적는다 */
export type Dots = Float64Array;
/** 판의 끝 */
export const R = 3;

function build(key: ShapeKey, name: string, parts: readonly (readonly [x: number, y: number, s: number, w: number])[]): Shape {
	const all = parts.reduce((a, p) => a + p[3], 0), col = (k: 0 | 1 | 2 | 3) => Float64Array.from(parts, (p) => p[k]);
	return { key, name, x: col(0), y: col(1), s: col(2), w: col(3).map((v) => v / all) };
}
/** 여덟 무리가 둥글게 선 고리. 0번이 오른쪽이고 반시계 방향으로 센다 */
const ring = () => build('ring', '여덟 무리', Array.from({ length: 8 }, (_, k) => { const a = (k * Math.PI) / 4; return [2 * Math.cos(a), 2 * Math.sin(a), 0.13, 1] as const; }));
/** 초승달 하나. 가운데가 두껍고 끝이 가늘다. turn 은 볼록한 쪽이 보는 방향(라디안) */
function crescent(cx: number, cy: number, r: number, turn: number, thick: number, half = 1.45, n = 60) {
	return Array.from({ length: n }, (_, i) => {
		const u = (2 * (i + 0.5)) / n - 1, a = turn + u * half, s = thick * (0.22 + 0.78 * Math.cos((u * Math.PI) / 2));
		return [cx + r * Math.cos(a), cy + r * Math.sin(a), s, s] as const;
	});
}
const moon = () => build('moon', '초승달', crescent(-0.95, 0.35, 2.05, -0.42, 0.24, 1.4));
const moons = () => build('moons', '초승달 둘', [...crescent(-0.75, -0.5, 1.6, Math.PI / 2, 0.15), ...crescent(0.75, 0.5, 1.6, -Math.PI / 2, 0.15)]);
/** 하트의 테두리. 같은 길이마다 점무리를 하나씩 놓는다 */
function heart(n = 120): Shape {
	const M = 4000, at = (i: number) => { const t = (2 * Math.PI * i) / M; return [0.135 * 16 * Math.sin(t) ** 3, 0.135 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t) + 2.2)] as const; };
	const cum = [0];
	for (let i = 1; i <= M; i++) { const a = at(i - 1), b = at(i); cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
	const parts: [number, number, number, number][] = [];
	for (let k = 0, i = 0; k < n; k++) { const d = ((k + 0.5) / n) * cum[M]; while (cum[i + 1] < d) i++; const p = at(i + (d - cum[i]) / (cum[i + 1] - cum[i])); parts.push([p[0], p[1], 0.085, 1]); }
	return build('heart', '하트', parts);
}
export const SHAPES: Record<ShapeKey, Shape> = { ring: ring(), moons: moons(), heart: heart(), moon: moon() };

/** 모양에서 점 n 개를 뽑는다. even 이면 몫대로 고루 나누어 뽑아 듬성듬성한 곳이 생기지 않게 한다 */
export function draw(shape: Shape, n: number, r: Rng, even = false): Dots {
	const { x, y, s, w } = shape, cum = new Float64Array(w.length), out = new Float64Array(2 * n);
	let c = 0;
	for (let k = 0; k < w.length; k++) cum[k] = c += w[k];
	const order = even ? r.shuffle(Array.from({ length: n }, (_, i) => i)) : null;
	for (let i = 0; i < n; i++) {
		const u = order ? (order[i] + r.next()) / n : r.next();
		let lo = 0, hi = w.length - 1;
		while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] > u) hi = m; else lo = m + 1; }
		out[2 * i] = x[lo] + r.normal(0, s[lo]); out[2 * i + 1] = y[lo] + r.normal(0, s[lo]);
	}
	return out;
}
/** 시작 잡음: 가운데가 빽빽하고 둥근 점구름 */
export function noise(n: number, seed: number): Dots { const r = rng(seed); return Float64Array.from({ length: 2 * n }, () => r.normal()); }

/** 모양에서 얼마나 떨어졌나. 가장 가까운 점무리의 퍼진 정도로 나눈 값이라, 3 안쪽이면 모양 위에 있다고 본다 (진짜 점은 100개에 99개가 이 안에 든다) */
export function away(shape: Shape, px: number, py: number): number {
	let best = Infinity;
	for (let k = 0; k < shape.x.length; k++) { const a = px - shape.x[k], b = py - shape.y[k], d = (a * a + b * b) / (shape.s[k] * shape.s[k]); if (d < best) best = d; }
	return Math.sqrt(best);
}
export const EDGE = 3;
export function onShape(shape: Shape, p: Dots): number { let c = 0; for (let i = 0; i < p.length; i += 2) if (away(shape, p[i], p[i + 1]) <= EDGE) c++; return c; }
/** 여덟 무리에 앉은 점의 수 */
export function perGroup(p: Dots): number[] {
	const { x, y, s } = SHAPES.ring, n = new Array<number>(8).fill(0);
	for (let i = 0; i < p.length; i += 2) for (let k = 0; k < 8; k++) if (Math.hypot(p[i] - x[k], p[i + 1] - y[k]) <= EDGE * s[k]) { n[k]++; break; }
	return n;
}
/** 두 점 묶음이 얼마나 다른가 (에너지 거리). 같은 모양이면 0 에 가깝다 */
export function energy(a: Dots, b: Dots): number {
	const far = (p: Dots, q: Dots) => { let s = 0; for (let i = 0; i < p.length; i += 2) for (let j = 0; j < q.length; j += 2) { const u = p[i] - q[j], v = p[i + 1] - q[j + 1]; s += Math.sqrt(u * u + v * v); } return (4 * s) / (p.length * q.length); };
	return 2 * far(a, b) - far(a, a) - far(b, b);
}

/**
 * 잡음 섞인 자리 (x, y) 에서 본, 잡음이 섞이기 전 자리의 평균. 섞인 자리 = a × 원래 자리 + s × 잡음.
 * 배운 모델이 맞히려는 바로 그 값이라 시험에서 기준으로 쓴다.
 */
export function origin(shape: Shape, px: number, py: number, a: number, s: number): [number, number] {
	const n = shape.x.length, lw = new Float64Array(n);
	let top = -Infinity;
	for (let k = 0; k < n; k++) { const v = a * a * shape.s[k] ** 2 + s * s, dx = px - a * shape.x[k], dy = py - a * shape.y[k]; lw[k] = Math.log(shape.w[k] / v) - (dx * dx + dy * dy) / (2 * v); if (lw[k] > top) top = lw[k]; }
	let W = 0, X = 0, Y = 0;
	for (let k = 0; k < n; k++) {
		const w = Math.exp(lw[k] - top), g = (a * shape.s[k] ** 2) / (a * a * shape.s[k] ** 2 + s * s);
		W += w; X += w * (shape.x[k] + g * (px - a * shape.x[k])); Y += w * (shape.y[k] + g * (py - a * shape.y[k]));
	}
	return [X / W, Y / W];
}
