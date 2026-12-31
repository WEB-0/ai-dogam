/*
  BPE(Byte Pair Encoding)로 글을 조각내는 법을 배운다. 붙어 있는 두 조각의 짝을 모두 세고, 가장 많이 나온 짝을 한 조각으로 합치기를 되풀이한다.
  횟수가 같으면 번호가 작은 짝부터 합친다. 번호는 처음 조각을 글자 차례로 매기고, 그 뒤로는 합쳐진 차례다. Hugging Face tokenizers 와 같은 규칙이라 결과를 그대로 견줄 수 있다.
  낱말과 낱말 사이(띄어쓰기)는 합치지 않는다.
*/
/** 처음 조각: 글자 하나, 또는 글자를 적는 바이트 하나(한글 한 글자는 3바이트) */
export type Unit = 'char' | 'byte';
export interface Pair { a: string; b: string; n: number }
export interface Book {
	unit: Unit;
	/** 합친 차례대로. merges[k] 는 k+1번째 합치기 */
	merges: Pair[];
	/** 'a\0b' → 몇 번째로 합쳤나(0부터) */
	rank: Map<string, number>;
	/** next[k]: k번 합친 뒤에 가장 많이 붙어 나온 짝들. next[k][0] 이 다음에 합칠 짝 */
	next: Pair[][];
	/** total[k]: k번 합친 뒤 글 전체의 조각 수 */
	total: number[];
	/** 낱말마다 [나온 횟수, 처음 조각 수, 붙은 차례들] */
	words: Map<string, { n: number; size: number; joins: number[] }>;
}

const enc = new TextEncoder(), dec = new TextDecoder('utf-8', { fatal: true });
/** 낱말을 처음 조각으로. 바이트는 번호가 0–255 인 글자 하나로 나타낸다 */
export const atoms = (word: string, unit: Unit): string[] => (unit === 'char' ? Array.from(word) : Array.from(enc.encode(word), (b) => String.fromCharCode(b)));
/** 글을 낱말과 부호로 나눈다. 빈칸은 버리고, 낱말마다 앞에 빈칸이 있었는지만 남긴다 */
export function split(text: string): { word: string; space: boolean }[] {
	return Array.from(text.normalize('NFC').matchAll(/(\s*)([\p{L}\p{N}\p{M}]+|[^\s\p{L}\p{N}\p{M}]+)/gu), (m) => ({ word: m[2], space: m[1] !== '' }));
}
export function tally(texts: readonly string[]): Map<string, number> {
	const n = new Map<string, number>();
	for (const t of texts) for (const { word } of split(t)) n.set(word, (n.get(word) ?? 0) + 1);
	return n;
}

const BASE = 1 << 16, TOP = 8;
/** 낱말과 나온 횟수에서 steps 번 합친다 */
export function learn(words: ReadonlyMap<string, number>, unit: Unit, steps: number): Book {
	const rows = [...words].map(([word, n]) => ({ word, n, at: atoms(word, unit), joins: [] as number[] }));
	const names = [...new Set(rows.flatMap((r) => r.at))].sort((a, b) => a.codePointAt(0)! - b.codePointAt(0)!), id = new Map(names.map((p, i) => [p, i]));
	const seq = rows.map((r) => r.at.map((p) => id.get(p)!)), count = () => seq.reduce((s, q, i) => s + q.length * rows[i].n, 0);
	const book: Book = { unit, merges: [], rank: new Map(), next: [], total: [count()], words: new Map(rows.map((r) => [r.word, { n: r.n, size: r.at.length, joins: r.joins }])) };
	for (let k = 0; ; k++) {
		const seen = new Map<number, number>();
		seq.forEach((q, i) => { for (let j = 1; j < q.length; j++) { const key = q[j - 1] * BASE + q[j]; seen.set(key, (seen.get(key) ?? 0) + rows[i].n); } });
		const top: [key: number, n: number][] = [];
		for (const e of seen) {
			let j = top.length;
			while (j > 0 && (top[j - 1][1] < e[1] || (top[j - 1][1] === e[1] && top[j - 1][0] > e[0]))) j--;
			if (j < TOP) { top.splice(j, 0, e); if (top.length > TOP) top.pop(); }
		}
		book.next.push(top.map(([key, n]) => ({ a: names[Math.floor(key / BASE)], b: names[key % BASE], n })));
		if (k >= steps || !top.length) return book;
		const a = Math.floor(top[0][0] / BASE), b = top[0][0] % BASE, { a: x, b: y } = book.next[k][0], made = id.get(x + y) ?? names.push(x + y) - 1;
		id.set(x + y, made); book.merges.push(book.next[k][0]); book.rank.set(x + '\0' + y, k);
		seq.forEach((q, i) => {
			for (let j = 0; j + 1 < q.length; j++) if (q[j] === a && q[j + 1] === b) { q.splice(j, 2, made); rows[i].joins.push(k + 1); }
		});
		book.total.push(count());
	}
}
/** 새 낱말을 자른다. 세지 않고, 배운 합치기를 앞의 n번까지만 차례대로 따라 한다 */
export const cut = (word: string, book: Book, n: number): string[] => follow(atoms(word, book.unit), book, n);
/** 조각 하나가 어떤 합치기를 거쳐 만들어졌는지, 합친 차례대로 */
export function trace(piece: string, book: Book): { at: number; a: string; b: string }[] {
	const log: number[] = []; follow(book.unit === 'char' ? Array.from(piece) : piece.split(''), book, book.merges.length, log);
	return log.map((k) => ({ at: k + 1, a: book.merges[k].a, b: book.merges[k].b }));
}
function follow(q: string[], book: Book, n: number, log?: number[]): string[] {
	for (;;) {
		let best = n;
		for (let j = 1; j < q.length; j++) best = Math.min(best, book.rank.get(q[j - 1] + '\0' + q[j]) ?? n);
		if (best >= n) return q;
		const { a, b } = book.merges[best]; log?.push(best);
		for (let j = 0; j + 1 < q.length; j++) if (q[j] === a && q[j + 1] === b) q.splice(j, 2, a + b);
	}
}
/** 배운 낱말이 n번 합친 뒤 몇 조각인지 */
export const left = (w: { size: number; joins: number[] }, n: number): number => { let s = w.size; for (const k of w.joins) if (k <= n) s--; return s; };

export const hex = (byte: string): string => byte.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0');
/** 조각을 화면에 보일 글자로. 바이트 조각이 글자를 이루지 못하면 16진수로 적는다 */
export function show(piece: string, unit: Unit): string {
	if (unit === 'char') return piece;
	const raw = Uint8Array.from(piece, (c) => c.charCodeAt(0));
	try { return dec.decode(raw); } catch { return Array.from(piece, hex).join(' '); }
}
/** 화면의 한 칸. 글자 하나 또는 아직 글자를 이루지 못한 바이트 하나 */
export interface Cell { text: string; hex: boolean; /** 글자가 완성되어 앞 칸에 합쳐진 바이트 */ gone: boolean; /** 몇 번째 조각의 칸인가 */ piece: number; head: boolean; tail: boolean }
export function cells(word: string, pieces: readonly string[], unit: Unit): Cell[] {
	const own = pieces.flatMap((p, k) => (unit === 'char' ? Array.from(p) : p.split('')).map(() => k)), out: Cell[] = [];
	const put = (text: string, isHex: boolean, k: number) => out.push({ text, hex: isHex, gone: false, piece: k, head: k !== out.at(-1)?.piece, tail: false });
	let at = 0;
	for (const ch of Array.from(word)) {
		const raw = atoms(ch, unit), whole = own[at] === own[at + raw.length - 1];
		raw.forEach((r, j) => { if (!whole) put(unit === 'char' ? r : hex(r), true, own[at + j]); else if (!j) put(ch, false, own[at]); else { put('', true, own[at]); out[out.length - 1].gone = true; } });
		at += raw.length;
	}
	const seen = out.filter((c) => !c.gone);
	seen.forEach((c, i) => { c.tail = seen[i + 1]?.piece !== c.piece; });
	return out;
}
