/*
  N-gram 언어 모델. 배운 글에서 지금 앞말과 똑같은 자리를 모두 찾아, 바로 뒤에 온 낱말을 센다.
  낱말은 story/tokens.ts 의 조각이다. 조사와 마침표도 하나로 치고, 글의 처음과 끝도 하나씩 넣어 함께 센다.
*/
import type { Rng } from '#kit/rng.ts';
import { BOS, EOS, encode } from '../../worlds/story/tokens.ts';

/** 화면에서 볼 수 있는 가장 긴 n. 앞말은 하나 짧은 네 낱말까지 */
export const LONGEST = 5;
/** 배운 글과 이만큼 넘게 잇달아 똑같으면 베낀 것으로 친다. 한 문장은 보통 7–8낱말이다 */
export const LEAST = 10;

/** 다음 낱말 하나와 그것이 나온 횟수 */
export interface Tally { id: number; n: number }
export interface Look {
	/** 실제로 센 앞말의 길이. 처음 보는 앞말이면 볼 수 있는 길이보다 짧다 */
	used: number;
	/** 볼 수 있는 앞말의 길이. 글의 첫머리에서는 n-1 보다 짧다 */
	want: number;
	/** 앞말 바로 뒤의 자리들 (flat 의 번호, 배운 차례대로) */
	places: readonly number[];
}
/** 배운 글과 똑같은 구간 */
export interface Span {
	/** 쓴 글의 [a, b) */
	a: number; b: number;
	/** 앞 구간과 겹친 데까지 쳤을 때의 첫 자리와 길이 */
	from: number; long: number;
	/** 배운 글에서 이 구간이 시작하는 자리 (flat 의 번호) 와 그 글이 몇 번째인지 */
	at: number; doc: number;
}

/* 앞말을 숫자 하나로 적는다. 낱말 번호는 1024 보다 작다 */
const keyOf = (ids: ArrayLike<number>, a: number, b: number) => { let k = 0; for (let i = a; i < b; i++) k = k * 1024 + ids[i]; return k; };

export class Grams {
	/** 배운 글을 이어 붙인 것: <처음> … <끝> <처음> … <끝> */
	readonly flat: number[] = [];
	/** 자리마다 몇 번째 글인지 */
	readonly doc: number[] = [];
	/** 글마다 <처음> 이 놓인 자리 */
	readonly head: number[] = [];
	/** [앞말의 길이] 앞말 → 다음 낱말이 놓인 자리들 */
	private at: Map<number, number[]>[];

	constructor(readonly texts: readonly string[], readonly longest = LONGEST) {
		this.at = Array.from({ length: longest }, () => new Map());
		texts.forEach((t, d) => {
			const s = this.flat.length;
			this.head.push(s); this.flat.push(BOS, ...encode(t), EOS);
			while (this.doc.length < this.flat.length) this.doc.push(d);
			for (let i = s + 1; i < this.flat.length; i++) for (let k = 0; k < longest && i - k >= s; k++) {
				const key = keyOf(this.flat, i - k, i), m = this.at[k].get(key);
				if (m) m.push(i); else this.at[k].set(key, [i]);
			}
		});
	}
	/** 배운 낱말의 수 (마침표와 글의 끝도 친다) */
	get size() { return this.flat.length - this.head.length; }
	/** 길이가 k 인 앞말의 가짓수와, 그 가운데 다음 낱말이 한 가지뿐인 것의 수 */
	kinds(k: number) { let one = 0; for (const p of this.at[k].values()) if (p.every((i) => this.flat[i] === this.flat[p[0]])) one++; return { all: this.at[k].size, one }; }

	/** ids 의 끝 k 낱말이 나온 자리들 */
	places(ids: readonly number[], k: number): readonly number[] { return this.at[k].get(keyOf(ids, ids.length - k, ids.length)) ?? []; }
	/** 앞의 n-1 낱말이 똑같은 자리를 찾는다. 한 곳도 없으면 앞말을 먼 쪽부터 한 낱말씩 줄인다 */
	look(ids: readonly number[], n: number): Look {
		const want = Math.min(n - 1, ids.length);
		let used = want, places = this.places(ids, used);
		while (!places.length && used > 0) places = this.places(ids, --used);
		return { used, want, places };
	}
	/** 자리마다 온 낱말을 센다. 많은 것부터, 같으면 먼저 나온 것부터 */
	tally(places: readonly number[]): Tally[] {
		const m = new Map<number, number>();
		for (const p of places) m.set(this.flat[p], (m.get(this.flat[p]) ?? 0) + 1);
		return [...m].map(([id, n]) => ({ id, n })).sort((a, b) => b.n - a.n);
	}
	/** 다음 낱말 하나를 나온 횟수대로 뽑는다. 자리 하나를 고르게 뽑아 거기 온 낱말을 쓰는 것과 같다 */
	draw(ids: readonly number[], n: number, r: Rng): number { const { places } = this.look(ids, n); return this.flat[places[r.int(places.length)]]; }
	/** 글이 끝나거나 max 낱말이 될 때까지 이어 쓴다 */
	write(ids: readonly number[], n: number, r: Rng, max: number): number[] { const out = [...ids]; while (out.length < max && out[out.length - 1] !== EOS) out.push(this.draw(out, n, r)); return out; }

	/** ids[i] 부터 배운 글과 가장 길게 똑같은 자리. 글의 끝은 치지 않는다 */
	private match(ids: readonly number[], i: number): { long: number; at: number } {
		let long = 0, at = -1;
		for (const next of this.at[1].get(ids[i]) ?? []) {
			const p = next - 1;
			let k = 1;
			while (i + k < ids.length && ids[i + k] !== EOS && this.flat[p + k] === ids[i + k]) k++;
			if (k > long) { long = k; at = p; }
		}
		return { long, at };
	}
	/** ids 의 first 번째부터, 배운 글과 least 낱말 이상 똑같은 구간을 차례대로. 겹치면 앞에서 시작한 구간을 끝까지 친다 */
	copied(ids: readonly number[], first: number, least = LEAST): Span[] {
		const out: Span[] = [];
		let end = first;
		for (let i = first; i + least <= ids.length; i++) {
			if (ids[i] === EOS) break;
			const { long, at } = this.match(ids, i);
			if (long < least || i + long <= end) continue;
			out.push({ a: Math.max(i, end), b: end = i + long, from: i, long, at, doc: this.doc[at] });
		}
		return out;
	}
}
