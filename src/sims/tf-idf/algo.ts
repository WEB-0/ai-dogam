/* TF-IDF: 이 글에 나온 횟수(TF) × 그 낱말이 드문 정도(IDF). 그리고 그 점수로 하는 검색 */

export interface Counts {
	/** 글의 수 */
	n: number;
	/** 글마다 낱말 → 나온 횟수 */
	docs: readonly ReadonlyMap<string, number>[];
	/** 낱말 → 나온 글의 수 */
	df: ReadonlyMap<string, number>;
}

/** 낱말마다 몇 번 나왔는지 센다 */
export function tally(words: readonly string[]): Map<string, number> {
	const m = new Map<string, number>();
	for (const w of words) m.set(w, (m.get(w) ?? 0) + 1);
	return m;
}
/** 글 묶음을 한 번 훑어, 글마다의 횟수와 낱말마다의 ‘나온 글의 수’를 만든다 */
export function count(texts: readonly (readonly string[])[]): Counts {
	const docs = texts.map(tally), df = new Map<string, number>();
	for (const d of docs) for (const w of d.keys()) df.set(w, (df.get(w) ?? 0) + 1);
	return { n: texts.length, docs, df };
}
/** 글 하나만 바꾼 묶음 (오타를 넣어 볼 때) */
export function replace(c: Counts, i: number, words: readonly string[]): Counts {
	const df = new Map(c.df), docs = [...c.docs], next = tally(words);
	for (const w of docs[i].keys()) { const k = df.get(w)! - 1; if (k) df.set(w, k); else df.delete(w); }
	for (const w of next.keys()) df.set(w, (df.get(w) ?? 0) + 1);
	docs[i] = next;
	return { n: c.n, docs, df };
}

/** 드문 정도. 모든 글에 나오면 ln(n/n) = 0 */
export const rare = (n: number, df: number): number => Math.log(n / df);
/** scikit-learn 의 기본 약속. 모든 낱말이 든 글이 하나 더 있는 셈 치고, 끝에 1을 더한다 */
export const rareSk = (n: number, df: number): number => Math.log((1 + n) / (1 + df)) + 1;

/** 횟수에 무엇을 곱할지. 글의 수와, 그 낱말이 나온 글의 수를 받는다 */
export type Rule = (n: number, df: number) => number;
/** 세기만 할 때. 어떤 낱말이든 1을 곱한다 */
export const flat: Rule = () => 1;

/** 낱말마다 (나온 횟수) × (드문 정도). 묶음의 어느 글에도 없는 낱말은 잴 수 없어 빠진다 */
export function weigh(c: Counts, tf: ReadonlyMap<string, number>, rule: Rule): Map<string, number> {
	const out = new Map<string, number>();
	for (const [w, k] of tf) { const df = c.df.get(w); if (df) out.set(w, k * rule(c.n, df)); }
	return out;
}
const size = (v: ReadonlyMap<string, number>) => { let s = 0; for (const x of v.values()) s += x * x; return Math.sqrt(s); };

export interface Found {
	/** 글의 번호 */
	i: number;
	/** 0…1. 1이면 낱말의 비율이 똑같다 */
	score: number;
	/** 물음과 겹친 낱말. 점수에 보탠 몫이 큰 것부터 */
	hits: { word: string; times: number; part: number }[];
}
/** 물음과 가장 비슷한 글부터 늘어놓는다. 두 점수 목록이 이루는 각의 코사인으로 잰다. 겹친 낱말이 없으면 빠진다 */
export function search(c: Counts, words: readonly string[], rule: Rule): Found[] {
	const q = weigh(c, tally(words), rule), ql = size(q), out: Found[] = [];
	if (!ql) return out;
	c.docs.forEach((tf, i) => {
		const d = weigh(c, tf, rule), dl = size(d), hits: Found['hits'] = [];
		for (const [w, x] of q) { const y = d.get(w); if (x && y) hits.push({ word: w, times: tf.get(w)!, part: (x * y) / ql / dl }); }
		if (hits.length) out.push({ i, score: hits.reduce((s, h) => s + h.part, 0), hits: hits.sort((a, b) => b.part - a.part) });
	});
	return out.sort((a, b) => b.score - a.score || a.i - b.i);
}
