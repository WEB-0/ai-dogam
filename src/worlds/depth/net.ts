/*
  층을 깊게 쌓은 신경망. 시작하는 숫자의 크기, 층마다 다시 고르기, 지름길을 바꿔 끼울 수 있다.
  손글씨 숫자 한 장(8×8 = 64칸) → 층 여러 개(층마다 64칸, 칸마다 앞 층의 모든 칸과 이어진다) → 숫자 0…9 의 점수.
  73 가중치 초기화, 75 정규화, 106 ResNet 이 함께 쓴다.
    net.ts         신경망(Deep)과 시작 크기 XAVIER, HE
    digits.ts      배울 그림 200장(INK 는 화면에 그릴 먹, X 는 신경망에 넣을 값)
    train.ts       배우기(Lesson)와 층마다의 값·탓 들여다보기(look)
    view.ts        look 이 준 것을 그림에 맞게 세기(columns, one, sizeText)
    Layers.svelte  여러 겹을 지나는 값의 그림. 쓰는 법은 그 머리말에
    Ruler.svelte   시작하는 숫자의 크기를 고르고 배운 결과를 세우는 자
  본보기는 src/sims/init/index.svelte. 셈은 tests/depth.test.ts 가 PyTorch 와 견준다.
*/
import * as nn from '#kit/nn.ts';
import { rng, type Rng } from '#kit/rng.ts';

/** 한 층의 칸 수. 8×8 그림으로 그려 보일 수 있게 넣는 그림과 크기를 맞췄다 */
export const CELLS = 64;
/** 두 방법이 고르는 시작 크기(표준편차). 한 칸에 들어오는 선도 나가는 선도 64개라 자비에는 √(1/64), 허는 √(2/64) */
export const XAVIER = Math.sqrt(1 / CELLS), HE = Math.sqrt(2 / CELLS);

/** a·w + b. nn.add(nn.matmul(a, w), b) 와 같은 셈을 네 줄씩 묶어 두 배쯤 빠르게 한다. a: [자료 수, 들어오는 칸], w: [들어오는 칸, 나가는 칸]. w 와 b 는 함께 배우거나 함께 멈춘다 */
export function dense(a: nn.T, w: nn.T, b: nn.T): nn.T {
	const n = a.shape[0], k = w.shape[0], m = w.shape[1], x = a.data, y = w.data, d = new Float32Array(n * m);
	for (let i = 0; i < n; i++) {
		const o = i * m, q = i * k;
		for (let j = 0; j < m; j++) d[o + j] = b.data[j];
		let l = 0;
		for (; l + 3 < k; l += 4) {
			const v0 = x[q + l], v1 = x[q + l + 1], v2 = x[q + l + 2], v3 = x[q + l + 3], p0 = l * m, p1 = p0 + m, p2 = p1 + m, p3 = p2 + m;
			for (let j = 0; j < m; j++) d[o + j] += v0 * y[p0 + j] + v1 * y[p1 + j] + v2 * y[p2 + j] + v3 * y[p3 + j];
		}
		for (; l < k; l++) for (let j = 0, v = x[q + l], p = l * m; j < m; j++) d[o + j] += v * y[p + j];
	}
	const o = new nn.T(d, [n, m], true);
	o.prev = [a, w, b];
	o.back = () => {
		const g = o.grad!, ga = a.need ? a.g() : null;
		if (w.need) {
			const gw = w.g(), gb = b.g();
			for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) gb[j] += g[i * m + j];
			let i = 0;
			for (; i + 3 < n; i += 4) for (let l = 0; l < k; l++) {
				const v0 = x[i * k + l], v1 = x[(i + 1) * k + l], v2 = x[(i + 2) * k + l], v3 = x[(i + 3) * k + l], p = l * m, r0 = i * m, r1 = r0 + m, r2 = r1 + m, r3 = r2 + m;
				for (let j = 0; j < m; j++) gw[p + j] += v0 * g[r0 + j] + v1 * g[r1 + j] + v2 * g[r2 + j] + v3 * g[r3 + j];
			}
			for (; i < n; i++) for (let l = 0; l < k; l++) for (let j = 0, v = x[i * k + l], p = l * m, r = i * m; j < m; j++) gw[p + j] += v * g[r + j];
		}
		if (ga) for (let i = 0; i < n; i++) {
			const r = i * m, q = i * k;
			let l = 0;
			for (; l + 3 < k; l += 4) {
				const p0 = l * m, p1 = p0 + m, p2 = p1 + m, p3 = p2 + m;
				let s0 = 0, s1 = 0, s2 = 0, s3 = 0;
				for (let j = 0; j < m; j++) { const e = g[r + j]; s0 += e * y[p0 + j]; s1 += e * y[p1 + j]; s2 += e * y[p2 + j]; s3 += e * y[p3 + j]; }
				ga[q + l] += s0; ga[q + l + 1] += s1; ga[q + l + 2] += s2; ga[q + l + 3] += s3;
			}
			for (; l < k; l++) { let s = 0; for (let j = 0; j < m; j++) s += g[r + j] * y[l * m + j]; ga[q + l] += s; }
		}
	};
	return o;
}

/** 배치 정규화가 배우는 동안 모아 두는 평균과 분산 */
export interface Stat { mean: Float32Array; var: Float32Array }

/** batch: 함께 넣은 자료의 평균과 분산을 쓰고 모아 둔다. peek: 쓰기만 하고 모으지 않는다. stat: 모아 둔 것을 쓴다 */
export type Use = 'batch' | 'peek' | 'stat';
/**
 * 배치 정규화. a 는 [자료 수, 칸 수]. 칸(세로줄)마다 평균 0·분산 1 로 맞춘 뒤 gain 을 곱하고 bias 를 더한다.
 * PyTorch 의 BatchNorm1d 와 같다 (모으는 분산은 n−1 로 나눈다).
 */
export function batchNorm(a: nn.T, gain: nn.T, bias: nn.T, stat: Stat, use: Use = 'batch', eps = 1e-5, momentum = 0.1): nn.T {
	const n = a.shape[0], m = a.shape[1], x = a.data, z = new Float32Array(a.n), d = new Float32Array(a.n), sd = new Float32Array(m), live = use !== 'stat';
	for (let j = 0; j < m; j++) {
		let u = stat.mean[j], v = stat.var[j];
		if (live) {
			u = 0; v = 0;
			for (let i = 0; i < n; i++) u += x[i * m + j];
			u /= n;
			for (let i = 0; i < n; i++) v += (x[i * m + j] - u) ** 2;
			v /= n;
			if (use === 'batch') { stat.mean[j] += momentum * (u - stat.mean[j]); stat.var[j] += momentum * ((v * n) / Math.max(1, n - 1) - stat.var[j]); }
		}
		sd[j] = Math.sqrt(v + eps);
		for (let i = 0; i < n; i++) { const k = i * m + j; z[k] = (x[k] - u) / sd[j]; d[k] = z[k] * gain.data[j] + bias.data[j]; }
	}
	const o = new nn.T(d, a.shape, true);
	o.prev = [a, gain, bias];
	o.back = () => {
		const g = o.grad!, ga = a.need ? a.g() : null, gg = gain.need ? gain.g() : null, gb = bias.need ? bias.g() : null;
		for (let j = 0; j < m; j++) {
			let s = 0, sz = 0;
			for (let i = 0; i < n; i++) { const e = g[i * m + j], w = e * gain.data[j]; s += w; sz += w * z[i * m + j]; if (gg) gg[j] += e * z[i * m + j]; if (gb) gb[j] += e; }
			if (ga) for (let i = 0; i < n; i++) { const k = i * m + j, w = g[k] * gain.data[j]; ga[k] += (live ? w - s / n - (z[k] * sz) / n : w) / sd[j]; }
		}
	};
	return o;
}

export type Act = 'tanh' | 'relu';
export type Norm = 'none' | 'batch' | 'layer';
export interface Spec {
	/** 층의 수 */
	depth: number;
	act: Act;
	/** 시작하는 가중치의 표준편차 */
	sd: number;
	/** 켜면 가중치를 뽑지 않고 모두 똑같이 sd 로 둔다 (0도 된다) */
	same?: boolean;
	norm: Norm;
	/** 두 층마다, 들어온 값을 그대로 더해 주는 지름길 */
	skip: boolean;
	seed: number;
}
export interface Pass {
	/** 층마다 내보낸 값 [자료 수, 64] */
	h: nn.T[];
	/** 활성 함수에 들어가기 전의 값 */
	z: nn.T[];
	/** 숫자 0…9 의 점수 */
	logits: nn.T;
}

/* 같은 씨앗의 난수는 한 번만 뽑아 두고 크기만 곱한다. 시작 크기를 끄는 동안 신경망을 수십 번 새로 만들기 때문이다 */
const drawn = new Map<string, Float32Array[]>();
function draws(seed: number, depth: number): Float32Array[] {
	const key = `${seed}/${depth}`, old = drawn.get(key);
	if (old) return old;
	const r: Rng = rng(seed), z = Array.from({ length: depth + 1 }, (_, l) => Float32Array.from({ length: CELLS * (l < depth ? CELLS : 10) }, () => r.normal()));
	if (drawn.size > 7) drawn.delete(drawn.keys().next().value!);
	drawn.set(key, z);
	return z;
}

export class Deep {
	W: nn.T[] = []; b: nn.T[] = []; gain: nn.T[] = []; bias: nn.T[] = []; stat: Stat[] = [];
	out: nn.T; outb: nn.T;
	constructor(public spec: Spec) {
		const { depth, sd, seed, norm, same } = spec, z = same ? null : draws(seed, depth), zero = () => nn.param(new Float32Array(CELLS), [CELLS]);
		const start = (l: number, m: number) => nn.param(z ? z[l].map((v) => v * sd) : new Float32Array(CELLS * m).fill(sd), [CELLS, m]);
		for (let l = 0; l < depth; l++) {
			this.W.push(start(l, CELLS));
			this.b.push(zero());
			if (norm !== 'none') { this.gain.push(nn.param(new Float32Array(CELLS).fill(1), [CELLS])); this.bias.push(zero()); }
			this.stat.push({ mean: new Float32Array(CELLS), var: new Float32Array(CELLS).fill(1) });
		}
		this.out = start(depth, 10);
		this.outb = nn.param(new Float32Array(10), [10]);
	}
	get params() { return [...this.W, ...this.b, ...this.gain, ...this.bias, this.out, this.outb]; }
	/** 들여다보기만 할 때 가중치의 기울기를 구하지 않게 한다 */
	freeze(on: boolean) { for (const p of this.params) p.need = !on; }
	/** x: [자료 수, 64]. use 는 배치 정규화가 무엇의 평균을 쓸지, gone 은 빼 버릴 묶음(층 두 개)의 번호 */
	forward(x: nn.T, use: Use = 'batch', gone?: ReadonlySet<number>): Pass {
		const { act, norm, skip } = this.spec, h: nn.T[] = [], z: nn.T[] = [];
		let a = x, keep = x;
		for (let l = 0; l < this.W.length; l++) {
			if (l % 2 === 0) keep = a;
			if (gone?.has(l >> 1)) { h.push(a); z.push(a); continue; }
			let v = dense(a, this.W[l], this.b[l]);
			if (norm === 'batch') v = batchNorm(v, this.gain[l], this.bias[l], this.stat[l], use);
			else if (norm === 'layer') v = nn.layerNorm(v, this.gain[l], this.bias[l]);
			if (skip && l % 2 === 1) v = nn.add(v, keep);
			a = act === 'tanh' ? nn.tanh(v) : nn.relu(v);
			z.push(v); h.push(a);
		}
		return { h, z, logits: dense(a, this.out, this.outb) };
	}
}
