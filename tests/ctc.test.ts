/* CTC. PyTorch 의 ctc_loss 와 견주고(만드는 법 tools/train/ctc_ref.py), 길을 하나하나 모두 세어 견주고, 글에 쓴 사실이 정말 그런지 본다. */
import { describe, expect, test } from 'vitest';
import RATES from '../src/sims/ctc/rates.json';
import { alone, cut, leaders, merge, ranked, read, score, spell, T, TAKES, ways, type Word } from '../src/sims/ctc/algo.ts';
import { count } from '../src/sims/ctc/count.ts';
import { collapse, LETTERS, loadCtc } from '../src/worlds/sound/model.ts';
import type { Frames } from '../src/worlds/sound/dsp.ts';
import ref from './fixtures/ctc.json';

const soft = (z: number[][]): Frames => z.map((r) => { const top = Math.max(...r), e = r.map((v) => Math.exp(v - top)), s = e.reduce((a, b) => a + b, 0); return e.map((v) => v / s) as unknown as Float32Array; });
const model = await loadCtc(), hear = (w: Word, loud = 0) => model.run(cut(TAKES[w], loud).ear), letters = (p: readonly number[]) => p.map((k) => LETTERS[k]).join('');
const of = (t: { text: string; p: number }[], w: string) => t.find((q) => q.text === w)?.p ?? 0;
/** 칸마다 k가지 글자로 만들 수 있는 모든 길 */
function* every(cells: number, k: number): Generator<number[]> { const p = Array(cells).fill(0); for (;;) { yield p; let i = cells - 1; while (i >= 0 && p[i] === k - 1) p[i--] = 0; if (i < 0) return; p[i]++; } }

describe('PyTorch 의 ctc_loss 와 같은 값', () => {
	test('아무렇게나 만든 확률표 네 개에서 낱말 열한 개', () => {
		expect(ref.letters).toBe(LETTERS.join('')); let worst = 0;
		for (const t of ref.tables) { const P = soft(t.z); ref.texts.forEach((w, i) => { const v = t.loss[i], s = score(P, w); if (v === null) expect(s).toBe(0); else worst = Math.max(worst, Math.abs(-Math.log(s) - v)); }); }
		console.log('ctc_loss 와의 가장 큰 차이', worst.toExponential(1)); expect(worst).toBeLessThan(1e-9);
	});
});

describe('길을 모두 세어 본 것과 같다', () => {
	const P = soft(ref.tables[1].z.slice(0, 4)), sums = new Map<string, number>(), number = new Map<string, number>(), list: number[] = [];
	for (const p of every(4, LETTERS.length)) { const w = read(p), q = alone(P, p); sums.set(w, (sums.get(w) ?? 0) + q); number.set(w, (number.get(w) ?? 0) + 1); list.push(q); }
	test('네 칸, 글자 열일곱 가지: 길 83,521개', () => {
		expect(list.length).toBe(83521); expect([...sums.values()].reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
		for (const w of ['', 'g', 'go', 'gog', 'stop', 'oo', 'ooo', 'pp', 'too', 'yes']) { expect(score(P, w), w).toBeCloseTo(sums.get(w) ?? 0, 12); expect(ways(4, w), w).toBe(number.get(w) ?? 0); }
	});
	test('확률이 큰 길과 점수가 큰 글의 차례', () => {
		list.sort((a, b) => b - a); ranked(P, 60).forEach((q, i) => { expect(q.p).toBeCloseTo(list[i], 14); expect(alone(P, q.path)).toBeCloseTo(q.p, 14); });
		expect(new Set(ranked(P, 60).map((q) => q.path.join())).size).toBe(60);
		const top = [...sums].sort((a, b) => b[1] - a[1]).slice(0, 6); leaders(P, 6).forEach((q, i) => { expect(q.text).toBe(top[i][0]); expect(q.p).toBeCloseTo(top[i][1], 12); });
	});
	test('첫 화면의 go: 길 4,845개를 하나씩 더한 값', () => {
		const { probs } = hear('go'), [g, o] = spell('go'); let n = 0, s = 0;
		for (let a = 0; a < T; a++) for (let b = a + 1; b <= T; b++) for (let c = b; c < T; c++) for (let d = c + 1; d <= T; d++) { n++; s += alone(probs, Array.from({ length: T }, (_, t) => (t >= a && t < b ? g : t >= c && t < d ? o : 0))); }
		expect(n).toBe(4845); expect(ways(T, 'go')).toBe(4845); expect(score(probs, 'go')).toBeCloseTo(s, 10); expect((100 * s).toFixed(1)).toBe('95.5');
	});
	test('화면의 막대에 오르는 네 글은 훨씬 넓게 찾아도 그대로다', () => {
		for (const w of Object.keys(TAKES) as Word[]) for (const loud of [0, 0.75, 1.5]) { const { probs } = hear(w, loud); expect(leaders(probs, 4).map((q) => q.text), `${w} ${loud}`).toEqual(leaders(probs, 4, 300).map((q) => q.text)); }
	});
});

describe('글에 쓴 사실', () => {
	test('합치기와 지우기', () => {
		expect(merge(spell('·gg·o')).map((r) => [LETTERS[r.k], r.from, r.to])).toEqual([['·', 0, 1], ['g', 1, 3], ['·', 3, 4], ['o', 4, 5]]);
		for (const s of ['go········', '··gg··oo··', 'gggggooooo', 'g········o']) expect(read(spell(s))).toBe('go');
		expect(read(spell('hheelllloo'))).toBe('helo'); expect(read(spell('hheel·lloo'))).toBe('hello'); expect(read(spell('go·o'))).toBe('goo');
		for (const w of Object.keys(TAKES) as Word[]) { const h = hear(w, 0.5); expect(read(h.path)).toBe(h.text); expect(collapse(h.path).map((c) => c.letter).join('')).toBe(h.text); }
	});
	test('네 낱말 모두 잡음이 없으면 맞게 읽고, 잡음이 두 배면 틀린다', () => { for (const w of Object.keys(TAKES) as Word[]) { expect(hear(w).text).toBe(w); expect(leaders(hear(w).probs, 1)[0].text).toBe(w); expect(hear(w, 2).text).not.toBe(w); } });
	test('첫 화면과 첫째 해 보기: 칸 아홉 개를 바꾸어도 go', () => {
		const h = hear('go'), p = spell('··ggggg·oooooooo··'); expect(letters(h.path)).toBe('····gg····oo······'); expect((100 * alone(h.probs, h.path)).toFixed(1)).toBe('63.8');
		expect(p.length).toBe(T); expect(p.filter((k, t) => k !== h.path[t]).length).toBe(9); expect(read(p)).toBe('go'); expect(leaders(h.probs, 2)[1].text).toBe('gno');
	});
	test('셋째 해 보기: 1등만 이으면 top, 모두 더하면 stop. 아홉 번째 길에서 뒤집힌다', () => {
		const h = hear('stop', 0.75), s = LETTERS.indexOf('s'), t = leaders(h.probs, 4); expect(h.text).toBe('top');
		expect([1, 2].map((i) => Math.round(100 * h.probs[i][s]))).toEqual([46, 35]); for (const i of [1, 2]) expect(h.probs[i][0]).toBeGreaterThan(h.probs[i][s]);
		expect(t.slice(0, 2).map((q) => `${q.text} ${(100 * q.p).toFixed(1)}`)).toEqual(['stop 51.5', 'top 27.8']);
		const all = ranked(h.probs, 24), front = (n: number) => { const m: Record<string, number> = {}; for (const q of all.slice(0, n)) m[read(q.path)] = (m[read(q.path)] ?? 0) + q.p; return Object.entries(m).sort((a, b) => b[1] - a[1])[0][0]; };
		for (let n = 1; n <= 24; n++) expect(front(n), String(n)).toBe(n < 9 ? 'top' : 'stop');
	});
	test('넷째 해 보기: 잡음이 말소리만 하면 s 가 가장 먼저 묻혀 모두 더해도 top', () => {
		const h = hear('stop', 1), t = leaders(h.probs, 4); expect(h.text).toBe('top'); expect(t[0].text).toBe('top'); expect(of(t, 'top')).toBeGreaterThan(1.5 * of(t, 'stop'));
		const strong = (c: string) => Math.max(...h.probs.map((r) => r[LETTERS.indexOf(c)])); for (const c of 'top') expect(strong(c)).toBeGreaterThan(2 * strong('s'));
	});
	test('넷째 해 보기의 까닭: stop 의 s 는 뒤따르는 소리보다 훨씬 작고, 크게 난 yes 의 s 는 같은 잡음에서도 남는다', () => {
		const loud = (w: Word) => { const { ear } = cut(TAKES[w]), at = hear(w).path; return (c: string) => { const v = at.flatMap((k, t) => (LETTERS[k] === c ? [Math.sqrt(ear.subarray(t * 320, (t + 1) * 320).reduce((s, q) => s + q * q, 0) / 320)] : [])); return v.reduce((a, b) => a + b, 0) / v.length; }; };
		for (const c of 'top') expect(loud('stop')(c)).toBeGreaterThan(4 * loud('stop')('s'));
		const best = (w: Word) => Math.max(...hear(w, 1).probs.map((r) => r[LETTERS.indexOf('s')])); expect(best('stop')).toBeLessThan(0.3); expect(best('yes')).toBeGreaterThan(0.8);
	});
	test('두 칸짜리 소리: 빈칸이 60%여도 아가 64%, 경계는 71%쯤', () => { const f = (q: number) => 1 - q * q; expect(f(0.6)).toBeCloseTo(0.64, 12); expect(f(0.7)).toBeGreaterThan(0.5); expect(f(0.71)).toBeLessThan(0.5); });
	test('1,920번 받아쓴 결과를 씨앗 하나로 다시 센다', async () => {
		const r = await count([2]); expect(r.bySeed[2]).toEqual(RATES.bySeed[2]); expect(r.runs * 10).toBe(RATES.runs); expect(RATES.each + RATES.only - RATES.worse).toBe(RATES.sum);
		const by = Object.values(RATES.bySeed); expect(by.reduce((a, b) => a + b[0], 0)).toBe(RATES.each); expect(by.reduce((a, b) => a + b[1], 0)).toBe(RATES.sum); for (const [a, b] of by) expect(b).toBeGreaterThan(a);
	}, 60000);
});
