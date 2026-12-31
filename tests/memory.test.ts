/* 90번 RNN, 91번 LSTM 이 함께 쓰는 이야기와 기계. 바깥 기준은 torch.nn.RNN, torch.nn.LSTM 이 같은 가중치로 낸 값(tests/memory.json, tools/train/memory.py 가 적는다) */
import { expect, test } from 'vitest';
import type { Packed } from '../src/kit/nn';
import { rng } from '../src/kit/rng';
import { best, curve, kept, Machine, score, trace, type Hold } from '../src/worlds/memory/cells';
import { LENGTH, move, PLACES, quiz, SCENES, tale, truth, VOCAB, type Line } from '../src/worlds/memory/tale';
import measured from '../src/worlds/memory/measured.json';
import rnn from '../src/worlds/memory/rnn.json';
import lucky from '../src/worlds/memory/lucky.json';
import lstm from '../src/worlds/memory/lstm.json';
import ref from './memory.json';

const R = new Machine('rnn', rnn as Packed), L = new Machine('rnn', lucky as Packed), G = new Machine('lstm', lstm as Packed);
const said = (m: Machine, lines: Line[], at: number, hold?: Hold) => m.answer(m.read(lines, hold)[3 * at + 2]).map((p) => PLACES[best(p)]);
const S = tale(16), blocks = measured.blocks.lstm, from = [0, blocks[0], blocks[0] + blocks[1]];
/** 문장 t 에서 사람 p 를 맡은 칸의 남기는 비율을 v 로 */
const gate = (list: [t: number, p: number, v: number][]): Hold => (t, j) => { const q = list.find(([a, p]) => a === t && j >= from[p] && j < from[p] + blocks[p]); return q ? q[2] : null; };

test('기억 칸과 답이 torch.nn 과 같다', () => {
	for (const [m, list] of [[R, ref.rnn], [G, ref.lstm]] as const) for (const s of list) {
		const lines = Array.from({ length: LENGTH }, (_, t) => ({ words: s.words.slice(3 * t, 3 * t + 3) as unknown as Line['words'], who: -1, to: -1 })), last = m.read(lines).at(-1)!, p = m.answer(last);
		s.h.forEach((v, j) => expect(Math.abs(last.out[j] - v)).toBeLessThan(2e-3));
		p.forEach((row, i) => { const z = s.z.slice(8 * i, 8 * i + 8), q = z.map((v) => Math.exp(v)), sum = q.reduce((a, b) => a + b); row.forEach((v, k) => expect(Math.abs(v - q[k] / sum)).toBeLessThan(5e-3)); });
	}
});
test('낱말 수가 가중치의 줄 수와 같고, 이야기가 규칙을 지킨다', () => {
	expect(VOCAB.length).toBe(rnn.emb.shape[0]); expect(SCENES.every((s) => s.length === 3)).toBe(true);
	for (let s = 1; s <= 300; s++) {
		const t = tale(s), scenes = t.filter((l) => l.who < 0).map((l) => l.words.join(' '));
		expect(t.length).toBe(LENGTH); expect(t.filter((l) => l.who === 0).length).toBe(1); expect(t[0].who).toBe(0); expect(new Set(scenes).size).toBe(scenes.length);
		t.forEach((l, i) => { if (i && l.who >= 0) { expect(l.to).not.toBe(t[0].to); expect(l.to).not.toBe(truth(t, i - 1)[l.who]); } });
	}
});
test('브라우저에서 잰 비율이 파이썬에서 잰 비율과 같다', () => {
	const q = quiz(rng(7), 500), r = curve(R, q), l = curve(L, q), g = curve(G, q);
	console.log('RNN', r.map((v) => Math.round(v * 100)).join(' '), '운 좋은', l.map((v) => Math.round(v * 100)).join(' '), 'LSTM', g.map((v) => Math.round(v * 100)).join(' '));
	r.forEach((v, k) => expect(Math.abs(v - measured.rnn[6][k])).toBeLessThan(0.1)); l.forEach((v, k) => expect(Math.abs(v - measured.rnn[8][k])).toBeLessThan(0.1)); g.forEach((v) => expect(v).toBeGreaterThan(0.99));
	/* RNN 은 열 대 모두 멀수록 떨어진다. LSTM 은 열 대 모두 끝까지 기억한다 */
	for (const c of measured.rnn) { expect(c[0] - c[11]).toBeGreaterThan(0.3); expect(c[0]).toBeGreaterThan(0.85); }
	for (const c of measured.lstm) expect(Math.min(...c)).toBeGreaterThan(0.99);
});
test('RNN 쪽에 적은 말', () => {
	for (let at = 0; at <= 4; at++) expect(said(R, S, at)[0]).toBe('시장');
	expect(said(R, S, 5)).toEqual(['학교', '공원', '학교']);                      // 태오가 움직이자 민수도 학교에 있다고 한다
	for (let at = 5; at < LENGTH; at++) expect(said(R, S, at)[0]).not.toBe('시장');
	const far = PLACES.map((_, p) => said(R, S.with(0, move(0, p)), 11)[0]), near = PLACES.map((_, p) => said(R, S.with(0, move(0, p)), 1)[0]);
	console.log('첫 낱말을 여덟 가지로 바꿨을 때  한 문장 뒤', near.join(' '), ' 열한 문장 뒤', far.join(' ')); expect(near).toEqual(PLACES); expect(new Set(far).size).toBe(1);
	const a = trace(R, S, 0, 1), b = trace(R, S, 1, 0); console.log('흔적  시장에', a.map((v) => v.toFixed(2)).join(' '), ' 버스가', b.map((v) => v.toFixed(3)).join(' '));
	expect(b[1]).toBeLessThan(0.12); expect(a[0]).toBeGreaterThan(0.35);
	expect(said(L, S, 11)[0]).toBe('시장');
	/* 칸을 두 배로 늘려도 멀수록 떨어진다. 가중치 수는 LSTM 과 비슷하다 */
	const w = measured.rnn48; expect(w.by[0]).toBeGreaterThan(0.98); expect(w.by[11]).toBeLessThan(0.85); expect(w.long).toBeLessThan(0.4); expect(Math.abs(w.weights / 5124 - 1)).toBeLessThan(0.02);
});
test('LSTM 쪽에 적은 말', () => {
	const steps = G.read(S), keep = (t: number) => from.map((f, p) => Math.round(kept(steps, t, f, f + blocks[p]) * 100));
	for (let at = 0; at < LENGTH; at++) truth(S, at).forEach((to, p) => { if (to >= 0) expect(said(G, S, at)[p]).toBe(PLACES[to]); });
	/* 사람이 움직인 문장에서는 그 사람 칸의 문만 닫힌다 */
	S.forEach((l, t) => { if (l.who >= 0) keep(t).forEach((k, p) => { if (p === l.who) expect(k).toBeLessThan(10); else if (t) expect(k).toBeGreaterThan(60); }); });
	expect(keep(6)).toEqual([92, 0, 91]);
	/* 해 보기 넷 */
	expect(said(G, S, 6, gate([[5, 0, 0]]))).toEqual(['학교', '병원', '학교']); expect(said(G, S, 6, gate([[6, 1, 1]]))).toEqual(['시장', '공원', '학교']);
	expect(said(G, S, 8, () => 0)[2]).toBe('빵집'); expect(said(G, S, 8, () => 0).slice(0, 2)).not.toContain('시장'); expect(said(G, S, 8, () => 0)[1]).not.toBe('병원');
	expect(said(G, S, 8, () => 1)[0]).toBe('시장'); expect(said(G, S, 8, () => 1)[1]).not.toBe('병원'); expect(said(G, S, 8, () => 1)[2]).toBe('학교');
	/* 모든 문을 한 비율로 맞추면 어느 비율에서도 기계가 정할 때만 못하다. 0%는 RNN보다 빨리 떨어지고, 100%는 거꾸로 방금 움직인 쪽이 낮다 */
	const q = quiz(rng(7), 160), rnnAvg = measured.rnn[0].map((_, k) => measured.rnn.reduce((s, c) => s + c[k], 0) / 10);
	for (let v = 0; v <= 1.001; v += 0.1) expect(Math.min(...curve(G, q, () => Math.cbrt(v)))).toBeLessThan(0.6);
	const shut = curve(G, q, () => 0), wide = curve(G, q, () => 1); for (let k = 1; k < 12; k++) expect(shut[k]).toBeLessThan(rnnAvg[k]); expect(wide[0]).toBeLessThan(0.4); expect(wide[11]).toBeGreaterThan(0.9);
	/* 처음 보는 다른 이야기에서도: 움직인 사람 칸만 지운다 */
	let good = 0, all = 0; for (let s = 1; s <= 100; s++) { const l = tale(s), st = G.read(l); l.forEach((x, t) => { if (t && x.who >= 0) from.forEach((f, p) => { const k = kept(st, t, f, f + blocks[p]); all++; if ((p === x.who) === k < 0.5) good++; }); }); }
	console.log('움직인 사람의 칸만 닫힌 비율', (good / all).toFixed(4)); expect(good / all).toBeGreaterThan(0.99);
	const count = (p: { [k: string]: { shape: number[] } }) => Object.values(p).reduce((s, w) => s + w.shape.reduce((a, b) => a * b, 1), 0); expect([count(rnn as never), count(lstm as never)]).toEqual([2460, 5124]);
	expect(score(G, q).all).toBeGreaterThan(0.995); /* 화면에 적은 ‘기계에게 맡기면 100%’ */
	for (const c of measured.gru) expect(Math.min(...c)).toBeGreaterThan(0.995); expect(measured.long.lstm).toBeGreaterThan(0.985);
});
