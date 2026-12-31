/*
  이야기 200편을 낱말로 나누어 셀 준비를 해 둔 것. ‘세어서 알아내기’ 묶음(TF-IDF, 토픽 모델, N-gram)이 함께 쓴다.
  낱말은 story/tokens.ts 의 조각이다. 조사도 한 낱말로 센다. 마침표는 세지 않는다.
*/
import { STORIES } from '../story/corpus.ts';
import { tokenize, kindOf, UNK, VOCAB } from '../story/tokens.ts';

export interface Word {
	/** 셀 때 쓰는 이름. 받침에 따라 모양만 다른 조사는 이름이 같다 (은·는 → 는) */
	key: string;
	/** 글에 적힌 글자 그대로 */
	text: string;
	/** 앞말에 붙어 있는가 (앞에 띄어쓰기가 없다) */
	glue: boolean;
	/** 조사, 이름, 동물, 음식 … 어휘에 없으면 '모름' */
	kind: string;
	/** 낱말이 아니라 문장 부호인가. 화면에는 보이지만 세지 않는다 */
	mark: boolean;
}

/* 받침이 있으면 앞의 것, 없으면 뒤의 것을 쓰는 조사. 뜻이 같으므로 하나로 센다 */
const PAIRS: readonly (readonly [string, string])[] = [['은', '는'], ['이', '가'], ['을', '를'], ['과', '와'], ['으로', '로'], ['이었다', '였다']];
const SAME = new Map(PAIRS.map(([a, b]) => ['##' + a, '##' + b]));
const BOTH = new Map(PAIRS.map(([a, b]) => ['##' + b, `${a}·${b}`]));

/** 글을 낱말로 나눈다. 붙여 쓴 조사는 떼어 낸다. 마침표가 아닌 부호는 버린다 */
export function words(text: string): Word[] {
	return tokenize(text.replace(/[^\p{L}\p{N}.\s]/gu, ' ')).map((t) => {
		const known = t.id !== UNK, v = known ? VOCAB[t.id] : t.text, kind = known ? kindOf(t.id) : '모름';
		return { key: SAME.get(v) ?? v, text: t.text, glue: t.glue, kind, mark: kind === '부호' || !/[\p{L}\p{N}]/u.test(t.text) };
	});
}
/** 띄어쓰기로만 나눈다. ‘우산을’과 ‘우산은’이 다른 낱말이 된다 */
export function chunks(text: string): Word[] {
	const out: Word[] = [];
	for (const w of text.normalize('NFC').replace(/[^\p{L}\p{N}.\s]/gu, ' ').split(/\s+/)) {
		const body = w.replace(/\.+$/, '');
		if (body) out.push({ key: body, text: body, glue: false, kind: '어절', mark: false });
		if (w.length > body.length) out.push({ key: '##.', text: w.slice(body.length), glue: !!body, kind: '부호', mark: true });
	}
	return out;
}
/** 화면에 쓸 이름. 모양이 둘인 조사는 ‘은·는’처럼 함께 적는다 */
export const nameOf = (key: string): string => BOTH.get(key) ?? key.replace(/^##/, '');

/** 200편을 미리 나누어 둔 것. PASSAGES[i] 는 STORIES[i] 의 낱말들 */
export const PASSAGES: readonly (readonly Word[])[] = STORIES.map((s) => words(s.text));
/** 셀 것만 남긴 이름들 */
export const keysOf = (ws: readonly Word[]): string[] => ws.filter((w) => !w.mark).map((w) => w.key);
