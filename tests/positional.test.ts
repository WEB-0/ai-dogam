import { describe, expect, test } from 'vitest';
import ref from './positional.ref.json';
import { alike, ASKER, CURVE, KINDS, LEAD, MODELS, place, rotate, truth, WIDE, WORDS, waves, type Kind, type Text } from '../src/sims/positional/algo';

const ends = ['갔다', '왔다', '쉬었다', '앉았다'], verbs = ['먹고', '자고', '씻고', '놀고', '울고', '웃고'];
const three: number[][] = []; for (let a = 0; a < WIDE; a++) for (let b = a + 1; b < WIDE; b++) for (let c = b + 1; c < WIDE; c++) three.push([a, b, c]);
const top = (p: number[]) => p.indexOf(Math.max(...p));

describe('PyTorch 로 계산한 것과 같다', () => {
	test.each(ref.map((r) => [`${r.words.join(' ')} @ ${r.at.join(',')}`, r] as const))('%s', (_, r) => {
		for (const k of KINDS) {
			const o = MODELS[k].read(r.words, r.at), w = r.kinds[k];
			w.attn.flat(2).forEach((v, i) => expect(Math.abs(o.ratio.flat(2)[i] - v)).toBeLessThan(2e-4));
			w.did.forEach((v, t) => expect(Math.abs(o.did[t] - v[1])).toBeLessThan(2e-4));
			w.diff.flat().forEach((v, i) => expect(Math.abs(o.diff.flat()[i] - v)).toBeLessThan(2e-4));
		}
	});
});

test('자리 표시가 없으면 낱말을 어디에 놓아도 답이 똑같다', () => {
	for (const t of ['go', 'minus'] as Text[]) {
		const a = MODELS.none.read(WORDS[t], [0, 1, 2]);
		for (const at of [[2, 1, 0], [9, 3, 11], [40, 7, 5]]) expect(MODELS.none.read(WORDS[t], at)).toEqual(a);
	}
});

describe('0–11번 자리 안에서는 두 방법이 모두 순서를 알아본다', () => {
	test.each(['sin', 'rope'] as Kind[])('%s', (k) => {
		let bad = 0, all = 0;
		for (const at of three.filter((_, i) => i % 5 === 0)) {
			for (const v of verbs) for (const e of ends) for (const first of [true, false]) {
				const w = first ? ['안', v, e] : [v, '안', e], o = MODELS[k].read(w, at), d = o.did; all += 1;
				if (!((first ? d[1] < 0.5 && d[2] > 0.5 : d[0] > 0.5 && d[2] < 0.5))) bad += 1;
			}
			for (const [a, b] of [[5, 2], [2, 5], [9, 0], [3, 4]]) { all += 1; if (top(MODELS[k].read([String(a), '빼기', String(b)], at).diff[1]) - 9 !== a - b) bad += 1; }
		}
		expect(all).toBe(44 * 52);
		expect(bad).toBe(0);
	});
});

test('화살표 돌리기는 통째로 옮겨도 어텐션이 그대로이고, 물결 더하기는 달라진다', () => {
	const w = WORDS.go, gap = (k: Kind, off: number) => { const a = MODELS[k].read(w, [3, 4, 5]).ratio.flat(2), b = MODELS[k].read(w, [3 + off, 4 + off, 5 + off]).ratio.flat(2); return Math.max(...a.map((v, i) => Math.abs(v - b[i]))); };
	for (const off of [1, 7, 20, 40, 1000]) expect(gap('rope', off)).toBeLessThan(1e-9);
	expect(gap('sin', 20)).toBeGreaterThan(0.3);
	expect(gap('sin', 48)).toBeLessThan(1e-9); // 가장 느린 물결이 꼭 한 바퀴
	expect(CURVE.rope.every(([a, b]) => a === 1 && b === 1)).toBe(true);
	expect(Math.min(...CURVE.sin.map(([a]) => a))).toBeLessThan(0.3);
	expect(new Set(CURVE.none.map(String)).size).toBe(1);
});

test('두 자리의 닮은 정도는 거리로만 정해지고, 돌린 화살표의 곱도 거리로만 정해진다', () => {
	for (const d of [0, 1, 3, 7]) for (const p of [0, 5, 31]) expect(alike(p, p + d)).toBeCloseTo(alike(0, d), 9);
	expect(alike(4, 4)).toBeCloseTo(1, 12);
	expect(waves(0)).toEqual([0, 1, 0, 1, 0, 1, 0, 1]);
	const q = [1, -2, 0.5, 3, -1, 0.2, 2, 1], k = [0.3, 1, -1, 2, 0.7, -0.4, 1, -2], dot = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * b[i], 0);
	expect(dot(rotate(q, 9), rotate(k, 4))).toBeCloseTo(dot(rotate(q, 25), rotate(k, 20)), 9);
	expect(Math.hypot(...rotate(q, 9))).toBeCloseTo(Math.hypot(...q), 9);
});

test('해 보기 1: 자리 표시가 없으면 어디로 옮겨도 ‘갔다’가 ‘먹고’ 54%, ‘안’ 46%를 본다', () => {
	for (const at of [[3, 4, 5], [4, 3, 5], [0, 11, 6], [9, 2, 1]]) { const r = MODELS.none.read(WORDS.go, at).ratio[LEAD.none.go][ASKER.go]; expect([0, 1].map((i) => Math.round(r[i] * 100))).toEqual([46, 54]); }
});

test('글에 쓴 숫자: 세 배로 벌리면 화살표 돌리기도 59%만 맞히고, 24칸 뒤에는 물결 세 벌이 제자리다', () => {
	let ok = 0, all = 0;
	for (const at of three) for (const v of verbs) for (const e of ends) for (const first of [true, false]) { const d = MODELS.rope.read(first ? ['안', v, e] : [v, '안', e], at.map((p) => p * 3)).did; all += 1; if (first ? d[1] < 0.5 && d[2] > 0.5 : d[0] > 0.5 && d[2] < 0.5) ok += 1; }
	expect(Math.round((100 * ok) / all)).toBe(59);
	waves(24).slice(0, 6).forEach((v, i) => expect(v).toBeCloseTo(waves(0)[i], 9)); expect(waves(24)[7]).toBeCloseTo(-1, 9);
	expect(CURVE.sin[24][0]).toBeGreaterThan(CURVE.sin[12][0] + 0.5); expect(CURVE.sin[24][0]).toBeGreaterThan(CURVE.sin[36][0] + 0.5);
});

test('끌어 옮기기: 자리가 겹치지 않고 말이 되는 차례가 지켜진다', () => {
	for (const t of ['go', 'minus'] as Text[]) for (const from of [[3, 4, 5], t === 'go' ? [4, 3, 5] : [5, 4, 3], t === 'go' ? [0, 9, 11] : [0, 5, 11]]) for (let i = 0; i < 3; i++) for (let s = -2; s < WIDE + 2; s++) {
		const c = place(t, from, i, s);
		expect(new Set(c).size).toBe(3);
		expect(Math.min(...c)).toBeGreaterThanOrEqual(0); expect(Math.max(...c)).toBeLessThan(WIDE);
		if (t === 'go') expect(c[2]).toBeGreaterThan(Math.max(c[0], c[1])); else expect((c[1] - c[0]) * (c[2] - c[1])).toBeGreaterThan(0);
	}
	expect(place('go', [3, 4, 5], 0, 4)).toEqual([4, 3, 5]);
	expect(place('minus', [3, 4, 5], 0, 5)).toEqual([5, 4, 3]);
	expect(truth('minus', [5, 4, 3]).diff).toBe(-3);
	expect(truth('go', [4, 3, 5])).toMatchObject({ eat: true, go: false });
	expect(ASKER).toEqual({ go: 2, minus: 1 });
});
