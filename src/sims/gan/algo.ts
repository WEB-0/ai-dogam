/* 네 겨루기를 같은 자료, 같은 출발에서 나란히 배우게 하고, 되감아 볼 수 있게 열 판마다 적어 둔다 */
import { rng, type Rng } from '../../kit/rng.ts';
import { away, draw, noise, perGroup, EDGE, SHAPES, type Dots, type Shape } from '../../worlds/dots/shapes.ts';
import { BATCH, H, LEAK } from './net.ts';
import { desk, type Desk } from './kernel.ts';

/** 가려내는 쪽이 한 번 배우는 동안 만드는 쪽이 배우는 횟수 */
export const TIMES = [1, 2, 5, 10] as const;
export const ROUNDS = 1500, GAP = 10, RATE = 0.002;
export const N = 400;

/** 어느 판에 적어 둔 것: 잡음 400개로 만든 점, 가려내는 쪽의 가중치, 진짜 점과 만든 점에 한 답의 평균, 두 쪽이 줄다리기하는 값 V */
export interface Frame { made: Dots; judge: Float32Array; real: number; fake: number; value: number }

function fill(p: Float32Array, r: Rng, leak: number) {
	const O = p.length > 1200 ? 2 : 1, k = Math.sqrt(2 / (1 + leak * leak)), W = 3 * H, U = W + H * H + H;
	p.fill(0);
	for (let i = 0; i < 2 * H; i++) p[i] = r.normal(0, k / Math.SQRT2);
	for (let i = 2 * H; i < W; i++) p[i] = r.normal(0, 0.3);
	for (let i = W; i < W + H * H; i++) p[i] = r.normal(0, k / Math.sqrt(H));
	/* 만드는 쪽의 마지막 층은 절반으로 줄여서, 처음 만든 점이 가운데에 모이게 한다 */
	for (let i = U; i < U + O * H; i++) p[i] = r.normal(0, (O === 2 ? 0.5 : 1) / Math.sqrt(H));
}
const mean = (a: ArrayLike<number>, f = (v: number) => v) => { let s = 0; for (let i = 0; i < a.length; i++) s += f(a[i]); return s / a.length; };

export class Contest {
	readonly shape: Shape; readonly seed: number;
	/** 겨루기마다 0판, 10판, 20판 … 에 적어 둔 것 */
	readonly notes: Frame[][] = [];
	/** 진짜 점 400개 (그림과 답의 평균에 쓴다. 배울 때는 판마다 새로 뽑는다) */
	readonly real: Dots;
	#r: Rng[]; #z = Float32Array.from(noise(N, 3)); #desk: Desk; #times: readonly number[];
	constructor(shape: Shape, seed: number, times: readonly number[] = TIMES, on: Desk = desk()) {
		this.shape = shape; this.seed = seed; this.#desk = on; this.#times = times;
		this.real = draw(shape, N, rng(11), true);
		/* 네 겨루기는 처음 가중치와 자료가 모두 같다. 만드는 쪽이 배우는 횟수만 다르다 */
		this.#r = times.map((_, i) => { const r = rng(seed); fill(on.maker(i), r, 0); fill(on.judge(i), r, LEAK); on.fresh(i); return r; });
		times.forEach((_, i) => this.notes.push([this.#look(i)]));
	}
	#look(i: number): Frame {
		const d = this.#desk, made = Float64Array.from(d.see(d.maker(i), this.#z)), judge = d.judge(i).slice(), a = d.see(judge, this.real), b = d.see(judge, made);
		return { made, judge, real: mean(a), fake: mean(b), value: mean(a, Math.log) + mean(b, (v) => Math.log(1 - v)) };
	}
	/** 겨루기 i 를 열 판 더 */
	#more(i: number) {
		const d = this.#desk, r = this.#r[i], k = this.#times[i];
		for (let n = 0; n < GAP; n++) {
			for (let j = 0, m = 2 * BATCH * (k + 1); j < m; j++) d.z[j] = r.normal();
			d.real.set(draw(this.shape, BATCH, r));
			d.round(i, k, RATE);
		}
		this.notes[i].push(this.#look(i));
	}
	/** 네 겨루기가 모두 마친 판 */
	get ready() { return GAP * (Math.min(...this.notes.map((f) => f.length)) - 1); }
	/** 가장 덜 나아간 겨루기를 열 판 더. 더 할 것이 없으면 false */
	advance(): boolean {
		let i = 0; for (let j = 1; j < this.notes.length; j++) if (this.notes[j].length < this.notes[i].length) i = j;
		if (this.notes[i].length > ROUNDS / GAP) return false;
		this.#more(i); return true;
	}
	/** t 판의 모습. 적어 둔 두 판 사이는 고르게 이어 붙인다 */
	at(i: number, t: number): Frame {
		while (GAP * (this.notes[i].length - 1) < Math.min(ROUNDS, t)) this.#more(i);
		const k = Math.min(ROUNDS / GAP, Math.floor(t / GAP)), part = t / GAP - k, a = this.notes[i][k];
		if (part <= 0) return a;
		const b = this.notes[i][k + 1], mix = (p: number, q: number) => p + (q - p) * part;
		return { made: a.made.map((v, j) => mix(v, b.made[j])), judge: a.judge.map((v, j) => mix(v, b.judge[j])), real: mix(a.real, b.real), fake: mix(a.fake, b.fake), value: mix(a.value, b.value) };
	}
}

/** 여덟 무리 가운데 점이 앉은 무리의 수. 400개 가운데 12개(3%) 이상 앉아야 센다 */
export const groups = (p: Dots): number => perGroup(p).filter((v) => v >= 12).length;
/** 하트의 테두리를 24토막으로 나누어, 점이 넷 넘게 앉은 토막의 비율 (고르게 앉으면 토막마다 열일곱 개쯤 된다) */
export function covered(p: ArrayLike<number>): number {
	const { x, y, s } = SHAPES.heart, n = new Array<number>(24).fill(0);
	for (let i = 0; i < p.length; i += 2) { let b = 0, d = Infinity; for (let k = 0; k < x.length; k++) { const v = Math.hypot(p[i] - x[k], p[i + 1] - y[k]) / s[k]; if (v < d) { d = v; b = k; } } if (d <= EDGE) n[Math.floor(b / 5)]++; }
	return n.filter((v) => v >= 4).length / 24;
}
export const settled = (shape: Shape, p: ArrayLike<number>): number => { let c = 0; for (let i = 0; i < p.length; i += 2) if (away(shape, p[i], p[i + 1]) <= EDGE) c++; return c; };
/** 자리 (x, y) 둘레에 있는 점의 수 */
export function around(p: ArrayLike<number>, x: number, y: number, r: number): number { let c = 0; for (let i = 0; i < p.length; i += 2) if ((p[i] - x) ** 2 + (p[i + 1] - y) ** 2 <= r * r) c++; return c; }

/** 가려내는 쪽이 이 자리의 점을 진짜라고 보는 정도(0 … 1)와, 만드는 쪽이 이 점을 미는 방향 */
export function ask(judge: Float32Array, x: number, y: number, on: Desk = desk()): { p: number; push: [number, number] } {
	const h = 0.02, v = on.see(judge, [x, y, x + h, y, x - h, y, x, y + h, x, y - h]), up = (a: number, b: number) => (Math.log(a) - Math.log(b)) / (2 * h);
	return { p: v[0], push: [up(v[1], v[2]), up(v[3], v[4])] };
}
