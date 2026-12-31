import { crc32 } from 'node:zlib';
import { describe, expect, test } from 'vitest';
import ref from './translate.ref.json';
import { check, COVER, cut, DID, LONG, phrases, say, SHORT, slots, WHAT, WHO, type Clause } from '../src/worlds/memory/translate';
import { blend, erase, FULL, KINDS, LOST, NETS, origin, RATES, SIZES } from '../src/sims/seq2seq/algo';
import { ALL, LAST, RATES as BOTH, role, sure } from '../src/sims/attention/algo';

/* 기준값은 tools/train/translate.py 가 PyTorch 로 셈한 것. 배우지 않은 문장, 길이 3–12 마다 두 개씩, 모델 네 개 */
const net = (n: string) => (n === 'att16' ? ALL : NETS[Number(n.slice(3)) as 8 | 16 | 32]);
describe('PyTorch 와 같은 번역, 같은 확률, 같은 본 비율', () => {
	test.each(ref.map((r) => [`${r.net} ${r.ko}`, r] as const))('%s', (_, r) => {
		const p = say(r.say as unknown as Clause[]);
		expect(p.ko.join(' ')).toBe(r.ko); expect(p.en.join(' ')).toBe(r.en);
		const rows = net(r.net).read(p.ko), w = net(r.net).write(rows.at(-1)!, rows);
		rows.at(-1)!.forEach((v, i) => expect(Math.abs(v - r.last[i])).toBeLessThan(1e-4));
		expect(w.words.join(' ')).toBe(r.got);
		w.p.forEach((v, i) => expect(Math.abs(v - r.p[i])).toBeLessThan(1e-3));
		expect(check(slots(w.words, p.en), p).map(Number)).toEqual(r.ok);
		expect(w.looks.length).toBe('looks' in r ? w.words.length : 0);
		if ('looks' in r) w.looks.forEach((a, t) => a.forEach((v, j) => expect(Math.abs(v - (r.looks as number[][])[t][j])).toBeLessThan(1e-3)));
	});
});

test('화면에 나오는 문장은 모두 배울 때 빼 둔 짝이다', () => {
	expect(FULL.length).toBe(24);
	for (const f of FULL) for (const [s, , , , o, v] of f) expect(crc32(`${WHO[s][1]}|${WHAT[o][1]}|${DID[v][1]}`) % 8).toBe(0);
	for (const f of FULL) for (let n = SHORT; n <= LONG; n++) expect(say(cut(f, n)).ko.length).toBe(n);
});

test('덩어리 짝짓기는 완전 탐색으로 찾은 가장 적은 고침과 같다', () => {
	const cost = (s: ReturnType<typeof slots>) => s.reduce((c, q) => c + (q.got && q.want ? (q.ok ? 0 : 1.25) : 1), 0);
	const best = (a: ReturnType<typeof phrases>, b: ReturnType<typeof phrases>): number => {
		if (!a.length || !b.length) return a.length + b.length;
		const [p, q] = [a[0], b[0]], same = p.text === q.text || (p.kind === 'a' && q.kind === 'a');
		return Math.min(...(same ? [best(a.slice(1), b.slice(1))] : p.kind === q.kind ? [1.25 + best(a.slice(1), b.slice(1))] : []), 1 + best(a.slice(1), b), 1 + best(a, b.slice(1)));
	};
	const got = ['Dad sold a big doll at home', 'the teacher hid an old bag on Sunday', 'I I saw a red red kite in the park', 'we'].map((s) => s.split(' ')), want = ['Dad sold a red ball in the summer', 'Mom hid a bag at school on Sunday', 'I saw a kite', 'we lost a hat'].map((s) => s.split(' '));
	for (const g of got) for (const w of want) expect(cost(slots(g, w))).toBeCloseTo(best(phrases(g), phrases(w)), 9);
});

/** 화면의 문장 24개를 길이 n 으로 옮겼을 때 제대로 옮긴 낱말의 비율 */
const share = (f: (ko: string[]) => string[], n: number) => FULL.reduce((s, c) => { const p = say(cut(c, n)); return s + check(slots(f(p.ko), p.en), p).filter(Boolean).length / n; }, 0) / FULL.length;
const last = (c: 8 | 16 | 32) => (ko: string[]) => NETS[c].write(NETS[c].read(ko).at(-1)!).words;
const all = (ko: string[]) => { const r = ALL.read(ko); return ALL.write(r.at(-1)!, r).words; };

test('한 줄에 담는 모델은 문장이 길수록, 칸이 적을수록 더 틀린다', () => {
	for (const c of [8, 16] as const) { expect(RATES[c][0]).toBeGreaterThan(RATES[c].at(-1)! + 0.1); for (const [a, b] of [[3, 7], [7, 12]]) expect(share(last(c), a)).toBeGreaterThan(share(last(c), b)); }
	/* 90% 아래로 처음 떨어지는 길이가 칸이 많을수록 늦다 */
	const fall = SIZES.map((c) => RATES[c].findIndex((v) => v < 0.9)); expect(fall[0]).toBeLessThan(fall[1]); expect(fall[2]).toBe(-1);
	for (const k of [5, 9]) { expect(RATES[8][k]).toBeLessThan(RATES[16][k]); expect(RATES[16][k]).toBeLessThan(RATES[32][k]); }
	expect(KINDS[0]).toBe(970);
});

test('92번 해 보기에 적은 결과가 화면의 문장에서 그대로 나온다', () => {
	const six = say(cut(FULL[0], 6)), long = say(cut(FULL[0], 12)), row = (c: 16 | 32, ko: string[]) => NETS[c].read(ko).at(-1)!, text = (c: 16 | 32, line: readonly number[]) => NETS[c].write(line).words.join(' ');
	expect(six.ko.join(' ')).toBe('엄마는 아침에 도서관에서 낡은 시계를 그렸다'); expect(text(16, row(16, six.ko))).toBe(six.en.join(' '));
	expect(text(16, row(16, long.ko))).toBe('Mom drew an old clock at the store in the morning and Minsu bought a small ball at the market in the evening');
	expect(text(32, row(32, long.ko))).toBe(long.en.join(' '));
	expect(text(16, erase(row(16, six.ko), new Set([8])))).toBe('Mom drew an old clock at the market at night');
	const other = say(cut(FULL[1], 6)), mix = NETS[16].write(blend(row(16, six.ko), row(16, other.ko), 0.5)).words;
	expect(other.ko.join(' ')).toBe('아빠는 일요일에 가게에서 빨간 의자를 팔았다'); expect(mix.join(' ')).toBe('Hajun bought a pretty hat at the store in the morning');
	expect(origin(mix, six.en, other.en).filter((p) => p.note === '없던 말').map((p) => p.words.join(' '))).toEqual(['Hajun', 'bought', 'pretty', 'hat']);
});

test('16칸 모델은 열두 낱말에서 누가·했다는 지키고 어떤을 열에 여섯 틀린다', () => {
	const [who, did, how, ...rest] = LOST[16]; expect(who).toBeLessThan(0.01); expect(did).toBeLessThan(0.01); expect(Math.round(how * 10)).toBe(6); for (const v of rest) expect(v).toBeLessThan(how);
});

/* ── 어텐션 ── */
const see = (ko: string[]) => { const r = ALL.read(ko); return ALL.write(r.at(-1)!, r); };
const top = (a: number[]) => a.indexOf(Math.max(...a));
test('어텐션은 화면의 문장을 길이에 상관없이 모두 옮긴다', () => { for (let n = SHORT; n <= LONG; n++) expect(share(all, n)).toBe(1); expect(BOTH.all).toEqual(BOTH.all.map(() => 1)); expect(LAST.cells).toBe(ALL.cells); });

test('본 비율은 합이 1이고, 섞은 줄은 비율대로 섞은 것이며, 점수를 소프트맥스에 넣으면 비율이다', () => {
	const ko = say(cut(FULL[0], 6)).ko, rows = ALL.read(ko), w = ALL.write(rows.at(-1)!, rows);
	w.looks.forEach((a, t) => { expect(a.reduce((x, y) => x + y, 0)).toBeCloseTo(1, 9); const e = w.scores[t].map(Math.exp), z = e.reduce((x, y) => x + y, 0); a.forEach((v, j) => expect(v).toBeCloseTo(e[j] / z, 9)); w.mixed[t].forEach((v, i) => expect(v).toBeCloseTo(a.reduce((s, q, j) => s + q * rows[j][i], 0), 9)); });
});

test('93번에 적은 결과: an 은 낡은을, drew 는 그렸다를 본다', () => {
	const p = say(cut(FULL[0], 6)), w = see(p.ko); expect(w.words[2]).toBe('an'); expect(p.ko[top(w.looks[2])]).toBe('낡은'); expect(p.ko[top(w.looks[1])]).toBe('그렸다');
	const r = role(w.words, slots(w.words, p.en), p, 2); expect(r.kind).toBe('a'); expect(p.ko[r.head]).toBe('낡은');
});

test('낱말을 가리면 그 낱말에서 나온 말(과 a·an)만 바뀐다', () => {
	const old = say(cut(FULL[0], 6)).ko.with(3, COVER); expect(see(old).words.join(' ')).toBe('Mom drew a small clock at the library in the morning');
	let other = 0, all = 0;
	for (const f of FULL) for (const n of [6, 9, 12]) { const p = say(cut(f, n)), base = see(p.ko).words; p.ko.forEach((_, j) => { const own = phrases(p.en).find((q) => q.from <= p.at[j] && p.at[j] < q.to)!; all++; if (slots(see(p.ko.with(j, COVER)).words, base).some((s) => !s.ok && s.want?.text !== own.text)) other++; }); }
	expect(other / all).toBeLessThan(0.03);
}, 60000);

test('Sunday 는 팔았다를 보면서 쓰고, 팔았다를 가려도 그대로다', () => {
	const p = say(cut(FULL[1], 6)), w = see(p.ko); expect(w.words[9]).toBe('Sunday'); expect(sure(w.words, 9)).toBe(true); expect(p.ko[top(w.looks[9])]).toBe('팔았다');
	expect(see(p.ko.with(5, COVER)).words[9]).toBe('Sunday');
	expect(['in the park', 'the teacher', 'at the store', 'last week', 'at night'].map((s) => s.split(' ').map((_, t, l) => sure(l, t)))).toEqual([[false, true, false], [false, true], [false, false, false], [false, true], [false, false]]);
});

test('배우지 않은 세 마디 문장은 가운데 마디를 빠뜨린다', () => {
	const p = say([[2, null, null, null, 5, 0], [3, null, null, null, 2, 6], [5, null, null, null, 0, 1]]); expect(p.ko.join(' ')).toBe('유나는 꽃을 샀고 하준이는 모자를 그렸고 아빠는 공을 팔았다');
	expect(see(p.ko).words.join(' ')).toBe('Yuna bought a flower and Dad sold a ball');
});
