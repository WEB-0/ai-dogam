/* ‘세어서 알아내기’ 묶음. 기준값은 tools/train/counts_ref.py 가 scikit-learn 과 따로 짠 셈으로 만들었다 */
import { describe, expect, it } from 'vitest';
import ref from './counts.ref.json';
import { STORIES } from '../src/worlds/story/corpus.ts';
import { PASSAGES, chunks, keysOf, nameOf, words } from '../src/worlds/counts/texts.ts';
import { count, flat, rare, rareSk, replace, search, tally, weigh } from '../src/sims/tf-idf/algo.ts';

const KEYS = PASSAGES.map(keysOf);
it('기준값을 만든 뒤로 이야기 묶음이 바뀌지 않았다 (바뀌었으면 counts_ref.py 를 다시 돌린다)', () => {
	expect(STORIES.reduce((s, d) => s + d.text.length, 0)).toBe(ref.chars);
});

describe('낱말 나누기', () => {
	it('조사를 떼고, 모양만 다른 조사는 하나로 센다', () => {
		expect(words('우산은 친구가, 비는 하늘이.').map((w) => w.key)).toEqual(['우산', '##는', '친구', '##가', '비', '##는', '하늘', '##가', '##.']);
		expect([nameOf('##는'), nameOf('##에'), nameOf('우산')]).toEqual(['은·는', '에', '우산']);
	});
	it('떼지 않으면 우산을, 우산이, 우산은 서로 다른 낱말이다', () => {
		expect(keysOf(chunks('우산을 폈다. 우산이 없다.'))).toEqual(['우산을', '폈다', '우산이', '없다']);
	});
	it('본문을 다시 이으면 처음 글과 같다', () => {
		PASSAGES.forEach((p, i) => expect(p.map((w, k) => (k && !w.glue ? ' ' : '') + w.text).join('')).toBe(STORIES[i].text));
	});
});

describe('TF-IDF', () => {
	const c = count(KEYS);
	it('scikit-learn 과 낱말 수, 횟수가 같다', () => {
		expect(c.df.size).toBe(ref.tfidf.words);
		expect(KEYS.flat().length).toBe(ref.tfidf.tokens);
	});
	it.each(Object.entries(ref.tfidf.story))('이야기 %s: 횟수와 점수가 scikit-learn 과 같다', (i, want) => {
		const tf = c.docs[+i], a = weigh(c, tf, rare), b = weigh(c, tf, rareSk), l = Math.hypot(...b.values());
		expect(tf.size).toBe(Object.keys(want).length);
		for (const [w, [n, plain, usual]] of Object.entries(want) as [string, number[]][]) {
			expect(tf.get(w)).toBe(n);
			expect(a.get(w)).toBeCloseTo(plain, 8);
			expect(b.get(w)! / l).toBeCloseTo(usual, 8);
		}
	});
	it.each(Object.entries(ref.tfidf.search))('찾기 “%s”: 순위와 점수가 scikit-learn 과 같다', (q, want) => {
		for (const [rule, list] of [[flat, want.count], [rare, want.plain], [rareSk, want.sklearn]] as const) {
			const got = search(c, keysOf(words(q)), rule).slice(0, list.length);
			got.forEach((g, k) => { expect(g.score).toBeCloseTo(list[k][1], 7); });
			expect(got.map((g) => g.i)).toEqual(list.map((l) => l[0]));
		}
	});
	it('모든 글에 나오는 말은 몇 번을 나와도 0점이다', () => {
		expect(c.df.get('##는')).toBe(200);
		for (const tf of c.docs) expect(weigh(c, tf, rare).get('##는')).toBe(0);
	});
	it('글 하나를 바꾸면 처음부터 다시 센 것과 같다', () => {
		const next = keysOf(words(STORIES[0].text.replace('가방에서', '가빵에서'))), a = replace(c, 0, next), b = count(KEYS.map((k, i) => (i ? k : next)));
		expect([...a.df].sort()).toEqual([...b.df].sort());
		expect(a.docs[0]).toEqual(tally(next));
		expect(a.df.get('가빵')).toBe(1);
	});
});
