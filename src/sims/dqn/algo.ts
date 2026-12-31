/* 막대 세우기를 배우는 두 가지: 지도를 칸으로 나누어 점수를 적는 표와, 두 숫자를 받아 점수를 내놓는 신경망(DQN).
   겪는 법, 받는 점수, 기억해 두고 되풀이하는 법은 똑같고 점수를 어디에 두느냐만 다르다. */
import { rng, type Rng } from '../../kit/rng.ts';
import { DEG, FORCE, TIP, type State } from '../../worlds/cartpole/physics.ts';
import { Net, type Act } from '../../worlds/cartpole/net.ts';
import { Trial } from '../../worlds/cartpole/trial.ts';

/** 지도의 끝: 기울기 12도, 빠르기 초당 150도 */
export const WIDE = 150 / DEG;
export const LEFT = 0, RIGHT = 1;
/** 할인율, 한 걸음마다 뽑아 배우는 수, 목표를 내는 사본을 새로 베끼는 간격 */
export const GAMMA = 0.97, BATCH = 32, COPY = 100;
/** 고를 수 있는 기억의 양(걸음)과 그만큼을 겪는 데 걸리는 시간. 한 걸음이 0.02초다 */
export const KEEPS = [150, 500, 1500, 5000, 15000], SPAN = ['3초', '10초', '30초', '1분 40초', '5분'];
/** 한 걸음에 받는 점수: 똑바로 서 있으면 3점, 12도 기울면 0점. 쭉 똑바로 서 있으면 모두 더해 3 ÷ (1 − 0.97) = 100점 */
export const prize = (s: State) => 3 * (1 - Math.abs(s[2]) / TIP);
/** 지도에 찍어 보일 기억의 수 */
const DOTS = 320;
/** 아무 쪽으로나 미는 비율. 처음 1,000걸음 동안 100%에서 5%로 내려간다 */
export const wander = (t: number) => Math.max(0.05, 1 - (0.95 * t) / 1000);

export interface Setup { keep: number; act: Act; hide: number; lr: number; every: number; copy: number; bias: number; alpha: number; blank: number }
export const SETUP: Setup = { keep: 15000, act: 'soft', hide: 16, lr: 0.002, every: 1, copy: COPY, bias: 0.5, alpha: 0.2, blank: 0.5 };

/** 겪은 걸음을 적어 두는 곳. 가득 차면 가장 오래된 것부터 덮어쓴다 */
export class Memory {
	/** 걸음마다 [기울기, 빠르기, 다음 기울기, 다음 빠르기, 받은 점수(100점을 1로)] */
	readonly x: Float64Array; readonly a: Uint8Array; readonly end: Uint8Array;
	readonly keep: number;
	n = 0; at = 0;
	constructor(keep: number) { this.keep = keep; this.x = new Float64Array(5 * keep); this.a = new Uint8Array(keep); this.end = new Uint8Array(keep); }
	add(s: State, a: number, t: State, fell: boolean) {
		const k = this.at, i = 5 * k, x = this.x;
		x[i] = s[2] / TIP; x[i + 1] = s[3] / WIDE; x[i + 2] = t[2] / TIP; x[i + 3] = t[3] / WIDE; x[i + 4] = fell ? 0 : prize(t) / 100;
		this.a[k] = a; this.end[k] = fell ? 1 : 0; this.at = (k + 1) % this.keep; if (this.n < this.keep) this.n++;
	}
}

abstract class Pupil {
	readonly trial: Trial; readonly mem: Memory; readonly o: Setup;
	protected r: Rng;
	/** 지금까지 겪은 걸음 */
	t = 0;
	constructor(seed: number, o: Partial<Setup>) { this.o = { ...SETUP, ...o }; this.trial = new Trial(rng(seed)); this.r = rng(seed + 50000); this.mem = new Memory(this.o.keep); }
	get out() { return this.trial.out; }
	/** 지금 배운 대로라면 어느 쪽으로 밀까 */
	abstract pick(u: number, v: number): number;
	/** 기억의 i 번째 걸음들로 한 번 배운다 */
	protected abstract learn(): void;
	/** 한 걸음 밀어 보고 배운다. 한 판이 끝나면 true */
	go(): boolean {
		const { trial, r, mem } = this, s = trial.s, u = r.next(), v = r.next();
		const a = u < wander(this.t) ? (v < 0.5 ? LEFT : RIGHT) : this.pick(s[2] / TIP, s[3] / WIDE), o = trial.push(a);
		mem.add(s, a, o.s, o.fell); this.t++;
		if (this.t >= BATCH && this.t % this.o.every === 0) this.learn();
		return o.over;
	}
}

/** 한 판이 끝날 때마다 베껴 두는 신경망의 모습 */
export interface NetShot {
	/** 배우는 신경망과 목표를 내는 사본의 가중치 */
	p: Float32Array; aim: Float32Array;
	/** 기억에 든 걸음 수와, 그 가운데 고르게 뽑은 자리들 [기울기, 빠르기, …] */
	held: number; dots: Float32Array;
	/** 마지막으로 뽑아 배운 걸음 [기울기, 빠르기, 다음 기울기, 다음 빠르기, 받은 점수(1이 100점), 민 쪽, 넘어짐] */
	step: Float32Array;
}
export class Dqn extends Pupil {
	/** 배우는 신경망과, 잠깐 멈춰 두고 목표만 내는 사본 */
	readonly net: Net; readonly aim: Net;
	private d = [0, 0];
	constructor(seed: number, o: Partial<Setup> = {}) {
		super(seed, o);
		const size = [2, this.o.hide, 2];
		/* 마지막 층을 작게 시작해 배우기 전에는 어디서나 두 점수가 50점 가까이 비슷하다 */
		this.net = new Net(size, this.o.act, this.r, 0.1); this.aim = new Net(size, this.o.act);
		const p = this.net.p; p[p.length - 1] = p[p.length - 2 - this.o.hide] = this.o.bias;
		this.aim.copy(this.net);
	}
	pick(u: number, v: number) { const q = this.net.run([u, v]); return q[RIGHT] > q[LEFT] ? RIGHT : LEFT; }
	private last = 0;
	save(): NetShot {
		const { mem } = this, m = Math.min(DOTS, mem.n), dots = new Float32Array(2 * m), i = 5 * this.last;
		for (let j = 0; j < m; j++) { const k = 5 * Math.floor((j * mem.n) / m); dots[2 * j] = mem.x[k]; dots[2 * j + 1] = mem.x[k + 1]; }
		return { p: Float32Array.from(this.net.p), aim: Float32Array.from(this.aim.p), held: mem.n, dots, step: Float32Array.from([...mem.x.subarray(i, i + 5), mem.a[this.last], mem.end[this.last]]) };
	}
	protected learn() {
		const { net, aim, mem, d } = this, x = mem.x;
		for (let b = 0; b < BATCH; b++) {
			const k = (this.last = this.r.int(mem.n)), i = 5 * k, a = mem.a[k];
			let y = x[i + 4];
			if (!mem.end[k]) { const z = aim.run(x, i + 2); y += GAMMA * (z[0] > z[1] ? z[0] : z[1]); }
			d[0] = d[1] = 0; d[a] = (net.run(x, i)[a] - y) / BATCH;
			net.back(d);
		}
		net.adam(this.o.lr);
		if (this.t % this.o.copy === 0) aim.copy(net);
	}
}

export class Grid extends Pupil {
	readonly n: number;
	/** 칸마다 [왼쪽, 오른쪽] 점수(100점을 1로) */
	readonly q: Float64Array;
	constructor(seed: number, n: number, o: Partial<Setup> = {}) { super(seed, o); this.n = n; this.q = new Float64Array(2 * n * n).fill(this.o.blank); }
	pick(u: number, v: number) { const c = cell(this.n, u, v), q = this.q; return q[c + 1] > q[c] ? RIGHT : LEFT; }
	save() { return Float32Array.from(this.q); }
	protected learn() {
		const { mem, q, n } = this, x = mem.x, alpha = this.o.alpha;
		for (let b = 0; b < BATCH; b++) {
			const k = this.r.int(mem.n), i = 5 * k, c = cell(n, x[i], x[i + 1]) + mem.a[k], z = cell(n, x[i + 2], x[i + 3]);
			q[c] += alpha * (x[i + 4] + (mem.end[k] ? 0 : GAMMA * Math.max(q[z], q[z + 1])) - q[c]);
		}
	}
}
/** 기울기와 빠르기(지도의 끝을 1로)가 든 칸이 표에서 시작하는 자리 */
export function cell(n: number, u: number, v: number): number {
	const i = Math.floor(((u + 1) / 2) * n), j = Math.floor(((v + 1) / 2) * n);
	return 2 * ((j < 0 ? 0 : j >= n ? n - 1 : j) * n + (i < 0 ? 0 : i >= n ? n - 1 : i));
}
export const force = (a: number) => (a === RIGHT ? FORCE : -FORCE);

/** 베껴 둔 신경망에 두 숫자(지도의 끝을 1로)를 넣으면 나오는 [왼쪽, 오른쪽] 점수. 100점 만점 */
export function scores(p: ArrayLike<number>, u: number, v: number): [left: number, right: number] {
	const H = SETUP.hide, a = 3 * H, b = a + H + 1;
	let l = p[a + H], r = p[b + H];
	for (let j = 0; j < H; j++) { const z = p[3 * j] * u + p[3 * j + 1] * v + p[3 * j + 2], o = z / (1 + (z < 0 ? -z : z)); l += p[a + j] * o; r += p[b + j] * o; }
	return [100 * l, 100 * r];
}
/** 막대 세우는 법을 배운 판: 처음으로 다섯 판을 내리 10초 버틴 판의 번호. 없으면 0 */
export function learned(out: readonly number[]): number {
	for (let good = 0, i = 0; i < out.length; i++) { good = out[i] > 9.99 ? good + 1 : 0; if (good === 5) return i + 1; }
	return 0;
}
/** 무너진 판들: 다섯 판을 내리 10초 버틴 적이 있는데, 그 뒤 세 판을 내리 2초도 못 버틴 첫 판의 번호 */
export function crashes(out: readonly number[]): number[] {
	const found: number[] = [];
	let good = 0, ready = false, bad = 0;
	out.forEach((x, i) => { good = x > 9.99 ? good + 1 : 0; bad = x < 2 ? bad + 1 : 0; if (good >= 5) ready = true; if (ready && bad === 3) { found.push(i - 1); ready = false; } });
	return found;
}
