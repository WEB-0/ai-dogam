/*
  직접 지어낸 마을의 안내문 36장(CC0)과 그것에 관한 물음. RAG 쪽과 에이전트 쪽이 함께 쓴다.
  안내문은 tools/train/lookup_world.py 의 VILLAGE 에 적혀 있고 village.json 으로 내보낸다. 작은 언어 모델은 이 마을을 배운 적이 없다.

  NOTES[i]                      안내문. text 는 번호를 뺀 글
  asks()                        안내문으로 답할 수 있는 물음 모두 (장소와 묻는 것의 짝)
  shelf(글들)                   안내문을 찾기에 올린다. 제목은 한 번 더 세어 무겁게 친다
  holder(place, what)           답이 적힌 안내문. 다른 곳과 같다고만 적힌 것은 그곳을 따라간다. 서로 미루기만 하면 -1
  truth(place, what)            거기 적힌 실제 값. 없으면 null
  understand(글)                적은 물음이 어느 곳의 무엇을 묻는지 규칙으로 알아낸다 (맞았는지 가릴 때만 쓴다)
  pieces(글) / turn(값)         글에서 눌러서 바꿀 수 있는 값(시각, 돈, 날, 요일)과 그다음 값
  knit(조각들, 누르는가)        누르는 조각에 뒤에 붙은 말(5|시입니다.)을 묶어, 줄이 그 사이에서 갈라지지 않게 한다
*/
import { josa } from '../../kit/format.ts';
import { Search } from './search.ts';
import file from './village.json';

export type Topic = '시간' | '요금' | '쉬는 날' | '기간';
export type What = 'open' | 'close' | 'adult' | 'child' | 'rest' | 'loan';
export type Value = number | string;
export interface Note { n: number; place: string; topic: Topic; old: boolean; facts: Partial<Record<What, Value>>; go: string | null; text: string }
export const NOTES: readonly Note[] = file.map((q) => ({ n: q.n, place: q.p, topic: q.t as Topic, old: q.old, facts: q.f as Note['facts'], go: q.go, text: q.text }));
export const VILLAGE_SOURCE = '지어낸 마을의 안내문 36장 (직접 만듦, CC0)';
export const DAYS = ['월요일', '화요일', '수요일', '목요일', '금요일', '토요일', '일요일'];
export const PLACES = [...new Set(NOTES.map((q) => q.place))];
/** 빌려주는 것 */
export const LEND: Record<string, string> = { 도서관: '책', 장난감방: '장난감', 공구방: '공구', 악기방: '악기' };
export const TITLE: Record<Topic, string> = { 시간: '이용 시간', 요금: '요금', '쉬는 날': '쉬는 날', 기간: '빌리는 기간' };
const TOPIC: Record<What, Topic> = { open: '시간', close: '시간', adult: '요금', child: '요금', rest: '쉬는 날', loan: '기간' };
/** 안내문의 제목: 지난해 도서관 빌리는 기간 */
export const heading = (q: Note) => `${q.old ? '지난해 ' : ''}${q.place} ${TITLE[q.topic]}`;
export const shelf = (texts: readonly string[] = NOTES.map((q) => q.text)) => new Search(texts.map((t, i) => `${heading(NOTES[i])} ${t}`));
export const topicOf = (w: What) => TOPIC[w];
export const noteAbout = (place: string, topic: Topic, old = false) => NOTES.findIndex((q) => q.place === place && q.topic === topic && q.old === old);

export function holder(place: string, what: What, hops = 4): number {
	const i = noteAbout(place, TOPIC[what]), go = NOTES[i]?.go;
	return i < 0 || !hops ? -1 : go ? holder(go, what, hops - 1) : i;
}
export const truth = (place: string, what: What): Value | null => NOTES[holder(place, what)]?.facts[what] ?? null;
export interface Ask { place: string; what: What; text: string }
export function asks(): Ask[] {
	const out: Ask[] = [];
	for (const place of PLACES) for (const what of Object.keys(TOPIC) as What[]) if (truth(place, what) !== null) out.push({ place, what, text: askText(place, what) });
	return out;
}
export function askText(place: string, what: What): string {
	const p = josa(place, '은');
	if (what === 'open') return `${p} 몇 시에 여나요?`;
	if (what === 'close') return `${p} 몇 시에 닫나요?`;
	if (what === 'rest') return `${p} 무슨 요일에 쉬나요?`;
	if (what === 'loan') return `${josa(LEND[place], '은')} 며칠 동안 빌려주나요?`;
	return `${place} ${what === 'adult' ? '어른' : '어린이'} 요금은 얼마인가요?`;
}
/** 값을 글로: 오후 9시, 4,500원, 월요일, 21일 */
export const say = (what: What, v: Value) => (what === 'open' ? `오전 ${v}시` : what === 'close' ? `오후 ${v}시` : what === 'rest' ? String(v) : what === 'loan' ? `${v}일` : `${v.toLocaleString('en-US')}원`);

export function understand(text: string): { place: string; what: What } | null {
	const t = text.replace(/\s+/g, ' '), place = PLACES.find((p) => t.includes(p)) ?? Object.entries(LEND).sort((a, b) => b[1].length - a[1].length).find(([, i]) => t.includes(i))?.[0];
	if (!place) return null;
	const what: What | null = /며칠|빌리|빌려|빌릴/.test(t) ? 'loan' : /쉬|쉽|요일/.test(t) ? 'rest' : /어린이/.test(t) ? 'child' : /어른|얼마|요금/.test(t) ? 'adult' : /닫|까지/.test(t) ? 'close' : /여나|열|부터|여는/.test(t) ? 'open' : null;
	return what && { place, what };
}

export interface Piece { text: string; /** 눌러서 바꿀 수 있는 값이면 그 갈래 */ kind?: 'hour' | 'won' | 'days' | 'day' }
/** 글을 값과 나머지로 나눈다. 돈은 '4,500', 시각은 '9', 날은 '21' 처럼 숫자만 떼어 낸다 */
export function pieces(text: string): Piece[] {
	const out: Piece[] = [], re = /(\d{1,2},\d00)(?=원)|(\d{1,2})(?=시)|(\d{1,2})(?=일)|([월화수목금토일]요일)/g;
	let at = 0;
	for (const m of text.matchAll(re)) { if (m.index > at) out.push({ text: text.slice(at, m.index) }); out.push({ text: m[0], kind: m[1] ? 'won' : m[2] ? 'hour' : m[3] ? 'days' : 'day' }); at = m.index + m[0].length; }
	if (at < text.length) out.push({ text: text.slice(at) });
	return out;
}
/** 누르는 조각마다 다음 빈칸 앞까지의 말을 tail 로 떼어 준다. 화면에서 둘을 한 덩어리로 묶어 쓴다 */
export function knit<T extends { text: string }>(list: readonly T[], press: (p: T) => boolean): (T & { tail: string })[] {
	const cut = (t: string) => (t.includes(' ') ? t.indexOf(' ') : t.length);
	return list.map((p, i) => {
		const a = list[i - 1], b = list[i + 1];
		return press(p) ? { ...p, tail: b && !press(b) ? b.text.slice(0, cut(b.text)) : '' } : { ...p, text: a && press(a) ? p.text.slice(cut(p.text)) : p.text, tail: '' };
	});
}
/** 눌렀을 때 바뀔 다음 값 */
export function turn({ text, kind }: Piece): string {
	if (kind === 'day') return DAYS[(DAYS.indexOf(text) + 1) % 7];
	const v = Number(text.replace(',', ''));
	if (kind === 'hour') return String((v % 12) + 1);
	if (kind === 'days') return String(v >= 30 ? 3 : v + 1);
	return (v >= 12000 ? 1000 + (v % 500) : v + 500).toLocaleString('en-US');
}
