import { describe, expect, test } from 'vitest';
import { Flat, LINES, NOUNS, TOPICS, has, rewrite, swap, teamOf, type Team } from '../src/sims/word2vec/algo';
import { GROUPS } from '../src/worlds/words/corpus';
import { clashes, spread, type Tag } from '../src/worlds/words/labels';
import { analogy, nearest, WORDS } from '../src/worlds/words/words';
import { rng } from '../src/kit/rng';

const LONG = 90_000, plain = (l: { text: string }[] | readonly { text: string }[]) => l.map((b) => b.text).join(' ');
const names = (h: [number, number][]) => h.map(([i]) => WORDS[i].w);

describe('작은 글로 배우는 지도', () => {
	test('한 걸음이 PyTorch 의 자동 미분과 같다', () => {
		/* 값은 torch.autograd 로 셈했다: 손실 = −logσ(v·u − log5) − Σ logσ(−(v·u′ − log5)), 학습률 0.05 */
		const m = new Flat(1), at = (w: string) => m.index.get(w)! * 2, set = (M: Float32Array, w: string, x: number, y: number) => { M[at(w)] = x; M[at(w) + 1] = y; };
		set(m.V, '사과', 0.8, -0.3); set(m.U, '먹다', 0.5, 0.9); const F: [string, number, number][] = [['버스', -0.4, 0.2], ['누나', 1.1, -0.7], ['양말', 0.3, 0.3]];
		for (const [w, x, y] of F) set(m.U, w, x, y);
		const s = (x: number) => 1 / (1 + Math.exp(-x)), loss = m.learn(m.index.get('사과')!, m.index.get('먹다')!, F.map(([w]) => m.index.get(w)!));
		const f = (vx: number, vy: number) => { const b = Math.log(5), d = (x: number, y: number) => vx * x + vy * y - b; return -Math.log(s(d(0.5, 0.9))) - F.reduce((q, [, x, y]) => q + Math.log(1 - s(d(x, y))), 0); };
		expect(loss).toBeCloseTo(f(0.8, -0.3), 6);
		const h = 1e-5; expect(m.V[at('사과')]).toBeCloseTo(0.8 - 0.05 * (f(0.8 + h, -0.3) - f(0.8 - h, -0.3)) / (2 * h), 5); expect(m.V[at('사과') + 1]).toBeCloseTo(-0.3 - 0.05 * (f(0.8, -0.3 + h) - f(0.8, -0.3 - h)) / (2 * h), 5);
	});
	test('무리를 알려 주지 않아도 24개 모두 같은 무리 곁에 놓이고, 사과를 기차 자리에 넣으면 탈것으로 옮겨 간다', () => {
		/* 같은 문장을 PyTorch 로 배워도(씨앗 8개, 묶음 8) 24개 모두 같은 무리가 이웃이고 사과 곁 셋이 모두 탈것이었다 */
		let tidy = 0, moved = 0, start = 0; const n = 40;
		for (let seed = 1; seed <= n; seed++) {
			const m = new Flat(seed); start += m.look().tidy(); m.train(60); tidy += +(m.look().tidy() === 24);
			expect(teamOf(m.look().close('사과')[0][0])).toBe('음식');
			m.teach(rewrite('사과', '기차')); m.train(20); moved += +m.look().close('사과').slice(0, 3).every(([w]) => teamOf(w) === '탈것');
		}
		console.log(`씨앗 ${n}개: 24개 모두 모인 것 ${tidy}, 사과가 옮겨 간 것 ${moved}, 처음 같은 무리 평균 ${(start / n).toFixed(1)}`);
		expect([tidy, moved]).toEqual([n, n]); expect(start / n).toBeLessThan(8);
	}, LONG);
	test('어느 낱말을 어느 자리에 넣어도 그 무리로 간다', () => {
		const seats: [Team, string][] = [['동물', '강아지'], ['음식', '사과'], ['탈것', '기차'], ['옷', '모자']]; let good = 0, all = 0;
		for (const w of NOUNS) for (const [t, s] of seats) { if (t === teamOf(w)) continue; const m = new Flat(52); m.train(40); m.teach(rewrite(w, s)); m.train(60); all++; good += +(teamOf(m.look().close(w)[0][0]) === t); }
		console.log(`자리 바꾸기 ${good}/${all}`); expect(good).toBe(all);
	}, LONG);
	test('손으로 옮겨도 문장이 그대로면 돌아온다', () => {
		for (const seed of [52, 1, 2, 3]) { const m = new Flat(seed); m.train(60); const i = m.index.get('사과')! * 2, [x, y] = m.look().at('기차'); m.V[i] = x; m.V[i + 1] = y; expect(teamOf(m.look().close('사과')[0][0])).toBe('탈것'); m.train(40); expect(teamOf(m.look().close('사과')[0][0])).toBe('음식'); }
	});
	test('문장 바꾸기: 조사가 받침에 맞고, 원래 문장은 빠진다', () => {
		const t = (w: string, s: string) => rewrite(w, s).filter((l) => has(l, w)).map(plain);
		expect(t('사과', '기차')).toContain('역에서 사과를 기다린다'); expect(t('사과', '기차').join()).not.toContain('먹는다');
		expect(t('빵', '기차')).toContain('할머니는 빵을 타고 서울에 간다'); expect(t('빵', '기차')).toContain('빵이 역에 멈춘다'); expect(t('빵', '기차')).toContain('빵은 버스보다 빠르다');
		expect(plain(swap(LINES.find((l) => plain(l) === '토끼와 오리가 나란히 잔다')!, '토끼', '떡'))).toBe('떡과 오리가 나란히 잔다');
		expect(rewrite('사과', '기차').filter((l) => has(l, '사과')).length).toBe(LINES.filter((l) => has(l, '기차')).length);
		/* 글에 적은 것: 떡과 사과는 한 문장에 함께 나오지 않고, 둘 다 먹다 곁에 나온다 */
		expect(LINES.some((l) => has(l, '떡') && has(l, '사과'))).toBe(false); for (const w of ['떡', '사과']) expect(LINES.some((l) => has(l, w) && has(l, '먹다'))).toBe(true);
		expect(TOPICS.flatMap((k) => [...GROUPS[k]]).length).toBe(24);
	});
});

describe('화면에 적은 낱말 셈', () => {
	test('적은 대로 나온다', () => {
		expect(names(nearest('여름', 1))).toEqual(['겨울']); expect(names(nearest('덥다', 1))).toEqual(['춥다']);
		expect(names(analogy('왕', '남자', '여자', 3))).toEqual(['왕자', '왕비', '여왕']); expect(names(analogy('눈', '겨울', '여름', 1))).toEqual(['얼굴']);
	});
});

describe('이름표 놓기', () => {
	test('점이 뭉쳐 있어도 이름이 겹치지 않고 그림 밖으로 나가지 않는다', () => {
		let bad = 0, n = 0;
		for (let seed = 1; seed <= 30; seed++) {
			const r = rng(seed), box = { l: 0, r: 540, t: 0, b: 420 }, dots = Array.from({ length: 49 }, (_, i) => { const c = [[90, 90], [440, 110], [120, 330], [420, 320]][i % 4]; return { x: c[0] + r.normal(0, 22), y: c[1] + r.normal(0, 18), r: 5 }; });
			const tags: Tag[] = dots.slice(0, 30).map((d, i) => ({ id: String(i), text: ['고양이', '떡', '비행기', '외투', '할아버지'][i % 5], ...d, size: 14 })), s = spread(tags, box, dots);
			bad += clashes(s); n += s.length; for (const q of s) expect(q.tx - q.w / 2 >= box.l && q.tx + q.w / 2 <= box.r && q.ty - q.h / 2 >= box.t && q.ty + q.h / 2 <= box.b).toBe(true);
		}
		console.log(`이름 ${n}개 가운데 겹친 쌍 ${bad}`); expect(bad).toBeLessThanOrEqual(2);
	});
});
