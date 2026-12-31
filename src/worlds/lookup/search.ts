/*
  글자 조각으로 찾기(TF-IDF). 낱말을 한 글자와 두 글자씩 잘라 세고, 드문 조각일수록 무겁게 쳐서 두 글이 얼마나 겹치는지 0–1 로 잰다(코사인).
  scikit-learn 의 TfidfVectorizer(analyzer='char_wb', ngram_range=(1, 2), sublinear_tf=True) 와 같은 셈이다. 숫자와 문장 부호는 빼고 센다.
*/
export function chop(text: string): string[] {
	const out: string[] = [];
	for (const w of text.replace(/[\d.,:?!]+/g, ' ').split(/\s+/)) if (w) { const s = ` ${w} `; for (let n = 1; n <= 2; n++) for (let i = 0; i + n <= s.length; i++) out.push(s.slice(i, i + n)); }
	return out;
}
const count = (a: string[]) => { const m = new Map<string, number>(); for (const k of a) m.set(k, (m.get(k) ?? 0) + 1); return m; };
export interface Match { i: number; /** 0–1. 1 이면 같은 글 */ score: number }
export class Search {
	readonly idf = new Map<string, number>();
	readonly rows: Map<string, number>[];
	constructor(texts: readonly string[]) {
		const all = texts.map((t) => count(chop(t))), df = new Map<string, number>();
		for (const m of all) for (const k of m.keys()) df.set(k, (df.get(k) ?? 0) + 1);
		for (const [k, n] of df) this.idf.set(k, Math.log((1 + texts.length) / (1 + n)) + 1);
		this.rows = all.map((m) => this.unit(m));
	}
	private unit(m: Map<string, number>) {
		const v = new Map<string, number>();
		let s = 0;
		for (const [k, n] of m) { const w = this.idf.get(k); if (w) { const x = (1 + Math.log(n)) * w; v.set(k, x); s += x * x; } }
		s = Math.sqrt(s) || 1;
		for (const [k, x] of v) v.set(k, x / s);
		return v;
	}
	/** 모든 글과의 가까움. 가까운 차례 */
	rank(ask: string): Match[] {
		const q = this.unit(count(chop(ask)));
		return this.rows.map((r, i) => { let score = 0; for (const [k, x] of q) score += x * (r.get(k) ?? 0); return { i, score }; }).sort((a, b) => b.score - a.score || a.i - b.i);
	}
}
