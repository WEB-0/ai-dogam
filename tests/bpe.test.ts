/* BPE 토크나이저. 기준값은 tools/train/bpe_ref.py 가 Hugging Face tokenizers 로 만들었다 */
import { describe, expect, test, vi } from 'vitest';
import ref from './bpe.ref.json';
import { STORIES } from '../src/worlds/story/corpus.ts';
import { atoms, cells, cut, hex, learn, left, show, split, tally, trace, type Unit } from '../src/sims/bpe/algo.ts';

vi.setConfig({ testTimeout: 60_000 }); // 여러 시험이 함께 돌면 느려진다
const WORDS = tally(STORIES.map((s) => s.text)), name = (p: string, u: Unit) => (u === 'char' ? p : p.split('').map(hex).join(''));
const BOOK = { char: learn(WORDS, 'char', 600), byte: learn(WORDS, 'byte', 600) };

test('낱말 나누기', () => {
	expect([WORDS.size, [...WORDS.values()].reduce((a, b) => a + b, 0)]).toEqual([ref.words, ref.tokens]);
	expect(split('우산을 폈다. 정말?!').map((w) => w.word)).toEqual(['우산을', '폈다', '.', '정말', '?!']);
	expect(split('우산을 폈다. 정말?!').map((w) => w.space)).toEqual([false, true, false, true, false]);
	expect(split('  ')).toEqual([]);
});
describe.each(['char', 'byte'] as const)('%s', (u) => {
	const book = BOOK[u], want = ref[u];
	test('Hugging Face tokenizers 와 합친 차례 600번이 모두 같다', () => {
		expect(book.merges.map((m) => [name(m.a, u), name(m.b, u)])).toEqual(want.merges);
		expect(book.total[600]).toBe(want.total);
	});
	test('새 낱말을 자른 결과가 같다', () => {
		for (const [w, p] of Object.entries(want.cut)) expect(cut(w, book, 600).map((x) => name(x, u)), w).toEqual(p);
		expect(Object.keys(want.cut).length).toBeGreaterThan(30);
	});
	test('한 번 합칠 때마다 그 짝이 나온 만큼 조각이 준다', () => {
		book.merges.forEach((m, k) => expect(book.total[k] - book.total[k + 1]).toBe(m.n));
		for (const n of [0, 1, 37, 600]) for (const [w, v] of WORDS) { expect(v).toBe(book.words.get(w)!.n); expect(left(book.words.get(w)!, n)).toBe(cut(w, book, n).length); }
	});
	test('순위는 큰 것부터이고, 합쳐진 짝은 다시 나오지 않는다', () => {
		book.next.forEach((top) => { for (let i = 1; i < top.length; i++) expect(top[i - 1].n).toBeGreaterThanOrEqual(top[i].n); });
		expect(new Set(book.merges.map((m) => m.a + '\0' + m.b)).size).toBe(600);
	});
	test('조각을 이으면 처음 낱말이고, 화면의 칸도 그렇다', () => {
		for (const w of ['펭귄이', '우산처럼', 'umbrella', '있었다', 'ㅋㅋㅋ', '🙂']) for (const n of [0, 20, 200, 600]) {
			const p = cut(w, book, n), c = cells(w, p, u);
			expect(p.join('')).toBe(atoms(w, u).join('')); expect(c.filter((x) => x.head).length).toBe(p.length); expect(c.filter((x) => x.tail).length).toBe(p.length);
			expect(c.filter((x) => !x.gone && !x.hex).map((x) => x.text).join('')).toBe(u === 'char' ? w : c.filter((x) => !x.gone && !x.hex).map((x) => x.text).join(''));
		}
	});
});
test('화면의 글에 쓴 사실', () => {
	const { char, byte } = BOOK, at = (a: string, b: string) => char.merges.findIndex((m) => m.a === a && m.b === b) + 1, read = (t: string, u: 'char' | 'byte', n: number) => split(t).map((w) => cut(w.word, BOOK[u], n).map((p) => show(p, u)));
	expect([char.merges[0], char.merges[1]]).toMatchObject([{ a: '었', b: '다', n: 367 }, { a: '이', b: '는', n: 215 }]);
	expect([at('우', '산'), char.total[0], char.total[600]]).toEqual([73, 14840, 6860]);
	/* 세 글자 낱말: 자주 나온 무리일수록 빨리 한 조각이 된다 */
	const g = [[], [], [], []] as number[][];
	for (const [w, v] of char.words) if ([...w].length === 3) g[v.n >= 10 ? 0 : v.n >= 4 ? 1 : v.n >= 2 ? 2 : 3].push(left(v, 600));
	expect(g.map((x) => x.length)).toEqual([51, 115, 115, 86]); expect(g.map((x) => +(x.reduce((a, b) => a + b, 0) / x.length).toFixed(1))).toEqual([1, 1, 2.1, 2.4]);
	/* 해 보기 네 가지 */
	expect(read('티라노사우루스가 롤러코스터를 탔다.', 'char', 600)).toEqual([[...'티라노사우루스가'], [...'롤러코스터를'], ['탔다'], ['.']]); expect(WORDS.get('탔다')).toBe(6);
	expect(read('우산을 우산이 우산도 우산처럼', 'char', 600)).toEqual([['우산을'], ['우산이'], ['우산', '도'], ['우산', '처', '럼']]);
	expect(read('Doyun has an umbrella.', 'char', 600).flat().join('')).toBe('Doyunhasanumbrella.'); expect(read('Doyun has an umbrella.', 'char', 600).flat().length).toBe(19);
	expect(read('냉장고', 'byte', 200)[0].slice(0, 3)).toEqual(['EB', '83', '89']);
	expect(trace('도윤이는', char)).toEqual([{ at: 2, a: '이', b: '는' }, { at: 18, a: '도', b: '윤' }, { at: 32, a: '도윤', b: '이는' }]); expect(trace('펭', char)).toEqual([]);
	expect(atoms('펭', 'byte').length).toBe(3);
});
test('여기까지만 된다의 말: ‘펭’은 이야기에 없는 글자이고, 바이트는 이야기에 없는 글자도 모두 조각낸다', () => {
	const seen = new Set([...WORDS.keys()].flatMap((w) => [...w]));
	expect([...'펭귄냉'].filter((c) => seen.has(c))).toEqual([]);
	expect(cut('펭', BOOK.byte, 0).map((x) => name(x, 'byte'))).toEqual([...new TextEncoder().encode('펭')].map((b) => b.toString(16).toUpperCase().padStart(2, '0')));
});
