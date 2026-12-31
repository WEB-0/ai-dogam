/* 토픽 모델(LDA)을 깁스 표집으로 푼다. 낱말 하나를 떼어 내, 나머지 낱말이 지금 어디에 있는지만 보고 묶음을 다시 뽑는 일을 되풀이한다 */
import { rng } from '../../kit/rng.ts';

export interface Prior {
	/** 글마다 어느 묶음에나 미리 넣어 두는 몫 */
	alpha: number;
	/** 묶음마다 어느 낱말에나 미리 넣어 두는 몫 */
	beta: number;
}
/** 낱말 하나를 떼어 냈을 때 묶음 하나의 형편 */
export interface Odds {
	/** 이 글의 다른 낱말 가운데 그 묶음에 든 수 */
	here: number;
	/** 다른 자리에 나온 같은 낱말 가운데 그 묶음에 든 수 */
	there: number;
	/** 그 묶음에 든 낱말 전체의 수 */
	all: number;
	/** 두 몫을 곱한 값. 모두 더해 나누기 전이다 */
	weight: number;
	/** 다시 뽑힐 확률 */
	p: number;
}
export class Topics {
	readonly K: number;
	/** 낱말의 가짓수 */
	readonly V: number;
	readonly docs: readonly ArrayLike<number>[];
	readonly alpha: number;
	readonly beta: number;
	/** 글 d 의 j번째 낱말이 지금 든 묶음 */
	readonly at: Int32Array[];
	/** 글 d 에서 묶음 k 에 든 낱말의 수 */
	readonly inDoc: Int32Array[];
	/** 묶음 k 에 든 낱말 w 의 수 */
	readonly inTopic: Int32Array[];
	/** 묶음마다 든 낱말의 수 */
	readonly total: Int32Array;
	#r; #p;

	/** 처음에는 낱말마다 묶음을 아무렇게나 정한다 */
	constructor(docs: readonly ArrayLike<number>[], V: number, K: number, { alpha, beta }: Prior, seed: number) {
		this.docs = docs; this.V = V; this.K = K; this.alpha = alpha; this.beta = beta;
		this.#r = rng(seed); this.#p = new Float64Array(K);
		this.at = docs.map((d) => new Int32Array(d.length));
		this.inDoc = docs.map(() => new Int32Array(K));
		this.inTopic = Array.from({ length: K }, () => new Int32Array(V));
		this.total = new Int32Array(K);
		docs.forEach((d, i) => { for (let j = 0; j < d.length; j++) { const k = this.#r.int(K); this.at[i][j] = k; this.#move(i, d[j], k, 1); } });
	}
	#move(d: number, w: number, k: number, by: 1 | -1) { this.inDoc[d][k] += by; this.inTopic[k][w] += by; this.total[k] += by; }
	/** 낱말 하나를 떼어 냈다가 다시 넣는다. 새로 든 묶음을 돌려준다 */
	redraw(d: number, j: number): number {
		const w = this.docs[d][j], p = this.#p;
		this.#move(d, w, this.at[d][j], -1);
		/* 묶음마다의 무게: (이 글에서 그 묶음이 차지한 만큼) × (그 묶음에서 이 낱말이 차지한 만큼). 쌓은 합을 p 에 담는다 */
		let s = 0, k = 0;
		for (let q = 0; q < this.K; q++) p[q] = s += (this.inDoc[d][q] + this.alpha) * (this.inTopic[q][w] + this.beta) / (this.total[q] + this.V * this.beta);
		const u = this.#r.next() * s;
		while (k < this.K - 1 && p[k] <= u) k++;
		this.at[d][j] = k;
		this.#move(d, w, k, 1);
		return k;
	}
	/** 한 바퀴. 모든 낱말을 한 번씩 다시 넣는다. 묶음이 바뀐 낱말의 수를 돌려준다 */
	sweep(): number {
		let moved = 0;
		for (let d = 0; d < this.docs.length; d++) for (let j = 0; j < this.docs[d].length; j++) { const was = this.at[d][j]; if (this.redraw(d, j) !== was) moved++; }
		return moved;
	}
	/** 이 낱말을 지금 떼어 내면 묶음마다 다시 뽑힐 확률과, 그 확률을 만든 수들 */
	odds(d: number, j: number): Odds[] {
		const w = this.docs[d][j], own = this.at[d][j];
		const out = Array.from({ length: this.K }, (_, k) => { const o = k === own ? 1 : 0, here = this.inDoc[d][k] - o, there = this.inTopic[k][w] - o, all = this.total[k] - o; return { here, there, all, weight: (here + this.alpha) * (there + this.beta) / (all + this.V * this.beta), p: 0 }; });
		const s = out.reduce((a, b) => a + b.weight, 0);
		return out.map((o) => ({ ...o, p: o.weight / s }));
	}
	/** 묶음 k 에 많이 든 낱말부터 n개 */
	heads(k: number, n: number): { w: number; n: number }[] {
		const c = this.inTopic[k];
		return Array.from(c.keys()).filter((w) => c[w] > 0).sort((a, b) => c[b] - c[a] || a - b).slice(0, n).map((w) => ({ w, n: c[w] }));
	}
	/** 글마다 낱말이 가장 많이 든 묶음 */
	main(): number[] { return this.inDoc.map((c) => c.indexOf(Math.max(...c))); }
	/** 가장 많은 묶음이 글에서 차지한 몫. 모든 글의 평균 */
	focus(): number { return this.inDoc.reduce((s, c, d) => s + Math.max(...c) / this.docs[d].length, 0) / this.docs.length; }
}

/** 묶음(줄)마다 실제 주제(칸)가 몇 편씩 들었는지 */
export function cross(main: readonly number[], truth: readonly number[], K: number, H: number): number[][] {
	const t = Array.from({ length: K }, () => new Array<number>(H).fill(0));
	main.forEach((k, d) => t[k][truth[d]]++);
	return t;
}
/** 묶음과 주제를 하나씩 짝지을 때 가장 많이 맞는 편 수. 주제를 고른 자리를 비트로 적어 가며 모두 따져 본다 */
export function matched(table: readonly (readonly number[])[]): number {
	let best = new Map([[0, 0]]);
	for (const row of table) { const next = new Map(best); for (const [used, s] of best) row.forEach((n, h) => { const u = used | (1 << h); if (u !== used && s + n > (next.get(u) ?? -1)) next.set(u, s + n); }); best = next; }
	return Math.max(...best.values());
}
