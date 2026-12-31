import { beforeAll, describe, expect, it } from 'vitest';
import { apart, away, closest, cosine, FRAMES, LINES, loadReader, made, MEASURED, overlap, pairs, parts, same, shared, SHOWN, tags, TOPICS, turn, type Reader, type Way } from '../src/sims/sentence-bert/algo';
import { useJS } from '../src/worlds/story/fast';
import ref from './sentence-bert.ref.json';

/* tools/train/story_sentence.py 가 PyTorch 와 NumPy 로 셈해 둔 값과 견준다 */
const f32 = (s: string) => { const b = Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); return new Float32Array(b.buffer); };
const no = (t: string) => { const i = LINES.findIndex((l) => l.text === t); if (i < 0) throw Error(t); return i; };
const FIRST = TOPICS.map((t) => made(t, FRAMES[t].map(() => 0))), DOTS = LINES.slice(0, SHOWN).map((_, i) => i), WAYS: Way[] = ['words', 'before', 'after'];
let R: Reader;
beforeAll(async () => { R = await loadReader(); });

describe('파이썬과 같은 셈', () => {
	it('조각 번호와 문장 벡터', () => {
		LINES.forEach((_, i) => expect(R.ids(i)).toEqual(ref.ids[i]));
		for (const slow of [false, true]) {
			useJS(slow);
			ref.z.forEach((z, i) => { const v = R.enc.mean(R.enc.read(R.ids(i), { look: false }).z); f32(z).forEach((x, k) => expect(Math.abs(v[k] - x)).toBeLessThan(1e-3)); });
		}
		useJS(false);
	});
	it('닮은 정도: 57개 문장의 모든 짝', () => {
		const top = { words: 0, before: 0, after: 0 };
		for (const w of WAYS) for (let a = 0; a < LINES.length; a++) for (let b = 0; b < LINES.length; b++) if (a !== b) top[w] = Math.max(top[w], Math.abs(R.like(w, a, b) - ref[w][a][b]));
		expect(top.words).toBeLessThan(1e-4); expect(top.before).toBeLessThan(1e-4); expect(top.after).toBeLessThan(2e-3);
	});
	it('크기', () => { expect(R.enc.count).toBe(MEASURED.params); expect(MEASURED.params).toBeLessThan(150_000); });
});

describe('화면이 하는 말', () => {
	const at = (w: Way, a: string, b: string) => R.like(w, no(a), no(b)).toFixed(2);
	it('글에 적은 숫자', () => {
		expect([at('words', '밥 먹었어?', '식사하셨어요?'), at('after', '밥 먹었어?', '식사하셨어요?')]).toEqual(['0.00', '0.99']);
		expect([at('words', '이 영화 좋다', '이 영화 안 좋다'), at('after', '이 영화 좋다', '이 영화 안 좋다')]).toEqual(['0.91', '0.63']);
		expect([at('words', '언니가 동생을 이겼다', '동생이 언니를 이겼다'), at('after', '언니가 동생을 이겼다', '동생이 언니를 이겼다')]).toEqual(['1.00', '0.60']);
		expect([at('before', '시험을 잘 봤다', '만점을 받았다'), at('before', '시험을 잘 봤다', '시험을 못 봤다')]).toEqual(['0.44', '0.87']);
		expect(at('after', '이 영화 좋다', '이 영화 안 지루하다')).toBe('0.55');
		expect(pairs(10_000)).toBe(49_995_000);
	});
	it('기준 문장마다 같은 뜻, 소재만 같은 것, 딴 이야기의 차례로 가깝다', () => {
		for (const a of FIRST) {
			const v = (p: (i: number) => boolean) => LINES.flatMap((_, i) => (i !== a && p(i) ? [R.like('after', a, i)] : [])), kin = (i: number) => LINES[i].topic === LINES[a].topic;
			const good = v((i) => i < SHOWN && same(a, i)), near = v((i) => kin(i) && !same(a, i)), far = v((i) => !kin(i));
			expect(Math.min(...good)).toBeGreaterThan(0.9); expect(Math.min(...good)).toBeGreaterThan(Math.max(...near)); expect(Math.min(...near)).toBeGreaterThan(Math.max(...far) + 0.1);
		}
	});
	it('지도의 문장 40개는 모두 가장 가까운 것이 같은 뜻이고, 낱말로 재면 하나도 그렇지 않다', () => {
		const hit = (w: Way) => DOTS.filter((a) => { const q = closest((i) => (w === 'words' ? overlap(a, i) : R.like(w, a, i)), a); return q.v > 1e-9 && same(a, q.i); }).length;
		expect([hit('words'), hit('after')]).toEqual([0, 40]); expect(hit('before')).toBeLessThan(15);
	});
	it('배운 적 없는 부정: ‘안 지루하다’를 ‘지루하다’ 곁에 놓는다', () => {
		const i = no('이 영화 안 지루하다'); expect(R.like('after', i, no('이 영화 지루하다'))).toBeGreaterThan(0.95); expect(R.like('after', i, no('이 영화 좋다'))).toBeLessThan(0.7); expect(same(i, no('이 영화 좋다'))).toBe(true);
	});
	it('겹치는 낱말', () => {
		expect(shared(no('이 영화 좋다'), no('이 영화 안 좋다'))).toEqual(['이', '영화', '좋다']); expect(shared(no('밥 먹었어?'), no('식사하셨어요?'))).toEqual([]);
		expect(overlap(no('언니가 동생을 이겼다'), no('동생이 언니를 이겼다'))).toBeCloseTo(1, 9); expect(parts(no('성적이 올랐다')).map((p) => p.word)).toEqual(['성적', '', '오르다']);
	});
	it('안 배운 문장에서 잰 값', () => { expect(MEASURED.hit.after).toBeGreaterThan(0.98); expect(Math.max(MEASURED.hit.words, MEASURED.hit.before)).toBeLessThan(0.2); });
});

describe('지도', () => {
	it('바꿔 끼운 문장은 모두 목록에 있다', () => { for (const t of TOPICS) { const f = FRAMES[t]; f[0].forEach((_, x) => (f[1] ?? ['']).forEach((_, y) => expect(made(t, f[1] ? [x, y] : [x])).toBeGreaterThanOrEqual(0))); } });
	it('뜻으로 놓은 지도에서는 서로 닮은 문장끼리도 가까이 있다', () => {
		TOPICS.forEach((t, k) => {
			const a = FIRST[k], p = DOTS.map((i) => { const r = away(R.like('after', a, i)), q = turn('after', t, i); return [r * Math.cos(q), r * Math.sin(q)]; }), d = { same: [] as number[], far: [] as number[] };
			for (const i of DOTS) for (const j of DOTS) if (i < j) { const z = Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1]); if (same(i, j)) d.same.push(z); else if (LINES[i].topic !== LINES[j].topic) d.far.push(z); }
			const mean = (x: number[]) => x.reduce((s, v) => s + v, 0) / x.length;
			expect(mean(d.same)).toBeLessThan(0.3); expect(mean(d.far)).toBeGreaterThan(0.8);
		});
	});
	it('겹친 점을 옆으로 벌리고, 가운데와의 거리는 그대로 둔다', () => {
		for (const [ring, gap] of [[170, 11], [78, 7.8]]) TOPICS.forEach((t, k) => WAYS.forEach((w) => {
			const a = FIRST[k], raw = LINES.map((_, i) => { const r = i === a ? 0 : away(R.like(w, a, i)) * ring, q = turn(w, t, i); return { x: r * Math.cos(q), y: r * Math.sin(q) }; }), at = apart(raw, DOTS, { x: 0, y: 0 }, gap), far = (p: { x: number; y: number }) => Math.hypot(p.x, p.y);
			for (const i of DOTS) {
				expect(far(at[i])).toBeCloseTo(far(raw[i]), 9);
				for (const j of DOTS) if (i < j && Math.min(far(raw[i]), far(raw[j])) > gap) expect(Math.hypot(at[i].x - at[j].x, at[i].y - at[j].y), `${w} ${LINES[i].text} ${LINES[j].text}`).toBeGreaterThan(gap * 0.8);
			}
		}));
	});
	it('이름표끼리 겹치지 않고, 지도 밖으로 나가거나 기준 문장의 점을 가리지 않는다', () => {
		const bad: string[] = [];
		for (const W of [172, 292]) TOPICS.forEach((t, k) => LINES.forEach((l, b) => {
			if (W > 260 && l.topic !== t) return;
			const a = FIRST[k], small = W < 260, ring = W / 2 - (small ? 8 : 15), H = 2 * ring + (small ? 18 : 30), fs = small ? 11.5 : 13.5, h = fs * 1.24;
			for (const w of WAYS) {
				const at = apart(LINES.map((_, i) => { const r = i === a ? 0 : away(R.like(w, a, i)) * ring, q = turn(w, t, i); return { x: W / 2 + r * Math.cos(q), y: H / 2 - r * Math.sin(q) }; }), DOTS, { x: W / 2, y: H / 2 }, small ? 7.8 : 11);
				const T = tags(at, [...new Set([a, b, ...DOTS.filter((i) => same(a, i))])], { W, H, fs, r: small ? 4.9 : 6.5, a, b, top: closest((i) => R.like(w, a, i), a).i, dots: DOTS, keep: [] });
				T.forEach((p, n) => {
					if (p.x < 0 || p.x + p.w > W + 0.01 || p.y < 0 || p.y + h > H + 0.01) bad.push(`밖 ${W} ${w} ${LINES[p.i].text}`);
					if (p.i !== a && Math.hypot(at[p.i].x - W / 2, at[p.i].y - H / 2) > 24 && W / 2 > p.x && W / 2 < p.x + p.w && H / 2 > p.y && H / 2 < p.y + h) bad.push(`가림 ${W} ${w} ${LINES[a].text} ${LINES[p.i].text}`);
					T.slice(n + 1).forEach((q) => { if (Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x) > 0 && Math.min(p.y, q.y) + h - Math.max(p.y, q.y) > 0) bad.push(`겹침 ${W} ${w} ${LINES[p.i].text} ${LINES[q.i].text}`); });
				});
			}
		}));
		expect(bad).toEqual([]);
	}, 30_000);
	it('코사인', () => { expect(cosine([1, 0], [0, 2])).toBe(0); expect(cosine([1, 2], [2, 4])).toBeCloseTo(1, 12); });
});
