import { expect, test } from 'vitest';
import { chance, read, tally, together, type Mail } from '../src/sims/naive-bayes/algo';
import { TEXTS, WORDS } from '../src/sims/naive-bayes/texts';

const T = tally(TEXTS, WORDS.length), PRIOR = 24 / 60;
const at = (...w: string[]) => w.map((x) => { const k = (WORDS as readonly string[]).indexOf(x); expect(k).toBeGreaterThanOrEqual(0); return k; });
const last = (w: string[], prior = PRIOR, add = 1) => (w.length ? read(T, at(...w), prior, add).at(-1)!.after : prior);

/* 바깥 기준: scikit-learn 1.10 의 MultinomialNB(alpha, class_prior).predict_proba 를 같은 60통으로 학습해 얻은 값 */
const C = [['무료'], ['무료', '쿠폰'], ['무료', '쿠폰', '링크'], ['당첨'], ['경품', '당첨'], ['축하', '경품', '당첨'], ['엄마'], ['엄마', '링크'], ['대출', '숙제'], ['무료', '쿠폰', '링크', '엄마', '숙제', '내일'], ['지금', '오늘', '전화'], ['무료', '쿠폰', '링크', '할인', '대출', '상담', '축하', '경품'], []];
const SK: [prior: number, alpha: number, p: number[]][] = [
	[0.4, 1, [0.7321911632100992, 0.9276093074099335, 0.9868544745662048, 0.7321911632100992, 0.9181146000139245, 0.9787149361042703, 0.2265625, 0.6318320123211002, 0.40704216831024276, 0.339771223327031, 0.22238698936608378, 0.9999945294639042, 0.4]],
	[0.4, 0.5, [0.7754516776598797, 0.9537912401361824, 0.9936415058627805, 0.7754516776598797, 0.9470585629496722, 0.9893236914753316, 0.20988900100908167, 0.6679027773489491, 0.41128531847337446, 0.22026003144493964, 0.19719050907015917, 0.9999996154054458, 0.4]],
	[0.1, 1, [0.313030069390902, 0.6810873738670181, 0.9259912658806707, 0.313030069390902, 0.651409828291411, 0.8845738784841253, 0.04654895666131626, 0.22241028217808698, 0.1026642658772545, 0.0789955492168338, 0.04549591442566442, 0.9999671776811975, 0.1]],
	[0.8, 1, [0.9425420777713291, 0.9871603236840343, 0.9977848125923607, 0.9425420777713291, 0.9853529504068629, 0.9963884289163115, 0.6373626373626374, 0.9114802070068007, 0.8046403157328231, 0.7553671821912019, 0.6318006803187981, 0.9999990882398286, 0.8]]
];
test('scikit-learn 의 MultinomialNB 와 확률이 같다', () => {
	for (const [prior, alpha, ps] of SK) C.forEach((w, i) => expect(Math.abs(last(w, prior, alpha) - ps[i])).toBeLessThan(1e-12));
});
test('지어낸 60통: 스팸 24통, 보통 36통이고 한 문자에 같은 낱말은 한 번만 나온다', () => {
	expect([T.mSpam, T.mPlain]).toEqual([24, 36]);
	for (const t of TEXTS) { const u = t.word.filter((k) => k >= 0); expect(new Set(u).size).toBe(u.length); expect(u.length).toBeGreaterThan(0); }
	WORDS.forEach((_, k) => expect(T.spam[k] + T.plain[k]).toBeGreaterThanOrEqual(3));
});
test('‘축하’, ‘경품’, ‘당첨’은 늘 함께 나오는데 넣을 때마다 확률이 오른다', () => {
	const [a, b, c] = at('축하', '경품', '당첨');
	for (const t of TEXTS) expect(new Set([a, b, c].map((k) => t.word.includes(k))).size).toBe(1);
	expect(together(TEXTS, [c])).toEqual({ all: 7, spam: 6 });
	expect(together(TEXTS, [a, b, c])).toEqual({ all: 7, spam: 6 });
	expect(read(T, [c, a, b], PRIOR, 1).map((s) => Math.round(100 * s.after))).toEqual([73, 92, 98]);
});
test('곱하는 차례를 바꿔도 끝의 답은 같다', () => {
	const w = ['무료', '쿠폰', '링크', '엄마', '숙제', '내일'];
	expect(last([...w].reverse())).toBeCloseTo(last(w), 12);
	expect(last(w)).toBeLessThan(0.5); // 다정한 낱말 셋이 스팸 단서 셋을 이긴다
	expect(last(w.slice(0, 3))).toBeGreaterThan(0.98);
});
test('1을 더하지 않으면 한 번도 못 본 낱말 하나가 답을 0%로 만들고, 서로 어긋나면 답이 없다', () => {
	expect(last(['무료', '쿠폰', '링크', '숙제'], PRIOR, 0)).toBe(0);
	expect(last(['대출'], PRIOR, 0)).toBe(1);
	expect(last(['대출', '숙제'], PRIOR, 0)).toBeNaN();
	expect(last(['무료', '쿠폰', '링크', '숙제'])).toBeGreaterThan(0.9);
	expect(chance(T, at('숙제')[0], 0)[0]).toBe(0);
});
/* 바깥 기준: 식을 거치지 않고, 낱말이 정말로 서로 상관없는 문자를 많이 만들어 직접 센다 */
test('낱말이 정말 서로 상관없으면 곱해서 얻은 확률이 실제 비율과 맞는다', () => {
	const S = [0.5, 0.3, 0.2], P = [0.2, 0.2, 0.6]; // 낱말 셋이 스팸과 보통에서 나올 확률
	let seed = 7; const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
	const pick = (w: number[]) => { let u = next(); for (let i = 0; i < 3; i++) { u -= w[i]; if (u < 0) return i; } return 2; };
	const mails: Mail[] = Array.from({ length: 60000 }, () => { const spam = next() < 0.4; return { spam, word: [0, 1, 2].map(() => pick(spam ? S : P)) }; });
	const t = tally(mails, 3);
	for (const w of [[0, 0, 1], [0, 1, 2], [2, 2, 2]]) {
		const same = mails.filter((m) => m.word.every((k, i) => k === w[i])), real = same.filter((m) => m.spam).length / same.length;
		expect(Math.abs(read(t, w, t.mSpam / mails.length, 1).at(-1)!.after - real)).toBeLessThan(0.02);
	}
});
