/* 모방 학습. 사람이 운전한 모습(자리와 방향 → 운전대)을 작은 신경망이 그대로 따라 배운다(행동 복제).
   그다음 세 가지로 더 배운다. 벗어난 자리에서 사람이 달아 준 답으로(DAgger), 잘 달린 모습을 더 보고, 바람에 밀렸다가 돌아온 모습을 더 보고. */
import { rng, type Rng } from '../../kit/rng.ts';
import { go, H, HALF, LAP, N, near, person, place, W, type Car } from './road.ts';

/** 숨은 층 둘에 마디가 24개씩인 신경망. 자리와 방향(숫자 넷)을 받아 운전대 하나를 낸다 */
const NODES = 24, STEPS = 1000, BATCH = 32, RATE = 0.01, Q = 5 * NODES, O = Q + (NODES + 1) * NODES;
const sees = (c: Car, to: Float64Array, o = 0) => { to[o] = (c.x - W / 2) / 20; to[o + 1] = (c.y - H / 2) / 20; to[o + 2] = Math.cos(c.a); to[o + 3] = Math.sin(c.a); };
export class Net {
	readonly w = new Float64Array(O + NODES + 1); readonly g = new Float64Array(this.w.length);
	#m = new Float64Array(this.w.length); #v = new Float64Array(this.w.length); #t = 0;
	#p = new Float64Array(NODES); #q = new Float64Array(NODES); #b = new Float64Array(NODES); #x = new Float64Array(4);
	constructor(r: Rng) {
		const s = 1 / Math.sqrt(NODES);
		for (let j = 0; j < Q; j++) this.w[j] = r.normal(0, 1);
		for (let j = 0; j < NODES; j++) for (let k = 0; k < NODES; k++) this.w[Q + j * (NODES + 1) + k] = r.normal(0, s);
		for (let k = 0; k < NODES; k++) this.w[O + k] = r.normal(0, s);
	}
	run(x: Float64Array, o = 0): number {
		const w = this.w, p = this.#p, q = this.#q, x0 = x[o], x1 = x[o + 1], x2 = x[o + 2], x3 = x[o + 3];
		for (let j = 0, c = 0; j < NODES; j++, c += 5) p[j] = Math.tanh(w[c] * x0 + w[c + 1] * x1 + w[c + 2] * x2 + w[c + 3] * x3 + w[c + 4]);
		let y = w[O + NODES];
		for (let j = 0, c = Q; j < NODES; j++, c += NODES + 1) { let s = w[c + NODES]; for (let k = 0; k < NODES; k++) s += w[c + k] * p[k]; q[j] = Math.tanh(s); y += w[O + j] * q[j]; }
		return y;
	}
	/** 이 자리에서 모델이 돌리는 운전대 */
	steer(c: Car): number { sees(c, this.#x); return this.run(this.#x); }
	/** 자료 하나에서 틀린 만큼(제곱)의 기울기를 part 배 해서 g 에 더한다 */
	back(x: Float64Array, o: number, want: number, part = 1): number {
		const e = this.run(x, o) - want, w = this.w, g = this.g, p = this.#p, q = this.#q, b = this.#b, d = 2 * e * part;
		g[O + NODES] += d; b.fill(0);
		for (let j = 0, c = Q; j < NODES; j++, c += NODES + 1) { g[O + j] += d * q[j]; const s = d * w[O + j] * (1 - q[j] * q[j]); g[c + NODES] += s; for (let k = 0; k < NODES; k++) { g[c + k] += s * p[k]; b[k] += s * w[c + k]; } }
		for (let j = 0, c = 0; j < NODES; j++, c += 5) { const s = b[j] * (1 - p[j] * p[j]); g[c] += s * x[o]; g[c + 1] += s * x[o + 1]; g[c + 2] += s * x[o + 2]; g[c + 3] += s * x[o + 3]; g[c + 4] += s; }
		return e * e;
	}
	/** Adam 으로 한 걸음 */
	adam(rate: number) {
		const w = this.w, g = this.g, m = this.#m, v = this.#v, t = ++this.#t, c1 = 1 - 0.9 ** t, c2 = 1 - 0.999 ** t;
		for (let i = 0; i < w.length; i++) { m[i] = 0.9 * m[i] + 0.1 * g[i]; v[i] = 0.999 * v[i] + 0.001 * g[i] * g[i]; w[i] -= (rate * (m[i] / c1)) / (Math.sqrt(v[i] / c2) + 1e-8); g[i] = 0; }
	}
}

/** 배운 자리 하나: 거기서 사람은 운전대를 u 만큼 돌린다 */
export interface Spot extends Car { u: number }
/** 자취 하나와 거기서 2 m 마다 적은 자리. fixed 면 모델이 달린 자취에 사람이 답을 달아 준 것 */
export interface Run { path: Car[]; spots: Spot[]; fixed: boolean }

/** 적어 둔 자리들로 신경망 하나를 처음부터 배우게 한다. 조금씩 나누어 부를 수 있다 */
export class Lesson {
	readonly net: Net; t = 0;
	#x: Float64Array; #u: Float64Array; #r: Rng;
	constructor(spots: readonly Spot[], seed: number) {
		this.#r = rng(seed); this.net = new Net(this.#r);
		this.#x = new Float64Array(4 * spots.length); this.#u = Float64Array.from(spots, (s) => s.u);
		spots.forEach((s, i) => sees(s, this.#x, 4 * i));
	}
	get done() { return this.t >= STEPS; }
	step() {
		for (let k = 0; k < BATCH; k++) { const i = this.#r.int(this.#u.length); this.net.back(this.#x, 4 * i, this.#u[i], 1 / BATCH); }
		this.net.adam(RATE * 0.5 * (1 + Math.cos((Math.PI * this.t) / STEPS)) + 1e-5); this.t++;
	}
	/** 배운 자리에서 틀린 만큼의 제곱을 평균한 값 */
	loss() { let s = 0; const n = this.#u.length; for (let i = 0; i < n; i++) s += (this.net.run(this.#x, 4 * i) - this.#u[i]) ** 2; return s / n; }
}

const EVERY = 2;
/** 바람이 차를 돌려놓는 세기. 보통 날에도 아주 조금은 흔들린다 */
export const CALM = 0.015, WINDY = 0.1;
/** 사람이 한 바퀴 달린 자취. 바람에 조금씩 밀리면서도 길 가운데로 돌아온다 */
export function lap(g: Rng, wind = CALM): Run {
	let c = place(0, g.normal(0, 4 * CALM)), n = 0; const path = [c], spots: Spot[] = [], from = g.int(EVERY);
	for (let k = 0; k < LAP; k++) { const u = person(c); if ((k + from) % EVERY === 0) spots.push({ ...c, u }); n = 0.9 * n + g.normal(0, wind); c = go(c, u + n); path.push(c); }
	return { path, spots, fixed: false };
}
/** 모델이 달린 자취의 마지막 한 바퀴에 사람이 ‘나라면 이만큼 돌렸다’고 답을 단다 */
export function answer(trip: Trip): Run {
	const path = trip.path.slice(-Math.floor(LAP));
	return { path, spots: path.filter((_, k) => k % EVERY === 0).map((c) => ({ ...c, u: person(c) })), fixed: true };
}

export interface Trip { path: Car[]; /** 달리다가 길을 벗어난 거리(m). 벗어나지 않았으면 −1 */ out: number; /** 길을 벗어났거나, 길 밖에서 출발해 끝내 길로 돌아오지 못했다 */ lost: boolean }
/** 모델이 혼자 운전한다. 길을 벗어나면 가장자리에서 2 m 더 나간 데서 멈춘다 */
export function ride(net: Net, from: Car, most: number): Trip {
	const d0 = Math.abs(near(from.x, from.y).off), far = Math.max(HALF, d0) + 2, path = [from];
	let c = from, on = d0 <= HALF, out = -1;
	for (let k = 1; k <= most; k++) {
		c = go(c, net.steer(c)); path.push(c);
		const d = Math.abs(near(c.x, c.y).off);
		if (!on) on = d <= HALF; else if (out < 0 && d > HALF) out = k;
		if (d > far) break;
	}
	return { path, out, lost: out >= 0 || !on };
}
/** 사람이라면 이 자리에서 갈 길 */
export function guide(c: Car, m: number): Car[] { const path = [c]; for (let k = 0; k < m; k++) path.push((c = go(c, person(c)))); return path; }

/** 더 배우는 세 가지: 벗어난 자리에서 다시, 잘 달린 모습을 더, 바람에 밀렸다가 돌아온 모습을 더 */
export type Arm = 'again' | 'more' | 'windy';
export const ARMS: readonly Arm[] = ['again', 'more', 'windy'], TIMES = 5, FIRST = 2, MOST = Math.round(3 * LAP);
/** 옆으로 놓아 보는 자리 48곳: 길을 따라 24곳에서 왼쪽과 오른쪽으로 2 m */
export const SIDE = Array.from({ length: 24 }, (_, i) => [2, -2].map((d) => place(Math.floor((i * N) / 24), d))).flat();
export interface Grade {
	net: Net; /** 배운 자취. 앞의 둘은 사람이 처음에 달린 두 바퀴 */ runs: Run[]; /** 배운 자리에서 틀린 정도 */ loss: number;
	/** 출발선에서 혼자 달린 결과 (세 바퀴까지) */ trip: Trip; /** 옆으로 놓은 48곳 가운데 40 m 를 달리는 동안 길을 벗어나지 않은 곳 */ back: number;
}
/** 처음 두 바퀴를 배운 모델에서 갈라져 나온 세 갈래를 조금씩 나누어 배우게 한다 */
export class School {
	readonly grades: Record<Arm, Grade[]> = { again: [], more: [], windy: [] };
	readonly first: Run[];
	#seed: number; #next: Record<'more' | 'windy', Run[]>;
	#at?: { arm: Arm; runs: Run[]; lesson: Lesson };
	constructor(seed: number, wind = WINDY) {
		const g = rng(7000 + seed), five = (w: number) => Array.from({ length: TIMES }, () => lap(g, w));
		this.#seed = seed; this.first = Array.from({ length: FIRST }, () => lap(g)); this.#next = { more: five(CALM), windy: five(wind) };
	}
	get done() { return ARMS.every((a) => this.grades[a].length > TIMES); }
	/** ms 밀리초쯤 배운다. want 를 먼저 배우고, 모델 하나를 마치면 true */
	work(ms: number, want: readonly Arm[] = ARMS): boolean {
		if (!this.#at) {
			const least = (arms: readonly Arm[]) => arms.filter((a) => this.grades[a].length <= TIMES).sort((a, b) => this.grades[a].length - this.grades[b].length)[0], arm = least(want) ?? least(ARMS);
			if (!arm) return false;
			const k = this.grades[arm].length, was = this.grades[arm][k - 1], runs = was ? [...was.runs, arm === 'again' ? answer(was.trip) : this.#next[arm][k - 1]] : this.first;
			this.#at = { arm, runs, lesson: new Lesson(runs.flatMap((r) => r.spots), this.#seed) };
		}
		const { arm, runs, lesson } = this.#at, end = performance.now() + ms;
		while (!lesson.done) { if (performance.now() >= end) return false; for (let i = 0; i < 10; i++) lesson.step(); }
		const net = lesson.net, grade: Grade = { net, runs, loss: lesson.loss(), trip: ride(net, place(0), MOST), back: SIDE.filter((c) => !ride(net, c, 40).lost).length };
		for (const a of this.grades[arm].length ? [arm] : ARMS) this.grades[a].push(grade);
		this.#at = undefined;
		return true;
	}
	all() { while (!this.done) this.work(1e9); return this; }
}
