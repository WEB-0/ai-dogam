/*
  작은 이야기 세계의 GPT 와, 추측 디코딩에 쓰는 더 작은 초안 모델. 셈은 모두 이 브라우저에서 한다.
  층 3, 머리 4, d 80, 문맥 64 (초안은 층 1, 머리 2, d 32). 층 정규화를 먼저 하는 디코더이고 출력층은 임베딩을 함께 쓴다.
  학습은 tools/train/story_gpt.py. 가중치는 8비트로 줄여 담았다. 직접 만든 이야기로 처음부터 배웠다(CC0).

  const gpt = await loadGpt();
  const { logits, attn, resid } = gpt.forward(begin('민수는 공원에'));      // begin 은 맨 앞에 <시작> 을 붙인다
  const next = softmax(logits.at(-1)!);                                       // 다음 조각의 확률
*/
import { unpack, T, type Packed } from '#kit/nn.ts';
import type { Rng } from '#kit/rng.ts';
import { borrow, type Desk } from './fast.ts';
import { EOS, VOCAB, decode, encode, piece } from './tokens.ts';

export * from './tokens.ts';
export { MEASURED } from './measured.ts';

export interface Config { vocab: number; ctx: number; d: number; layers: number; heads: number }
export interface Options {
	/** 주목 표를 만들지. 빠르게 되풀이해 부를 때는 false (기본 true) */
	attn?: boolean;
	/** 마지막 자리의 점수만 구한다. 이때 logits 는 하나뿐이다. logits.at(-1) 은 언제나 마지막 자리다 */
	last?: boolean;
	/** 꺼 둘 머리 [층, 머리]. 그 머리가 내보내는 값을 0 으로 만든다 */
	off?: readonly (readonly [number, number])[];
	/** 층 사이를 흐르는 값을 고친다. layer 0 은 임베딩, l 은 l번째 층을 지난 값. x[(자리 - from) × d + i] 를 그 자리에서 바꾸면 된다 */
	edit?: (layer: number, x: Float32Array, from: number) => void;
	/** 층 안의 값까지 담는다 (Detail) */
	detail?: boolean;
	/** 앞에서 계산해 둔 키와 값. 주면 그 뒤를 이어서 계산하고, 새 키와 값을 여기에 보탠다 */
	cache?: Cache;
}
/** 층마다 [자리 × d]. 머리 h 는 h·(d/머리 수) 번째 칸부터 d/머리 수 칸을 쓴다 */
export interface Detail {
	q: Float32Array[]; k: Float32Array[]; v: Float32Array[];
	/** [층][머리][자리 × d] 머리 하나가 흐름에 더한 값 */
	head: Float32Array[][];
	/** [층][자리 × d] 앞먹임 신경망이 더한 값. resid[l] + 머리들 + mlp = resid[l + 1] */
	mlp: Float32Array[];
}
export interface Out {
	/** [자리][어휘] 다음 조각의 점수 (소프트맥스 전) */
	logits: Float32Array[];
	/** [층][머리][보는 자리][보이는 자리]. 한 줄의 합은 1, 뒤쪽 자리는 0 */
	attn: number[][][][];
	/** [층 + 1][자리 × d]. 0 은 임베딩, l 은 l번째 층을 지난 값 */
	resid: Float32Array[];
	detail?: Detail;
}
export interface StepOut { logits: Float32Array; /** [층][머리][보이는 자리] */ attn: number[][][]; /** [층 + 1][d] */ resid: Float32Array[] }

/** KV 캐시: 지나온 자리의 키와 값 */
export class Cache {
	/** 지금까지 넣은 조각. 길이가 곧 찬 칸 수다 */
	ids: number[] = [];
	/** 층마다 [자리 × d]. 앞의 n 줄만 차 있다 */
	k: Float32Array[]; v: Float32Array[];
	constructor(readonly config: Config) { const { layers, ctx, d } = config, make = () => Array.from({ length: layers }, () => new Float32Array(ctx * d)); this.k = make(); this.v = make(); }
	get n() { return this.ids.length; }
	/** 똑같은 캐시를 하나 더 만든다 (빔 서치처럼 갈래가 나뉠 때) */
	copy(): Cache { const c = new Cache(this.config); c.ids = this.ids.slice(); this.k.forEach((a, l) => c.k[l].set(a)); this.v.forEach((a, l) => c.v[l].set(a)); return c; }
	/** 앞의 n 조각만 남긴다 (추측 디코딩에서 틀린 조각을 버릴 때) */
	cut(n: number): this { this.ids.length = Math.min(n, this.ids.length); return this; }
}

/* ---------- 셈 ---------- */
function norm(x: Float32Array, xo: number, d: number, g: Float32Array, b: Float32Array, y: Float32Array, yo: number) {
	let u = 0, s = 0;
	for (let i = 0; i < d; i++) u += x[xo + i];
	u /= d;
	for (let i = 0; i < d; i++) s += (x[xo + i] - u) ** 2;
	s = 1 / Math.sqrt(s / d + 1e-5);
	for (let i = 0; i < d; i++) y[yo + i] = (x[xo + i] - u) * s * g[i] + b[i];
}
const gelu = (x: number) => 0.5 * x * (1 + Math.tanh(0.7978845608 * (x + 0.044715 * x * x * x)));
/** 4의 배수로 올린다 */
const four = (n: number) => Math.ceil(n / 4) * 4;
type Ln = readonly [gain: Float32Array, bias: Float32Array];
/** 작업대에서 가중치와 b 가 놓인 자리 */
type At = readonly [w: number, b: number];

export class Gpt {
	readonly config: Config;
	readonly vocab = VOCAB;
	encode = encode; decode = decode; piece = piece;
	/** 작업대에 올릴 가중치. 한 줄이 나가는 값 하나를 맡도록 뒤집어 둔다 */
	readonly packed: Float32Array;
	readonly size: number;
	private layers: { ln1: Ln; qkv: At; out: At; ln2: Ln; up: At; down: At }[];
	private read: At;
	/** 셈하던 값을 두는 자리: 흐름, 정규화한 값, q·k·v, 머리들의 출력, 앞먹임, 점수 */
	private at: { x: number; z: number; h: number; y: number; u: number; o: number };

	/**
	 * weights 는 학습된 가중치 그대로다: wte [어휘, d], wpe [문맥, d], h.0.ln1.weight, h.0.qkv.w [d, 3d], h.0.out.w [d, d], h.0.up.w [d, 4d], h.0.down.w [4d, d], … ln.weight.
	 * w 는 모두 [들어오는 수, 나가는 수] 이고 y = x·w + b 로 쓴다
	 */
	constructor(readonly weights: Record<string, T>, heads: number) {
		const [vocab, d] = weights.wte.shape, layers = Object.keys(weights).filter((k) => k.endsWith('.qkv.w')).length, ctx = weights.wpe.shape[0];
		if (d % 4 || d % heads) throw new Error(`d 는 4와 머리 수의 배수여야 합니다: d ${d}, 머리 ${heads}`);
		this.config = { vocab, ctx, d, layers, heads };
		const parts: [number, Float32Array][] = [];
		let n = 0;
		const put = (a: Float32Array, len = a.length) => { const p = n; parts.push([p, a]); n += len; return p; };
		const lin = (k: string): At => {
			const { shape: [a, b], data } = weights[k + '.w'], o = new Float32Array(a * b);
			for (let i = 0; i < a; i++) for (let j = 0; j < b; j++) o[j * a + i] = data[i * b + j];
			return [put(o), put(weights[k + '.b'].data)];
		};
		const ln = (k: string): Ln => [weights[k + '.weight'].data, weights[k + '.bias'].data];
		this.layers = Array.from({ length: layers }, (_, l) => ({ ln1: ln(`h.${l}.ln1`), qkv: lin(`h.${l}.qkv`), out: lin(`h.${l}.out`), ln2: ln(`h.${l}.ln2`), up: lin(`h.${l}.up`), down: lin(`h.${l}.down`) }));
		this.read = [put(weights.wte.data, four(vocab) * d), put(new Float32Array(four(vocab)))];
		this.packed = new Float32Array(n);
		for (const [p, a] of parts) this.packed.set(a, p);
		this.at = { x: n, z: n += ctx * d, h: n += d, y: n += 3 * d, u: n += d, o: n += 4 * d };
		this.size = n + four(vocab);
	}
	/** 가중치의 수 */
	get count() { return Object.values(this.weights).reduce((s, w) => s + w.n, 0); }
	/** 가중치를 바꾼 새 모델 (양자화, 가지치기). f 가 새 배열을 돌려주면 갈아 끼우고, 돌려주지 않으면 그대로 둔다 */
	remake(f: (name: string, w: T) => Float32Array | void): Gpt {
		return new Gpt(Object.fromEntries(Object.entries(this.weights).map(([k, w]) => { const a = f(k, w); return [k, a ? new T(a, w.shape) : w]; })), this.config.heads);
	}
	cache(): Cache { return new Cache(this.config); }

	/** 조각 번호들을 넣어 모든 자리를 한꺼번에 계산한다. 맨 앞은 BOS 여야 배운 것과 같다 */
	forward(ids: ArrayLike<number>, opt: Options = {}): Out {
		const c = opt.cache ?? this.cache(), P = c.n, N = ids.length, { ctx } = this.config;
		if (P + N > ctx) throw new Error(`이 모델은 한 번에 ${ctx}조각까지만 봅니다 (${P + N}조각)`);
		const o = borrow(this, (desk) => this.run(desk, ids, opt, c, P, N));
		for (let t = 0; t < N; t++) c.ids.push(ids[t]);
		return o;
	}
	private run({ f, mul }: Desk, ids: ArrayLike<number>, opt: Options, c: Cache, P: number, N: number): Out {
		const { d, heads: H, vocab: V } = this.config, { x: X, z: Z, h: A, y: Y, u: U, o: O } = this.at, dh = d / H, root = Math.sqrt(dh), show = opt.attn !== false, { wte, wpe } = this.weights;
		for (let t = 0; t < N; t++) for (let i = 0; i < d; i++) f[X + t * d + i] = wte.data[ids[t] * d + i] + wpe.data[(P + t) * d + i];
		const flow = () => f.slice(X, X + N * d), edit = (l: number) => opt.edit?.(l, f.subarray(X, X + N * d), P);
		edit(0);
		const attn: number[][][][] = [], resid = [flow()], det: Detail | undefined = opt.detail ? { q: [], k: [], v: [], head: [], mlp: [] } : undefined;
		const Q = new Float32Array(N * d), s = new Float64Array(P + N);
		this.layers.forEach((w, l) => {
			const K = c.k[l], W = c.v[l], table: number[][][] = Array.from({ length: H }, () => []);
			for (let t = 0; t < N; t++) {
				norm(f, X + t * d, d, w.ln1[0], w.ln1[1], f, Z); mul(w.qkv[0], w.qkv[1], 3 * d, d, Z, A);
				Q.set(f.subarray(A, A + d), t * d); K.set(f.subarray(A + d, A + 2 * d), (P + t) * d); W.set(f.subarray(A + 2 * d, A + 3 * d), (P + t) * d);
			}
			const off = Array.from({ length: H }, (_, k) => !!opt.off?.some(([a, b]) => a === l && b === k));
			const part = det && Array.from({ length: H }, () => new Float32Array(N * d)), ff = det && new Float32Array(N * d);
			for (let t = 0; t < N; t++) {
				const M = P + t + 1, x = X + t * d; // 자기 자리까지만 본다
				f.fill(0, Y, Y + d);
				for (let k = 0; k < H; k++) {
					const o = k * dh, qo = t * d + o;
					let top = -Infinity, sum = 0;
					for (let j = 0; j < M; j++) { let a = 0; for (let i = 0, p = j * d + o; i < dh; i++) a += Q[qo + i] * K[p + i]; s[j] = a /= root; if (a > top) top = a; }
					for (let j = 0; j < M; j++) sum += s[j] = Math.exp(s[j] - top);
					for (let j = 0; j < M; j++) { const a = (s[j] /= sum); if (!off[k]) for (let i = 0, p = j * d + o, y = Y + o; i < dh; i++) f[y + i] += a * W[p + i]; }
					if (show) { const row = new Array<number>(P + N); for (let j = 0; j < P + N; j++) row[j] = j < M ? s[j] : 0; table[k].push(row); }
					if (part) for (let i = 0; i < d; i++) { let a = f[w.out[1] + i] / H; for (let j = 0, p = w.out[0] + i * d + o; j < dh; j++) a += f[Y + o + j] * f[p + j]; part[k][t * d + i] = a; }
				}
				mul(w.out[0], w.out[1], d, d, Y, Z);
				for (let i = 0; i < d; i++) f[x + i] += f[Z + i];
				norm(f, x, d, w.ln2[0], w.ln2[1], f, Z); mul(w.up[0], w.up[1], 4 * d, d, Z, U);
				for (let i = U; i < U + 4 * d; i++) f[i] = gelu(f[i]);
				mul(w.down[0], w.down[1], d, 4 * d, U, Z);
				for (let i = 0; i < d; i++) f[x + i] += f[Z + i];
				ff?.set(f.subarray(Z, Z + d), t * d);
			}
			edit(l + 1);
			attn.push(table); resid.push(flow());
			if (det) { det.q.push(Q.slice()); det.k.push(K.slice(P * d, (P + N) * d)); det.v.push(W.slice(P * d, (P + N) * d)); det.head.push(part!); det.mlp.push(ff!); }
		});
		const logits: Float32Array[] = [], [g, b] = [this.weights['ln.weight'].data, this.weights['ln.bias'].data];
		for (let t = opt.last ? Math.max(0, N - 1) : 0; t < N; t++) { norm(f, X + t * d, d, g, b, f, Z); mul(this.read[0], this.read[1], four(V), d, Z, O); logits.push(f.slice(O, O + V)); }
		return { logits, attn: show ? attn : [], resid, detail: det };
	}
	/** KV 캐시를 쓰는 한 걸음: 조각 하나만 새로 계산해 cache 에 보탠다. 결과는 forward 의 그 자리와 같다 */
	step(id: number, cache: Cache, opt: Omit<Options, 'cache' | 'last' | 'detail'> = {}): StepOut {
		const o = this.forward([id], { ...opt, cache });
		return { logits: o.logits[0], attn: o.attn.map((a) => a.map((r) => r[0])), resid: o.resid };
	}
	/** 흐름의 값 하나(d 칸)를 바로 다음 조각의 점수로 읽는다. 마지막 층의 값을 넣으면 logits, 중간 층의 값을 넣으면 '로짓 렌즈' */
	lens(v: Float32Array): Float32Array {
		const { d, vocab } = this.config, { z, o } = this.at;
		return borrow(this, ({ f, mul }) => { norm(v, 0, d, this.weights['ln.weight'].data, this.weights['ln.bias'].data, f, z); mul(this.read[0], this.read[1], four(vocab), d, z, o); return f.slice(o, o + vocab); });
	}
	/** 자리마다 -ln(실제로 온 다음 조각의 확률). 길이는 ids.length - 1. 평균에 exp 를 하면 퍼플렉시티 */
	loss(ids: ArrayLike<number>, opt: Options = {}): number[] {
		return this.forward(ids, { attn: false, ...opt }).logits.slice(0, -1).map((z, t) => { let m = -Infinity, s = 0; for (const v of z) if (v > m) m = v; for (const v of z) s += Math.exp(v - m); return m + Math.log(s) - z[ids[t + 1]]; });
	}
	/** ids 뒤를 <끝> 이 나올 때까지 이어 쓴다. ids 까지 담긴 전체를 돌려준다 */
	write(ids: ArrayLike<number>, r: Rng, opt: PickOptions & { max?: number } = {}): number[] {
		const all = Array.from(ids), c = this.cache(), end = Math.min(opt.max ?? Infinity, this.config.ctx);
		let z = this.forward(all, { cache: c, last: true, attn: false }).logits[0];
		while (all.length < end) { const k = pick(z, r, opt); all.push(k); if (k === EOS || all.length >= end) break; z = this.step(k, c, { attn: false }).logits; }
		return all;
	}
}
export interface PickOptions {
	/** 온도. 0 이면 언제나 가장 높은 것 (기본 1) */
	T?: number;
	/** 높은 것 몇 개에서만 고를지. 0 이면 모두 (기본 0) */
	topK?: number;
	/** 확률을 큰 것부터 더해 이만큼 찰 때까지만 남긴다 (기본 1) */
	topP?: number;
}
/** 점수에서 다음 조각 하나를 뽑는다 */
export function pick(logits: ArrayLike<number>, r: Rng, { T = 1, topK = 0, topP = 1 }: PickOptions = {}): number {
	const order = Array.from(logits, (_, i) => i).sort((a, b) => logits[b] - logits[a]);
	if (T <= 0) return order[0];
	const w = order.map((i) => Math.exp((logits[i] - logits[order[0]]) / T)), all = w.reduce((a, b) => a + b, 0);
	let n = topK > 0 ? Math.min(topK, w.length) : w.length;
	if (topP < 1) { const lim = topP * (n < w.length ? w.slice(0, n).reduce((a, b) => a + b, 0) : all); let s = 0, k = 0; while (k < n && s < lim) s += w[k++]; n = Math.max(1, k); }
	return order[r.weighted(w.slice(0, n))];
}

/* ---------- 불러오기. 가중치 파일은 처음 부를 때 한 번만 받는다 ---------- */
let gpt: Promise<Gpt> | undefined, draft: Promise<Gpt> | undefined;
/* 받다가 끊기면 잊는다. 그래야 다음에 부를 때 다시 받는다 */
const retry = (forget: () => void) => (e: unknown): never => { forget(); throw e; };
/** 본 모델 (가중치 파일 약 390KB) */
export const loadGpt = (): Promise<Gpt> => (gpt ??= import('./gpt.json').then((m) => new Gpt(unpack(m.default as unknown as Packed), 4)).catch(retry(() => (gpt = undefined))));
/** 추측 디코딩의 초안 모델 (약 50KB) */
export const loadDraft = (): Promise<Gpt> => (draft ??= import('./draft.json').then((m) => new Gpt(unpack(m.default as unknown as Packed), 2)).catch(retry(() => (draft = undefined))));
