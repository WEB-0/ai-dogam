/*
  지시문을 앞에 붙인 글을 읽고 글로 답하는 작은 T5. 읽는 계산은 ../../worlds/pretrained/encoder.ts, 쓰는 계산은 writer.ts 가 한다.
  가중치와 조각 목록은 model.json 에 있다(tools/train/story_t5.py 가 만든다). 글과 답의 틀은 tools/train/t5_corpus.py 에 있다. 직접 만듦, CC0.

    const m = await loadModel();
    const src = source(m.words, 'lost', { 것: 1 });      // 화면에 놓을 글. 적지 않은 자리는 첫째 말
    const r = m.reply('영어로', src);                    // r.boxes 쓴 글, r.boxes[i].look 원문의 상자마다 본 비율
*/
import { josa } from '#kit/format.ts';
import { unpack, type Packed } from '#kit/nn.ts';
import { Encoder } from '../../worlds/pretrained/encoder';
import type { Piece } from '../../worlds/pretrained/lay';
import { MEASURED } from './measured';
import { Writer } from './writer';

export { MEASURED };
/** 배운 지시문. 뒤에 쌍점을 붙여 글 앞에 놓는다 */
export const ASKS = ['영어로', '한 줄로', '무슨 이야기', '누구 이야기', '높임말로', '빈칸 채우기'] as const;
export type Ask = (typeof ASKS)[number];
export const BLANK: Ask = '빈칸 채우기';
export const MARKS = ['①', '②', '③', '④'];
const PAD = 0, UNK = 1, BOS = 2, EOS = 3, MARK = 4;

/* ---------- 화면에 놓을 글 ---------- */
export type Key = 'lost' | 'rain' | 'race';
/** 자리마다 몇 번째 말을 골랐는가 */
export type Pick = Record<string, number>;
interface Story { name: string; text: string; slots: Record<string, readonly string[]>; /** 처음에 가려 둘 상자 */ holes: readonly number[] }
/** 배우지 않은 이야기. 말을 바꿔 끼워 나오는 글도 모두 배우지 않은 것이다. '+' 는 어절 안에서 조각이 나뉘는 자리 */
export const PAGES: Record<Key, Story> = {
	lost: { name: '잃어버린 모자', text: '{주}+는 {색} {것}+을 잃어버렸다. 방+에+도 없고 거실+에+도 없었다. 그때 {어른}+가 침대 밑+에서 그것+을 찾아 주셨다.', slots: { 주: ['서아', '민수', '유나'], 색: ['빨간', '파란'], 것: ['모자', '우산', '책'], 어른: ['아빠', '할머니'] }, holes: [13, 22, 23] },
	rain: { name: '비 오는 날', text: '아침+부터 비+가 왔다. {벗}+은 우산+이 없었다. {주}+는 {벗}+에게 {색} 우산+을 씌워 주었다.', slots: { 벗: ['은호', '보라'], 주: ['지우', '태오'], 색: ['노란', '초록'] }, holes: [2, 3, 17] },
	race: { name: '달리기', text: '{가}+와 {나}+이 달리기+를 했다. 그런데 {가}+는 나무 밑+에서 낮잠+을 잤다. 마침내 {나}+이 이겼다.', slots: { 가: ['토끼', '강아지', '다람쥐'], 나: ['거북이', '오리', '곰'] }, holes: [13, 14, 19] }
};
/** 상자 하나. 마침표는 앞 상자에 붙인다. ids 는 상자에 든 조각의 번호들 */
export interface Box extends Piece { ids: number[]; /** 바꿔 끼울 수 있는 자리의 이름 */ slot?: string }
const FORMS: Record<string, Parameters<typeof josa>[1]> = { 은: '은', 는: '은', 이: '이', 가: '이', 을: '을', 를: '을', 과: '과', 와: '과', 으로: '으로', 로: '으로' };

/* ---------- 조각 ---------- */
export class Words {
	private id: Map<string, number>;
	private long: number;
	constructor(readonly pieces: readonly string[]) { this.id = new Map(pieces.map((p, i) => [p, i])); this.long = Math.max(...pieces.map((p) => p.length)); }
	idOf(text: string, glue = false): number { return this.id.get((glue ? '##' : '') + text) ?? UNK; }
	/* 어절을 아는 조각으로 나눈다. 긴 조각부터 떼어 보고, 막히면 되돌아온다 */
	private split(w: string, i: number, glue: boolean): number[] | null {
		if (i === w.length) return [];
		for (let n = Math.min(this.long, w.length - i); n > 0; n--) {
			const k = this.id.get((glue ? '##' : '') + w.slice(i, i + n)), rest = k === undefined || k <= EOS ? null : this.split(w, i + n, true);
			if (rest) return [k!, ...rest];
		}
		return null;
	}
	/** 적은 글을 조각으로. 모르는 말은 <모름> 이 되지만 뒤에 붙은 아는 조사는 살린다: 거꾸로 → <모름> + '로' */
	cut(text: string): { id: number; text: string; glue: boolean }[] {
		return text.normalize('NFC').split(/\s+/).filter(Boolean).flatMap((w) => {
			let ids = this.split(w, 0, false), head = 0;
			for (let i = 1; !ids && i < w.length; i++) { const rest = this.split(w, i, true); if (rest) { ids = [UNK, ...rest]; head = i; } }
			let at = 0;
			return (ids ?? [UNK]).map((id, k) => { const n = id === UNK ? head || w.length : this.pieces[id].replace('##', '').length; at += n; return { id, text: w.slice(at - n, at), glue: k > 0 }; });
		});
	}
	/** 조각 번호들을 상자로. 부호는 앞 상자에 붙인다 */
	boxes(ids: readonly number[]): Box[] {
		const out: Box[] = [];
		for (const id of ids) {
			const p = this.pieces[id], glue = p.startsWith('##'), text = glue ? p.slice(2) : p;
			if (/^[.,]$/.test(text) && out.length) { out.at(-1)!.after = text; out.at(-1)!.ids.push(id); }
			else out.push({ text, glue, ids: [id] });
		}
		return out;
	}
}
/** 글을 상자로. 조사는 바꿔 끼운 말의 받침에 맞춘다 */
export function source(words: Words, key: Key, pick: Pick): Box[] {
	const { text, slots } = PAGES[key], out: Box[] = [];
	for (const w of text.split(' ')) {
		let before = '';
		w.split('+').forEach((p, i) => {
			const [, raw, dot] = /^(.*?)(\.?)$/.exec(p)!, slot = /^\{(.+)\}$/.exec(raw)?.[1], glue = i > 0;
			const word = slot ? slots[slot][pick[slot] ?? 0] : glue && FORMS[raw] ? josa(before, FORMS[raw]).slice(before.length) : raw;
			out.push({ text: word, glue, after: dot || undefined, slot, ids: [words.idOf(word, glue), ...(dot ? [words.idOf('.', true)] : [])] });
			before = word;
		});
	}
	return out;
}
/** 상자들을 글로. 영어는 문장의 첫 글자를 크게 쓴다 */
export function join(boxes: readonly Piece[]): string {
	const s = boxes.map((b, i) => (i && !b.glue ? ' ' : '') + b.text + (b.after ?? '')).join('');
	return s.replace(/(^|\. )([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
}

/* ---------- 가리기 ---------- */
/** 가린 상자들을 이어진 구간마다 번호 하나로 묶는다. 상자마다 몇 번째 구간인지(안 가렸으면 -1). 마침표에서는 구간을 끊는다 */
export function spans(src: readonly Piece[], holes: readonly number[]): number[] {
	let k = -1;
	return src.map((_, i) => (holes.includes(i) ? (holes.includes(i - 1) && !src[i - 1].after ? k : ++k) : -1));
}
/** 구간마다 원래 있던 말 */
export function hidden(src: readonly Box[], holes: readonly number[]): string[] {
	const at = spans(src, holes), out: Box[][] = [];
	src.forEach((b, i) => { if (at[i] >= 0) (out[at[i]] ??= []).push({ ...b, after: undefined }); });
	return out.map(join);
}
/** 답에서 번호마다 뒤에 적은 말 */
export function filled(boxes: readonly Box[]): string[] {
	const out: Box[][] = [];
	let k = -1;
	for (const b of boxes) { const m = MARKS.indexOf(b.text); if (m >= 0) out[(k = m)] = []; else if (k >= 0) out[k].push({ ...b, after: undefined }); }
	return Array.from(out, (b) => join(b ?? []));
}

/* ---------- 답 ---------- */
export interface Wrote extends Box {
	/** 이 상자를 고른 확률 */
	p: number;
	/** 읽은 글의 상자마다 본 비율. 옮겨 쓸 말을 찾는 머리(MEASURED.head) 하나가 본 것이다 */
	look: number[];
	/** 지시문을 본 비율과, 마침표나 글 끝의 표시를 본 비율. look 과 모두 더하면 1 */
	ask: number; end: number;
}
export interface Reply { boxes: Wrote[]; text: string; /** 쓴 조각 수(끝 표시 포함)와, 그 조각들을 고른 확률의 로그를 더한 것 */ count: number; log: number; /** 끝 표시 없이 자리가 다 찼는가 */ cut: boolean }

export class Model {
	private had = new Map<string, Reply>();
	constructor(readonly words: Words, readonly writer: Writer) {}
	/** 지시문을 조각 번호로. 뒤에 쌍점을 붙인다. 빈 지시문이면 글만 넣는다 */
	ask(text: string) { const t = text.trim(); return t ? [...this.words.cut(t), { id: this.words.idOf(':', true), text: ':', glue: true }] : []; }
	/** 지시문과 글을 읽고, 가장 높은 조각만 골라 끝까지 쓴다. holes 는 번호로 바꿀 상자 */
	reply(ask: string, src: readonly Box[], holes: readonly number[] = []): Reply {
		const head = this.ask(ask).map((t) => t.id), at = spans(src, holes), ids = [...head], of = head.map(() => -1);
		src.forEach((b, i) => {
			if (at[i] < 0) for (const id of b.ids) { ids.push(id); of.push(i); }
			else { if (i === 0 || at[i - 1] !== at[i]) { ids.push(MARK + at[i]); of.push(i); } for (const id of b.ids.slice(1)) { ids.push(id); of.push(i); } }
		});
		ids.push(EOS);
		const key = ids.join(), old = this.had.get(key);
		if (old) return old;
		const page = this.writer.open(this.writer.enc.read(ids, { look: false }).z), got: { id: number; p: number; look: number[] }[] = [];
		let id = BOS, log = 0;
		for (;;) {
			const { p, look } = page.put(id);
			id = 0;
			for (let i = 1; i < p.length; i++) if (p[i] > p[id]) id = i;
			log += Math.log(p[id]);
			if (id === EOS || id === PAD) break;
			got.push({ id, p: p[id], look: look[MEASURED.head] });
			if (page.n >= this.writer.most) break;
		}
		const dot = this.words.idOf('.', true);
		let t = 0;
		const boxes = this.words.boxes(got.map((g) => g.id)).map((b): Wrote => {
			const g = got[t], look = src.map(() => 0);
			let a = 0, end = 0;
			g.look.forEach((w, j) => { if (j < head.length) a += w; else if (ids[j] === dot || ids[j] === EOS) end += w; else look[of[j]] += w; });
			t += b.ids.length;
			return { ...b, p: g.p, look, ask: a, end };
		});
		const r = { boxes, text: join(boxes), count: got.length + Number(id === EOS), log, cut: id !== EOS };
		this.had.set(key, r);
		return r;
	}
}
let model: Promise<Model> | undefined;
/** 가중치는 처음 부를 때 한 번만 받는다. 받다가 끊기면 다음에 부를 때 다시 받는다 */
export const loadModel = (): Promise<Model> => (model ??= import('./model.json').then((m) => { const f = m.default as unknown as { pieces: string[]; read: Packed; write: Packed }; return new Model(new Words(f.pieces), new Writer(new Encoder(unpack(f.read), 4), unpack(f.write))); }).catch((e: unknown): never => { model = undefined; throw e; }));
