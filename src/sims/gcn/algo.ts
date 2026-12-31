/* GCN. 층마다 자기와 친구들의 숫자를 평균 내고, 배운 수 W 를 곱해 b 를 더하고, 0보다 작으면 0으로 만든다(ReLU).
   마지막 층은 ReLU 없이 숫자 두 개(두 편의 점수)를 낸다. 이름표를 단 사람들의 답이 맞도록 모든 W 와 b 를 Adam 으로 고친다.
   사람에 대해 아는 것이 없으므로 입력은 저마다 다른 번호(one-hot)이고, 첫 층의 W 한 줄이 곧 그 사람이 처음에 지닌 숫자다.
   Kipf & Welling (2016)과 다른 점: 이웃의 몫을 두 사람의 친구 수로 정하지 않고 1 ÷ (친구 수 + 1)로 똑같이 나눈다.
   층이 깊으면 끝자리 하나의 차이로도 배운 결과가 갈린다. 그래서 exp 와 log 는 어디서나 값이 같은 exact.ts 의 것을 쓰고 ** 는 쓰지 않는다. */
import { rng } from '../../kit/rng.ts';
import { exp, log } from '../../worlds/cartpole/exact.ts';

type Near = readonly (readonly number[])[];
type Line = readonly [a: number, b: number];

/** 손잡이가 멈추는 층의 수, 사람마다 지니는 숫자의 수, 한 번에 고치는 크기, 고치는 횟수 */
export const STOPS = [0, 1, 2, 3, 4, 6, 8, 12, 16, 24, 32] as const, WIDTH = 16, RATE = 0.01, STEPS = 200;
/** 어느 편일 확률이 이만큼은 되어야 답한 것으로 친다. 못 미치면 ‘모름’ */
export const SURE = 0.55;

export class Gcn {
	readonly n: number;
	/** 층의 수. 0이면 이웃을 보지 않고 저마다의 숫자만으로 답한다 */
	readonly layers: number;
	/** 층마다의 W 와 b. dims[l] 개를 받아 dims[l + 1] 개를 낸다 */
	readonly dims: number[]; readonly W: Float64Array[]; readonly b: Float64Array[];
	/** 고친 횟수 */
	t = 0;
	#near: Near; #known: readonly number[]; #side: readonly number[]; #mix: boolean;
	/* 층마다: 섞기 전(M), 섞은 뒤(Z), ReLU 뒤(H), 거꾸로 온 기울기(G)와 그것을 섞은 것(S) */
	#M: Float64Array[]; #Z: Float64Array[]; #H: Float64Array[]; #G: Float64Array[]; #S: Float64Array[];
	/* W 와 b 의 기울기, Adam 이 기억하는 값 */
	#P: Float64Array[]; #g: Float64Array[]; #m: Float64Array[]; #v: Float64Array[];
	/* 0.9 와 0.999 를 고친 횟수만큼 곱한 것 */
	#c = 1; #d = 1;

	/** known 은 이름표를 단 사람들, side 는 모두의 편(0, 1). 배울 때는 known 의 것만 본다. mix 를 끄면 이웃과 섞지 않는 같은 깊이의 신경망이 된다 */
	constructor(near: Near, layers: number, known: readonly number[], side: readonly number[], seed: number, mix = true) {
		const n = (this.n = near.length), L = Math.max(1, layers), r = rng(seed), z = Math.sqrt(6 / WIDTH);
		this.layers = layers; this.#near = near; this.#known = known; this.#side = side; this.#mix = mix && layers > 0;
		const dims = (this.dims = [n, ...new Array<number>(L - 1).fill(WIDTH), 2]), each = (f: (l: number) => number) => Array.from({ length: L }, (_, l) => new Float64Array(f(l)));
		/* 가운데 층은 ReLU 에 맞춘 고른 난수(He), 마지막 층은 0에서 시작해 처음에는 모두에게 반반이라고 답한다 */
		this.W = each((l) => dims[l] * dims[l + 1]); this.W.slice(0, -1).forEach((w) => { for (let i = 0; i < w.length; i++) w[i] = r.range(-z, z); });
		this.b = each((l) => dims[l + 1]); this.#P = [...this.W, ...this.b];
		[this.#M, this.#Z, this.#H, this.#G, this.#S] = Array.from({ length: 5 }, () => each((l) => n * dims[l + 1]));
		[this.#g, this.#m, this.#v] = Array.from({ length: 3 }, () => this.#P.map((x) => new Float64Array(x.length)));
	}

	/** 층을 차례로 지나 두 편의 점수까지 */
	#forward() {
		const { n, dims, W, b } = this;
		for (let l = 0; l < W.length; l++) {
			const p = dims[l], q = dims[l + 1], w = W[l], c = b[l], M = this.#M[l], Z = this.#Z[l], H = this.#H[l];
			if (!l) M.set(w); // 입력이 one-hot 이면 곱하기는 자기 줄을 꺼내는 일이다
			else {
				const X = this.#H[l - 1]; M.fill(0);
				for (let i = 0; i < n; i++) for (let a = 0; a < p; a++) { const v = X[i * p + a]; if (v) for (let k = 0, x = i * q, y = a * q; k < q; k++) M[x + k] += v * w[y + k]; }
			}
			for (let i = 0; i < n; i++) {
				const x = i * q, f = this.#mix ? this.#near[i] : [], s = 1 / (f.length + 1);
				for (let k = 0; k < q; k++) Z[x + k] = M[x + k];
				for (const j of f) for (let k = 0, y = j * q; k < q; k++) Z[x + k] += M[y + k];
				for (let k = 0; k < q; k++) { const v = (Z[x + k] = Z[x + k] * s + c[k]); H[x + k] = v > 0 ? v : 0; }
			}
		}
		return this.#Z[W.length - 1];
	}
	/** 저마다 1번 편(회장 편)일 확률 */
	answers(): number[] { const Z = this.#forward(); return Array.from({ length: this.n }, (_, i) => 1 / (1 + exp(Z[2 * i] - Z[2 * i + 1]))); }
	/** 마지막 층에서 저마다 이웃에게 보내는 숫자(1번 편 점수 − 0번 편 점수). 자기와 친구들의 것을 평균 내면 그 사람의 점수가 되고, 점수를 시그모이드에 넣으면 answers 가 된다 */
	votes(): number[] { this.#forward(); const l = this.W.length - 1, M = this.#M[l], [c, d] = this.b[l]; return Array.from({ length: this.n }, (_, i) => M[2 * i + 1] - M[2 * i] + d - c); }
	/** 이름표를 단 사람들의 틀린 정도(교차 엔트로피의 평균) */
	loss(): number { const Z = this.#forward(); return this.#known.reduce((s, i) => s + log(1 + exp(this.#off(Z, i))), 0) / this.#known.length; }
	/** 틀린 편의 점수가 맞는 편의 점수보다 높은 만큼 */
	#off(Z: Float64Array, i: number) { return this.#side[i] ? Z[2 * i] - Z[2 * i + 1] : Z[2 * i + 1] - Z[2 * i]; }

	/** 지금의 기울기. W 의 것들 다음에 b 의 것들 */
	slope(): Float64Array[] {
		const { n, dims, W } = this, L = W.length, Z = this.#forward(), last = this.#G[L - 1].fill(0);
		/* 틀린 편일 확률 q 를 1에서 빼지 않고 바로 구한다. 빼면 생기는 10⁻¹⁷ 만 한 찌꺼기를 Adam 이 몇 걸음 만에 0.01 까지 키운다 */
		for (const i of this.#known) { const q = 1 / (1 + exp(-this.#off(Z, i))) / this.#known.length, e = this.#side[i] ? -q : q; last[2 * i] -= e; last[2 * i + 1] += e; }
		for (let l = L - 1; l >= 0; l--) {
			const p = dims[l], q = dims[l + 1], G = this.#G[l], S = this.#S[l].fill(0), gb = this.#g[L + l].fill(0);
			if (l < L - 1) { const z = this.#Z[l]; for (let k = 0; k < G.length; k++) if (z[k] <= 0) G[k] = 0; }
			for (let i = 0; i < n; i++) {
				const x = i * q, f = this.#mix ? this.#near[i] : [], s = 1 / (f.length + 1);
				for (let k = 0; k < q; k++) { gb[k] += G[x + k]; S[x + k] += s * G[x + k]; }
				for (const j of f) for (let k = 0, y = j * q; k < q; k++) S[y + k] += s * G[x + k];
			}
			if (!l) { this.#g[0].set(S); break; }
			const g = this.#g[l].fill(0), w = W[l], X = this.#H[l - 1], down = this.#G[l - 1];
			for (let i = 0; i < n; i++) for (let a = 0; a < p; a++) {
				const v = X[i * p + a]; let s = 0;
				for (let k = 0, x = i * q, y = a * q; k < q; k++) { const e = S[x + k]; s += e * w[y + k]; g[y + k] += v * e; }
				down[i * p + a] = s;
			}
		}
		return this.#g;
	}
	/** 한 번 고친다 (Adam) */
	step() {
		const g = this.slope(), c1 = 1 - (this.#c *= 0.9), c2 = 1 - (this.#d *= 0.999); this.t++;
		this.#P.forEach((x, h) => { const d = g[h], m = this.#m[h], v = this.#v[h]; for (let i = 0; i < x.length; i++) { m[i] = 0.9 * m[i] + 0.1 * d[i]; v[i] = 0.999 * v[i] + 0.001 * d[i] * d[i]; x[i] -= (RATE * (m[i] / c1)) / (Math.sqrt(v[i] / c2) + 1e-8); } });
	}
}
/** 끝까지 배운 신경망 */
export function fit(near: Near, layers: number, known: readonly number[], side: readonly number[], seed: number, mix = true): Gcn {
	const g = new Gcn(near, layers, known, side, seed, mix);
	while (g.t < STEPS) g.step();
	return g;
}

/** 이름표를 달지 않은 사람마다: 1 맞힘, −1 틀림, 0 모름. 이름표를 단 사람은 null */
export const grade = (p: readonly number[], side: readonly number[], known: readonly number[]): (1 | 0 | -1 | null)[] => p.map((v, i) => (known.includes(i) ? null : Math.max(v, 1 - v) < SURE ? 0 : +(v > 0.5) === side[i] ? 1 : -1));
export function tally(p: readonly number[], side: readonly number[], known: readonly number[]) { const m = grade(p, side, known), k = (w: number) => m.filter((v) => v === w).length; return { right: k(1), wrong: k(-1), blank: k(0) }; }

/** 이웃 평균만 L 번 되풀이했을 때, i 에게 j 의 처음 숫자가 섞인 몫 [i][j]. 줄마다 더하면 1 */
export function blend(near: Near, L: number): number[][] {
	let S = near.map((_, i) => near.map((_, j) => +(i === j)));
	for (let l = 0; l < L; l++) S = near.map((f, i) => S[i].map((v, k) => f.reduce((s, j) => s + S[j][k], v) / (f.length + 1)));
	return S;
}
/** 두 사람에게 섞인 것이 겹치는 만큼. 0이면 하나도 안 겹치고 1이면 똑같다 */
export const overlap = (a: readonly number[], b: readonly number[]): number => a.reduce((s, v, k) => s + Math.min(v, b[k]), 0);
/** 다른 편을 잇는 줄의 수 */
export const between = (lines: readonly Line[], side: readonly number[]): number => lines.filter(([a, b]) => side[a] !== side[b]).length;

/** 화면에서 쓰는 처음 숫자의 씨앗 */
export const SEED = 19;
/** 미리 계산한 것(tools/train/gcn_curve.mts, gcn_ref.py). 처음 숫자를 바꾸어 100번씩 배웠다.
   rows: [층의 수, 맞힌 사람의 평균, 아래 10%, 위 10%]. apart: 이웃과 섞지 않는 32층 신경망이 사범과 회장을 구별한 횟수.
   ours, paper: 층이 두 개일 때 여기의 식과 논문의 식으로 맞힌 사람의 평균 */
export const CURVE = {
	runs: 100, apart: 91, ours: 30.2, paper: 30.4,
	rows: [[0, 0, 0, 0], [1, 30, 30, 30], [2, 30.23, 30, 31], [3, 30.76, 30, 31], [4, 30.61, 30, 31], [5, 30.13, 28, 31], [6, 29.68, 27, 31], [8, 28.82, 22, 31], [10, 28.81, 22, 32], [12, 29.76, 28, 31], [14, 29.74, 28, 31], [16, 29.9, 29, 31], [18, 26.29, 0, 31], [20, 21.04, 0, 31], [22, 11.75, 0, 31], [24, 1.82, 0, 0], [28, 0.64, 0, 0], [32, 0.16, 0, 0]]
} as const;
