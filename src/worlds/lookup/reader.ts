/*
  안내문을 곁에 두고 묻기. 고른 안내문을 물음 앞에 그대로 붙인 글을 작은 언어 모델(lm.ts)에게 주고, 그 뒤를 이어 쓰게 한다.
  모델에게 주는 글:  <안내문> 수영장 이용 시간: … <출처> 15번 <물음> 수영장은 몇 시에 닫나요?
  모델이 쓰는 글:    <답> 수영장은 오후 9시에 닫습니다. <출처> 15번 <끝>
*/
import { lm, odds, type Text } from './lm.ts';
import { VOCAB, decode, encode, idOf, isMark, isValue, piece } from './tokens.ts';
import { DAYS, pieces, say, type Value, type What } from './village.ts';

export interface Doc { n: number; text: string }
/** 답에 쓴 값 하나가 앞글의 어디를 보고 나왔는가. seg 는 pieces(글) 의 번째, 번호를 보았으면 'n' */
export interface Link { /** 답에서 몇 번째 조각인가 */ at: number; doc: number; seg: number | 'n'; /** 그 자리를 본 정도 0–1 */ weight: number }
export interface Reply {
	/** 답. 출처 앞까지 */
	says: string;
	/** 답에 단 출처 번호. 달지 않았으면 null */
	source: number | null;
	/** 답을 화면에 쓸 조각들. value 는 숫자와 요일 */
	parts: { text: string; value: boolean }[];
	links: Link[];
	/** 답의 첫 값 자리에 쓸 수 있는 값과 그 확률. 확률이 높은 것부터 여덟 */
	odds: { text: string; p: number }[];
	/** 모델이 읽은 조각 수 */
	read: number;
}
const MARK = { doc: idOf('<안내문>'), src: idOf('<출처>'), ask: idOf('<물음>'), ans: idOf('<답>'), end: idOf('<끝>') };

/** ',000' 부터 ',900' 까지 */
const HUNDREDS = VOCAB.flatMap((w, i) => (/^##,\d00$/.test(w) ? [i] : []));

/** 조각 번호마다 pieces(글) 가운데 몇 번째에 드는지. 글자 수로 맞춘다 */
function places(text: string, ids: number[]): number[] {
	const ends: number[] = [];
	let n = 0;
	for (const p of pieces(text)) ends.push(n += p.text.replace(/\s/g, '').length);
	n = 0;
	return ids.map((id) => { const seg = ends.findIndex((e) => n < e); n += id === 1 ? 0 : piece(id).length; return seg; });
}
/** 값을 막 쓰려는 글에서, 무엇을 얼마의 확률로 쓸지. 돈은 두 조각('4' '##,500')이라 한 조각씩 더 써 본다 */
function guesses(t: Text): Reply['odds'] {
	const p = odds(t.next), top = [...p.keys()].filter((i) => isValue(i) && p[i] > 0.002).sort((a, b) => p[b] - p[a]).slice(0, 8), out: Reply['odds'] = [];
	let money = true;
	for (const i of top) {
		const next = money ? odds(lm.give(lm.fork(t), [i]).next) : null;
		let left = 1;
		if (next) for (const j of HUNDREDS) if (next[j] > 0.002) { out.push({ text: VOCAB[i] + piece(j), p: p[i] * next[j] }); left -= next[j]; }
		if (left > 0.05) out.push({ text: VOCAB[i], p: p[i] * left });
		if (left > 0.5) money = false;
	}
	return out.sort((a, b) => b.p - a.p).slice(0, 8);
}
export function reply(question: string, docs: readonly Doc[]): Reply {
	const ids: number[] = [], where: ({ doc: number; seg: number | 'n' } | null)[] = [null];
	const put = (a: number[], f: (i: number) => (typeof where)[number] = () => null) => a.forEach((id, i) => { ids.push(id); where.push(f(i)); });
	docs.forEach((d, doc) => {
		const body = encode(d.text), seg = places(d.text, body);
		put([MARK.doc]); put(body, (i) => ({ doc, seg: seg[i] })); put([MARK.src]); put(encode(`${d.n}번`), () => ({ doc, seg: 'n' }));
	});
	put([MARK.ask, ...encode(question)]);
	const t = lm.read(ids), read = t.ids.length, made: number[] = [];
	let first: Text | null = null;
	while (made.length < 40 && made.at(-1) !== MARK.end) { const z = t.next; let k = 0; for (let i = 1; i < z.length; i++) if (z[i] > z[k]) k = i; if (!first && isValue(k)) first = lm.fork(t); made.push(lm.step(t)); }
	/* 답은 다음 자리 표시(<출처>, <끝> …)가 나올 때까지다 */
	const skip = made[0] === MARK.ans ? 1 : 0, mark = made.findIndex((id, i) => i >= skip && isMark(id)), cut = mark < 0 ? made.length : mark, body = made.slice(skip, cut);
	const links: Link[] = [], parts: Reply['parts'] = [];
	made.forEach((id, i) => {
		const own = i >= skip && i < cut;
		if (own) {
			const word = piece(id), glue = parts.length && decode([body[0], id]) === piece(body[0]) + word, value = isValue(id), last = parts.at(-1);
			if (last && !glue) { if (last.value) parts.push({ text: ' ', value: false }); else last.text += ' '; }
			const end = parts.at(-1);
			if (end?.value === value) end.text += word; else parts.push({ text: word, value });
		}
		if (!isValue(id)) return;
		const look = t.look[i];
		let k = 0;
		for (let j = 1; j < look.length; j++) if (look[j] > look[k]) k = j;
		const w = where[k];
		if (w && !(own && links.some((l) => l.at === parts.length - 1))) links.push({ at: own ? parts.length - 1 : -1, ...w, weight: look[k] });
	});
	const src = made[cut] === MARK.src ? Number(piece(made[cut + 1] ?? 0)) : NaN;
	return { says: decode(body), source: Number.isFinite(src) ? src : null, parts, links, odds: first ? guesses(first) : [], read };
}

/** 답의 글에 값이 바르게 들어 있는가. 묻는 것과 다른 것을 말하면 틀린 답이다 */
export function right(says: string, what: What, v: Value): boolean {
	const want = say(what, v);
	if (!says.includes(want)) return false;
	if (what === 'adult') return !says.includes('어린이');
	if (what === 'child') return says.includes('어린이');
	return what !== 'rest' || DAYS.filter((d) => says.includes(d)).length === 1;
}
