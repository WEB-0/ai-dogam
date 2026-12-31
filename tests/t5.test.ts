import { describe, expect, it } from 'vitest';
import { ASKS, BLANK, MARKS, MEASURED, PAGES, filled, hidden, join, loadModel, source, spans, type Key, type Pick } from '../src/sims/t5/algo';
import { useJS } from '../src/worlds/story/fast';
import ref from './t5.ref.json';

const f32 = (s: string) => new Float32Array(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer);
const gap = (a: ArrayLike<number>, b: ArrayLike<number>) => { let m = Math.abs(a.length - b.length); for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };
const m = await loadModel(), KEYS = Object.keys(PAGES) as Key[], TASKS = ASKS.filter((a) => a !== BLANK);
const page = (k: Key, p: Pick = {}) => source(m.words, k, p);

describe('t5', () => {
	it('읽는 계산과 쓰는 계산이 PyTorch 와 같다', () => {
		for (const js of [false, true]) {
			useJS(js);
			for (const r of ref.deep) {
				const { z } = m.writer.enc.read(r.ids), paper = m.writer.open(z), V = m.words.pieces.length, P = f32(r.p), L = f32(r.look);
				expect(gap(z, f32(r.z))).toBeLessThan(2e-4);
				r.out.forEach((id, t) => { const { p, look } = paper.put(id), k = r.at.indexOf(t); if (k >= 0) { expect(gap(p, P.subarray(k * V, (k + 1) * V))).toBeLessThan(2e-4); look.forEach((w, h) => { const o = (h * r.at.length + k) * w.length; expect(gap(w, L.subarray(o, o + w.length))).toBeLessThan(2e-4); }); } });
			}
		}
		useJS(false);
		expect(m.writer.count).toBe(MEASURED.params);
		expect(m.writer.count).toBeLessThan(150000);
	});
	it('화면에 나오는 모든 글에서 다섯 가지 일의 답이 PyTorch 와 같고, 사람이 적은 답과도 같다', () => {
		expect(ref.say.length).toBe(KEYS.reduce((s, k) => s + Object.values(PAGES[k].slots).reduce((a, w) => a * w.length, 1), 0));
		for (const r of ref.say) {
			const src = page(r.key as Key, r.pick as unknown as Pick);
			expect(src.flatMap((b) => b.ids)).toEqual(r.text);
			for (const a of TASKS) {
				const got = m.reply(a, src);
				expect([r.key, r.pick, a, got.boxes.flatMap((b) => b.ids)]).toEqual([r.key, r.pick, a, r.out[a]]);
				expect([r.key, r.pick, a, r.ok[a]]).toEqual([r.key, r.pick, a, true]);
				for (const b of got.boxes) expect(b.look.reduce((x, y) => x + y, b.ask + b.end)).toBeCloseTo(1, 4);
			}
		}
	});
	it('같은 글이라도 지시문에 따라 다른 답을 쓴다', () => {
		for (const k of KEYS) expect(new Set(TASKS.map((a) => m.reply(a, page(k)).text)).size).toBe(5);
		expect(join(page('lost'))).toBe('서아는 빨간 모자를 잃어버렸다. 방에도 없고 거실에도 없었다. 그때 아빠가 침대 밑에서 그것을 찾아 주셨다.');
		expect(TASKS.map((a) => m.reply(a, page('lost')).text)).toEqual(['Seoa lost a red hat. It was not in the bedroom or the living room. Then Dad found it under the bed.', '아빠가 서아의 모자를 찾아 주셨다.', '잃어버린 물건', '서아', '서아는 빨간 모자를 잃어버렸습니다. 방에도 없고 거실에도 없었습니다. 그때 아빠가 침대 밑에서 그것을 찾아 주셨습니다.']);
	});
	it('쪽에 적은 말이 화면에서 그대로 일어난다', () => {
		const say = (a: string, src: ReturnType<typeof page>, h: number[] = []) => m.reply(a, src, h).text, all = (k: Key) => ref.say.filter((r) => r.key === k).map((r) => page(k, r.pick as unknown as Pick));
		/* 먼저 예상하기: 세 글 모두 ‘한 줄 영어로’는 ‘한 줄로’와 같은 답 */
		for (const k of KEYS) expect(say('한 줄 영어로', page(k))).toBe(say('한 줄로', page(k)));
		for (const k of ['lost', 'rain'] as const) for (const src of all(k)) expect(say('한 줄 영어로', src)).toBe(say('한 줄로', src));
		/* 해 보기 3, 4 */
		expect(filled(m.reply(BLANK, page('lost'), [3]).boxes)).toEqual(['열쇠']);
		expect(hidden(page('lost'), [3])).toEqual(['모자']);
		expect(say('거꾸로', page('lost'))).toBe('서아는 잃어버린 모자를 잃어버렸습니다. 방에도 없고 거실에도 없었습니다. 그때 아빠가 침대 밑에서 그것을 찾아 주셨습니다.');
		/* 처음에 가려 둔 곳은 어느 글에서나 원래 말을 그대로 쓴다 */
		for (const k of KEYS) for (const src of all(k)) expect(filled(m.reply(BLANK, src, PAGES[k].holes).boxes)).toEqual(hidden(src, PAGES[k].holes));
		/* 그림에 그린 머리는 바꿔 끼운 말을 옮길 때마다 바로 그 말을 가장 많이 본다 */
		for (const k of KEYS) for (const src of all(k)) m.reply('높임말로', src).boxes.forEach((b, i) => { if (src[i].slot) expect(src[b.look.indexOf(Math.max(...b.look))].text).toBe(b.text); });
		expect(MEASURED.heads.copy[MEASURED.head]).toBe(Math.max(...MEASURED.heads.copy));
		/* 해 보기 2: 영어로 옮길 때 엇갈리던 줄이 높임말로 고칠 때는 대부분 제자리에서 내려온다. 줄은 가장 많이 본 곳의 비율이 0.35 를 넘을 때만 긋는다(Threads.svelte) */
		const lines = (a: string, src: ReturnType<typeof page>) => m.reply(a, src).boxes.flatMap((b, i) => { const at = [b.ask, ...b.look], j = at.indexOf(Math.max(...at)); return at[j] < 0.35 ? [] : [[i, j - 1]]; });
		const cross = (l: number[][]) => { let c = 0, n = 0; l.forEach(([, x], i) => l.slice(i + 1).forEach(([, y]) => { n++; c += Number(x > y); })); return c / n; };
		for (const k of KEYS) for (const src of all(k)) { const l = lines('높임말로', src); expect(l.filter(([i, j]) => i === j).length / l.length).toBeGreaterThan(0.5); }
		expect(cross(lines('영어로', page('lost')))).toBeGreaterThan(3 * cross(lines('높임말로', page('lost'))));
		/* 표에 있는 지시문은 모두 지시문 칸(열 글자까지)에 적어 볼 수 있고, 가린 곳이 없으면 엉뚱한 답을 쓴다 */
		for (const a of Object.keys(MEASURED.table)) expect(a.length).toBeLessThanOrEqual(10);
		for (const k of KEYS) expect(say(BLANK, page(k))).toMatch(/^①/);
		/* 표 아래의 말 */
		for (const [a, r] of Object.entries(MEASURED.table)) if (TASKS.some((t) => t === a)) expect(Math.max(...r)).toBe(1);
	});
	it('가린 구간을 번호로 묶고 답에서 다시 나눈다', () => {
		const src = page('lost'), at = (w: string) => src.findIndex((b) => b.text === w);
		expect(spans(src, [at('빨간'), at('모자'), at('찾아')]).filter((v) => v >= 0)).toEqual([0, 0, 1]);
		expect(spans(src, [at('잃어버렸다'), at('방')]).filter((v) => v >= 0)).toEqual([0, 1]); // 마침표에서 끊는다
		expect(hidden(src, [at('빨간'), at('모자'), at('찾아')])).toEqual(['빨간 모자', '찾아']);
		expect(filled(m.words.boxes([MARKS[0], '빨간', '모자', MARKS[1], '찾아'].map((w) => m.words.idOf(w))))).toEqual(['빨간 모자', '찾아']);
	});
	it('모르는 말은 <모름> 이 되고 아는 조사는 남는다', () => {
		const see = (t: string) => m.ask(t).map((k) => m.words.pieces[k.id]);
		expect(see('거꾸로')).toEqual(['<모름>', '##로', '##:']);
		expect(see('일본어로')).toEqual(see('거꾸로'));
		expect(see('영어로')).toEqual(['영어', '##로', '##:']);
		expect(see('한 줄 영어로')).toEqual(['한', '줄', '영어', '##로', '##:']);
		expect(m.ask('거꾸로').map((k) => k.text).join('')).toBe('거꾸로:');
		expect(see('  ')).toEqual([]);
	});
});
