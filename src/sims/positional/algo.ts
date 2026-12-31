/*
  자리를 알려 주는 세 가지 방법으로 배운 한 층짜리 모델. 학습은 tools/train/positional.py.
    none  자리 표시가 없다
    sin   자리마다 물결 네 벌(사인과 코사인)의 높이를 읽어 낱말의 숫자 16개 가운데 앞의 8개에 더한다
    rope  물음과 이름표를 두 칸씩 짝지어 화살표로 보고, 자리 번호만큼 돌린다
*/
import { unpack, type Packed, type T } from '#kit/nn.ts';
import { clamp, softmax } from '#kit/math.ts';
import file from './weights.json' with { type: 'json' };

export type Kind = 'none' | 'sin' | 'rope';
export const KINDS: readonly Kind[] = ['none', 'sin', 'rope'];
/** 배울 때 쓴 자리의 수 */
export const WIDE = 12;
const D = 16, HEADS = 2, DH = 8;
/** 물결 네 벌이 한 자리에 도는 각도 */
export const TURN = [60, 30, 15, 7.5];
const SPEED = TURN.map((d) => (d * Math.PI) / 180);
/** 자리 → 숫자 8개 (사인, 코사인, 사인, 코사인, …) */
export const waves = (p: number) => SPEED.flatMap((w) => [Math.sin(p * w), Math.cos(p * w)]);
/** 두 자리의 닮은 정도 (−1…1). 숫자 8개를 칸끼리 곱해 더하고 4로 나눈 것이고, 거리만으로 정해진다 */
export const alike = (p: number, q: number) => { const a = waves(p), b = waves(q); return a.reduce((s, v, i) => s + v * b[i], 0) / 4; };
/** 두 칸씩 짝지은 화살표를 자리 번호만큼 돌린다 */
export function rotate(x: readonly number[], p: number): number[] {
	const y = [...x];
	SPEED.forEach((w, r) => { const c = Math.cos(p * w), s = Math.sin(p * w), u = x[2 * r], v = x[2 * r + 1]; y[2 * r] = u * c - v * s; y[2 * r + 1] = u * s + v * c; });
	return y;
}

export interface Out { /** [머리][보는][보이는] */ ratio: number[][][]; /** 낱말마다 ‘했다’의 확률 */ did: number[]; /** 낱말마다 뺄셈의 답 −9…9 의 확률 */ diff: number[][] }
export class Model {
	private w: Record<string, T>;
	constructor(packed: Packed, readonly kind: Kind) { this.w = unpack(packed); }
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
	/** 낱말들과 저마다의 자리 번호 */
	read(words: readonly string[], at: readonly number[]): Out {
		const E = this.w.word.data;
		let x = words.map((w, t) => { const k = file.words.indexOf(w), p = this.kind === 'sin' ? waves(at[t]) : []; if (k < 0) throw new Error('모르는 낱말: ' + w); return Array.from({ length: D }, (_, i) => E[k * D + i] + (p[i] ?? 0)); });
		const all = x.map((r) => this.lin(this.norm(r, 1), 'qkv')), spin = (v: number[], t: number) => (this.kind === 'rope' ? rotate(v, at[t]) : v), mixed = x.map(() => [] as number[]), ratio: number[][][] = [];
		for (let h = 0; h < HEADS; h++) {
			const cut = (k: number) => all.map((r) => r.slice(k * D + h * DH, k * D + (h + 1) * DH)), Q = cut(0).map(spin), K = cut(1).map(spin), V = cut(2);
			const r = Q.map((q) => softmax(K.map((k) => q.reduce((s, v, i) => s + v * k[i], 0) / Math.sqrt(DH)))); ratio.push(r);
			r.forEach((row, t) => mixed[t].push(...V[0].map((_, i) => row.reduce((s, a, j) => s + a * V[j][i], 0))));
		}
		x = x.map((r, t) => { const o = this.lin(mixed[t], 'out'); return r.map((v, i) => v + o[i]); });
		x = x.map((r) => { const o = this.lin(this.lin(this.norm(r, 2), 'up', 'upb').map((v) => Math.max(0, v)), 'down'); return r.map((v, i) => v + o[i]); });
		const z = x.map((r) => this.norm(r, 3));
		return { ratio, did: z.map((r) => softmax(this.lin(r, 'did', 'didb'))[1]), diff: z.map((r) => softmax(this.lin(r, 'diff', 'diffb'))) };
	}
}
export const MODELS = Object.fromEntries(KINDS.map((k) => [k, new Model(file.nets[k] as unknown as Packed, k)])) as Record<Kind, Model>;
/** 문장 앞에 빈자리를 0…40칸 붙였을 때 맞힌 비율 [‘안 먹고 갔다’ 꼴, 뺄셈]. 미리 잰 것 */
export const CURVE = file.curve as unknown as Record<Kind, [go: number, minus: number][]>;

export type Text = 'go' | 'minus';
export const WORDS: Record<Text, readonly string[]> = { go: ['안', '먹고', '갔다'], minus: ['5', '빼기', '2'] };
/** 답을 읽는 낱말 */
export const ASKER: Record<Text, number> = { go: 2, minus: 1 };
/** 낱말 i 를 slot 으로 옮긴다. 말이 되는 차례는 지킨다: ‘갔다’는 늘 맨 뒤, ‘빼기’는 늘 두 수 사이. 다른 낱말과 겹치면 자리를 맞바꾼다 */
export function place(text: Text, at: readonly number[], i: number, slot: number): number[] {
	const c = [...at], last = WIDE - 1;
	if (text === 'go') {
		if (i === 2) { c[2] = clamp(slot, Math.max(at[0], at[1]) + 1, last); return c; }
		const s = clamp(slot, 0, at[2] - 1); if (s === at[1 - i]) c[1 - i] = at[i];
		c[i] = s; return c;
	}
	if (i === 1) { c[1] = clamp(slot, Math.min(at[0], at[2]) + 1, Math.max(at[0], at[2]) - 1); return c; }
	let s = clamp(slot, 0, last); const m = at[1], left = at[i] < m;
	if (s === m) s += left ? -1 : 1;
	if (left !== s < m) c[2 - i] = at[i];
	c[i] = s; return c;
}
/** 바른 답. go: 낱말마다 했는가, minus: 뺄셈의 답 */
export const truth = (text: Text, at: readonly number[]) => (text === 'go' ? { eat: at[0] > at[1], go: at[0] < at[1], diff: 0 } : { eat: false, go: false, diff: (at[0] < at[2] ? 1 : -1) * 3 });
/** 문장과 방법마다, 순서를 바꿨을 때 줄이 가장 많이 옮겨 가는 머리 */
export const LEAD = Object.fromEntries(KINDS.map((k) => [k, Object.fromEntries((['go', 'minus'] as const).map((t) => {
	const a = MODELS[k].read(WORDS[t], [3, t === 'go' ? 4 : 4, 5]), b = MODELS[k].read(WORDS[t], t === 'go' ? [4, 3, 5] : [5, 4, 3]), q = ASKER[t], gap = a.ratio.map((r, h) => r[q].reduce((s, v, j) => s + Math.abs(v - b.ratio[h][q][j]), 0));
	return [t, gap[1] > gap[0] + 1e-6 ? 1 : 0];
}))])) as Record<Kind, Record<Text, number>>;
