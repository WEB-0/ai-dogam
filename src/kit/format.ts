/** 소수 자리를 고정해 쓴다. 빼기표는 −, -0.00 은 0.00 */
export function fmt(v: number, d = 2): string {
	if (!Number.isFinite(v)) return v > 0 ? '∞' : v < 0 ? '−∞' : '–';
	let s = Math.abs(v).toFixed(d);
	if (v < 0 && Number(s) !== 0) s = '−' + s;
	return s;
}
/** 정수. 세 자리마다 쉼표 */
export const int = (v: number): string => (v < 0 ? '−' : '') + Math.abs(Math.round(v)).toLocaleString('en-US');
export const pct = (v: number, d = 0): string => fmt(v * 100, d) + '%';
/** 아주 크거나 작은 수까지 알아서 자리수를 맞춘다 */
export function auto(v: number): string {
	const a = Math.abs(v);
	if (a === 0) return '0';
	if (a >= 1000) return int(v);
	if (a >= 100) return fmt(v, 0);
	if (a >= 10) return fmt(v, 1);
	if (a >= 0.01) return fmt(v, 2);
	return fmt(v, 4);
}

const DIGIT = [true, true, false, true, false, false, true, true, true, false]; // 영 일 이 삼 사 오 육 칠 팔 구
const LETTER = 'LMNRlmn';
/** 끝 글자만으로는 알 수 없는, 받침으로 읽는 영문 끝 (넷, 벡, 스톱·스텝·맵처럼 짧은 홀소리 + p, 슬립, 그룹) */
const CLOSED = /(net|vec|(^|[^aeiou])[aeiou]p|eep|roup)$/i;
function tail(word: string): { has: boolean; rieul: boolean } {
	const s = word.replace(/[)\]'"’”%\s]+$/g, '');
	const ch = s[s.length - 1] ?? '';
	const code = ch.charCodeAt(0);
	if (word.trim().endsWith('%')) return { has: false, rieul: false }; // 퍼센트
	if (code >= 0xac00 && code <= 0xd7a3) { const j = (code - 0xac00) % 28; return { has: j > 0, rieul: j === 8 }; }
	if (code >= 0x3131 && code <= 0x3163) return { has: code <= 0x314e, rieul: ch === 'ㄹ' }; // 낱자: 기역, 니은 … / 아, 야 …
	if (ch >= '0' && ch <= '9') { const d = Number(ch); return { has: DIGIT[d], rieul: d === 1 || d === 7 || d === 8 }; }
	return { has: LETTER.includes(ch) || CLOSED.test(s), rieul: ch === 'L' || ch === 'l' || ch === 'R' };
}
type Josa = '은' | '이' | '을' | '과' | '으로' | '이다' | '이라';
const PAIR: Record<Josa, [string, string]> = { 은: ['은', '는'], 이: ['이', '가'], 을: ['을', '를'], 과: ['과', '와'], 으로: ['으로', '로'], 이다: ['이다', '다'], 이라: ['이라', '라'] };
/** 바뀌는 말 뒤에 맞는 조사를 붙인다. josa('경로', '을') → '경로를', josa('3', '이') → '3이' */
export function josa(word: string | number, j: Josa): string {
	const t = tail(String(word)), w = /[%)’”\]°℃×*]$/.test(String(word)) ? word + '\u2060' : String(word); // 부호 뒤의 조사가 다음 줄로 떨어지지 않게
	const [a, b] = PAIR[j];
	if (j === '으로') return w + (t.has && !t.rieul ? a : b);
	return w + (t.has ? a : b);
}
