/*
  문장을 읽고 ‘그것’이 가리키는 낱말과 낱말의 뜻 갈래를 맞히는 아주 작은 모델. 학습은 tools/train/attention.py.
  낱말 하나의 처음 숫자(16개) = 낱말의 벡터 + 조사의 벡터. 순서는 들어 있지 않다.
  1층: 어텐션(머리 4개, 머리마다 숫자 4개) + 두 겹 신경망,  2층: 어텐션만.
*/
import { unpack, type Packed, type T } from '#kit/nn.ts';
import { argmax, softmax } from '#kit/math.ts';
import file from './weights.json' with { type: 'json' };

export type Part = '' | '에' | '이' | '을';
/** 낱말과 조사. ‘이’는 이/가, ‘을’은 을/를 */
export type Piece = readonly [word: string, part: Part];
export const D = 16, HEADS = 4, DH = 4;
export const SORTS: readonly string[] = file.sorts;
/** 답이 될 수 있는 낱말(이름씨)들 */
export const NOUNS: readonly string[] = file.words.slice(0, file.nouns);
/** 배울 때 빼 둔 짝인가 (담는 것, 담길 것) */
export const isHeld = (box: string, thing: string) => file.held.some(([a, b]) => a === box && b === thing);

export interface Look {
	/** [머리][낱말][4] */
	q: number[][][]; k: number[][][]; v: number[][][];
	/** [머리][보는 낱말][보이는 낱말] */
	score: number[][][]; ratio: number[][][];
	/** [머리][보는 낱말][4] 비율만큼 내용을 섞은 것 */
	mixed: number[][][];
}
export interface Read {
	/** 층마다의 어텐션 */
	looks: Look[];
	/** 읽기 전과 읽은 뒤의 숫자 [낱말][16] */
	before: number[][]; after: number[][];
	/** [낱말][이름씨] ‘그것’이 가리키는 낱말의 확률, [낱말][갈래] 뜻 갈래의 확률 */
	it: number[][]; sort: number[][];
}

export class Net {
	private w: Record<string, T>;
	constructor(packed: Packed) { this.w = unpack(packed); }
	get count() { return Object.values(this.w).reduce((s, t) => s + t.n, 0); }
	/** y = x · W + b */
	private lin(x: readonly number[], name: string, bias?: string): number[] {
		const { data, shape: [n, m] } = this.w[name], y = new Array<number>(m).fill(0);
		for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) y[j] += x[i] * data[i * m + j];
		if (bias) for (let j = 0; j < m; j++) y[j] += this.w[bias].data[j];
		return y;
	}
	private norm(x: readonly number[], i: number): number[] {
		const u = x.reduce((a, b) => a + b, 0) / D, s = Math.sqrt(x.reduce((a, b) => a + (b - u) ** 2, 0) / D + 1e-5), g = this.w['g' + i].data, c = this.w['c' + i].data;
		return x.map((v, j) => ((v - u) / s) * g[j] + c[j]);
	}
	private look(x: number[][], layer: number): Look {
		const all = x.map((r) => this.lin(this.norm(r, layer), 'qkv' + layer)), cut = (at: number, h: number) => all.map((r) => r.slice(at * D + h * DH, at * D + (h + 1) * DH));
		const q: number[][][] = [], k: number[][][] = [], v: number[][][] = [], score: number[][][] = [], ratio: number[][][] = [], mixed: number[][][] = [];
		for (let h = 0; h < HEADS; h++) {
			const [Q, K, V] = [cut(0, h), cut(1, h), cut(2, h)];
			const s = Q.map((a) => K.map((b) => a.reduce((t, c, i) => t + c * b[i], 0) / Math.sqrt(DH))), r = s.map((row) => softmax(row));
			q.push(Q); k.push(K); v.push(V); score.push(s); ratio.push(r);
			mixed.push(r.map((row) => V[0].map((_, i) => row.reduce((t, a, j) => t + a * V[j][i], 0))));
		}
		return { q, k, v, score, ratio, mixed };
	}
	/** off 의 [층, 머리]는 섞은 것을 0 으로 만든다 */
	read(words: readonly Piece[], off: readonly (readonly [number, number])[] = []): Read {
		const word = this.w.word.data, part = this.w.part.data;
		let x = words.map(([w, p]) => { const a = file.words.indexOf(w), b = file.parts.indexOf(p); if (a < 0) throw new Error('모르는 낱말: ' + w); return Array.from({ length: D }, (_, i) => word[a * D + i] + part[b * D + i]); });
		const before = x, looks: Look[] = [];
		const add = (l: Look, layer: number) => (x = x.map((r, t) => { const o = this.lin(l.mixed.flatMap((m, h) => (off.some(([a, b]) => a === layer - 1 && b === h) ? m[t].map(() => 0) : m[t])), 'out' + layer); return r.map((v, i) => v + o[i]); }));
		looks.push(this.look(x, 1)); add(looks[0], 1);
		x = x.map((r) => { const u = this.lin(this.norm(r, 3), 'up', 'upb').map((v) => Math.max(0, v)), o = this.lin(u, 'down'); return r.map((v, i) => v + o[i]); });
		looks.push(this.look(x, 2)); add(looks[1], 2);
		const z = x.map((r) => this.norm(r, 4));
		return { looks, before, after: x, it: z.map((r) => softmax(this.lin(r, 'it', 'itb'))), sort: z.map((r) => softmax(this.lin(r, 'sort', 'sortb'))) };
	}
}
/** 씨앗만 달리해 세 번 배운 모델 */
export const NETS: readonly Net[] = (file.nets as unknown as Packed[]).map((p) => new Net(p));
export const SEEDS: readonly number[] = file.seeds;

/** 낱말 하나에 대한 모델의 답. ‘그것’에는 가리키는 낱말, 이름씨에는 뜻 갈래 */
export function answer(r: Read, words: readonly Piece[], i: number): { text: string; p: number } | null {
	const w = words[i][0];
	if (w === '그것') { const k = argmax(r.it[i]); return { text: NOUNS[k], p: r.it[i][k] }; }
	if (NOUNS.includes(w)) { const k = argmax(r.sort[i]); return { text: SORTS[k], p: r.sort[i][k] }; }
	return null;
}

/** 가방에 책이 안/잘 들어간다. 그것이 아주 크다/작다 */
export const FIT = (box: string, thing: string, no: string, size: string): Piece[] => [[box, '에'], [thing, '이'], [no, ''], ['들어간다', ''], ['그것', '이'], ['아주', ''], [size, '']];
/** 아이가 어제 배를 탔다/먹었다/문질렀다 */
export const BOAT = (verb: string): Piece[] => [['아이', '이'], ['어제', ''], ['배', '을'], [verb, '']];
/** FIT 문장에서 ‘그것’이 가리키는 자리: 안 들어가는데 크면 담길 것(1), 작으면 담는 것(0). 잘 들어가면 거꾸로 */
export const truth = (no: string, size: string) => ((no === '안') === (size === '크다') ? 1 : 0);
/** 모델마다 [층, 머리]: ‘그것’이 답을 가장 많이 보는 머리(2층), ‘배’가 움직임말을 가장 많이 보는 머리. 본보기 문장들의 평균으로 고른다 */
export const LEAD = NETS.map((n) => {
	const fit = ['안', '잘'].flatMap((a) => ['크다', '작다'].map((b) => ({ to: truth(a, b), r: n.read(FIT('가방', '책', a, b)) }))), boat = ['탔다', '먹었다', '문질렀다'].map((v) => n.read(BOAT(v)));
	const best = (layers: number[], f: (l: number, h: number) => number) => { const all = layers.flatMap((l) => Array.from({ length: HEADS }, (_, h) => [l, h] as [number, number])); return all[argmax(all.map(([l, h]) => f(l, h)))]; };
	return { it: best([1], (l, h) => fit.reduce((s, q) => s + q.r.looks[l].ratio[h][4][q.to], 0)), verb: best([0, 1], (l, h) => boat.reduce((s, r) => s + r.looks[l].ratio[h][2][3], 0)) };
});
