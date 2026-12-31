/*
  글을 쓰는 쪽(디코더)의 계산. 층이 하나다: 앞에 쓴 것 보기 → 읽는 쪽이 자리마다 내놓은 숫자 보기 → 자리마다 하는 계산.
  읽는 쪽(인코더)은 ../../worlds/pretrained/encoder.ts 가 맡고, 임베딩 표 하나를 읽을 때, 쓸 때, 점수를 낼 때 함께 쓴다.

    const w = new Writer(enc, unpack(json.w));
    const page = w.open(enc.read(ids).z);          // 읽은 글을 펴 놓는다
    const { p, look } = page.put(BOS);             // 조각 하나를 적고, 다음 조각의 확률 [어휘] 와 읽은 글의 자리마다 본 비율 [머리][자리] 를 받는다

  가중치의 이름과 모양은 tools/train/story_t5.py 의 Writer 와 같다. w 는 [들어오는 수, 나가는 수] 이고 y = x·w + b.
*/
import type { T } from '#kit/nn.ts';
import type { Encoder } from '../../worlds/pretrained/encoder';

export interface Next {
	/** 다음 조각의 확률 [어휘] */
	p: Float32Array;
	/** 읽은 글의 자리마다 본 비율 [머리][자리]. 한 줄의 합은 1 */
	look: number[][];
}
export interface Page { put(id: number): Next; /** 지금까지 적은 조각 수 */ readonly n: number }

const gelu = (x: number) => 0.5 * x * (1 + Math.tanh(0.7978845608 * (x + 0.044715 * x * x * x)));

export class Writer {
	constructor(readonly enc: Encoder, readonly w: Record<string, T>) {}
	/** 읽는 쪽과 쓰는 쪽을 합친 가중치의 수 */
	get count() { return this.enc.count + Object.values(this.w).reduce((s, w) => s + w.n, 0); }
	/** 한 번에 쓸 수 있는 조각 수 */
	get most() { return this.w.wpw.shape[0]; }

	private lin(k: string, x: Float32Array): Float32Array {
		const { data: w, shape: [a, b] } = this.w[k + '.w'], y = Float32Array.from(this.w[k + '.b'].data);
		for (let i = 0; i < a; i++) { const v = x[i], o = i * b; for (let j = 0; j < b; j++) y[j] += v * w[o + j]; }
		return y;
	}
	private norm(k: string, x: Float32Array): Float32Array {
		const g = this.w[k + '.weight'].data, b = this.w[k + '.bias'].data, d = x.length, y = new Float32Array(d);
		let u = 0, s = 0;
		for (const v of x) u += v / d;
		for (const v of x) s += (v - u) ** 2;
		s = 1 / Math.sqrt(s / d + 1e-5);
		for (let i = 0; i < d; i++) y[i] = (x[i] - u) * s * g[i] + b[i];
		return y;
	}
	/** 머리마다 q 로 keys 의 줄들을 보고, 본 비율만큼 vals 의 줄들을 섞는다 */
	private mix(q: Float32Array, keys: readonly Float32Array[], vals: readonly Float32Array[]): { y: Float32Array; look: number[][] } {
		const d = q.length, H = this.enc.config.heads, dh = d / H, y = new Float32Array(d), look: number[][] = [];
		for (let o = 0; o < d; o += dh) {
			const s = keys.map((k) => { let a = 0; for (let i = o; i < o + dh; i++) a += q[i] * k[i]; return a / Math.sqrt(dh); }), top = Math.max(...s), e = s.map((v) => Math.exp(v - top)), sum = e.reduce((a, b) => a + b, 0);
			look.push(e.map((v, j) => { const a = v / sum, x = vals[j]; for (let i = o; i < o + dh; i++) y[i] += a * x[i]; return a; }));
		}
		return { y, look };
	}
	open(z: Float32Array): Page {
		const { d } = this.enc.config, wte = this.enc.weights.wte.data, wpw = this.w.wpw.data;
		const K: Float32Array[] = [], V: Float32Array[] = [], k: Float32Array[] = [], v: Float32Array[] = [];
		for (let o = 0; o < z.length; o += d) { const a = this.lin('xkv', z.subarray(o, o + d)); K.push(a.subarray(0, d)); V.push(a.subarray(d)); }
		let n = 0;
		const put = (id: number): Next => {
			let x: Float32Array = new Float32Array(d);
			for (let i = 0; i < d; i++) x[i] = wte[id * d + i] + wpw[n * d + i];
			n++;
			const add = (y: Float32Array) => { for (let i = 0; i < d; i++) x[i] += y[i]; };
			const a = this.lin('qkv', this.norm('ln1', x));
			k.push(a.subarray(d, 2 * d)); v.push(a.subarray(2 * d));
			add(this.lin('out', this.mix(a.subarray(0, d), k, v).y));
			const { y, look } = this.mix(this.lin('xq', this.norm('lnx', x)), K, V);
			add(this.lin('xout', y));
			add(this.lin('down', this.lin('up', this.norm('ln2', x)).map(gelu)));
			x = this.norm('lnw', x);
			const p = this.enc.score(x, 0);
			let top = -Infinity, sum = 0;
			for (const s of p) if (s > top) top = s;
			for (let i = 0; i < p.length; i++) sum += p[i] = Math.exp(p[i] - top);
			for (let i = 0; i < p.length; i++) p[i] /= sum;
			return { p, look };
		};
		return { put, get n() { return n; } };
	}
}
