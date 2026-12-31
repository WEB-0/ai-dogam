/*
  한글 낱말을 자모와 글자 조각(n-gram)으로 나눈다. FastText 처럼 낱말을 조각의 묶음으로 볼 때 쓴다.
  낱말 앞뒤에는 < 와 > 를 붙인다. 그래야 ‘소’로 시작하는 말(<소)과 ‘소’가 가운데 든 말을 구별한다.
*/
const FIRST = [...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'], VOWEL = [...'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'], LAST = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'];

/** 글자 하나를 자모로 나눈다. 강 → ㄱ ㅏ ㅇ, 가 → ㄱ ㅏ. 한글 음절이 아니면(a, 3, ㅋ) 그 글자 그대로.
    empty 를 주면 받침이 없는 자리를 그것으로 채워 언제나 세 칸이 된다. jamo('가', '·') → ㄱ ㅏ · */
export function jamo(ch: string, empty = ''): string[] {
	const s = ch.charCodeAt(0) - 0xac00;
	if (ch.length !== 1 || !(s >= 0 && s < 11172)) return [ch];
	const last = LAST[s % 28] || empty;
	return [FIRST[Math.floor(s / 588)], VOWEL[Math.floor(s / 28) % 21], ...(last ? [last] : [])];
}

export interface NgramOptions {
	/** 무엇을 한 칸으로 볼까 */ unit?: '글자' | '자모';
	/** 가장 짧은 조각의 칸 수. 글자는 2, 자모는 3 */ min?: number;
	/** 가장 긴 조각의 칸 수. 글자는 3, 자모는 5 */ max?: number;
	/** 자모로 나눌 때 받침이 없는 자리를 채울 글자 */ empty?: string;
}
export interface Piece {
	/** 조각의 글자. < 는 낱말의 시작, > 는 끝 */ text: string;
	/** 칸 수 */ n: number;
	/** 시작하는 칸의 번호. cells() 의 번호와 같고, < 가 0 이다 */ at: number;
}
/** 앞뒤 표시를 붙여 칸으로 나눈다. 강아지 → < 강 아 지 > */
export const cells = (word: string, unit: '글자' | '자모' = '글자', empty = ''): string[] => ['<', ...[...word].flatMap((c) => (unit === '자모' ? jamo(c, empty) : [c])), '>'];

/** 낱말을 조각으로 나눈다. 짧은 조각부터, 앞에서부터. ngrams('강아지') → <강 강아 아지 지> <강아 강아지 아지>
    기본값(글자 2–3칸)은 words.ts 의 벡터가 만들어진 방식과 같다. 낱말 전체(<강아지>)는 조각에 넣지 않는다 */
export function ngrams(word: string, { unit = '글자', min = unit === '글자' ? 2 : 3, max = unit === '글자' ? 3 : 5, empty = '' }: NgramOptions = {}): Piece[] {
	const c = cells(word, unit, empty), out: Piece[] = [];
	for (let n = min; n <= max; n++) for (let at = 0; at + n <= c.length; at++) out.push({ text: c.slice(at, at + n).join(''), n, at });
	return out;
}
/** 두 낱말이 함께 가진 조각. 선생님과 선샌님은 글자로 나누면 조각 7개 가운데 2개, 자모로 나누면 24개 가운데 12개가 같다 */
export function shared(a: string, b: string, options?: NgramOptions): string[] {
	const inB = new Set(ngrams(b, options).map((p) => p.text));
	return [...new Set(ngrams(a, options).map((p) => p.text))].filter((t) => inB.has(t));
}
