/* 에이전트가 부르는 도구 가운데 계산기와 달력. 찾기는 search.ts 에 있다. 모두 정해 둔 규칙대로 셈하는 보통 프로그램이다. */
import { DAYS } from './village.ts';

/** '4,500 × 2 + 2,700 × 3' 을 셈한다. 읽을 수 없는 글이면 null */
export function calc(text: string): number | null {
	const t = text.replace(/,(?=\d{3})/g, '').trim();
	if (!/^\d+(\s*[×+]\s*\d+)*$/.test(t)) return null;
	return t.split('+').reduce((s, part) => s + part.split('×').reduce((p, n) => p * Number(n), 1), 0);
}
const MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
/** 2026년 1월 1일은 목요일 */
const FIRST = 3;
const index = (m: number, d: number) => MONTH.slice(0, m - 1).reduce((a, b) => a + b, 0) + d - 1;
/** '5월 3일 + 14일' 이나 '5월 19일' 을 받아 '5월 17일 일요일' 처럼 돌려준다. 없는 날이면 null */
export function calendar(text: string): string | null {
	const q = /^\s*(\d{1,2})월 (\d{1,2})일(?:\s*\+\s*(\d{1,2})일)?\s*$/.exec(text);
	if (!q) return null;
	const [m, d, n] = [Number(q[1]), Number(q[2]), Number(q[3] ?? 0)];
	if (m < 1 || m > 12 || d < 1 || d > MONTH[m - 1]) return null;
	const at = index(m, d) + n;
	let i = at % 365, k = 0;
	while (i >= MONTH[k]) i -= MONTH[k++];
	return `${k + 1}월 ${i + 1}일 ${DAYS[(FIRST + at) % 7]}`;
}
