/*
  생각하고, 해 보고, 결과를 다시 보기 (Yao 등 2022, ReAct). 화면과 떼어 놓은 계산.

  고리는 사람이 짠 보통 프로그램이다. 모델은 지금까지의 글을 읽고 그 뒤를 이어 쓰기만 한다.
    1. 모델을 부른다. ‘행동’을 다 적거나(]) 답을 마치면(<끝>) 멈춘다
    2. 적힌 행동이 ‘도구 [ 넣을 말 ]’ 이면 프로그램이 그 도구를 부른다
    3. 도구가 돌려준 글을 <결과> 로 뒤에 붙이고 1로 돌아간다. 정해 둔 횟수를 넘으면 끝낸다

  const a = new Agent(wording(ask), ['찾기', '계산기', '달력'], 5).run();
  a.log      쌓인 줄.   a.answer 답.   judge(ask, a.answer) 맞았는가
*/
import { josa } from '../../kit/format.ts';
import { lm, type Text } from '../../worlds/lookup/lm.ts';
import { decode, encode, idOf } from '../../worlds/lookup/tokens.ts';
import type { Search } from '../../worlds/lookup/search.ts';
import { calc, calendar } from '../../worlds/lookup/tools.ts';
import { LEND, NOTES, askText, say, shelf, truth } from '../../worlds/lookup/village.ts';
import { right } from '../../worlds/lookup/reader.ts';

export const TOOLS = ['찾기', '계산기', '달력'] as const;
export type Tool = (typeof TOOLS)[number];
/** 5월 d일의 요일까지. 오늘이 며칠인지는 모델에게 물음과 함께 알려 준다 */
export const day = (d: number) => calendar(`5월 ${d}일`)!;

/* ───────── 물음 ───────── */
export type Ask = { kind: 'total'; place: string; a: number; b: number } | { kind: 'due'; place: string } | { kind: 'open'; place: string; d: number } | { kind: 'price'; place: string };
export const SPOTS = {
	total: NOTES.filter((q) => q.topic === '요금' && !q.old).map((q) => q.place), price: NOTES.filter((q) => q.topic === '요금' && !q.old).map((q) => q.place),
	due: NOTES.filter((q) => q.topic === '기간' && !q.old).map((q) => q.place), open: NOTES.filter((q) => q.topic === '쉬는 날' && !q.old).map((q) => q.place)
};
/** 물음을 글로. 바꿀 수 있는 자리에는 눌렀을 때 바뀔 물음을 함께 단다 */
export function parts(q: Ask, today = 3): { text: string; to?: Ask }[] {
	const spots = SPOTS[q.kind], to = { ...q, place: spots[(spots.indexOf(q.place) + 1) % spots.length] } as Ask, place = { text: q.place, to }, after = (j: Parameters<typeof josa>[1]) => josa(q.place, j).slice(q.place.length);
	if (q.kind === 'total') return [{ text: '어른 ' }, { text: String(q.a), to: { ...q, a: (q.a % 5) + 1 } }, { text: '명과 어린이 ' }, { text: String(q.b), to: { ...q, b: (q.b % 6) + 1 } }, { text: '명이 ' }, place, { text: '에 가면 모두 얼마인가요?' }];
	if (q.kind === 'due') return [{ text: '오늘 ' }, place, { text: `에서 ${josa(LEND[q.place], '을')} 빌리면 언제까지 돌려줘야 하나요?` }];
	if (q.kind === 'open') return [{ text: '5월 ' }, { text: String(q.d), to: { ...q, d: q.d >= 31 ? today + 1 : q.d + 1 } }, { text: '일에 ' }, place, { text: `${after('은')} 문을 여나요?` }];
	return [place, { text: askText(q.place, 'adult').slice(q.place.length) }];
}
export const wording = (q: Ask) => parts(q).map((p) => p.text).join('');

/** 맞는 답. 안내문끼리 서로 미루기만 해 답이 없으면 null */
export function real(q: Ask, today = 3): string | null {
	const adult = truth(q.place, 'adult'), child = truth(q.place, 'child');
	if (q.kind === 'total') return adult === null || child === null ? null : say('adult', q.a * (adult as number) + q.b * (child as number));
	if (q.kind === 'price') return adult === null ? null : say('adult', adult);
	if (q.kind === 'due') return calendar(`5월 ${today}일 + ${truth(q.place, 'loan')}일`);
	return day(q.d).endsWith(truth(q.place, 'rest') as string) ? '아니요' : '네';
}
/** 답이 맞았는가. 답이 없는 물음이면 null */
export function judge(q: Ask, says: string | null, today = 3): boolean | null {
	const want = real(q, today);
	if (want === null) return null;
	if (!says) return false;
	return q.kind === 'open' ? says.startsWith(want) : q.kind === 'price' ? right(says, 'adult', truth(q.place, 'adult')!) : says.includes(want) && (q.kind !== 'total' || says.includes(`모두 ${want}`));
}
/** 답에서 값만: 17,100원, 5월 24일, 네. 옆 표에 쓴다 */
export const short = (says: string | null): string => (says === null ? '답 없음' : /^(네|아니요)/.exec(says)?.[0] ?? /\d{1,2},\d{3}원|\d+월 \d+일/.exec(says)?.[0] ?? says);

/* ───────── 고리 ───────── */
export interface Line {
	kind: '생각' | '행동' | '결과' | '답' | '멈춤';
	text: string;
	/** 몇 번째 되풀이인가. 1부터 */
	turn: number;
	/** 행동과 결과: 어느 도구인가. 없거나 꺼 둔 도구를 부르면 null */
	tool?: Tool | null;
	/** 행동: 도구에 넣은 말 */
	input?: string;
	/** 찾기의 결과: 안내문의 번째 */
	note?: number;
	/** 결과: 바꿔치기하기 전에 도구가 돌려준 글 */
	raw?: string;
}
const MARK = Object.fromEntries(['<생각>', '<행동>', '<답>', '<끝>', ']'].map((k) => [k, idOf(k)])) as Record<string, number>;
const SHELF = shelf();

export class Agent {
	log: Line[] = [];
	done = false;
	answer: string | null = null;
	turn = 0;
	/** 다음에 부를 것 */
	next: 'model' | 'tool' = 'model';
	/** 부른 뒤마다 글의 길이(조각 수). 맨 앞은 물음까지 */
	sizes: number[];
	private t: Text;
	private want: Line | null = null;
	/** swap 은 몇 번째 되풀이의 도구 결과를 바꿔치기할 글 */
	constructor(readonly ask: string, readonly tools: readonly Tool[], readonly max: number, readonly swap: Readonly<Record<number, string>> = {}, today = 3, readonly search: Search = SHELF) {
		this.t = lm.read(encode(`<도구> ${TOOLS.filter((k) => tools.includes(k)).join(' ')} <오늘> ${day(today)} <물음> ${ask}`));
		this.sizes = [this.t.ids.length];
	}
	/** 모델이나 도구를 한 번 부른다. 끝났으면 false */
	step(): boolean {
		if (this.done) return false;
		if (this.next === 'tool') this.call();
		else if (this.turn >= this.max) { this.log.push({ kind: '멈춤', text: `정해 둔 ${this.max}번을 다 썼습니다`, turn: this.turn }); this.done = true; }
		else this.think();
		this.sizes.push(this.t.ids.length);
		return true;
	}
	private think() {
		this.turn++;
		const made = lm.write(this.t, [']', '<끝>'], 70), out: Line[] = [];
		let from = 0;
		const cut = (to: number) => { const kind = made[from] === MARK['<행동>'] ? '행동' : made[from] === MARK['<답>'] ? '답' : '생각', text = decode(made.slice(from + 1, to).filter((k) => k !== MARK['<끝>'])); if (text) out.push({ kind, text, turn: this.turn }); from = to; };
		made.forEach((id, i) => { if (i && (id === MARK['<생각>'] || id === MARK['<행동>'] || id === MARK['<답>'])) cut(i); });
		cut(made.length);
		const last = out.at(-1);
		if (last?.kind === '행동') {
			const q = /^(\S+) \[ (.*?) ?\]?$/.exec(last.text), tool = TOOLS.find((k) => k === q?.[1]) ?? null;
			Object.assign(last, { tool: tool && this.tools.includes(tool) ? tool : null, input: q?.[2] ?? '' });
			this.want = last; this.next = 'tool';
		} else { this.done = true; this.answer = last?.kind === '답' ? last.text : null; }
		this.log.push(...out);
	}
	private call() {
		const { tool, input = '' } = this.want!, line: Line = { kind: '결과', text: '', turn: this.turn, tool };
		if (tool === '찾기') { line.note = this.search.rank(input)[0].i; line.text = NOTES[line.note].text; }
		else if (tool === '계산기') line.text = calc(input)?.toLocaleString('en-US') ?? '계산할 수 없습니다';
		else if (tool === '달력') line.text = calendar(input) ?? '없는 날입니다';
		else line.text = '쓸 수 없는 도구입니다';
		line.raw = line.text; line.text = this.swap[this.turn] ?? line.raw;
		lm.give(this.t, encode(`<결과> ${line.text}${line.note === undefined ? '' : ` <출처> ${NOTES[line.note].n}번`}`));
		this.log.push(line); this.next = 'model';
	}
	run(): this { while (this.step()); return this; }
}
