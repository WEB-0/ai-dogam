/*
  앞뒤를 모두 보며 읽는 신경망(트랜스포머 인코더)의 셈. BERT(bert.ts)가 쓴다.
  낱말 목록을 모르므로 다른 말뭉치로 배운 모델도 돌린다. 문장 임베딩이나 T5 의 읽는 쪽도 가중치의 이름과 모양만 맞추면 된다.

    const enc = new Encoder(unpack(json), 4);      // 4 는 머리 수
    const { z, attn } = enc.read(ids);             // z[자리 × d + i]: 자리마다의 숫자 d 개. attn[층][머리][보는 자리][보이는 자리]
    enc.score(z, at)                               // at 자리에 어느 조각이 맞는지 점수 (가린 낱말 맞히기). softmax 하면 확률
    enc.mean(z)                                    // 모든 자리의 숫자를 평균 낸 것 d 개 (문장 하나를 숫자로)

  가중치의 이름과 모양은 tools/train/story_bert.py 의 Bert 와 같다: wte [어휘, d], wpe [문맥, d], h.0.ln1.weight, h.0.qkv.w [d, 3d],
  h.0.out.w [d, d], h.0.up.w [d, m], h.0.down.w [m, d], … ln.weight. w 는 모두 [들어오는 수, 나가는 수] 이고 y = x·w + b.
  층 정규화를 먼저 하고, 점수는 임베딩을 함께 쓴다. d 와 m 은 4의 배수여야 한다.
*/
import type { T } from '#kit/nn.ts';
import { borrow, type Desk } from '../story/fast.ts';

export interface Read {
	/** [자리 × d] 맨 위 층을 지나 정규화한 숫자 */
	z: Float32Array;
	/** [층][머리][보는 자리][보이는 자리]. 한 줄의 합은 1 */
	attn: number[][][][];
	/** [층 + 1][자리 × d]. 0 은 읽기 전, l 은 l번째 층을 지난 값 */
	flow: Float32Array[];
}
export interface ReadOptions {
	/** 본 비율과 층마다의 숫자를 담을지. 빠르게 되풀이해 부를 때는 false (기본 true) */
	look?: boolean;
	/** 꺼 둘 머리 [층, 머리] */
	off?: readonly (readonly [number, number])[];
}

function norm(x: Float32Array, xo: number, d: number, g: Float32Array, b: Float32Array, y: Float32Array, yo: number) {
	let u = 0, s = 0;
	for (let i = 0; i < d; i++) u += x[xo + i];
	u /= d;
	for (let i = 0; i < d; i++) s += (x[xo + i] - u) ** 2;
	s = 1 / Math.sqrt(s / d + 1e-5);
	for (let i = 0; i < d; i++) y[yo + i] = (x[xo + i] - u) * s * g[i] + b[i];
}
const gelu = (x: number) => 0.5 * x * (1 + Math.tanh(0.7978845608 * (x + 0.044715 * x * x * x)));
const four = (n: number) => Math.ceil(n / 4) * 4;
type Ln = readonly [gain: Float32Array, bias: Float32Array];
/** 작업대에서 가중치와 b 가 놓인 자리 */
type At = readonly [w: number, b: number];

export class Encoder {
	readonly config: { vocab: number; ctx: number; d: number; layers: number; heads: number; wide: number };
	/** 작업대에 올릴 가중치 (fast.ts 의 borrow 가 쓴다) */
	readonly packed: Float32Array;
	readonly size: number;
	private layers: { ln1: Ln; qkv: At; out: At; ln2: Ln; up: At; down: At }[];
	private table: At;
	private at: { x: number; z: number; h: number; y: number; u: number; o: number };

	constructor(readonly weights: Record<string, T>, heads: number) {
		const [vocab, d] = weights.wte.shape, layers = Object.keys(weights).filter((k) => k.endsWith('.qkv.w')).length, ctx = weights.wpe.shape[0], wide = weights['h.0.up.w'].shape[1];
		if (d % 4 || wide % 4 || d % heads) throw new Error(`d 와 m 은 4의 배수, d 는 머리 수의 배수여야 합니다: d ${d}, m ${wide}, 머리 ${heads}`);
		this.config = { vocab, ctx, d, layers, heads, wide };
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
		this.table = [put(weights.wte.data, four(vocab) * d), put(new Float32Array(four(vocab)))];
		this.packed = new Float32Array(n);
		for (const [p, a] of parts) this.packed.set(a, p);
		this.at = { x: n, z: n += ctx * d, h: n += d, y: n += 3 * d, u: n += d, o: n += wide };
		this.size = n + four(vocab);
	}
	/** 가중치의 수 */
	get count() { return Object.values(this.weights).reduce((s, w) => s + w.n, 0); }

	/** 조각 번호들을 넣어 모든 자리를 한꺼번에 읽는다 */
	read(ids: ArrayLike<number>, opt: ReadOptions = {}): Read {
		if (ids.length > this.config.ctx) throw new Error(`이 모델은 한 번에 ${this.config.ctx}조각까지만 봅니다 (${ids.length}조각)`);
		return borrow(this, (desk) => this.run(desk, ids, opt));
	}
	private run({ f, mul }: Desk, ids: ArrayLike<number>, opt: ReadOptions): Read {
		const { d, heads: H, wide } = this.config, { x: X, z: Z, h: A, y: Y, u: U } = this.at, N = ids.length, dh = d / H, root = Math.sqrt(dh), show = opt.look !== false, { wte, wpe } = this.weights;
		for (let t = 0; t < N; t++) for (let i = 0; i < d; i++) f[X + t * d + i] = wte.data[ids[t] * d + i] + wpe.data[t * d + i];
		const attn: number[][][][] = [], flow = show ? [f.slice(X, X + N * d)] : [];
		const Q = new Float32Array(N * d), K = new Float32Array(N * d), W = new Float32Array(N * d), s = new Float64Array(N);
		this.layers.forEach((w, l) => {
			const table: number[][][] = Array.from({ length: H }, () => []);
			for (let t = 0; t < N; t++) {
				norm(f, X + t * d, d, w.ln1[0], w.ln1[1], f, Z); mul(w.qkv[0], w.qkv[1], 3 * d, d, Z, A);
				Q.set(f.subarray(A, A + d), t * d); K.set(f.subarray(A + d, A + 2 * d), t * d); W.set(f.subarray(A + 2 * d, A + 3 * d), t * d);
			}
			const off = Array.from({ length: H }, (_, k) => !!opt.off?.some(([a, b]) => a === l && b === k));
			for (let t = 0; t < N; t++) {
				const x = X + t * d;
				f.fill(0, Y, Y + d);
				for (let k = 0; k < H; k++) {
					const o = k * dh, qo = t * d + o;
					let top = -Infinity, sum = 0;
					for (let j = 0; j < N; j++) { let a = 0; for (let i = 0, p = j * d + o; i < dh; i++) a += Q[qo + i] * K[p + i]; s[j] = a /= root; if (a > top) top = a; }
					for (let j = 0; j < N; j++) sum += s[j] = Math.exp(s[j] - top);
					for (let j = 0; j < N; j++) { const a = (s[j] /= sum); if (!off[k]) for (let i = 0, p = j * d + o, y = Y + o; i < dh; i++) f[y + i] += a * W[p + i]; }
					if (show) table[k].push(Array.from(s));
				}
				mul(w.out[0], w.out[1], d, d, Y, Z);
				for (let i = 0; i < d; i++) f[x + i] += f[Z + i];
				norm(f, x, d, w.ln2[0], w.ln2[1], f, Z); mul(w.up[0], w.up[1], wide, d, Z, U);
				for (let i = U; i < U + wide; i++) f[i] = gelu(f[i]);
				mul(w.down[0], w.down[1], d, wide, U, Z);
				for (let i = 0; i < d; i++) f[x + i] += f[Z + i];
			}
			if (show) { attn.push(table); flow.push(f.slice(X, X + N * d)); }
		});
		const z = new Float32Array(N * d), g = this.weights['ln.weight'].data, b = this.weights['ln.bias'].data;
		for (let t = 0; t < N; t++) norm(f, X + t * d, d, g, b, z, t * d);
		return { z, attn, flow };
	}
	/** at 자리의 숫자를 조각마다의 임베딩과 곱한 점수 [어휘] */
	score(z: Float32Array, at: number): Float32Array {
		const { d, vocab } = this.config, { z: Z, o: O } = this.at;
		return borrow(this, ({ f, mul }) => { f.set(z.subarray(at * d, (at + 1) * d), Z); mul(this.table[0], this.table[1], four(vocab), d, Z, O); return f.slice(O, O + vocab); });
	}
	/** 자리마다의 숫자를 평균 낸 것 [d] */
	mean(z: Float32Array): Float32Array {
		const { d } = this.config, n = z.length / d, m = new Float32Array(d);
		for (let i = 0; i < z.length; i++) m[i % d] += z[i] / n;
		return m;
	}
}
