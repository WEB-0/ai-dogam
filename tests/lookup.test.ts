/*
  RAG 와 에이전트가 함께 쓰는 마을, 찾기, 도구, 작은 언어모델.
  - 찾기는 scikit-learn TfidfVectorizer 와, 언어모델의 셈은 PyTorch 와 견준다 (lookup-search.ref.json, lookup.ref.json)
  - 달력은 자바스크립트의 Date 와 견준다
  - 화면에서 말하는 것이 물음 전체에서 정말 일어나는지 센다
*/
import { describe, expect, it } from 'vitest';
import REF from './lookup.ref.json';
import SEARCH from './lookup-search.ref.json';
import HITS from '../src/sims/rag/hits.json';
import RATES from '../src/sims/react/rates.json';
import { lm } from '../src/worlds/lookup/lm';
import { BOS, encode } from '../src/worlds/lookup/tokens';
import { calc, calendar } from '../src/worlds/lookup/tools';
import { NOTES, asks, holder, knit, noteAbout, pieces, shelf, topicOf, truth, turn } from '../src/worlds/lookup/village';
import { reply, right } from '../src/worlds/lookup/reader';
import { Agent, SPOTS, TOOLS, judge, real, short, wording, type Ask, type Tool } from '../src/sims/react/algo';

const ASKS = asks(), SHELF = shelf(), doc = (i: number, text = NOTES[i].text) => ({ n: NOTES[i].n, text });
const top = (q: string, k: number) => SHELF.rank(q).slice(0, k).map((m) => doc(m.i));

describe('찾기와 도구', () => {
	it('가까움이 scikit-learn 의 TF-IDF 코사인과 같다', () => {
		for (const { ask, score } of SEARCH) for (const m of SHELF.rank(ask)) expect(m.score).toBeCloseTo(score[m.i], 5);
	});
	it('안내문 36장, 물음 50개. 도구로 찾을 때는 언제나 맞는 안내문이 맨 위에 온다', () => {
		expect([NOTES.length, ASKS.length]).toEqual([36, 50]);
		for (const q of NOTES) if (!q.old) expect(NOTES[SHELF.rank(`${q.place} ${{ 시간: '이용 시간', 요금: '요금', '쉬는 날': '쉬는 날', 기간: '빌리는 기간' }[q.topic]}`)[0].i].n).toBe(q.n);
	});
	it('달력이 2026년의 날짜, 요일과 같다', () => {
		for (let i = 0; i < 365; i += 3) for (const n of [0, 1, 14, 30]) {
			const a = new Date(Date.UTC(2026, 0, 1 + i)), b = new Date(Date.UTC(2026, 0, 1 + i + n));
			if (b.getUTCFullYear() > 2026) continue;
			expect(calendar(`${a.getUTCMonth() + 1}월 ${a.getUTCDate()}일${n ? ` + ${n}일` : ''}`)).toBe(`${b.getUTCMonth() + 1}월 ${b.getUTCDate()}일 ${'일월화수목금토'[b.getUTCDay()]}요일`);
		}
		expect(calendar('2월 30일')).toBeNull();
	});
	it('계산기는 곱하기를 더하기보다 먼저 한다', () => { expect([calc('4,500 × 2 + 2,700 × 3'), calc('12,000 × 9'), calc('수영장 × 2')]).toEqual([4500 * 2 + 2700 * 3, 12000 * 9, null]); });
});

describe('작은 언어모델', () => {
	it('PyTorch 로 셈한 점수, 이어 쓴 글, 베껴 쓰는 머리가 본 자리와 같다', () => {
		for (const c of REF) {
			const t = lm.read(encode(c.text));
			expect(t.ids.length).toBe(c.n); expect(t.ids[0]).toBe(BOS);
			c.next.forEach((v, i) => expect(Math.abs(t.next[16 * i] - v)).toBeLessThan(0.01));
			expect(lm.write(t, ['<끝>', ']'])).toEqual(c.new);
			t.look.forEach((a, i) => { if (Math.max(...a) > 0.6) expect(a.indexOf(Math.max(...a))).toBe(c.look[i]); });
		}
	});
});

describe('RAG', () => {
	const ok = (k: number) => ASKS.filter((a) => right(reply(a.text, top(a.text, k)).says, a.what, truth(a.place, a.what)!)).length;
	it('같은 모델이 안내문 없이는 거의 틀리고, 곁에 두면 거의 맞힌다', () => {
		const n = [0, 1, 3].map(ok);
		expect(n).toEqual([0, 1, 3].map((k) => HITS.right[k]));
		expect(n[0]).toBeLessThanOrEqual(12); expect(n[2]).toBeGreaterThanOrEqual(45);
	}, 60_000);
	it('답이 곁에 있는 물음을 셀 때 ‘미술관과 같습니다’는 답으로 치지 않는다', () => {
		const has = (i: number, a: (typeof ASKS)[number]) => pieces(NOTES[i].text).some((s) => s.kind && s.text.replace(',', '') === String(truth(a.place, a.what)));
		for (const a of ASKS) expect(has(holder(a.place, a.what), a)).toBe(true);
		expect(HITS.found).toEqual(HITS.right.map((_, k) => ASKS.filter((a) => SHELF.rank(a.text).slice(0, k).some((m) => m.i === holder(a.place, a.what))).length));
		expect(holder('천문대', 'adult')).toBe(-1);
	});
	it('답이 적힌 안내문을 빼도 다른 안내문을 출처로 다는 일이 잦다', () => {
		expect(ASKS.filter((a) => reply(a.text, SHELF.rank(a.text).map((m) => m.i).filter((i) => i !== holder(a.place, a.what)).slice(0, 3).map((i) => doc(i))).source !== null).length).toBe(HITS.cited);
	}, 60_000);
	it('값과 뒤에 붙은 말을 묶어도 글은 그대로다', () => {
		for (const n of NOTES) { const k = knit(pieces(n.text), (p) => !!p.kind); expect(k.map((p) => p.text + p.tail).join('')).toBe(n.text); for (const p of k) if (p.kind) expect(p.tail).toMatch(/^\S+$/); }
	});
	it('빈 물음이나 엉뚱한 물음에도 답 속에 자리 표시가 새어 나오지 않는다', () => {
		for (const q of ['', '안녕', '수영장', '병원은 몇 시에 닫나요?', '?!', '123']) for (const k of [0, 3]) expect(reply(q, top(q, k)).says).not.toMatch(/[<>]/);
	});
	it('안내문의 값을 고치면 고친 값을 출처와 함께 답한다', () => {
		let same = 0, all = 0;
		for (const a of ASKS) {
			const i = noteAbout(a.place, topicOf(a.what));
			if (NOTES[i].go) continue;
			const p = pieces(NOTES[i].text), at = p.findIndex((s) => s.kind && s.text.replace(',', '') === String(truth(a.place, a.what)));
			p[at] = { ...p[at], text: turn(p[at]) };
			const r = reply(a.text, [doc(i, p.map((s) => s.text).join(''))]);
			all++; if (r.parts.some((s) => s.value && s.text === p[at].text) && r.source === NOTES[i].n) same++;
		}
		expect(all).toBe(48); expect(same).toBeGreaterThanOrEqual(44);
	}, 60_000);
});

describe('에이전트', () => {
	const solve = (q: Ask, off?: Tool, swap = {}) => new Agent(wording(q), TOOLS.filter((t) => t !== off), 5, swap).run();
	const totals: Ask[] = SPOTS.total.flatMap((place) => [[2, 3], [1, 2]].map(([a, b]): Ask => ({ kind: 'total', place, a, b }))).filter((q) => real(q) !== null);
	const share = (off?: Tool) => totals.filter((q) => judge(q, solve(q, off).answer)).length / totals.length;
	it('도구가 다 있으면 합을 맞히고, 찾기나 계산기를 빼면 틀린다', () => {
		expect(share()).toBeGreaterThanOrEqual(0.9); expect(share('찾기')).toBeLessThanOrEqual(0.15); expect(share('계산기')).toBeLessThanOrEqual(0.25);
	}, 60_000);
	it('싣고 있는 비율표는 다시 잰 것과 같다', () => {
		const cols: [Ask, number][][] = [
			SPOTS.price.map((place): [Ask, number] => [{ kind: 'price', place }, 3]), SPOTS.total.flatMap((place) => [[2, 3], [1, 2], [4, 1], [3, 5]].map(([a, b]): [Ask, number] => [{ kind: 'total', place, a, b }, 3])),
			SPOTS.due.flatMap((place) => Array.from({ length: 10 }, (_, i): [Ask, number] => [{ kind: 'due', place }, 1 + 3 * i]))
		].map((c) => c.filter(([q]) => real(q) !== null));
		expect(cols.map((c) => c.length)).toEqual(RATES.counts);
		[[], ['찾기'], ['계산기'], ['달력'], [...TOOLS]].forEach((off, i) => expect(cols.map((c) => Math.round((100 * c.filter(([q, today]) => judge(q, new Agent(wording(q), TOOLS.filter((t) => !off.includes(t)), 5, {}, today).run().answer, today)).length) / c.length))).toEqual(RATES.data[i]));
		expect(RATES.data[0]).toEqual([100, 100, 100]);
	}, 120_000);
	it('누를 수 있는 물음은 도구를 다 켜면 모두 맞힌다', () => {
		for (const place of SPOTS.total) for (let a = 1; a <= 5; a++) for (let b = 1; b <= 6; b++) { const q: Ask = { kind: 'total', place, a, b }; if (real(q) !== null) expect(judge(q, solve(q).answer)).toBe(true); }
		for (const place of SPOTS.due) for (let today = 1; today <= 28; today++) { const q: Ask = { kind: 'due', place }; expect(judge(q, new Agent(wording(q), TOOLS, 5, {}, today).run().answer, today)).toBe(true); }
	}, 120_000);
	it('도구가 모두 맞아도 요일을 견주는 판단은 모델이 자주 틀린다', () => {
		const a = solve({ kind: 'open', place: '미술관', d: 18 }), text = a.log.map((l) => l.text).join(' ');
		expect(text).toContain('쉬는 날은 월요일이고 그날은 월요일입니다.'); expect(a.answer).toBe('네, 문을 엽니다.');
		let n = 0, miss = 0;
		for (const place of SPOTS.open) for (let d = 4; d <= 31; d++) { const q: Ask = { kind: 'open', place, d }; n++; if (!judge(q, solve(q).answer)) miss++; }
		expect([n, miss]).toEqual(RATES.open);
	}, 120_000);
	it('답에서 값만 떼어 낸다', () => { expect(['모두 17,100원입니다.', '5월 24일 일요일까지 돌려줘야 합니다.', '아니요, 쉬는 날입니다.', '영화관 어른 요금은 7,500원입니다.', null].map(short)).toEqual(['17,100원', '5월 24일', '아니요', '7,500원', '답 없음']); });
	it('서로 미루는 안내문에서는 정해 둔 횟수를 채우고 멈춘다', () => {
		const a = solve({ kind: 'price', place: '천문대' });
		expect([a.log.at(-1)!.kind, a.turn, a.answer]).toEqual(['멈춤', 5, null]);
	});
	it('도구가 돌려준 값이 틀려도 그대로 계산기에 넣는다', () => {
		const q: Ask = { kind: 'total', place: '수영장', a: 2, b: 3 }, a = solve(q, undefined, { 1: '수영장 요금: 어른 9,500원, 어린이 2,700원입니다.' });
		expect(a.answer).toContain((9500 * 2 + 2700 * 3).toLocaleString('en-US')); expect(judge(q, a.answer)).toBe(false);
	});
});
