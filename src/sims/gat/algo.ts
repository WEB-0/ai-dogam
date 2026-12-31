/* 그래프 어텐션(GAT) 층 하나. 사람마다 숫자 WIDTH 개(h)를 지니고, 그 숫자를 읽어 누구의 말을 얼마나 들을지 정한다.
     점수  e = LeakyReLU(a₁·hᵢ + a₂·hⱼ)      i 는 듣는 사람, j 는 말하는 사람(i 자신과 친구들)
     몫    α = 소프트맥스(e)                    i 가 듣는 사람들끼리 나누어 더하면 1
     답    두 편의 점수 = Σ α (hⱼ C + d)        마지막에 숫자 WIDTH 개를 두 편의 점수로 바꾼다
   a₁ 과 a₂ 를 0에 묶으면 점수가 모두 0이라 저마다 똑같은 몫이 된다. 바로 GCN 편에서 섞는 방법이다(pick 을 끈다).
   사람에 대해 아는 것이 없으니 h 자체를 배운다(입력이 저마다 다른 번호일 때 W 의 줄이 곧 h 다).
   Veličković 와 동료들(2017)의 신경망에서 줄인 것: 층 하나, 헤드 하나, 드롭아웃 없음. 나누는 법(위의 두 줄)은 같다.
   배운 결과가 어디서나 같도록 exp 와 log 는 exact.ts 의 것을 쓰고 ** 는 쓰지 않는다. */
import { rng } from '../../kit/rng.ts';
import { exp, log } from '../../worlds/cartpole/exact.ts';

type Near = readonly (readonly number[])[];

/** 사람마다 지니는 숫자의 수, 한 번에 고치는 크기, 고치는 횟수 */
export const WIDTH = 32, RATE = 0.01, STEPS = 200;
/** LeakyReLU: 0보다 작은 수를 5분의 1로 줄인다 */
export const LEAK = 0.2, leaky = (x: number): number => (x > 0 ? x : LEAK * x);

/** 배운 숫자에서 읽어 낸 것. 사람마다: 들을 때 쓰는 수 a₁·h, 말할 때 쓰는 수 a₂·h(클수록 누구에게나 크게 들린다), 하는 말(양수면 회장 편 쪽) */
export interface Read { ear: readonly number[]; voice: readonly number[]; word: readonly number[] }
/** 한 사람이 듣는 것. who 의 맨 앞은 자기 자신이고, share 를 모두 더하면 1, z 는 몫만큼 더한 점수, p 는 회장 편일 확률 */
export interface Heard { who: number[]; e: number[]; share: number[]; z: number; p: number }

const softmax = (e: readonly number[]): number[] => { const top = Math.max(...e), w = e.map((v) => (v === -Infinity ? 0 : exp(v - top))), s = w.reduce((a, b) => a + b, 0); return w.map((v) => v / s); };
/** i 가 누구의 말을 얼마나 듣는가. shut 에 든 사람의 말은 막는다(점수를 −∞ 로 둔다) */
export function hear(r: Read, near: Near, i: number, shut: readonly number[] = []): Heard {
	const who = [i, ...near[i]], e = who.map((j) => (shut.includes(j) ? -Infinity : leaky(r.ear[i] + r.voice[j]))), share = softmax(e);
	const z = who.reduce((s, j, k) => s + share[k] * r.word[j], 0);
	return { who, e, share, z, p: 1 / (1 + exp(-z)) };
}

export class Gat {
	readonly n: number;
	/** 사람마다의 숫자 h (n × WIDTH), 듣는 쪽 a₁, 말하는 쪽 a₂, 두 편의 점수로 바꾸는 C (WIDTH × 2)와 d */
	readonly H: Float64Array; readonly a1 = new Float64Array(WIDTH); readonly a2 = new Float64Array(WIDTH); readonly C = new Float64Array(2 * WIDTH); readonly d = new Float64Array(2);
	/** 고친 횟수 */
	t = 0;
	#near: Near; #known: readonly number[]; #side: readonly number[]; #pick: boolean;
	#P: Float64Array[]; #g: Float64Array[]; #m: Float64Array[]; #v: Float64Array[]; #c = 1; #k = 1;

	/** known 은 편을 알려 준 사람들, side 는 모두의 편(0, 1). 배울 때는 known 의 것만 본다. pick 을 끄면 늘 같은 비율로 섞는다 */
	constructor(near: Near, known: readonly number[], side: readonly number[], seed: number, pick = true) {
		const n = (this.n = near.length), r = rng(seed), z = Math.sqrt(6 / WIDTH);
		this.#near = near; this.#known = known; this.#side = side; this.#pick = pick;
		this.H = Float64Array.from({ length: n * WIDTH }, () => r.range(-z, z));
		this.#P = [this.H, this.a1, this.a2, this.C, this.d];
		[this.#g, this.#m, this.#v] = [0, 1, 2].map(() => this.#P.map((x) => new Float64Array(x.length)));
	}
	#dot(i: number, a: Float64Array, off = 0, by = 1) { let s = 0; for (let q = 0; q < WIDTH; q++) s += this.H[i * WIDTH + q] * a[q * by + off]; return s; }
	/** 사람마다 듣는 쪽, 말하는 쪽, 하는 말 */
	read(): Read {
		const each = (f: (i: number) => number) => Array.from({ length: this.n }, (_, i) => f(i)), { a1, a2, C, d } = this;
		return { ear: each((i) => this.#dot(i, a1)), voice: each((i) => this.#dot(i, a2)), word: each((i) => this.#dot(i, C, 1, 2) - this.#dot(i, C, 0, 2) + d[1] - d[0]) };
	}
	/** 편을 알려 준 사람들의 틀린 정도(교차 엔트로피의 평균) */
	loss(): number { const r = this.read(); return this.#known.reduce((s, i) => { const { z } = hear(r, this.#near, i); return s + log(1 + exp(this.#side[i] ? -z : z)); }, 0) / this.#known.length; }

	/** 지금의 기울기. H, a₁, a₂, C, d 의 차례 */
	slope(): Float64Array[] {
		const r = this.read(), { H, a1, a2, C } = this, [gH, g1, g2, gC, gd] = this.#g; for (const g of this.#g) g.fill(0);
		for (const i of this.#known) {
			const { who, share, z } = hear(r, this.#near, i);
			/* dz: 점수 z 를 1 올릴 때 틀린 정도가 바뀌는 만큼. 확률에서 1을 빼지 않고 바로 구한다(빼면 남는 10⁻¹⁷ 만 한 찌꺼기를 Adam 이 키운다) */
			const y = this.#side[i], dz = (y ? -1 : 1) / (1 + exp(y ? z : -z)) / this.#known.length;
			gd[1] += dz; gd[0] -= dz;
			/* 점수 e 를 거쳐 가는 기울기. 몫을 다 더하면 1이라 de 를 다 더하면 0이다. 그래서 듣는 쪽으로 가는 기울기는 LeakyReLU 의 두 기울기가 섞였을 때만 남는다 */
			const de = who.map((j, k) => share[k] * (r.word[j] - z) * dz), up = who.map((j) => r.ear[i] + r.voice[j] > 0), mixed = up.includes(true) && up.includes(false);
			const ear = this.#pick && mixed ? (1 - LEAK) * de.reduce((s, v, k) => (up[k] ? s + v : s), 0) : 0;
			who.forEach((j, k) => {
				const w = share[k] * dz, v = this.#pick ? de[k] * (up[k] ? 1 : LEAK) : 0;
				for (let q = 0, x = j * WIDTH; q < WIDTH; q++) { const h = H[x + q]; gC[2 * q + 1] += w * h; gC[2 * q] -= w * h; g2[q] += v * h; gH[x + q] += w * (C[2 * q + 1] - C[2 * q]) + v * a2[q]; }
			});
			if (ear) for (let q = 0, x = i * WIDTH; q < WIDTH; q++) { g1[q] += ear * H[x + q]; gH[x + q] += ear * a1[q]; }
		}
		return this.#g;
	}
	/** 한 번 고친다 (Adam) */
	step() {
		const g = this.slope(), c1 = 1 - (this.#c *= 0.9), c2 = 1 - (this.#k *= 0.999); this.t++;
		this.#P.forEach((x, l) => { const d = g[l], m = this.#m[l], v = this.#v[l]; for (let i = 0; i < x.length; i++) { m[i] = 0.9 * m[i] + 0.1 * d[i]; v[i] = 0.999 * v[i] + 0.001 * d[i] * d[i]; x[i] -= (RATE * (m[i] / c1)) / (Math.sqrt(v[i] / c2) + 1e-8); } });
	}
}
/** 끝까지 배운 신경망에서 읽어 낸 것 */
export function learn(near: Near, known: readonly number[], side: readonly number[], seed: number, pick = true): Read { const g = new Gat(near, known, side, seed, pick); while (g.t < STEPS) g.step(); return g.read(); }
/** 저마다 회장 편일 확률 */
export const answers = (r: Read, near: Near): number[] => near.map((_, i) => hear(r, near, i).p);

/** 화면에서 처음에 보이는 신경망의 씨앗 */
export const FIRST = 80;
/** 씨앗 1–100으로 배운 결과(tests/gat.test.ts 가 다시 세어 본다). even, pick 은 같은 비율로 섞을 때와 어텐션으로 섞을 때 맞힌 사람의 평균, better 는 어텐션이 더 많이 맞힌 횟수,
   quiet 는 사범과 회장이 모두, 둘 다의 친구 네 사람의 말을 나머지 친구의 말보다 (평균으로) 작게 들은 횟수.
   more 는 답을 알려 준 사람을 known 명(사범과 회장, 그리고 두 편에서 똑같이 뽑은 사람들)으로 늘렸을 때, 나머지 사람 가운데 맞힌 사람의 평균 */
export const RUNS = { runs: 100, even: 30.98, pick: 28.7, better: 3, quiet: 97, more: { known: 16, even: 16.65, pick: 16.59 } } as const;
