/*
  작은 이야기 세계의 낱말 조각(토큰). 어휘 vocab.json 은 tools/train/story_common.py 가 말뭉치에서 뽑아 만들었다. 직접 만든 것, CC0.
  어절의 첫 조각은 그대로, 앞말에 붙는 조각은 '##' 를 앞에 달아 둔다: 고양이가 → '고양이' '##가'. 그래서 decode 가 띄어쓰기까지 되살린다.
*/
import file from './vocab.json';

export const STORY_SOURCE = '직접 쓴 틀과 낱말로 만든 이야기 (CC0)';

/** 특수 조각의 번호. MASK 는 가린 낱말 맞히기(BERT)용이고 GPT 는 쓰지 않는다 */
export const PAD = 0, UNK = 1, BOS = 2, EOS = 3, MASK = 4;
/** 어휘. VOCAB[번호] 는 '##' 표시가 달린 채다. 화면에는 piece(번호) 를 쓴다 */
export const VOCAB: readonly string[] = file.pieces;
/** 조각의 갈래 이름들: 표시, 부호, 조사, 이름, 사람, 동물, 음식, 물건, 곳, 움직임 … */
export const KINDS: readonly string[] = file.kinds;

const ID = new Map(VOCAB.map((p, i) => [p, i]));
const LONG = Math.max(...VOCAB.map((p) => p.length));

/** 낱말의 번호. 어휘에 없으면 -1. 앞말에 붙는 조각은 idOf('가', true) */
export const idOf = (word: string, glue = false): number => ID.get(glue ? '##' + word : word) ?? -1;
/** 화면에 보일 글자 ('##가' → '가') */
export const piece = (id: number): string => (glued(id) ? VOCAB[id].slice(2) : VOCAB[id]);
/** 앞말에 붙는 조각인가 (앞에 띄어쓰기가 없다) */
export const glued = (id: number): boolean => VOCAB[id].startsWith('##');
/** 조각의 갈래 */
export const kindOf = (id: number): string => KINDS[file.kind[id]];
/** <시작> <끝> 같은 특수 조각인가 */
export const isSpecial = (id: number): boolean => id < 5;

/* 어절의 i번째 글자부터 끝까지를 아는 조각으로 나눈다. 긴 조각부터 떼어 보고, 막히면 되돌아온다 */
function split(w: string, i: number, glue: boolean): number[] | null {
	if (i === w.length) return [];
	for (let n = Math.min(LONG, w.length - i); n > 0; n--) {
		const k = ID.get((glue ? '##' : '') + w.slice(i, i + n));
		if (k === undefined) continue;
		const rest = split(w, i + n, true);
		if (rest) return [k, ...rest];
	}
	return null;
}

export interface Token {
	id: number;
	/** 넣은 글의 글자 그대로. 모르는 낱말도 원래 글자가 남는다 */
	text: string;
	/** 앞말에 붙어 있는가 */
	glue: boolean;
}
/** 글을 조각으로 나눈다. 모르는 낱말은 <모름> 이 되지만 뒤에 붙은 아는 조사는 살린다: 펭귄이 → <모름> + '이' */
export function tokenize(text: string): Token[] {
	const out: Token[] = [];
	for (const w of text.normalize('NFC').split(/\s+/)) {
		if (!w) continue;
		let ids = split(w, 0, false), head = 0;
		for (let i = 1; !ids && i < w.length; i++) { const rest = split(w, i, true); if (rest) { ids = [UNK, ...rest]; head = i; } }
		ids ??= [UNK];
		let at = 0;
		ids.forEach((id, k) => { const n = id === UNK ? head || w.length : piece(id).length; out.push({ id, text: w.slice(at, at + n), glue: k > 0 }); at += n; });
	}
	return out;
}
export const encode = (text: string): number[] => tokenize(text).map((t) => t.id);
/** 맨 앞에 <시작> 을 붙인 것. 모델에는 이것을 넣는다 */
export const begin = (text = ''): number[] => [BOS, ...encode(text)];
/** 조각 번호를 다시 글로. <시작> <끝> <빈칸> 은 건너뛴다 */
export function decode(ids: ArrayLike<number>): string {
	let s = '';
	for (let i = 0; i < ids.length; i++) { const k = ids[i]; if (k !== PAD && k !== BOS && k !== EOS) s += (s && !glued(k) ? ' ' : '') + piece(k); }
	return s;
}
