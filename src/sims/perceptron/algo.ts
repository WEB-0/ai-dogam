/* 퍼셉트론. 틀린 점이 나올 때마다 그 점의 화살표를 가중치 화살표에 더하거나 뺀다. */
import { rng } from '../../kit/rng.ts';

/** 점 하나. t 는 동그라미면 1, 세모면 −1 */
export interface Dot { x: number; y: number; t: 1 | -1 }
/** a·x + b·y + c 가 0보다 크면 동그라미라고 답한다. (a, b) 는 가중치 화살표, c 는 선을 옆으로 미는 수(편향) */
export interface Line { a: number; b: number; c: number }

export const score = (w: Line, p: Dot) => w.a * p.x + w.b * p.y + w.c;
export const wrong = (w: Line, p: Dot) => p.t * score(w, p) <= 0;
export const misses = (w: Line, dots: readonly Dot[]) => dots.reduce((s, p) => s + (wrong(w, p) ? 1 : 0), 0);
/** 고치기: 동그라미면 그 점까지의 화살표를 더하고 세모면 뺀다. slide 이면 선도 옆으로 민다 */
export const fix = (w: Line, p: Dot, slide: boolean): Line => ({ a: w.a + p.t * p.x, b: w.b + p.t * p.y, c: slide ? w.c + p.t : 0 });
/** order 의 from 자리부터 차례로 보아 처음 만나는 틀린 점의 자리. 한 바퀴를 다 봐도 없으면 −1 */
export function seek(w: Line, dots: readonly Dot[], order: readonly number[], from: number): number {
	for (let k = 0; k < order.length; k++) { const at = (from + k) % order.length; if (wrong(w, dots[order[at]])) return at; }
	return -1;
}
/** 맨 처음 선. 아직 화살표가 없으니(0) 첫 점의 화살표가 그대로 가중치 화살표가 된다 */
export const begin = (dots: readonly Dot[], order: readonly number[], slide: boolean): Line => fix({ a: 0, b: 0, c: 0 }, dots[order[0]], slide);
/** 끝날 때까지 한 번에. limit 번 고쳐도 끝나지 않으면 done 이 false */
export function run(dots: readonly Dot[], order: readonly number[], slide: boolean, limit = 5000): { w: Line; fixes: number; done: boolean; rest: number[] } {
	let w = begin(dots, order, slide), at = 1, fixes = 1;
	const rest = [misses(w, dots)];
	while (fixes < limit) {
		const k = seek(w, dots, order, at);
		if (k < 0) return { w, fixes, done: true, rest };
		w = fix(w, dots[order[k]], slide); at = (k + 1) % order.length; fixes++; rest.push(misses(w, dots));
	}
	return { w, fixes, done: false, rest };
}
/** 점을 보는 차례 */
export const shuffled = (n: number, seed: number) => rng(seed).shuffle(Array.from({ length: n }, (_, i) => i));

/** 가장 먼 점까지의 거리 R 과, 가장 넉넉한 선에서 가장 가까운 점까지의 거리 γ. 어떤 선으로도 못 가르면 γ 는 0.
    세모의 화살표를 뒤집어 놓으면 모든 화살표가 선의 한쪽에 있어야 한다. 가장 넉넉한 선의 방향은
    화살표 하나, 또는 둘(셋)의 끝을 지나는 직선(평면)에 직각인 방향 가운데 있으므로 모두 재어 본다. */
export function room(dots: readonly Dot[], slide: boolean): { R: number; g: number } {
	const z = dots.map((p) => [p.t * p.x, p.t * p.y, slide ? p.t : 0]), n = z.length;
	const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub = (a: number[], b: number[]) => a.map((v, i) => v - b[i]);
	let g = 0;
	const test = (u: number[]) => { const L = Math.sqrt(dot(u, u)); if (L < 1e-9) return; let lo = Infinity; for (const v of z) { lo = Math.min(lo, dot(u, v) / L); if (lo <= g) return; } g = lo; };
	for (let i = 0; i < n; i++) {
		test(z[i]);
		for (let j = i + 1; j < n; j++) {
			const e = sub(z[j], z[i]), ee = dot(e, e); if (ee < 1e-12) continue;
			const k = dot(z[i], e) / ee; test(z[i].map((v, d) => v - k * e[d]));
			if (slide) for (let m = j + 1; m < n; m++) { const f = sub(z[m], z[i]), q = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; test(q); test(q.map((v) => -v)); }
		}
	}
	return { R: Math.sqrt(Math.max(...z.map((v) => dot(v, v)))), g };
}

/* ---------- 자료 ---------- */
/** 두 무리를 가르는 방향. 이 쪽으로 동그라미가, 반대쪽으로 세모가 놓인다 */
const TURN = (28 * Math.PI) / 180, UX = Math.cos(TURN), UY = Math.sin(TURN);
/** 점마다 [사이 틈에서 떨어진 정도, 옆으로 비낀 정도] */
export type Seat = readonly [away: number, side: number, t: 1 | -1];
/** 자리는 0.01칸에 맞춘다. 그래야 소수 둘째 자리까지 적은 식의 덧셈이 어긋나지 않는다 */
const grid = (v: number) => Math.round(v * 100) / 100;
export const seat = (s: Seat, gap: number): Dot => { const d = s[2] * (gap / 2 + s[0]); return { x: grid(d * UX - s[1] * UY), y: grid(d * UY + s[1] * UX), t: s[2] }; };
export const unseat = (x: number, y: number, t: 1 | -1, gap: number): Seat => [t * (x * UX + y * UY) - gap / 2, y * UX - x * UY, t];
/** 두 무리 스무 점. 가운데와 이웃 점에 너무 붙지 않게 흩어 놓는다. 무리마다 첫 점은 틈의 가장자리에 있다 */
export function scatter(seed: number, n = 10): Seat[] {
	const r = rng(seed), out: Seat[] = [], near = (a: Dot, b: Dot) => Math.hypot(a.x - b.x, a.y - b.y) < 0.52;
	for (const t of [1, -1] as const) for (let i = 0; i < n; ) {
		const s: Seat = [i === 0 ? 0 : r.range(0, 2), r.range(-2.4, 2.4), t], d = seat(s, 0.6);
		if (Math.hypot(d.x, d.y) < 1 || Math.abs(d.y) > 2.7 || out.some((q) => near(seat(q, 0.6), d))) continue;
		out.push(s); i++;
	}
	return out;
}

/** 처음 화면: 틈 0.6칸, 점을 보는 차례의 씨앗, 주황 고리를 둘러 끌어 보게 한 점 */
export const GAP = 0.6, FIRST = 1963, LURE = 11;
export const HOME = scatter(12);
/* 해 보기에 쓰는 자리들 */
/** 세모 하나가 동그라미 속에 */
export const INTRUDER: Seat[] = HOME.map((q, i) => (i === LURE ? unseat(2, 1.1, -1, GAP) : q));
/** 엇갈린 네 점 */
export const CROSS: Seat[] = [unseat(1.6, 1.8, 1, GAP), unseat(-2.2, -1.2, 1, GAP), unseat(2.2, -1.5, -1, GAP), unseat(-1.5, 1.1, -1, GAP)];
/** 틈을 1칸으로 벌리고 두 무리를 오른쪽 아래로 옮긴 것. 더 옮기면 휴대전화에서 가장자리의 점이 그림 밖으로 걸친다 */
export const ASIDE: Seat[] = HOME.map((q) => { const p = seat(q, 1); return unseat(p.x + 1, p.y - 0.2, q[2], 1); });
