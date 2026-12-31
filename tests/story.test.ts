/* 작은 이야기 세계: 토크나이저, GPT 와 초안 모델이 PyTorch 와 같은 값을 내는지, 화면용 자료가 온전한지 검사한다 */
import { beforeAll, describe, expect, test } from 'vitest';
import * as nn from '#kit/nn.ts';
import { rng } from '#kit/rng.ts';
import { argmax, softmax } from '#kit/math.ts';
import { BOS, EOS, KINDS, MEASURED, UNK, VOCAB, begin, decode, encode, glued, idOf, kindOf, loadDraft, loadGpt, piece, tokenize, type Gpt } from '../src/worlds/story/model';
import { logitsOf, trainable } from '../src/worlds/story/grad';
import { hasSIMD, useJS } from '../src/worlds/story/fast';
import { SAME_WORD, STORIES, TOPICS } from '../src/worlds/story/corpus';
import ref from './story.ref.json';

const f32 = (s: string) => { const b = atob(s), u = Uint8Array.from(b, (c) => c.charCodeAt(0)); return new Float32Array(u.buffer); };
const gap = (a: ArrayLike<number>, b: ArrayLike<number>) => { let m = 0; for (let i = 0; i < b.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };

let gpt: Gpt, draft: Gpt;
beforeAll(async () => { [gpt, draft] = await Promise.all([loadGpt(), loadDraft()]); });

describe('낱말 조각', () => {
	test('어휘의 크기와 갈래', () => {
		expect(VOCAB.length).toBeGreaterThanOrEqual(400); expect(VOCAB.length).toBeLessThanOrEqual(700);
		expect(new Set(VOCAB).size).toBe(VOCAB.length);
		expect(kindOf(idOf('민수'))).toBe('이름'); expect(kindOf(idOf('우산'))).toBe('물건'); expect(kindOf(idOf('는', true))).toBe('조사');
		expect(KINDS.length).toBeGreaterThan(10);
	});
	test('조각을 붙이면 원래 글이 된다', () => {
		const s = '고양이가 소파 위에서 낮잠을 잤다. 그때 밖에서 큰 소리가 났다.';
		expect(encode(s).map(piece)).toEqual(['고양이', '가', '소파', '위', '에서', '낮잠', '을', '잤다', '.', '그때', '밖', '에서', '큰', '소리', '가', '났다', '.']);
		expect(decode(encode(s))).toBe(s);
		expect(decode([BOS, ...encode(s), EOS])).toBe(s);
	});
	test('모르는 낱말은 <모름> 이 되고 조사는 남는다', () => {
		const t = tokenize('펭귄이  바나나를 먹었다.');
		expect(t.map((x) => x.id)).toEqual([UNK, idOf('이', true), UNK, idOf('를', true), idOf('먹었다'), idOf('.', true)]);
		expect(t.map((x) => x.text)).toEqual(['펭귄', '이', '바나나', '를', '먹었다', '.']);
		expect(t.map((x) => x.glue)).toEqual([false, true, false, true, false, true]);
		expect(encode('')).toEqual([]);
	});
});

describe.each(['gpt', 'draft'] as const)('%s: PyTorch 와 같은 값', (name) => {
	const model = () => (name === 'gpt' ? gpt : draft);
	test('점수, 손실, 주목, 흐름의 값', () => {
		let logit = 0, loss = 0, attn = 0, resid = 0;
		for (const r of ref[name]) {
			const m = model(), { d, layers, heads, vocab } = m.config, o = m.forward(r.ids), L = f32(r.logits), T = r.ids.length;
			if (!r.ids.includes(UNK)) expect([BOS, ...encode(r.text)].slice(0, 5)).toEqual(r.ids.slice(0, 5));
			r.at.forEach((t, k) => { logit = Math.max(logit, gap(o.logits[t], L.subarray(k * vocab, (k + 1) * vocab))); });
			loss = Math.max(loss, gap(m.loss(r.ids), f32(r.loss)));
			const A = f32(r.attn), R = f32(r.resid);
			for (let l = 0; l < layers; l++) for (let h = 0; h < heads; h++) attn = Math.max(attn, gap(o.attn[l][h][T - 1], A.subarray((l * heads + h) * T, (l * heads + h + 1) * T)));
			for (let l = 0; l <= layers; l++) resid = Math.max(resid, gap(o.resid[l].subarray((T - 1) * d), R.subarray(l * d, (l + 1) * d)));
		}
		console.log(`${name} PyTorch 와의 가장 큰 차이: 점수 ${logit.toExponential(1)}, 손실 ${loss.toExponential(1)}, 주목 ${attn.toExponential(1)}, 흐름 ${resid.toExponential(1)}`);
		expect(ref[name].length).toBeGreaterThanOrEqual(5);
		expect(logit).toBeLessThan(1e-3); expect(loss).toBeLessThan(1e-3); expect(attn).toBeLessThan(1e-4); expect(resid).toBeLessThan(1e-3);
	});
	test('한 걸음씩 가도, 나누어 가도 forward 와 같다', () => {
		for (const r of ref[name].slice(0, 4)) {
			const m = model(), all = m.forward(r.ids), c = m.cache();
			r.ids.forEach((id, t) => {
				const s = m.step(id, c);
				expect(gap(s.logits, all.logits[t])).toBeLessThan(1e-5);
				for (let l = 0; l < m.config.layers; l++) for (let h = 0; h < m.config.heads; h++) { expect(s.attn[l][h].length).toBe(t + 1); expect(gap(all.attn[l][h][t], s.attn[l][h])).toBeLessThan(1e-6); }
			});
			// 앞부분을 한꺼번에 넣고, 엉뚱한 조각을 넣었다가 되돌린 뒤 이어 간다
			const k = 10, q = m.cache(); m.forward(r.ids.slice(0, k), { cache: q }); const side = q.copy(); m.step(7, q); m.step(8, q); q.cut(k);
			const rest = m.forward(r.ids.slice(k), { cache: q }); expect(q.n).toBe(r.ids.length); expect(side.n).toBe(k);
			rest.logits.forEach((z, i) => expect(gap(z, all.logits[k + i])).toBeLessThan(1e-5));
			expect(gap(m.forward(r.ids, { last: true }).logits.at(-1)!, all.logits.at(-1)!)).toBe(0);
		}
	});
	test('nn.ts 로 적은 것과 같다', () => {
		const m = model(), w = trainable(m);
		for (const r of ref[name].slice(0, 5)) {
			const attn: nn.T[] = [], z = logitsOf(w, r.ids, m.config.heads, { attn }), o = m.forward(r.ids), V = m.config.vocab, T = r.ids.length;
			o.logits.forEach((a, t) => expect(gap(a, z.data.subarray(t * V, (t + 1) * V))).toBeLessThan(1e-3));
			o.attn.forEach((a, l) => a.forEach((h, k) => h.forEach((row, t) => expect(gap(row, attn[l].data.subarray((k * T + t) * T, (k * T + t + 1) * T))).toBeLessThan(1e-4))));
		}
	});
});

describe('안을 들여다보고 손대기', () => {
	const ids = () => ref.gpt[0].ids.slice(0, 24);
	test('머리와 앞먹임이 더한 값을 모으면 층을 지난 값이 된다', () => {
		const o = gpt.forward(ids(), { detail: true }), { layers } = gpt.config;
		for (let l = 0; l < layers; l++) {
			const s = o.resid[l].slice();
			for (const a of [...o.detail!.head[l], o.detail!.mlp[l]]) for (let i = 0; i < s.length; i++) s[i] += a[i];
			expect(gap(s, o.resid[l + 1])).toBeLessThan(1e-4);
		}
		expect(gap(gpt.lens(o.resid[layers].subarray(o.resid[layers].length - gpt.config.d)), o.logits.at(-1)!)).toBeLessThan(1e-5);
	});
	test('머리를 끄거나 흐름을 바꾸면 결과가 달라지고, 그 뒤 자리에만 번진다', () => {
		const a = gpt.forward(ids()), b = gpt.forward(ids(), { off: [[0, 0], [1, 2]] }), { d } = gpt.config;
		expect(gap(a.logits.at(-1)!, b.logits.at(-1)!)).toBeGreaterThan(1e-3);
		const c = gpt.forward(ids(), { edit: (l, x) => { if (l === 1) for (let i = 0; i < d; i++) x[10 * d + i] += i % 2 ? 0.5 : -0.5; } });
		expect(gap(a.logits[9], c.logits[9])).toBe(0); expect(gap(a.logits[10], c.logits[10])).toBeGreaterThan(1e-3); expect(gap(a.resid[1], c.resid[1])).toBeCloseTo(0.5, 5);
	});
	test('가중치를 바꾼 새 모델은 원래 모델을 건드리지 않는다', () => {
		const a = gpt.forward(ids()).logits.at(-1)!, m = gpt.remake((k, w) => (k === 'wte' ? w.data.map((v) => v * 1.1) : undefined));
		expect(gap(m.forward(ids()).logits.at(-1)!, a)).toBeGreaterThan(1e-2); expect(gap(gpt.forward(ids()).logits.at(-1)!, a)).toBe(0);
	});
	test('WebAssembly 를 쓸 수 없을 때의 셈도 같다', () => {
		const a = gpt.forward(ids()); useJS(true);
		try { const b = gpt.forward(ids()); a.logits.forEach((z, t) => expect(gap(z, b.logits[t])).toBeLessThan(1e-4)); } finally { useJS(false); }
		expect(hasSIMD()).toBe(true);
	});
	test('두 모델을 번갈아 쓰거나 셈 안에서 또 불러도 섞이지 않는다', () => {
		const a = gpt.forward(ids()).logits.at(-1)!, b = draft.forward(ids()).logits.at(-1)!;
		expect(gap(gpt.forward(ids()).logits.at(-1)!, a)).toBe(0);
		const c = gpt.forward(ids(), { edit: () => { expect(gap(draft.forward(ids()).logits.at(-1)!, b)).toBeLessThan(1e-4); } });
		expect(gap(c.logits.at(-1)!, a)).toBe(0);
	});
	test('문맥을 넘으면 알려 준다', () => { expect(() => gpt.forward(new Array(65).fill(5))).toThrow('64조각'); });
	test('기울기로 조금 배우면 손실이 준다', () => {
		const w = trainable(draft, (k) => k !== 'wpe'), x = ref.gpt[1].ids, opt = new nn.Adam(Object.values(w), 2e-3), loss = () => nn.crossEntropy(logitsOf(w, x.slice(0, -1), draft.config.heads), x.slice(1));
		const a = loss(); a.backward(); opt.step();
		for (let i = 0; i < 4; i++) { const b = loss(); b.backward(); opt.step(); }
		expect(loss().item).toBeLessThan(a.item);
	});
});

describe('화면에 보여 줄 이야기', () => {
	test('200편: 배운 것 160, 안 배운 것 40, 주제마다 20편', () => {
		expect(STORIES.length).toBe(200); expect(STORIES.filter((s) => s.seen).length).toBe(160); expect(new Set(STORIES.map((s) => s.text)).size).toBe(200);
		for (const t of TOPICS) { const a = STORIES.filter((s) => s.topic === t); expect(a.length).toBe(20); expect(a.filter((s) => !s.seen).length).toBe(4); }
	});
	test('모두 아는 조각으로 나뉘고, 되붙이면 그대로다', () => {
		for (const s of [...STORIES.map((s) => s.text), ...SAME_WORD.map((s) => s.text)]) { const ids = encode(s); expect(ids).not.toContain(UNK); expect(decode(ids)).toBe(s); expect(ids.length).toBeLessThanOrEqual(62); }
		for (const s of SAME_WORD) expect(piece(encode(s.text)[s.at])).toBe(s.word);
	});
	test('받침에 맞는 조사를 썼다', () => {
		const pair: Record<string, 0 | 1> = { 은: 1, 는: 0, 이: 1, 가: 0, 을: 1, 를: 0, 과: 1, 와: 0, 이었다: 1, 였다: 0 }, end = (w: string) => (w.charCodeAt(w.length - 1) - 0xac00) % 28;
		for (const s of STORIES) { const ids = encode(s.text); ids.forEach((k, i) => { if (i && glued(k) && piece(k) in pair) expect(end(piece(ids[i - 1])) > 0 ? 1 : 0, `${s.text} ${piece(ids[i - 1])}${piece(k)}`).toBe(pair[piece(k)]); if (i && glued(k) && ['으로', '로'].includes(piece(k))) expect(piece(k) === '로', s.text).toBe([0, 8].includes(end(piece(ids[i - 1])))); }); }
	});
	test('안 배운 이야기도 배운 이야기만큼 맞힌다', () => {
		const mean = (m: Gpt, seen: boolean) => { let s = 0, n = 0; for (const q of STORIES) if (q.seen === seen) for (const v of m.loss([...begin(q.text), EOS])) { s += v; n++; } return s / n; };
		const a = mean(gpt, true), b = mean(gpt, false), c = mean(draft, false);
		console.log(`화면용 이야기의 손실: 배운 것 ${a.toFixed(3)}, 안 배운 것 ${b.toFixed(3)}, 초안 모델로 안 배운 것 ${c.toFixed(3)}`);
		expect(Math.abs(b - MEASURED.gpt.loss)).toBeLessThan(0.1); expect(Math.abs(c - MEASURED.draft.loss)).toBeLessThan(0.12); expect(Math.abs(a - b)).toBeLessThan(0.1); expect(c).toBeGreaterThan(b);
	});
	test('이어 쓴 글이 말이 된다: 조사가 맞고 <끝> 으로 마친다', () => {
		const r = rng(5); let done = 0;
		for (let i = 0; i < 20; i++) { const ids = gpt.write(begin(), r, { T: 0.8 }); if (ids.at(-1) === EOS) done++; }
		expect(done).toBeGreaterThanOrEqual(18);
	});
});
