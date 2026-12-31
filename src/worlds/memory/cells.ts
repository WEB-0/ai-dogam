/*
  이야기를 한 낱말씩 읽는 기계의 계산. 가중치는 tools/train/memory.py 가 배워 rnn.json, lucky.json(운 좋게 배운 RNN), lstm.json 에 담았다.

    const m = new Machine('lstm', packed as Packed);
    const steps = m.read(lines);           // 낱말마다 한 걸음. 문장 t 를 다 읽은 뒤는 steps[3 * t + 2]
    steps[8].mem                           // 기억 칸 24개(−1부터 1까지). 그림에 칠하는 값이다
    m.answer(steps[8])                     // 세 사람이 여덟 곳에 있을 확률 [사람][곳]
    trace(m, lines, 0, 1)                  // 첫 문장의 두 번째 낱말을 바꿔 읽히면 기억 칸이 얼마나 달라지나. 문장마다 하나, 그 문장 앞은 NaN
    curve(m, quiz(rng(1), 200))            // 마지막으로 움직인 뒤 지나간 문장 수(0…11)마다 맞힌 비율. score 는 모두 합친 비율까지
    m.read(lines, (t, j) => (t === 5 && j < 6 ? 0 : null))   // 여섯 번째 문장에서 앞의 여섯 칸을 손으로 지운다(문이 있는 기계만)

  100번 맘바는 src/sims/mamba/algo.ts 에 따로 있다. Reads 를 지키므로 trace, kept, score, curve 와 Reading.svelte 를 그대로 쓴다.
  mem 은 띠에 칠하는 값이라 −1부터 1까지여야 한다. 맘바의 상태 h 는 24까지 커지므로 mem 에는 눌러 담은 값을, out 에는 h 를 넣는다.
  씨앗 열 개로 잰 비율(RNN, LSTM, GRU, 맘바, 고르지 않는 맘바 still)과 칸 묶음의 크기는 measured.json 에 있다. 세 편의 그래프가 그것을 그린다.
*/
import { unpack, type Packed } from '../../kit/nn.ts';
import { sigmoid, softmax } from '../../kit/math.ts';
import { alike, ID, LENGTH, PEOPLE, PLACES, since, truth, type Line } from './tale.ts';

export interface Step {
	/** 기억 칸. −1부터 1까지 */
	mem: Float64Array;
	/** 답을 내는 칸으로 나가는 값. LSTM 은 mem 에 내보내는 문을 곱한 것, RNN 은 mem 과 같다 */
	out: Float64Array;
	/** 문이 열린 정도 0…1. 남기는 비율, 쓰는 비율, 내보내는 비율. RNN 에는 없다 */
	keep?: Float64Array; write?: Float64Array; show?: Float64Array;
	/** LSTM 이 줄줄이 이어 가는 값 c. mem 은 이것을 tanh 로 누른 것이다. fresh 는 쓰는 문을 지나기 전의 새 내용 */
	line?: Float64Array; fresh?: Float64Array;
}
/** 문장 t 를 읽는 동안 칸 j 의 남기는 비율을 손으로 정한다. null 이면 기계가 정한 대로 */
export type Hold = (t: number, j: number) => number | null;
export interface Reads { read(lines: readonly Line[], hold?: Hold): Step[]; answer(s: Step): number[][] }

export class Machine implements Reads {
	readonly kind: 'rnn' | 'lstm';
	readonly n: number;
	/** 낱말마다 미리 곱해 둔 W·x + b */
	#x: Float64Array[]; #R: Float64Array; #U: Float64Array; #c: Float64Array; #g: number;
	constructor(kind: 'rnn' | 'lstm', p: Packed) {
		const w = unpack(p), get = (k: string) => Float64Array.from(w[k].data), [H, gH] = w.R.shape, [V, E] = w.emb.shape, emb = get('emb'), W = get('W'), b = get('b');
		this.kind = kind; this.n = H; this.#g = gH; this.#R = get('R'); this.#U = get('U'); this.#c = get('c');
		this.#x = Array.from({ length: V }, (_, v) => { const q = b.slice(); for (let e = 0; e < E; e++) for (let j = 0; j < gH; j++) q[j] += emb[v * E + e] * W[e * gH + j]; return q; });
	}
	read(lines: readonly Line[], hold?: Hold): Step[] {
		const { n, kind } = this, g = this.#g, R = this.#R, out: Step[] = [];
		let h = new Float64Array(n), c = new Float64Array(n);
		lines.forEach((line, t) => line.words.forEach((word) => {
			const q = this.#x[ID.get(word)!].slice(), a = new Float64Array(n);
			if (kind === 'rnn') {
				for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) q[j] += h[i] * R[i * g + j];
				for (let j = 0; j < n; j++) a[j] = Math.tanh(q[j]);
				h = a; out.push({ mem: a, out: a });
			} else {
				for (let i = 0; i < n; i++) for (let j = 0; j < g; j++) q[j] += h[i] * R[i * g + j];
				const [write, keep, show, fresh, d, mem] = [0, 1, 2, 3, 4, 5].map(() => new Float64Array(n));
				for (let j = 0; j < n; j++) {
					write[j] = sigmoid(q[j]); keep[j] = hold?.(t, j) ?? sigmoid(q[n + j]); fresh[j] = Math.tanh(q[2 * n + j]); show[j] = sigmoid(q[3 * n + j]);
					d[j] = keep[j] * c[j] + write[j] * fresh[j]; mem[j] = Math.tanh(d[j]); a[j] = show[j] * mem[j];
				}
				h = a; c = d; out.push({ mem, out: a, keep, write, show, line: d, fresh });
			}
		}));
		return out;
	}
	answer(s: Step): number[][] {
		const M = PLACES.length, K = PEOPLE.length * M, z = this.#c.slice();
		for (let i = 0; i < this.n; i++) for (let j = 0; j < K; j++) z[j] += s.out[i] * this.#U[i * K + j];
		return PEOPLE.map((_, p) => softmax(Array.from(z.subarray(p * M, (p + 1) * M))));
	}
}
/** t번째 문장의 w번째 낱말을 같은 갈래의 다른 낱말로 바꿔 읽혔을 때, 문장이 끝날 때마다 기억 칸 하나가 평균 얼마나 달라지나 */
export function trace(m: Reads, lines: readonly Line[], t: number, w: number, hold?: Hold): number[] {
	const base = m.read(lines, hold), other = alike(lines, t, w), sum = lines.map((_, k) => (k < t ? NaN : 0));
	for (const word of other) {
		const words = lines[t].words.map((x, i) => (i === w ? word : x)) as unknown as Line['words'], s = m.read(lines.with(t, { ...lines[t], words }), hold);
		for (let k = t; k < lines.length; k++) { const a = base[3 * k + 2].mem, b = s[3 * k + 2].mem; let d = 0; for (let j = 0; j < a.length; j++) d += Math.abs(a[j] - b[j]); sum[k] += d / a.length / other.length; }
	}
	return sum;
}
/** 문장 t 를 읽는 동안(앞에서부터 낱말 words 개) 그 앞의 기억이 남은 비율. 낱말마다의 남기는 비율을 칸마다 곱하고, 칸 from…to−1 에서 평균한다 */
export function kept(steps: readonly Step[], t: number, from: number, to: number, words = 3): number {
	let s = 0;
	for (let j = from; j < to; j++) { let k = 1; for (let w = 0; w < words; w++) k *= steps[3 * t + w].keep![j]; s += k; }
	return s / (to - from);
}
export const best = (p: readonly number[]) => p.indexOf(Math.max(...p));
/** 이야기마다 문장이 끝날 때마다 세 사람의 자리를 물어 맞힌 비율. all 은 모두 합친 것, by 는 마지막으로 움직인 뒤 지나간 문장 수(0…11)마다 */
export function score(m: Reads, stories: readonly (readonly Line[])[], hold?: Hold): { all: number; by: number[] } {
	const hit = new Array<number>(LENGTH).fill(0), num = new Array<number>(LENGTH).fill(0);
	for (const s of stories) {
		const steps = m.read(s, hold);
		for (let t = 0; t < s.length; t++) {
			const at = truth(s, t), ago = since(s, t), p = m.answer(steps[3 * t + 2]);
			at.forEach((to, who) => { if (to >= 0) { num[ago[who]]++; if (best(p[who]) === to) hit[ago[who]]++; } });
		}
	}
	return { all: hit.reduce((a, b) => a + b) / num.reduce((a, b) => a + b), by: hit.map((v, k) => v / num[k]) };
}
export const curve = (m: Reads, stories: readonly (readonly Line[])[], hold?: Hold): number[] => score(m, stories, hold).by;
