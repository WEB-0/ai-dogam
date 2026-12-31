/*
  지어낸 마을의 글을 조각(토큰)으로 나누고 다시 잇는다. 어휘 vocab.json 은 tools/train/lookup_world.py 가 쓴다.
  어절의 첫 조각은 그대로, 앞말에 붙는 조각은 '##' 를 앞에 달아 둔다: 도서관은 → '도서관' '##은'. 4,500원은 '4' '##,500' '##원' 이다.
*/
import file from './vocab.json';

export const VOCAB = file as readonly string[];
const ID = new Map(VOCAB.map((p, i) => [p, i]));
const LONG = Math.max(...VOCAB.map((p) => p.length));
export const idOf = (p: string): number => { const k = ID.get(p); if (k === undefined) throw new Error(`어휘에 없는 조각: ${p}`); return k; };
export const UNK = 1, BOS = 2, EOS = 3;
export const glued = (id: number) => VOCAB[id].startsWith('##');
/** <생각> 처럼 글이 아니라 자리를 나타내는 조각인가 */
export const isMark = (id: number) => id < 13;
/** 화면에 보일 글자 */
export const piece = (id: number) => (glued(id) ? VOCAB[id].slice(2) : VOCAB[id]);
/** 답을 가르는 값인가: 숫자와 요일 */
export const isValue = (id: number) => /^(\d{1,2}|##,\d00|.요일)$/.test(VOCAB[id]);

export interface Token { id: number; /** 넣은 글의 글자 그대로 */ text: string; /** 앞말에 붙어 있는가 */ glue: boolean }

/* 어절의 i번째 글자부터 끝까지를 아는 조각으로 나눈다. 긴 조각부터 떼어 보고, 막히면 되돌아온다. loose 이면 띄어 쓰지 않은 낱말도 떼어 본다 */
function split(w: string, i: number, glue: boolean, loose: boolean): number[] | null {
	if (i === w.length) return [];
	for (let n = Math.min(LONG, w.length - i); n > 0; n--) {
		const s = w.slice(i, i + n);
		for (const k of glue ? (loose ? ['##' + s, s] : ['##' + s]) : [s]) {
			const id = ID.get(k), rest = id === undefined ? null : split(w, i + n, true, loose);
			if (rest) return [id!, ...rest];
		}
	}
	return null;
}
/** 글을 조각으로. 모르는 낱말은 <모름> 이 되지만 뒤에 붙은 아는 조사는 살린다: 병원은 → <모름> '##은' */
export function tokenize(text: string): Token[] {
	const out: Token[] = [];
	for (const w of text.normalize('NFC').split(/\s+/)) {
		if (!w) continue;
		let ids = split(w, 0, false, false) ?? split(w, 0, false, true), head = 0;
		for (let i = 1; !ids && i < w.length; i++) { const rest = split(w, i, true, false); if (rest) { ids = [UNK, ...rest]; head = i; } }
		ids ??= [UNK];
		let at = 0;
		for (const id of ids) { const n = id === UNK ? head || w.length : piece(id).length; out.push({ id, text: w.slice(at, at + n), glue: at > 0 && glued(id) }); at += n; }
	}
	return out;
}
export const encode = (text: string) => tokenize(text).map((t) => t.id);
/** 조각 번호를 다시 글로 */
export function decode(ids: ArrayLike<number>): string {
	let s = '';
	for (let i = 0; i < ids.length; i++) { const k = ids[i]; if (k !== BOS && k !== EOS && k) s += (s && !glued(k) ? ' ' : '') + piece(k); }
	return s;
}
