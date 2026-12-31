/* 158 GPT. 줄여 담은 길목의 모델을 PyTorch 가 낸 점수와 견주고(gpt.ref.json 은 tools/train/story_stages.py), 화면의 글에 쓴 사실을 씨앗 여러 개로 확인한다 */
import { beforeAll, describe, expect, test, vi } from 'vitest';
import { rng } from '#kit/rng.ts';
import ref from './gpt.ref.json';
import { Pen, fresh, loadHeard, loadStage, sentences } from '../src/sims/gpt/algo.ts';
import { FIRST, FIRST_OLD, HOME, HOME_SEED } from '../src/sims/gpt/first.ts';
import { COPY, PATH, SHIPPED } from '../src/sims/gpt/measured.ts';
import { BOS, EOS, MEASURED, begin, decode, encode, glued, kindOf, piece, type Gpt } from '../src/worlds/story/model.ts';
import { STORIES } from '../src/worlds/story/corpus.ts';

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 }); // 여러 시험이 함께 돌면 느려진다
const APPLES = '바구니에 사과가 다섯 개 있었다. 유나는 동생에게 두 개를 주었다. 이제';
let gpts: Gpt[], pens: Pen[], heard: (s: string) => boolean;
beforeAll(async () => { gpts = await Promise.all([0, 1, 2, 3].map(loadStage)); pens = gpts.map((g) => new Pen(g)); heard = await loadHeard(); });
const id = (w: string) => encode(w)[0], best = (q: ArrayLike<number>) => { let k = 0; for (let i = 1; i < q.length; i++) if (q[i] > q[k]) k = i; return k; };
const write = (i: number, prompt: string, seed: number) => { const r = rng(seed * 4 + i), ids = begin(prompt); while (ids.length < 60) { const k = r.weighted(pens[i].next(ids)); ids.push(k); if (k === EOS) break; } return ids; };
const made = (ids: number[], prompt: string) => sentences(ids).filter((s) => s.whole && s.b > begin(prompt).length);

describe('불러온 모델', () => {
	test('줄여 담은 100·400걸음 모델의 점수가 PyTorch 와 같다', () => {
		for (const [i, k] of [[1, '100'], [2, '400']] as const) {
			const { ids, logits } = ref[k], want = new Float32Array(Uint8Array.from(atob(logits), (c) => c.charCodeAt(0)).buffer), got = gpts[i].forward(ids, { last: true }).logits[0];
			expect(got.length).toBe(want.length); expect(Math.max(...got.map((v, j) => Math.abs(v - want[j])))).toBeLessThan(2e-4);
		}
	});
	test('안 배운 이야기의 손실이 걸음마다 줄고, 파이썬이 잰 값과 비슷하다', () => {
		const S = STORIES.filter((s) => !s.seen).map((s) => [...begin(s.text), EOS].slice(0, 64)), loss = gpts.map((g) => { const l = S.flatMap((s) => g.loss(s)); return l.reduce((a, b) => a + b, 0) / l.length; });
		expect(S.length).toBeGreaterThan(20);
		[PATH[0][1], SHIPPED[100][0], SHIPPED[400][0], MEASURED.gpt.loss].forEach((want, i) => expect(Math.abs(loss[i] - want)).toBeLessThan(0.15));
		expect(loss[0]).toBeGreaterThan(Math.log(689) - 0.1); expect([...loss].sort((a, b) => b - a)).toEqual(loss);
	});
	test('배우기 전 모델은 거의 고르게 나눈다', () => {
		for (const seed of [1, 2, 3, 4, 5]) { const q = new Pen(fresh(seed)).next(begin(HOME)); expect(Math.max(...q)).toBeLessThan(0.006); expect(q.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9); }
	});
	test('연필은 앞을 다시 계산하지 않아도 같은 확률을 낸다', () => {
		const ids = write(3, HOME, 11), pen = new Pen(gpts[3]);
		for (const n of [9, 10, 30, 12, 13, ids.length - 1]) { const a = pen.next(ids.slice(0, n)), b = new Pen(gpts[3]).next(ids.slice(0, n)); expect(Math.max(...a.map((v, k) => Math.abs(v - b[k])))).toBeLessThan(1e-6); }
		expect(pen.next([BOS])[BOS]).toBe(0);
	});
});

describe('새 문장 찾기', () => {
	test('배운 문장은 모두 알아보고, 새 문장은 거의 틀리지 않는다', () => {
		expect(ref.heard.every(heard)).toBe(true); expect(ref.fresh.filter(heard).length).toBeLessThan(ref.fresh.length * 0.04);
		for (const s of STORIES.filter((x) => x.seen)) for (const t of sentences(begin(s.text))) expect(heard(t.text)).toBe(true);
	});
	test('문장 나누기', () => {
		const ids = [...begin('우산을 찾았다. 민수는'), EOS], s = sentences(ids);
		expect(s.map((x) => [x.text, x.whole])).toEqual([['우산을 찾았다.', true], ['민수는', false]]); expect(decode(ids.slice(s[1].a, s[1].b))).toBe('민수는');
	});
	test('새 문장이 든 이야기는 네 편에 한 편쯤이다', () => {
		let n = 0;
		for (let s = 1; s <= 200; s++) if (made(write(3, '', s + 100), '').some((x) => !heard(x.text))) n++;
		expect(n / 200).toBeGreaterThan(0.16); expect(n / 200).toBeLessThan(0.36); expect(COPY.fresh / COPY.stories).toBeCloseTo(0.255, 3);
	});
});

describe('화면의 글에 쓴 사실', () => {
	test('처음 화면의 글은 네 모델이 실제로 쓴 것이다', () => {
		FIRST.forEach((ids, i) => expect(write(i, HOME, HOME_SEED)).toEqual([...ids]));
		expect(FIRST.flatMap((ids) => sentences(ids).filter((s) => s.whole && heard(s.text)).map((s) => s.text)).filter((x, i, a) => a.indexOf(x) === i)).toEqual([...FIRST_OLD]);
		expect(piece(FIRST[3][28])).toBe('우산'); expect(pens[3].next(FIRST[3].slice(0, 28))[id('우산')]).toBeCloseTo(0.986, 3); expect(pens[3].near(FIRST[3].slice(0, 28))[id('우산')]).toBeLessThan(0.001);
	});
	test('해 보기: 100걸음 모델은 조사만 안다', () => {
		const ids = write(1, HOME, HOME_SEED), q = pens[1].next(ids.slice(0, 30)), eul = encode('여행을')[1], reul = encode('사과를')[1];
		expect([piece(ids[29]), piece(ids[30])]).toEqual(['여행', '을']); expect(q[eul]).toBeCloseTo(0.504, 3); expect(q[reul]).toBeCloseTo(0.021, 3); expect(best(q)).toBe(eul);
		expect(Math.max(...pens[1].next(ids.slice(0, 29)))).toBeCloseTo(0.023, 3);
	});
	test('해 보기: 장갑으로 바꾸면 막대도 따라 바뀐다. 물건과 이름을 바꾸어도 앞말을 다 보아야 맞힌다', () => {
		const ids = write(3, '서연이는 초록 장갑을 잃어버렸다.', HOME_SEED); expect(piece(ids[28])).toBe('장갑'); expect(pens[3].next(ids.slice(0, 28))[id('장갑')]).toBeCloseTo(0.995, 3); expect(pens[3].near(ids.slice(0, 28))[id('장갑')]).toBeLessThan(0.001);
		let hit = 0, near = 0, n = 0;
		for (const who of ['민수', '도윤이', '유나', '하준이']) for (const w of ['우산', '장갑', '모자', '가방', '연필', '공', '책', '지갑', '인형', '목도리']) for (const at of ['의자 밑에서', '문 뒤에서', '서랍 안에서']) {
			const c = begin(`${who}는 노란 ${w}을 잃어버렸다. 방과 거실을 모두 찾아보았다. 그때 ${who}는 ${at}`.replace(/(모자|목도리)을/, '$1를')); n++; if (best(pens[3].next(c)) === id(w)) hit++; if (best(pens[3].near(c)) === id(w)) near++;
		}
		expect(hit / n).toBeGreaterThan(0.85); expect(near / n).toBeLessThan(0.15);
	});
	test('해 보기: 앞말 없이', () => {
		const ids = write(3, '', 12), S = made(ids, ''); expect(S.filter((s) => !heard(s.text)).map((s) => s.text)).toEqual(['하준이는 엄마와 초록 연을 날렸다.']); expect(S.length).toBe(5); expect(made(write(1, '', 12), '').some((s) => heard(s.text))).toBe(false);
		const q = pens[3].next(ids.slice(0, 12)), five = ['초록', '노란', '하얀', '파란', '빨간'].map((w) => q[id(w)]); expect(piece(ids[12])).toBe('초록'); expect(Math.max(...five)).toBeLessThan(0.125); expect(Math.min(...five)).toBeGreaterThan(0.085);
	});
	test('해 보기: 셈은 틀린다', () => {
		const ids = write(3, APPLES, 3), q = pens[3].next(ids.slice(0, 21)); expect(piece(ids[21])).toBe('네'); expect(best(q)).toBe(id('네')); expect(q[id('네')]).toBeCloseTo(0.369, 3); expect(q[id('세')]).toBeCloseTo(0.292, 3);
		expect(Math.round(MEASURED.gpt.count * 100)).toBe(56);
	});
	test('배운 걸음이 늘수록 받침에 맞는 조사에 확률을 더 준다', () => {
		const pair = [['은', '는'], ['이', '가'], ['을', '를']].map(([a, b]) => [encode('책' + a)[1], encode('사과' + b)[1]] as const), nouns = STORIES.slice(0, 60).flatMap((s) => { const t = begin(s.text); return t.flatMap((k, i) => (i > 1 && pair.some((p) => p.includes(k)) ? [t.slice(0, i + 1)] : [])); }).slice(0, 300);
		const rate = pens.map((p) => { let r = 0; for (const t of nouns) { const k = t[t.length - 1], [a, b] = pair.find((x) => x.includes(k as never))!, q = p.next(t.slice(0, -1)); r += q[k] / (q[a] + q[b]); } return r / nouns.length; });
		expect(rate[0]).toBeGreaterThan(0.4); expect(rate[0]).toBeLessThan(0.6); expect(rate[1]).toBeGreaterThan(0.88); expect(rate[3]).toBeGreaterThan(0.999); expect(glued(pair[0][0])).toBe(true); expect(kindOf(pair[0][0])).toBe('조사');
	});
});
