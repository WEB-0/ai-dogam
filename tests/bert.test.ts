/* 이야기 세계의 BERT: 브라우저의 셈이 PyTorch 와 같은지, 97번 화면에서 말하는 일이 정말 일어나는지 */
import { beforeAll, describe, expect, test } from 'vitest';
import { best, fill, hide, loadBert, look, MEASURED, nudge, wrap } from '../src/worlds/pretrained/bert';
import type { Encoder } from '../src/worlds/pretrained/encoder';
import { lay } from '../src/worlds/pretrained/lay';
import { useJS } from '../src/worlds/story/fast';
import { loadGpt, type Gpt } from '../src/worlds/story/model';
import { STORIES } from '../src/worlds/story/corpus';
import { goOn, PAGES, parts, patch, Reader, spots, type Key } from '../src/sims/bert/algo';
import ref from './bert.ref.json';

const f32 = (s: string) => { const b = atob(s), u = Uint8Array.from(b, (c) => c.charCodeAt(0)); return new Float32Array(u.buffer); };
const gap = (a: ArrayLike<number>, b: ArrayLike<number>) => { let m = 0; for (let i = 0; i < b.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };
let bert: Encoder, gpt: Gpt, r: Reader;
beforeAll(async () => { [bert, gpt] = await Promise.all([loadBert(), loadGpt()]); r = new Reader(bert, gpt); });

/** 글에서 낱말이 처음 나오는 조각 */
const find = (text: string, w: string) => parts(text).find((p) => p.text === w)!.t;
const at = (key: Key, kind = 0) => { const text = PAGES[key][kind], p = parts(text)[spots(key).at]; return r.look(text, p.t, true); };
const names = (rows: { text: string }[]) => rows.map((g) => g.text);

describe('PyTorch 와 같은 값', () => {
	const same = () => { for (const q of ref) {
		const o = bert.read(hide(q.ids, q.at)), n = q.ids.length, attn = f32(q.attn);
		expect(gap(o.z.subarray(q.at * 64, (q.at + 1) * 64), f32(q.z))).toBeLessThan(1e-3);
		expect(gap(bert.score(o.z, q.at), f32(q.score))).toBeLessThan(2e-3);
		expect(gap(bert.mean(o.z), f32(q.mean))).toBeLessThan(1e-3);
		o.attn.forEach((heads, l) => heads.forEach((t, h) => expect(gap(t[q.at], attn.subarray((l * 4 + h) * n, (l * 4 + h + 1) * n))).toBeLessThan(1e-3)));
	} };
	test('빠른 셈', same);
	test('느린 셈', () => { useJS(true); try { same(); } finally { useJS(false); } });
	test('가중치는 15만 개를 넘지 않는다', () => { expect(bert.count).toBe(MEASURED.params); expect(bert.count).toBe(148736); expect(bert.count).toBeLessThan(150000); expect(gpt.count / bert.count).toBeGreaterThan(1.9); });
	test('본 비율의 합은 1 이고 앞뒤를 모두 본다', () => {
		const { attn, p } = look(bert, wrap(PAGES.ride[0]), 5);
		for (const heads of attn) for (const t of heads) for (const row of t) expect(row.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 5);
		expect(attn[0].some((t) => t[5].slice(6).some((w) => w > 0.5))).toBe(true); expect(p.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 5);
	});
});

describe('화면에서 말하는 일', () => {
	test('뒤의 말을 바꾸면 BERT 의 답만 바뀐다', () => {
		const all = PAGES.ride.map((_, k) => at('ride', k)), plain = PAGES.ride.map((text) => r.look(text, parts(text)[spots('ride').at].t));
		expect(all.map((q) => q.bert.rows[0].text)).toEqual(['썰매', '케이크', '강아지', '편지']);
		expect(names(plain[0].bert.rows.slice(0, 3)).sort()).toEqual(['배', '썰매', '자전거']); expect(names(plain[1].bert.rows)).toEqual(expect.arrayContaining(['케이크', '쿠키', '만두', '딸기']));
		for (const q of plain) expect(q.gpt.rows).toEqual(plain[0].gpt.rows);
		expect(plain[0].bert.rows[0].p).toBeCloseTo(0.55, 1); expect(plain[0].gpt.rows[0].text).toBe('집');
	});
	test('높임말로 바꾸면 비가 할머니가 된다', () => { expect(PAGES.honor.map((_, k) => at('honor', k).bert.rows[0].text)).toEqual(['비', '할머니', '친구', '할머니']); expect(at('honor').bert.p).toBeGreaterThan(0.9); });
	test('두 문장 뒤의 떡이 쌀을 고르게 한다', () => {
		const [a, b] = [at('errand'), at('errand', 1)], i = spots('errand');
		expect([a.bert.rows[0].text, b.bert.rows[0].text]).toEqual(['달걀', '쌀']); expect(a.gpt.rows).toEqual(expect.arrayContaining(b.gpt.rows.slice(0, 4)));
		expect(names(b.gpt.rows.slice(0, 4))).toEqual(['우유', '감자', '달걀', '쌀']); expect(b.gpt.rows[0].p / b.gpt.rows[3].p).toBeLessThan(1.7);
		const w = parts(PAGES.errand[1]), s = r.sway(PAGES.errand[1], w[i.at].t), rest = s.by.filter((_, k) => k !== i.at && !w[k].tail);
		expect(w[i.clue].text).toBe('떡'); expect(Math.max(...rest)).toBe(s.by[i.clue]);
	});
	test('이야기에서 맞힌 수', () => {
		const count = (text: string) => { const q = parts(text).map((p) => ({ w: p.text, ...r.look(text, p.t, true) })); return { n: q.length, bert: q.filter((v) => v.bert.right).length, gpt: q.filter((v) => v.gpt.right).length, miss: q.filter((v) => !v.gpt.right).map((v) => v.w) }; };
		expect(count(PAGES.errand[0])).toMatchObject({ n: 37, bert: 37, gpt: 30 }); expect(count(PAGES.errand[0]).miss).toEqual(expect.arrayContaining(['태오', '할머니', '달걀']));
		expect(count(PAGES.lost[0])).toMatchObject({ n: 36, bert: 34, gpt: 29 });
	});
	test('색은 두 모델 모두 모른다', () => { const q = r.look(PAGES.lost[0], find(PAGES.lost[0], '빨간'), true); for (const a of [q.bert, q.gpt]) { expect(names(a.rows).sort()).toEqual(['노란', '빨간', '초록', '파란', '하얀']); expect(a.right).toBe(false); expect(a.rows[0].text).toBe('파란'); expect(a.rows[0].p).toBeLessThan(0.35); } });
	test('이야기는 배우지 않은 것이다', () => { for (const text of [PAGES.errand[0], PAGES.lost[0]]) expect(STORIES.find((s) => s.text === text)?.seen).toBe(false); });
	test('억지로 이어 쓰면 BERT 는 글이 되지 않는다', () => { const s = '비가 왔다. 민수는'; expect(goOn(gpt, s, 7)).toBe('가방에서 초록 우산을 꺼냈다.'); expect(patch(bert, s, 9)).toMatch(/을 열자\.\.|에서에서/); });
	test('노래를 부를 자리에 배를 넣는 흠', () => { const ids = wrap('서아는 친구와 노래를 불렀다.'); expect(best(fill(bert, ids, 5), 1)[0].text).toBe('배'); });
	test('판끼리 조각의 수와 차례가 같다', () => { for (const key of Object.keys(PAGES) as Key[]) { const all = PAGES[key].map(parts), { at: i, clue } = spots(key); expect(i).toBeGreaterThanOrEqual(0); for (const w of all) { expect(w.length).toBe(all[0].length); expect(w.flatMap((p, k) => (p.text === all[0][k].text ? [] : [k])).every((k) => k === i || k === clue)).toBe(true); } } });
	test('잰 숫자', () => {
		const { kinds, few, stories } = MEASURED;
		expect(stories).toBe(2960); for (const k of Object.values(kinds)) expect(k.bert).toBeGreaterThan(k.gpt);
		expect(few.k[4]).toBe(16); few.k.forEach((k, i) => (k <= 8 ? expect(few.bert[i]).toBeGreaterThan(few.words[i]) : expect(few.words[i]).toBeGreaterThan(few.bert[i]))); few.bert.forEach((v, i) => expect(v).toBeGreaterThan(few.raw[i]));
	});
	test('영향은 0 과 1 사이이고 자기 자신은 0', () => { const ids = wrap(PAGES.ride[0]), p = fill(bert, ids, 5); for (let i = 0; i < ids.length; i++) { const { by } = nudge(bert, ids, 5, i, p); expect(by).toBeGreaterThanOrEqual(0); expect(by).toBeLessThanOrEqual(1); if (i === 5) expect(by).toBe(0); } });
});

test('글을 놓는 셈: 폭을 넘지 않고 차례가 지켜진다', () => {
	for (const key of Object.keys(PAGES) as Key[]) for (const text of PAGES[key]) for (const W of [300, 356, 586, 829]) {
		const w = parts(text);
		for (let i = 0; i < w.length; i += 3) {
			const l = lay(w, W, { big: 20, blank: { at: i, text: '(찾아보았다)' } });
			l.box.forEach((b, k) => { expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.w).toBeLessThanOrEqual(W + 0.01); const a = l.box[k - 1]; if (a) expect(b.row > a.row || b.x >= a.x + a.w - 0.01).toBe(true); });
		}
	}
});
