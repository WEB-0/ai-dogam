/* N-gram 언어 모델. 기준값은 tools/train/ngram_ref.py 가 scikit-learn 의 CountVectorizer 와 따로 짠 파이썬으로 만들었다 */
import { describe, expect, it } from 'vitest';
import ref from './n-gram.ref.json';
import { rng } from '../src/kit/rng.ts';
import { BOS, EOS, UNK, VOCAB, begin, encode, piece } from '../src/worlds/story/tokens.ts';
import { LEAST, LONGEST } from '../src/sims/n-gram/algo.ts';
import { KEPT, LEARNED, ROOM, copying, exam, grams as g, pen, shared } from '../src/sims/n-gram/pile.ts';
import { BAR, COPY, EXAM, FOUR, NEW } from '../src/sims/n-gram/measured.ts';

const NS = [1, 2, 3, 4, 5] as const, HOME = '예은이는 딸기를';
/** 기준값에 적힌 이름. 앞말에 붙는 조각은 '##' 를 단 채다 */
const label = (id: number) => (id === BOS ? '<처음>' : id === EOS ? '<끝>' : VOCAB[id]);
const idOf = new Map(VOCAB.map((_, id) => [label(id), id]));
const ids = (names: readonly string[]) => names.map((w) => { const id = idOf.get(w); if (id === undefined) throw new Error('모르는 낱말 ' + w); return id; });
const tally = (places: readonly number[], name = label) => Object.fromEntries(g.tally(places).map((t) => [name(t.id), t.n]));
/** 화면의 set 과 같은 방법으로 쓴다 */
const wrote = (ask: string, n: number, seed: number) => { const s = begin(ask); return { from: s.length, ids: g.write(s, n, pen(seed, n), s.length + ROOM) }; };
const text = (a: readonly number[]) => a.map(piece).join(' ');
/** 앞말로 적은 글 바로 뒤에 온 낱말들. 글의 첫머리는 보지 않는다 */
const after = (front: string) => { const f = encode(front); return tally(g.places(f, f.length), piece); };

it('글과 낱말의 수가 파이썬으로 따로 나눈 것과 같다', () => {
	expect([LEARNED.length, KEPT.length]).toEqual([160, 40]);
	expect([ref.texts, ref.words]).toEqual([g.head.length, g.size]);
	expect(new Set(g.flat).size - 2).toBe(FOUR.words);
});

describe('세기', () => {
	it.each(NS)('n = %i: 앞말의 가짓수와 다음이 한 가지뿐인 앞말의 수가 CountVectorizer 와 같다', (n) => {
		const r = ref.n[n], k = g.kinds(n - 1);
		expect([k.all, k.one]).toEqual([r.fronts, r.only]);
	});
	it.each(NS)('n = %i: 앞말마다 다음 낱말의 횟수가 CountVectorizer 와 같다', (n) => {
		for (const [front, next] of ref.n[n].pick as [string[], Record<string, number>][]) { const f = ids(front); expect(tally(g.places(f, f.length))).toEqual(next); }
	});
	it('셈은 배운 글을 처음부터 끝까지 훑어 찾은 것과 같다', () => {
		for (const front of ['딸기를', '아팠다. 할머니가', '그때', '. 그것은 아주']) {
			const f = encode(front), found: number[] = [];
			for (let i = f.length; i < g.flat.length; i++) if (g.flat[i] !== BOS && f.every((w, k) => g.flat[i - f.length + k] === w)) found.push(i);
			expect(g.places(f, f.length)).toEqual(found);
		}
	});
	it('앞말이 처음 보는 것이면 먼 쪽부터 줄여, 나온 적이 있는 가장 긴 앞말로 센다', () => {
		const r = rng(5);
		for (let t = 0; t < 400; t++) {
			const d = encode(KEPT[r.int(KEPT.length)].text), at = 1 + r.int(d.length - 1), h = [BOS, ...d.slice(0, at)], n = 1 + r.int(LONGEST), l = g.look(h, n);
			expect(l.want).toBe(Math.min(n - 1, h.length));
			expect(l.places.length).toBeGreaterThan(0);
			for (let k = l.used + 1; k <= l.want; k++) expect(g.places(h, k)).toHaveLength(0);
		}
	});
	it('뽑히는 비율은 센 횟수를 따라간다', () => {
		const h = begin(HOME), r = rng(3), l = g.look(h, 3), seen = new Map<number, number>(), N = 40000;
		for (let i = 0; i < N; i++) { const w = g.draw(h, 3, r); seen.set(w, (seen.get(w) ?? 0) + 1); }
		expect(seen.size).toBe(g.tally(l.places).length);
		for (const t of g.tally(l.places)) expect(Math.abs(seen.get(t.id)! / N - t.n / l.places.length)).toBeLessThan(0.01);
	});
});

describe('그래프', () => {
	it.each(NS)('n = %i: 떼어 둔 글에서 맞힌 횟수와 앞말을 줄인 횟수가 파이썬과 같고, 적어 둔 값과도 같다', (n) => {
		const e = exam(n), r = ref.n[n];
		expect(e).toEqual({ hit: r.hit, back: r.back, all: r.all });
		expect(e).toEqual({ hit: EXAM.hit[n - 1], back: EXAM.back[n - 1], all: EXAM.all });
	});
	it.each(NS)('n = %i: 베낀 비율을 다시 세면 적어 둔 값이 나오고, 파이썬이 쓴 3,000편과 3%p 안에서 맞는다', (n) => {
		const c = copying(n, COPY.times);
		expect(c).toEqual({ made: COPY.made[n - 1], old: COPY.old[n - 1] });
		expect(Math.abs(c.old / c.made - ref.n[n].copy)).toBeLessThan(0.03);
	});
	it('글에 적은 비율: 45%, 55%, 14%, 94%', () => {
		const p = (a: number, b: number) => Math.round((a / b) * 100);
		expect([p(EXAM.hit[1], EXAM.all), p(EXAM.hit[2], EXAM.all), p(COPY.old[2], COPY.made[2]), p(COPY.old[4], COPY.made[4])]).toEqual([45, 55, 14, 94]);
	});
});

describe('베꼈다고 치는 기준', () => {
	/** 똑같은 낱말 L 개짜리 창에 한 번이라도 든 낱말의 수. copied 와 따로, 배운 글의 창을 모두 모아 놓고 센다 */
	const wins = (L: number) => { const S = new Set<string>(); for (const { text } of LEARNED) { const t = encode(text); for (let i = 0; i + L <= t.length; i++) S.add(t.slice(i, i + L).join()); } return S; };
	const inside = (t: readonly number[], L: number, S: Set<string>) => { const m = new Uint8Array(t.length); for (let i = 0; i + L <= t.length; i++) if (S.has(t.slice(i, i + L).join())) m.fill(1, i, i + L); return m.reduce((a, b) => a + b, 0); };
	it('기준을 6낱말로 낮추면 두 낱말을 볼 때 72%, 15낱말로 높이면 네 낱말을 볼 때 74%', () => {
		for (const [n, L, want] of [[3, BAR.low, BAR.two], [5, BAR.high, BAR.four]] as const) {
			const S = wins(L); let old = 0;
			for (let s = 1; s <= COPY.times; s++) old += inside(g.write([BOS], n, pen(s, n), 1 + ROOM).filter((x) => x !== BOS && x !== EOS), L, S);
			expect(old).toBe(want); expect(copying(n, COPY.times, L).old).toBe(want);
		}
		expect([BAR.two / COPY.made[2], BAR.four / COPY.made[4]].map((v) => Math.round(v * 100))).toEqual([72, 74]);
	});
	it('떼어 둔 이야기에서도 낱말의 31%가 배운 글과 10낱말 이상 똑같은 구간에 든다', () => {
		const S = wins(LEAST), t = KEPT.map((s) => encode(s.text));
		expect({ all: t.reduce((a, x) => a + x.length, 0), old: t.reduce((a, x) => a + inside(x, LEAST, S), 0) }).toEqual(NEW);
		expect(shared()).toEqual(NEW); expect(Math.round((NEW.old / NEW.all) * 100)).toBe(31);
	});
	it('띄어 적은 조사와 마침표도 배운 글에 있다', () => { for (const w of ['를', '는', '.']) { expect(encode(w)).toEqual([UNK]); expect(g.flat.filter((x) => x === idOf.get('##' + w)).length).toBeGreaterThan(100); } });
});

describe('베낀 구간', () => {
	it.each(NS)('n = %i: 열 낱말짜리 창을 밀어 찾은 파이썬과 낱말 하나까지 같다', (n) => {
		for (const [body, mark] of ref.n[n].wrote as [string[], string][]) {
			const a = ids(body), m = a.map(() => '.');
			for (const s of g.copied(a, 0)) for (let i = s.a; i < s.b; i++) m[i] = 'x';
			expect(m.join('')).toBe(mark);
		}
	});
	it('구간마다 배운 글의 그 자리와 똑같고, 서로 겹치지 않는다', () => {
		for (const n of [3, 4, 5]) for (let seed = 1; seed <= 200; seed++) {
			const w = wrote('민수는', n, seed);
			let end = w.from;
			for (const s of g.copied(w.ids, w.from)) {
				expect(s.long).toBeGreaterThanOrEqual(LEAST);
				expect(s.a).toBeGreaterThanOrEqual(end); expect(s.b).toBeGreaterThan(s.a); expect(s.b - s.from).toBe(s.long);
				expect(w.ids.slice(s.from, s.b)).toEqual(g.flat.slice(s.at, s.at + s.long));
				expect(g.doc[s.at]).toBe(s.doc); expect(g.doc[s.at + s.long - 1]).toBe(s.doc);
				end = s.b;
			}
		}
	});
});

describe('쪽에 적은 말', () => {
	it('처음 화면: ‘딸기를’ 다음은 10곳, ‘심었다’ 2곳. 41낱말 가운데 10낱말이 44번 글과 같다', () => {
		const w = wrote(HOME, 3, 1986), l = g.look(w.ids.slice(0, w.from), 3);
		expect(l.places).toHaveLength(10); expect(piece(w.ids[w.from])).toBe('심었다'); expect(after('딸기를').심었다).toBe(2);
		expect(w.ids.length - w.from - 1).toBe(41);
		expect(g.copied(w.ids, w.from).map((s) => [s.doc + 1, s.b - s.a])).toEqual([[44, 10]]);
	});
	it('예상하기: n을 5로 옮기면 처음 글은 처음부터 끝까지 한 편과 똑같고, 다음 낱말은 열 번에 여덟 번 한 가지뿐이다', () => {
		const w = wrote(HOME, 5, 1986), s = g.copied(w.ids, w.from);
		expect(s).toHaveLength(1); expect([s[0].a, s[0].b]).toEqual([w.from, w.ids.length - 1]);
		let all = 0, forced = 0;
		for (let seed = 1; seed <= COPY.times; seed++) { const a = g.write([BOS], 5, pen(seed, 5), 1 + ROOM); for (let i = 1; i < a.length; i++) { all++; if (g.tally(g.look(a.slice(0, i), 5).places).length === 1) forced++; } }
		expect(forced / all).toBeCloseTo(FOUR.forced, 3);
	});
	it('해 보기 1: ‘를’이 또 나오고, 어느 자리에서나 셈이 같다', () => {
		const w = wrote(HOME, 1, 1986);
		expect([piece(w.ids[4]), piece(w.ids[5])]).toEqual(['를', '를']);
		for (let i = 1; i <= w.ids.length; i++) expect(g.look(w.ids.slice(0, i), 1).places).toHaveLength(g.size);
		expect(g.copied(w.ids, w.from)).toHaveLength(0);
	});
	it('해 보기 2: ‘아팠다. 할머니가’ 다음은 두 곳. 120번 글에서 126번 글로 넘어간다', () => {
		const w = wrote(HOME, 5, 411);
		expect(text(w.ids.slice(5, 24))).toBe('혼자 다 먹었다 . 밤 이 되자 예은이 는 배 가 아팠다 . 할머니 가 도윤이 의 배 를');
		expect(after('아팠다. 할머니가')).toEqual({ 예은이: 1, 도윤이: 1 });
		expect(g.look(w.ids.slice(0, 20), 5)).toMatchObject({ used: 4, want: 4 });
		expect(g.copied(w.ids, w.from).map((s) => [s.doc + 1, s.a, s.b])).toEqual([[120, 5, 20], [126, 20, w.ids.length - 1]]);
	});
	it('해 보기 3: ‘펭귄’은 배운 글에 없고, ‘빵을’까지 줄이면 3곳이다', () => {
		expect(LEARNED.some((s) => s.text.includes('펭귄'))).toBe(false); expect(LEARNED.some((s) => s.text.includes('이 빵을'))).toBe(false);
		const w = wrote('펭귄이 빵을', 5, 2), l = g.look(w.ids.slice(0, w.from), 5);
		expect([w.from, l.used, l.places.length]).toEqual([5, 2, 3]);
	});
	it('해 보기 4: 우산은 뽑힐 수 없고 목도리가 나온다', () => {
		const w = wrote('민수는 노란 우산을 잃어버렸다.', 5, 19);
		expect(text(w.ids.slice(8, 33))).toBe('예은이 는 방 과 거실 을 모두 찾아보았다 . 울고 싶었다 . 할머니 가 함께 찾아 주셨다 . 목도리 는 책상 위 에 있었다 .');
		expect(piece(w.ids[26])).toBe('목도리'); expect(after('함께 찾아 주셨다.')).toEqual({ 마침내: 1, 연필: 1, 목도리: 1 });
		expect(g.look(w.ids.slice(0, 26), 5).places).toHaveLength(3);
	});
	it('여기까지만 된다: 네 낱말의 가짓수', () => {
		const seen = new Set<string>();
		for (let i = 4; i < g.flat.length; i++) { const c = g.flat.slice(i - 4, i); if (g.flat[i] !== BOS && !c.includes(BOS) && !c.includes(EOS)) seen.add(c.join()); }
		expect(seen.size).toBe(FOUR.kinds);
		expect(Math.round(FOUR.words ** 4 / 1e10)).toBe(14); // 약 1,400억
	});
});
