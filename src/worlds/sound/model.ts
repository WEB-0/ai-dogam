/*
  소리를 듣고 글자를 쓰는 작은 모델 둘과, 표본을 하나씩 이어 소리를 만드는 작은 모델 하나.
  미리 학습한 가중치(8비트로 줄임)를 읽어 브라우저에서 바로 계산한다. 학습은 tools/train/sound_*.py.
  학습 자료: Speech Commands v0.02 의 여덟 낱말 (Pete Warden, Google, CC BY 4.0). 여덟 낱말 말고는 배운 적이 없다.
*/
import { add, gelu, layerNorm, matmul, permute, reshape, rows, scale, softmax, T, unpack, type Packed } from '../../kit/nn';
import { rng } from '../../kit/rng';
import { type Frames, logMel, muDecode, muEncode, unpackSound } from './dsp';

type Weights = Record<string, T>;
/* 시간 방향 합성곱. x: [채널, 시간], 가중치: [나가는 채널, 들어오는 채널, 1, k] */
function conv(x: T, w: T, b: T, stride = 1, gap = 1): T {
	const [C, L] = x.shape, [O, , , k] = w.shape, pad = (k >> 1) * gap, n = Math.floor((L + 2 * pad - gap * (k - 1) - 1) / stride) + 1, y = new Float32Array(O * n);
	for (let o = 0; o < O; o++) {
		const row = y.subarray(o * n, (o + 1) * n).fill(b.data[o]);
		for (let c = 0; c < C; c++) for (let q = 0; q < k; q++) {
			const v = w.data[(o * C + c) * k + q], off = q * gap - pad, a = Math.max(0, Math.ceil(-off / stride)), z = Math.min(n - 1, Math.floor((L - 1 - off) / stride));
			for (let t = a, p = c * L + a * stride + off; t <= z; t++, p += stride) row[t] += v * x.data[p];
		}
	}
	return new T(y, [O, n]);
}
/* 로그 멜 [시간][높이] → [높이, 시간] */
const image = (M: Frames) => { const n = M.length, f = M[0].length, d = new Float32Array(n * f); for (let t = 0; t < n; t++) for (let i = 0; i < f; i++) d[i * n + t] = M[t][i]; return new T(d, [f, n]); };
const split = (x: T): Frames => Array.from({ length: x.shape[0] }, (_, i) => x.data.slice(i * x.shape[1], (i + 1) * x.shape[1]));

/* ---------- 시간마다 글자 확률을 내는 모델 (CTC) ---------- */
/** 0번 '·' 은 빈칸: 여기서는 새 글자를 쓰지 않는다는 뜻 */
export const LETTERS = [...'·defghilnoprstuwy'];
const SHAPE = [[5, 1], [5, 2], [5, 4], [5, 2]] as const;
/** 글자 확률의 한 칸은 0.02초 */
export const STEP = 0.02;
export interface Heard {
	/** probs[t][k]: t·0.02초에서 글자 LETTERS[k] 의 확률. 한 줄을 더하면 1 */
	probs: Frames;
	/** 시간마다 가장 그럴듯한 글자의 번호 */
	path: number[];
	/** 이어진 같은 글자를 하나로 합치고 빈칸을 지운 것 */
	text: string;
}
/** 이어진 같은 글자를 합치고 빈칸을 지운다. at 은 그 글자가 처음 나온 시간 칸 */
export function collapse(path: readonly number[]): { letter: string; at: number }[] {
	return path.flatMap((k, t) => (k && k !== path[t - 1] ? [{ letter: LETTERS[k], at: t }] : []));
}
/** 확률표에서 이 낱말이 나올 확률의 로그. 낱말로 합쳐지는 모든 길의 확률을 더한 것 */
export function wordLogProb(probs: Frames, word: string): number {
	const s = [0, ...[...word].flatMap((c) => [LETTERS.indexOf(c), 0])], n = s.length;
	if (s.includes(-1)) return -Infinity;
	let a = new Float64Array(n), sum = 0;
	a[0] = probs[0][0]; if (n > 1) a[1] = probs[0][s[1]];
	for (let t = 0; t < probs.length; t++) {
		if (t) { const b = new Float64Array(n); for (let i = 0; i < n; i++) b[i] = (a[i] + (a[i - 1] ?? 0) + (s[i] && s[i] !== s[i - 2] ? (a[i - 2] ?? 0) : 0)) * probs[t][s[i]]; a = b; }
		const z = a.reduce((x, y) => x + y, 0);
		if (!z) return -Infinity;
		if (t < probs.length - 1) { sum += Math.log(z); for (let i = 0; i < n; i++) a[i] /= z; }
	}
	return sum + Math.log(a[n - 1] + (a[n - 2] ?? 0) || 0);
}
export class CtcModel {
	constructor(private w: Weights) {}
	/** 소리(16000Hz, 길이는 자유) → 글자 확률표 */
	run(x: ArrayLike<number>): Heard { return this.read(logMel(x)); }
	/** 로그 멜 스펙트로그램을 바로 넣는다 (그림을 지우거나 고친 뒤 다시 읽힐 때) */
	read(M: Frames): Heard {
		const { w } = this, relu = (t: T) => { for (let i = 0; i < t.n; i++) if (t.data[i] < 0) t.data[i] = 0; return t; };
		let h = relu(conv(image(M), w['conv0.w'], w['conv0.b'], 2));
		SHAPE.forEach(([, gap], i) => { const y = relu(conv(h, w[`conv${i + 1}.w`], w[`conv${i + 1}.b`], 1, gap)); for (let j = 0; j < y.n; j++) y.data[j] += h.data[j]; h = y; });
		const probs = split(softmax(permute(conv(h, w['head.w'], w['head.b']), [1, 0]))), path = probs.map((p) => p.indexOf(Math.max(...p)));
		return { probs, path, text: collapse(path).map((c) => c.letter).join('') };
	}
}
export const loadCtc = async () => new CtcModel(unpack((await import('./ctc.json')).default as unknown as Packed));

/* ---------- 듣고 한 글자씩 이어 쓰는 모델 (인코더-디코더 어텐션) ---------- */
export type Task = '받아쓰기' | '한국어로';
export const TOKENS = ['<끝>', '<받아쓰기>', '<한국어로>', ...'defghilnoprstuwy', ...'가네니래로른멈아오왼위쪽춰'];
export interface Written {
	/** 쓴 글자(또는 <끝>)와 번호 */
	token: string; id: number;
	/** 다음 글자로 TOKENS 하나하나가 나올 확률 */
	probs: Float32Array;
	/** 이 글자를 쓸 때 소리의 어느 때를 보았나. 0.02초짜리 50칸, 더하면 1 (머리 넷의 평균) */
	cross: Float32Array;
	/** 머리마다의 교차 어텐션 [머리][50] */
	heads: Frames;
}
export interface Memory { mem: T; /** 인코더의 셀프 어텐션 [머리][50][50] */ self: Frames[] }
export class SeqModel {
	private time: T;
	readonly heads = 4;
	constructor(private w: Weights) {
		const d = w.emb.shape[1], h = d / 2;
		this.time = new T(Float32Array.from({ length: 50 * d }, (_, i) => { const t = Math.floor(i / d), k = i % d, a = t * Math.exp((-Math.log(10000) * (k % h)) / (h - 1)); return k < h ? Math.sin(a) : Math.cos(a); }), [50, d]);
	}
	private line(x: T, n: string) { const { w } = this, y = matmul(x, w[n + '.w']); return w[n + '.b'] ? add(y, w[n + '.b']) : y; }
	private norm(x: T, n: string) { return layerNorm(x, this.w[n + '.w'], this.w[n + '.b']); }
	private attend(x: T, m: T, n: string, causal = false): { y: T; a: T } {
		const H = this.heads, [L, d] = x.shape, S = m.shape[0], k = d / H, cut = (t: T, l: number) => permute(reshape(t, [l, H, k]), [1, 0, 2]);
		const s = scale(matmul(cut(this.line(x, n + '.q'), L), permute(cut(this.line(m, n + '.k'), S), [0, 2, 1])), 1 / Math.sqrt(k));
		if (causal) for (let h = 0; h < H; h++) for (let i = 0; i < L; i++) for (let j = i + 1; j < S; j++) s.data[(h * L + i) * S + j] = -Infinity;
		const a = softmax(s);
		return { y: this.line(reshape(permute(matmul(a, cut(this.line(m, n + '.v'), S)), [1, 0, 2]), [L, d]), n + '.o'), a };
	}
	private feed(x: T, n: string) { return add(x, this.line(gelu(this.line(this.norm(x, n + '.n2'), n + '.up')), n + '.down')); }
	/** 1초 소리를 듣고 50칸짜리 기억으로 바꾼다. 소리마다 한 번만 하면 된다 */
	encode(x: ArrayLike<number>): Memory { return this.encodeMel(logMel(x)); }
	encodeMel(M: Frames): Memory {
		if (M.length !== 100) throw new Error('이 모델은 1초(16000개) 소리만 받습니다');
		const { w } = this, self: Frames[] = [];
		let h = add(permute(gelu(conv(gelu(conv(image(M), w['conv1.w'], w['conv1.b'])), w['conv2.w'], w['conv2.b'], 2)), [1, 0]), this.time);
		for (let i = 0; w[`enc.${i}.n1.w`]; i++) {
			const n = this.norm(h, `enc.${i}.n1`), { y, a } = this.attend(n, n, `enc.${i}.self`);
			h = this.feed(add(h, y), `enc.${i}`);
			self.push(...this.byHead(a));
		}
		return { mem: this.norm(h, 'ne'), self };
	}
	private byHead(a: T): Frames[] { const [H, L, S] = a.shape; return Array.from({ length: H }, (_, h) => Array.from({ length: L }, (_, i) => a.data.slice((h * L + i) * S, (h * L + i + 1) * S))); }
	/** 지금까지 쓴 글자들(맨 앞은 과제 토큰) 다음에 올 글자의 확률과, 그때 소리의 어디를 보는지 */
	next({ mem }: Memory, ids: readonly number[]): Written {
		const { w } = this, L = ids.length;
		let h = add(rows(w.emb, ids), rows(w.pos, ids.map((_, i) => i))), cross: T | undefined;
		for (let i = 0; w[`dec.${i}.n1.w`]; i++) {
			const n = this.norm(h, `dec.${i}.n1`); h = add(h, this.attend(n, n, `dec.${i}.self`, true).y);
			const c = this.attend(this.norm(h, `dec.${i}.nx`), mem, `dec.${i}.cross`); h = this.feed(add(h, c.y), `dec.${i}`); cross = c.a;
		}
		const probs = split(softmax(matmul(this.norm(h, 'nd'), permute(w.emb, [1, 0]))))[L - 1], id = probs.indexOf(Math.max(...probs)), heads = this.byHead(cross!).map((q) => q[L - 1]);
		return { token: TOKENS[id], id, probs, heads, cross: heads[0].map((_, t) => heads.reduce((s, q) => s + q[t], 0) / heads.length) };
	}
	/** 끝까지 받아쓴다. steps 의 마지막은 <끝> */
	run(x: ArrayLike<number> | Memory, task: Task = '받아쓰기'): { text: string; steps: Written[] } {
		const m = 'mem' in x ? x : this.encode(x), ids = [TOKENS.indexOf(`<${task}>`)], steps: Written[] = [];
		while (steps.length < 7) { const s = this.next(m, ids); steps.push(s); if (!s.id) break; ids.push(s.id); }
		return { text: steps.filter((s) => s.id).map((s) => s.token).join(''), steps };
	}
}
export const loadSeq = async () => new SeqModel(unpack((await import('./seq.json')).default as unknown as Packed));

/* ---------- 지난 표본만 보고 다음 표본을 정하는 모델 (인과 팽창 합성곱) ---------- */
/** 이 모델이 배운 소리의 표본율 */
export const WAVE_RATE = 8000;
/** 조건으로 고를 수 있는 홀소리. 번호는 next, generate 의 cond */
export const WAVE_VOWELS = ['아', '에', '이', '오', '우'] as const;
/** 만들던 상태. 이것을 넘기면 멈춘 데서 이어 만든다 */
export interface WaveState {
	/** 지금까지 넣은 표본의 수와 마지막 표본(0…255) */
	t: number; q: number;
	/** 층마다 간격만큼 앞의 값을 기억해 둔 것 */
	past: Float64Array[];
	/** 마지막 표본에서 층마다 나온 값 [층][채널] */
	layers: Float64Array[];
	rand: () => number;
}
export interface WaveOptions {
	/** 낼 홀소리의 번호(WAVE_VOWELS). 함수를 주면 표본마다 바꿀 수 있다 */
	cond?: number | ((t: number) => number);
	/** 1보다 작으면 그럴듯한 값을 더 자주 고른다 */
	temperature?: number;
	seed?: number;
	/** 이어 만들 상태(start 로 만든 것). 주면 seed 는 쓰지 않는다 */
	state?: WaveState;
}
const wide = (t: T) => Float64Array.from(t.data);
/* 세로로 눕힌 행렬: 0인 입력은 통째로 건너뛰려고 열부터 읽는다 */
const tilt = (t: T) => { const [R, C] = t.shape, d = new Float64Array(R * C); for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) d[c * R + r] = t.data[r * C + c]; return d; };
export class WaveModel {
	/** 층마다 앞의 값을 보는 간격 */
	readonly gaps: readonly number[];
	/** 다음 표본을 정할 때 돌아보는 표본의 수 */
	readonly reach: number;
	private ch: number; private skip: number;
	private inW: Float64Array; private inB: Float64Array; private o1: Float64Array; private b1: Float64Array; private o2: Float64Array; private b2: Float64Array;
	private L: { gate: Float64Array; bias: Float64Array; cond: Float64Array; res: Float64Array; resB: Float64Array; out: Float64Array; outB: Float64Array }[];
	private x: Float64Array; private a: Float64Array; private b: Float64Array;
	constructor(w: Weights) {
		const n = Object.keys(w).filter((k) => /^gate\.\d+\.w$/.test(k)).length;
		this.gaps = Array.from({ length: n }, (_, i) => 2 ** i); this.reach = 2 ** n;
		this.ch = w['inp.b'].n; this.skip = w['out1.b'].n;
		this.inW = wide(w['inp.w']); this.inB = wide(w['inp.b']); this.b1 = wide(w['out1.b']); this.b2 = wide(w['out2.b']);
		this.o1 = tilt(new T(w['out1.w'].data, [this.skip, this.skip])); this.o2 = tilt(new T(w['out2.w'].data, [256, this.skip]));
		this.L = this.gaps.map((_, i) => ({ gate: wide(w[`gate.${i}.w`]), bias: wide(w[`gate.${i}.b`]), cond: wide(w[`cond.${i}`]), res: wide(w[`res.${i}.w`]), resB: wide(w[`res.${i}.b`]), out: wide(w[`skip.${i}.w`]), outB: wide(w[`skip.${i}.b`]) }));
		this.x = new Float64Array(this.ch); this.a = new Float64Array(this.skip); this.b = new Float64Array(this.skip);
	}
	start(seed = 1): WaveState { const r = rng(seed); return { t: 0, q: 128, past: this.gaps.map((g) => new Float64Array(g * this.ch)), layers: this.gaps.map(() => new Float64Array(this.ch)), rand: () => r.next() }; }
	/** 방금 나온 표본 q(0…255)를 넣으면 다음 표본이 0…255 일 확률을 낸다. s 는 다음 표본을 위해 바뀐다 */
	next(s: WaveState, q: number, cond = 0, temperature = 1): Float32Array { return this.step(s, q, cond, temperature, new Float32Array(256)); }
	private step(s: WaveState, q: number, cond: number, temperature: number, p: Float32Array): Float32Array {
		const { ch, skip: S, x, a, b, o1, o2, b1, b2 } = this, v = (2 * q) / 255 - 1;
		for (let c = 0; c < ch; c++) x[c] = this.inW[c] * v + this.inB[c];
		a.fill(0);
		for (let i = 0; i < this.L.length; i++) {
			const { gate, bias, cond: C, res, resB, out, outB } = this.L[i], z = s.layers[i], past = s.past[i], at = (s.t % this.gaps[i]) * ch, e = cond * 2 * ch;
			for (let o = 0; o < ch; o++) {
				let f = bias[o] + C[e + o], h = bias[o + ch] + C[e + o + ch], u = o * ch * 2, w = u + ch * ch * 2;
				for (let c = 0; c < ch; c++, u += 2, w += 2) { const l = past[at + c], n = x[c]; f += gate[u] * l + gate[u + 1] * n; h += gate[w] * l + gate[w + 1] * n; }
				z[o] = Math.tanh(f) / (1 + Math.exp(-h));
			}
			for (let c = 0; c < ch; c++) past[at + c] = x[c];
			for (let o = 0, u = 0; o < ch; o++) { let y = resB[o]; for (let c = 0; c < ch; c++) y += res[u++] * z[c]; x[o] += y; }
			for (let o = 0, u = 0; o < S; o++) { let y = outB[o]; for (let c = 0; c < ch; c++) y += out[u++] * z[c]; a[o] += y; }
		}
		s.t++; s.q = q;
		for (let o = 0; o < S; o++) b[o] = b1[o];
		for (let c = 0; c < S; c++) { const g = a[c]; if (g > 0) for (let o = 0, u = c * S; o < S; o++) b[o] += o1[u++] * g; }
		for (let o = 0; o < 256; o++) p[o] = b2[o];
		for (let c = 0; c < S; c++) { const g = b[c]; if (g > 0) for (let o = 0, u = c * 256; o < 256; o++) p[o] += o2[u++] * g; }
		let top = -Infinity, sum = 0;
		for (let o = 0; o < 256; o++) if (p[o] > top) top = p[o];
		for (let o = 0; o < 256; o++) sum += p[o] = Math.exp((p[o] - top) / Math.max(0.01, temperature));
		for (let o = 0; o < 256; o++) p[o] /= sum;
		return p;
	}
	/** 표본 n개를 하나씩 이어 만든다. 같은 state 를 넘겨 가며 조금씩 나누어 불러도 한 번에 만든 것과 같다 */
	generate(n: number, { cond = 0, temperature = 1, seed = 1, state: s = this.start(seed) }: WaveOptions = {}): Float32Array {
		const x = new Float32Array(n), p = new Float32Array(256);
		for (let i = 0; i < n; i++) {
			this.step(s, s.q, typeof cond === 'number' ? cond : cond(s.t), temperature, p);
			let u = s.rand(), q = 0;
			while (q < 255 && (u -= p[q]) >= 0) q++;
			s.q = q; x[i] = muDecode(q);
		}
		return x;
	}
}
export const loadWave = async () => new WaveModel(unpack((await import('./wavenet.json')).default as unknown as Packed));
/** 소리를 이 모델이 쓰는 0…255 번호로 */
export const toWave = (x: ArrayLike<number>) => Uint8Array.from(x, muEncode);
export interface WaveSample { name: 'real' | 'made' | 'early' | 'short'; label: string; samples: Float32Array }
/** 미리 만들어 둔 '아에이오우' 네 벌(표본율 WAVE_RATE, 홀소리마다 0.4초). real 은 배운 소리, 나머지는 모델이 낸 소리 */
export const loadWaveSamples = async (): Promise<WaveSample[]> => (await import('./wavenet-samples.json')).default.sounds.map((s) => ({ name: s.name as WaveSample['name'], label: s.label, samples: unpackSound(s.data) }));
