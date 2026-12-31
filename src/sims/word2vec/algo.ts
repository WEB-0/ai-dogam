/*
  작은 글(직접 쓴 문장)로 낱말의 자리를 평면에 바로 배운다. 배우는 방법은 worlds/words/word2vec.ts 의 스킵그램 + 네거티브 샘플링 그대로이고, 두 가지만 다르다.
  - 두 벡터의 곱에서 log(가짜 짝의 수)를 뺀 뒤 확률로 바꾼다. 그러면 ‘우연히 만나는 만큼’이 곱 0 이 되어, 상관없는 낱말들이 원점을 사이에 두고 사방으로 갈라진다.
    빼지 않으면 상관없는 짝마다 곱이 −1.6 으로 밀려, 평면에서는 모든 낱말이 한쪽에 길게 몰린다.
  - 배우는 도중에 문장을 바꿀 수 있다(teach). 점의 자리는 그대로 두고 이어서 배운다.
*/
import { josa } from '#kit/format.ts';
import { rng } from '#kit/rng.ts';
import { CORPUS, GROUP_OF, GROUPS } from '../../worlds/words/corpus.ts';
import { Word2Vec } from '../../worlds/words/word2vec.ts';

/** 평면에는 무리 아홉이 서로 떨어져 있을 자리가 없어 네 가지 이야기만 쓴다 */
export const TOPICS = ['동물', '음식', '탈것', '옷'] as const;
export type Team = (typeof TOPICS)[number];
/** 색을 칠하고 이름을 붙이는 낱말 24개 */
export const NOUNS: readonly string[] = TOPICS.flatMap((t) => [...GROUPS[t]]);
export const teamOf = (w: string) => { const g = GROUP_OF.get(w); return TOPICS.includes(g as Team) ? (g as Team) : undefined; };

/** 띄어 쓴 마디 하나. base 는 배울 때 쓰는 기본꼴 */
export interface Bit { text: string; base: string }
export type Line = readonly Bit[];
export const LINES: readonly Line[] = CORPUS.filter((s) => TOPICS.includes(s.topic as Team)).map((s) => s.words.map((text, i) => ({ text, base: s.base[i] })));
export const has = (l: Line, w: string) => l.some((b) => b.base === w);

const TWINS: [string, Parameters<typeof josa>[1]][] = [['이', '이'], ['가', '이'], ['을', '을'], ['를', '을'], ['은', '은'], ['는', '은'], ['과', '과'], ['와', '과']];
/** 문장에서 낱말 from 이 있던 자리에 to 를 넣는다. 조사도 받침에 맞춘다: 기차를 → 빵을 */
export function swap(l: Line, from: string, to: string): Line {
	return l.map((b) => { if (b.base !== from) return b; const tail = b.text.slice(from.length), j = TWINS.find(([t]) => t === tail); return { base: to, text: j ? josa(to, j[1]) : to + tail }; });
}
/** 낱말 word 를 slot 자리에 넣어 가르칠 문장. word 가 나오던 문장은 모두 빼고, slot 이 나오는 문장마다 slot 을 word 로 바꾼 문장을 하나씩 더한다 */
export function rewrite(word: string, slot?: string): Line[] {
	if (!slot || slot === word) return [...LINES];
	return [...LINES.filter((l) => !has(l, word)), ...LINES.filter((l) => has(l, slot) && !has(l, word)).map((l) => swap(l, slot, word))];
}

export const WINDOW = 2, FAKES = 5, RATE = 0.05, MIN = 5, SHIFT = Math.log(FAKES);
const sig = (x: number) => 1 / (1 + Math.exp(-x));

export class Flat extends Word2Vec {
	constructor(seed = 1, lines: readonly Line[] = LINES) {
		super(lines.map((l) => l.map((b) => b.base)), { dim: 2, window: WINDOW, negative: FAKES, rate: RATE, min: MIN, seed });
		const r = rng(900 + seed);
		for (let i = 0; i < this.V.length; i++) this.V[i] = i % 2 ? r.range(-1.7, 1.7) : r.range(-2.2, 2.2);
	}
	/** 문장을 바꾼다. 낱말과 자리는 그대로 두고 연습할 짝만 새로 만든다 */
	teach(lines: readonly Line[]) {
		const s = lines.map((l) => l.flatMap((b) => this.index.get(b.base) ?? [])).filter((x) => x.length > 1);
		Object.assign(this, { sentences: s, pairs: s.flatMap((x) => x.flatMap((c, i) => x.flatMap((o, j): [number, number][] => (i !== j && Math.abs(i - j) <= this.window ? [[c, o]] : [])))) });
	}
	guess(center: number, context: number): number { return sig(this.V[2 * center] * this.U[2 * context] + this.V[2 * center + 1] * this.U[2 * context + 1] - SHIFT); }
	/** 진짜 짝 하나와 가짜 짝들로 한 걸음 배운다. 고치기 전의 손실을 돌려준다 */
	learn(center: number, context: number, fakes: readonly number[]): number {
		if (center === this.watch) this.seen.push({ context, fakes });
		const { V, U, rate } = this, c = 2 * center;
		let loss = 0, bx = 0, by = 0;
		for (let k = -1; k < fakes.length; k++) {
			const o = 2 * (k < 0 ? context : fakes[k]), p = sig(V[c] * U[o] + V[c + 1] * U[o + 1] - SHIFT), g = p - (k < 0 ? 1 : 0);
			loss -= Math.log(Math.max(k < 0 ? p : 1 - p, 1e-9));
			bx += g * U[o]; by += g * U[o + 1];
			U[o] -= rate * g * V[c]; U[o + 1] -= rate * g * V[c + 1];
		}
		V[c] -= rate * bx; V[c + 1] -= rate * by;
		return loss;
	}
	/** 고른 낱말이 가운데였던 짝과, 그때 뽑은 가짜들. 화면에 보일 것만 한 번 훑을 때마다 새로 담는다 */
	seen: { context: number; fakes: readonly number[] }[] = [];
	/** 문장 전부를 한 번 훑는다. 가운데가 watch 인 짝을 seen 에 담는다. 평균 손실을 돌려준다 */
	sweep(watch: number): number { this.watch = watch; this.seen = []; return this.train(1); }
	private watch = -1;
	/** 문장 하나만 times 번 배운다 */
	drill(l: Line, times: number, watch: number) {
		const s = l.flatMap((b) => this.index.get(b.base) ?? []);
		this.watch = watch;
		for (; times > 0; times--) { this.seen = []; s.forEach((c, i) => s.forEach((o, j) => { if (i !== j && Math.abs(i - j) <= this.window) this.learn(c, o, this.fakes(o)); })); }
	}
	/** 지금 자리를 떠 둔다 */
	look(): Look { return new Look(this.V.slice(), this.index); }
}

/** 어느 때의 지도 한 장 */
export class Look {
	readonly V: Float32Array; readonly index: ReadonlyMap<string, number>;
	constructor(V: Float32Array, index: ReadonlyMap<string, number>) { this.V = V; this.index = index; }
	at(w: string): [number, number] { const i = this.index.get(w)! * 2; return [this.V[i], this.V[i + 1]]; }
	/** 지도에서 가까운 낱말. among 안에서 거리(직선)로 잰다 */
	close(w: string, among: readonly string[] = NOUNS): [word: string, far: number][] {
		const [x, y] = this.at(w);
		return among.filter((v) => v !== w).map((v): [string, number] => { const [a, b] = this.at(v); return [v, Math.hypot(a - x, b - y)]; }).sort((a, b) => a[1] - b[1]);
	}
	/** 낱말에서 무리의 한가운데까지의 거리 (자기 자신은 빼고 평균) */
	reach(w: string, team: Team): number {
		const [x, y] = this.at(w), m = GROUPS[team].filter((v) => v !== w).map((v) => this.at(v));
		return Math.hypot(m.reduce((s, p) => s + p[0], 0) / m.length - x, m.reduce((s, p) => s + p[1], 0) / m.length - y);
	}
	/** 가장 가까운 낱말이 같은 무리인 낱말의 수 (24개 가운데). moved 를 다른 무리의 자리로 옮겨 가르쳤으면 그 무리로 친다 */
	tidy(moved?: string, to?: Team): number { const t = (w: string) => (w === moved && to ? to : teamOf(w)); return NOUNS.filter((w) => t(this.close(w)[0][0]) === t(w)).length; }
}
