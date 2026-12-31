/*
  빈칸을 만들 글과, 두 모델이 그 빈칸에 답한 것.
  앞뒤를 모두 보는 BERT 는 src/worlds/pretrained/, 앞만 보는 GPT 는 src/worlds/story/ 에 있다. 셈은 모두 그때그때 한다.
*/
import { argmax } from '#kit/math.ts';
import { ahead, best, fill, nudge, wrap, type Guess } from '../../worlds/pretrained/bert';
import type { Encoder } from '../../worlds/pretrained/encoder';
import type { Piece } from '../../worlds/pretrained/lay';
import { BOS, EOS, MASK, decode, encode, kindOf, piece, tokenize, type Gpt } from '../../worlds/story/model';

export type Key = 'ride' | 'honor' | 'errand' | 'lost';
const errand = (buy: string, make: string) => `태오는 할머니의 심부름으로 가게에 갔다. 거기에서 ${buy}을 샀다. 태오는 그것을 들고 집으로 달려갔다. 할머니는 그것으로 ${make}을 만드셨다. 할머니가 태오의 머리를 쓰다듬어 주셨다.`;
/** 글마다 바꿔 끼울 수 있는 판. 판끼리 조각의 수와 차례가 같고, 빈칸이 될 말과 실마리만 다르다. 뒤의 두 이야기는 두 모델 모두 배우지 않은 것이다(떡 판은 첫 판에서 두 낱말만 바꾼 것. 똑같은 글은 학습 자료에 없지만 태오가 쌀을 사는 다른 이야기는 있다) */
export const PAGES: Record<Key, readonly string[]> = {
	ride: ['서아는 친구와 썰매를 탔다.', '서아는 친구와 케이크를 먹었다.', '서아는 친구와 강아지를 만났다.', '서아는 친구와 편지를 썼다.'],
	honor: ['비가 왔다.', '할머니가 오셨다.', '친구가 웃었다.', '할머니가 웃으셨다.'],
	errand: [errand('달걀', '김밥'), errand('쌀', '떡')],
	lost: ['서연이는 학교에 가려고 했다. 그런데 빨간 우산이 보이지 않았다. 서연이는 서랍 안을 찾아보았다. 하지만 우산은 거기에 없었다. 그때 강아지가 우산을 물고 왔다. 서연이는 기뻐서 활짝 웃었다.']
};
/** 가릴 수 있는 조각들. 마침표는 앞 조각에 붙인다. t 는 <시작> 을 0 으로 센 자리, tail 은 조사인가 */
export type Part = Piece & { t: number; tail: boolean };
export function parts(text: string): Part[] {
	const out: Part[] = [];
	tokenize(text).forEach((k, i) => { if (k.text === '.') out[out.length - 1].after = '.'; else out.push({ text: k.text, glue: k.glue, t: i + 1, tail: kindOf(k.id) === '조사' }); });
	return out;
}
/** 처음에 가릴 조각과 바꿔 끼울 실마리. 판이 하나뿐이면 실마리가 없다 */
export function spots(key: Key): { at: number; clue: number } {
	const [a, b] = PAGES[key].map(parts);
	if (!b) return { at: a.findIndex((p) => p.text === '우산'), clue: -1 };
	const d = a.flatMap((p, i) => (p.text === b[i].text ? [] : [i]));
	return { at: d[0], clue: d[1] };
}

export interface Answer { /** 높은 것부터 다섯. 원래 말이 그 안에 없으면 맨 끝에 넣는다 */ rows: Guess[]; /** 원래 말에 준 확률 */ p: number; right: boolean }
export interface Look { truth: { id: number; text: string }; bert: Answer; gpt: Answer; /** BERT 의 첫째 답을 GPT 는 얼마로 보는가 */ same: number; p: number[] }
export interface Sway { /** 조각마다 답에 준 영향 0~1 */ by: number[]; /** 그 조각까지 가렸을 때 첫째 답에 남은 확률 */ left: number[] }
function answer(p: number[], id: number, keep: boolean): Answer {
	const rows = best(p, 5), right = rows[0].id === id;
	if (keep && !rows.some((g) => g.id === id)) rows[4] = { id, text: piece(id), p: p[id] };
	return { rows, p: p[id], right };
}
/** 두 모델에게 빈칸을 묻는다. 한 번 물은 것은 적어 둔다 */
export class Reader {
	private looks = new Map<string, Look>();
	private sways = new Map<string, Sway>();
	constructor(readonly bert: Encoder, readonly gpt: Gpt) {}
	/** text 의 t 자리를 가렸을 때 두 모델의 답. keep 이면 원래 말을 목록에 꼭 넣는다 */
	look(text: string, t: number, keep = false): Look {
		const key = `${t}${keep}${text}`, had = this.looks.get(key);
		if (had) return had;
		const ids = wrap(text), id = ids[t], p = fill(this.bert, ids, t), q = ahead(this.gpt, ids, t), bert = answer(p, id, keep);
		const out = { truth: { id, text: piece(id) }, bert, gpt: answer(q, id, keep), same: q[bert.rows[0].id], p };
		this.looks.set(key, out);
		return out;
	}
	/** 다른 조각이 저마다 BERT 의 답에 준 영향. 조각마다 한 번씩 다시 읽으므로 하나 잴 때마다 쉬어 갈 수 있게 나누어 준다 */
	*swaying(text: string, t: number): Generator<undefined, Sway> {
		const key = t + text, had = this.sways.get(key);
		if (had) return had;
		const ids = wrap(text), { p } = this.look(text, t), out: Sway = { by: [], left: [] };
		for (const q of parts(text)) { const n = nudge(this.bert, ids, t, q.t, p); out.by.push(n.by); out.left.push(n.left); yield; }
		this.sways.set(key, out);
		return out;
	}
	sway(text: string, t: number): Sway {
		const work = this.swaying(text, t);
		for (;;) { const s = work.next(); if (s.done) return s.value; }
	}
}

/** 글 끝에 빈칸을 하나 두고 채우기를 n 번 되풀이한다. BERT 에게 억지로 이어 쓰게 한 것. 새로 쓴 부분만 돌려준다 */
export function patch(m: Encoder, text: string, n: number): string {
	const ids = [BOS, ...encode(text)], from = ids.length;
	for (let i = 0; i < n; i++) { const k = argmax(fill(m, [...ids, MASK, EOS], ids.length)); if (k === EOS) break; ids.push(k); }
	return decode(ids.slice(from));
}
/** GPT 가 가장 그럴듯한 조각을 골라 n 개까지 이어 쓴 것 */
export function goOn(gpt: Gpt, text: string, n: number): string {
	const ids = [BOS, ...encode(text)], from = ids.length;
	for (let i = 0; i < n; i++) { const k = argmax(ahead(gpt, ids, ids.length)); if (k === EOS) break; ids.push(k); }
	return decode(ids.slice(from));
}
