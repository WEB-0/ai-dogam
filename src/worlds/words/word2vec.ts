/*
  Word2Vec (스킵그램 + 네거티브 샘플링, Mikolov 외 2013) 를 처음부터 배우는 부품.
  가운데 낱말 벡터 v 와 곁 낱말 벡터 u 를 곱해, 진짜로 곁에 나온 짝이면 1, 아무렇게나 뽑은 짝이면 0 이 되도록 조금씩 고친다.
  corpus.ts 처럼 작은 말뭉치를 화면에서 몇 초 안에 배우는 데 쓴다. 같은 seed 면 언제나 같은 결과가 나온다.

  잘되는 설정 (씨앗 8개로 재 봄. 비율은 grouped 의 share)
  - 말뭉치 전체: 기본값 그대로 50번 훑기 → 0.85 (아무렇게나 놓으면 0.10). 200번 훑으면 0.72로 오히려 떨어진다.
  - 평면에 바로 그리기: new Word2Vec(lines(['동물', '음식', '탈것', '옷']), { dim: 2, min: 5, rate: 0.05 }) 를 200번 훑기 → 네 무리끼리 0.98 (아무렇게나 0.22)
    가족 낱말은 어느 이야기에나 나와 무리 사이에 흩어진다. 가족까지 넣어 세면 0.77이다. 회색으로 그리거나 빼고 그리면 된다.
    이야깃거리를 다 넣고 2차원으로 배우면 0.5 안팎에 그친다. 2차원에는 무리 아홉이 서로 떨어져 있을 자리가 없다.
*/
import { rng, type Rng } from '#kit/rng.ts';

export interface Word2VecOptions {
	/** 벡터의 길이. 10 */ dim?: number;
	/** 앞뒤로 몇 낱말까지 곁으로 볼까. 2 */ window?: number;
	/** 진짜 짝 하나마다 가짜 짝을 몇 개 뽑을까. 5 */ negative?: number;
	/** 한 번에 고치는 정도. 0.025 */ rate?: number;
	/** 이보다 적게 나온 낱말은 빼고 배운다. 7 */ min?: number;
	seed?: number;
}
const sig = (x: number) => 1 / (1 + Math.exp(-x));

export class Word2Vec {
	readonly dim: number; readonly window: number; readonly negative: number; rate: number;
	/** 배우는 낱말. 많이 나온 차례 */
	readonly vocab: string[];
	/** 낱말마다 나온 횟수. vocab 과 차례가 같다 */
	readonly count: number[];
	/** 낱말 → 번호 */
	readonly index = new Map<string, number>();
	/** 드문 낱말을 뺀 뒤, 번호로 바꾼 문장. 남은 낱말이 둘보다 적은 문장은 빠진다 */
	readonly sentences: number[][];
	/** (가운데, 곁) 짝. 말뭉치에서 만든 연습 문제 전부 */
	readonly pairs: [center: number, context: number][];
	/** 낱말 벡터 (낱말 수 × dim). 배운 뒤에 쓰는 것은 이쪽이다 */
	readonly V: Float32Array;
	/** 곁에 올 때 쓰는 벡터 (낱말 수 × dim) */
	readonly U: Float32Array;
	/** 말뭉치를 몇 번 훑었나 */
	epochs = 0;
	private r: Rng; private noise: Float64Array; private back: Float64Array;

	constructor(corpus: readonly (readonly string[])[], { dim = 10, window = 2, negative = 5, rate = 0.025, min = 7, seed = 1 }: Word2VecOptions = {}) {
		this.dim = dim; this.window = window; this.negative = negative; this.rate = rate; this.r = rng(seed); this.back = new Float64Array(dim);
		const n = new Map<string, number>();
		for (const s of corpus) for (const w of s) n.set(w, (n.get(w) ?? 0) + 1);
		const kept = [...n].filter(([, c]) => c >= min).sort((a, b) => b[1] - a[1]);
		this.vocab = kept.map(([w]) => w); this.count = kept.map(([, c]) => c);
		this.vocab.forEach((w, i) => this.index.set(w, i));
		this.sentences = corpus.map((s) => s.flatMap((w) => this.index.get(w) ?? [])).filter((s) => s.length > 1);
		this.pairs = this.sentences.flatMap((s) => s.flatMap((c, i) => s.flatMap((o, j): [number, number][] => (i !== j && Math.abs(i - j) <= window ? [[c, o]] : []))));
		let sum = 0;
		this.noise = Float64Array.from(this.count, (c) => (sum += c ** 0.75));
		this.V = Float32Array.from({ length: this.vocab.length * dim }, () => this.r.range(-0.5, 0.5) / dim);
		this.U = new Float32Array(this.vocab.length * dim);
	}
	/** 가짜 곁 낱말을 하나 뽑는다. 흔한 낱말일수록 자주 (나온 횟수의 0.75제곱에 비례) */
	fake(): number {
		const u = this.r.next() * this.noise[this.noise.length - 1];
		let lo = 0, hi = this.noise.length - 1;
		while (lo < hi) { const m = (lo + hi) >> 1; if (this.noise[m] > u) hi = m; else lo = m + 1; }
		return lo;
	}
	/** 진짜 곁 낱말 context 가 아닌 가짜를 negative 개 뽑는다. learn 에 넣는다 */
	fakes(context: number): number[] {
		const f: number[] = [];
		while (f.length < this.negative && this.vocab.length > 1) { const w = this.fake(); if (w !== context) f.push(w); }
		return f;
	}
	/** 두 낱말이 곁에 나올 만하다고 보는 정도 (0–1) */
	guess(center: number, context: number): number {
		let s = 0;
		for (let d = 0; d < this.dim; d++) s += this.V[center * this.dim + d] * this.U[context * this.dim + d];
		return sig(s);
	}
	/** 진짜 짝 하나와 가짜 짝들로 한 걸음 배운다. 고치기 전의 손실을 돌려준다 */
	learn(center: number, context: number, fakes: readonly number[]): number {
		const { V, U, dim, rate, back } = this, c = center * dim;
		let loss = 0;
		back.fill(0);
		for (let k = -1; k < fakes.length; k++) {
			const o = (k < 0 ? context : fakes[k]) * dim;
			let s = 0;
			for (let d = 0; d < dim; d++) s += V[c + d] * U[o + d];
			const p = sig(s), g = p - (k < 0 ? 1 : 0);
			loss -= Math.log(Math.max(k < 0 ? p : 1 - p, 1e-9));
			for (let d = 0; d < dim; d++) { back[d] += g * U[o + d]; U[o + d] -= rate * g * V[c + d]; }
		}
		for (let d = 0; d < dim; d++) V[c + d] -= rate * back[d];
		return loss;
	}
	/** 말뭉치 전체를 n 번 훑는다. 마지막 한 번의 평균 손실을 돌려준다 */
	train(n = 1): number {
		let mean = 0;
		for (; n > 0; n--) {
			mean = 0;
			for (const [c, o] of this.r.shuffle(this.pairs)) mean += this.learn(c, o, this.fakes(o));
			mean /= this.pairs.length || 1; this.epochs++;
		}
		return mean;
	}
	vec(i: number): Float32Array { return this.V.slice(i * this.dim, (i + 1) * this.dim); }
	/** 두 낱말 벡터의 코사인 */
	similarity(i: number, j: number): number {
		let ab = 0, aa = 0, bb = 0;
		for (let d = 0; d < this.dim; d++) { const a = this.V[i * this.dim + d], b = this.V[j * this.dim + d]; ab += a * b; aa += a * a; bb += b * b; }
		return ab / (Math.sqrt(aa * bb) || 1);
	}
	/** 가까운 낱말 k 개. 고를 낱말을 among 으로 좁힐 수 있다 */
	nearest(i: number, k = 5, among: readonly number[] = this.vocab.map((_, j) => j)): [index: number, cosine: number][] {
		return among.filter((j) => j !== i).map((j): [number, number] => [j, this.similarity(i, j)]).sort((a, b) => b[1] - a[1]).slice(0, k);
	}
}

/** 같은 무리끼리 얼마나 모였는지 센다. grouped(model, GROUP_OF). 무리가 없는 낱말은 빼고, only 를 주면 그 무리만 본다
    share: 낱말마다 가까운 낱말을 제 무리의 크기만큼 뽑았을 때 같은 무리의 몫. first: 가장 가까운 낱말이 같은 무리인 낱말의 몫. chance: 벡터가 아무렇게나 놓였을 때의 share */
export function grouped(m: Word2Vec, groupOf: ReadonlyMap<string, string>, only?: readonly string[]): { share: number; first: number; chance: number; words: number } {
	const g = m.vocab.map((w) => groupOf.get(w)), ids = g.flatMap((x, i) => (x && (!only || only.includes(x)) ? [i] : []));
	let hit = 0, first = 0, all = 0, luck = 0;
	for (const i of ids) {
		const size = ids.filter((j) => g[j] === g[i]).length - 1, near = m.nearest(i, Math.max(size, 1), ids);
		hit += near.filter(([j]) => g[j] === g[i]).length; all += size; first += near.length && g[near[0][0]] === g[i] ? 1 : 0; luck += (size * size) / (ids.length - 1 || 1);
	}
	return { share: hit / (all || 1), first: first / (ids.length || 1), chance: luck / (all || 1), words: ids.length };
}
