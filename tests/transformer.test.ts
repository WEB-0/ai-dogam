import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import ref from './transformer.ref.json';
import { full, guess, HEADS, heads, ids, LAYERS, LEVELS, look, PARTS, text, WHAT, WHO, without, type Tale } from '../src/sims/transformer/algo';
import { begin, Gpt, tokenize } from '../src/worlds/story/model';
import { unpack, type Packed } from '../src/kit/nn';

const gpt = new Gpt(unpack(JSON.parse(readFileSync('src/worlds/story/gpt.json', 'utf8')) as Packed), 4);
const every = Array.from({ length: LAYERS * HEADS }, (_, i) => [Math.floor(i / HEADS), i % HEADS] as [number, number]);

describe('반 층마다 읽은 값이 PyTorch 와 같다', () => {
	test.each(ref.map((r) => [`${r.text} | 머리 ${r.off.length}개, 계산 ${r.no.length}개 끔`, r] as const))('%s', (_, r) => {
		const w = begin(r.text), v = look(gpt, w, without(r.off as [number, number][], r.no)), at = w.length - 1;
		[at, 3].forEach((t, k) => { for (let level = 0; level < LEVELS; level++) guess(gpt, v, level, t).forEach((g, i) => { const [, p] = r.top[k * LEVELS + level][i]; expect(Math.abs(g.p - p)).toBeLessThan(5e-4); if (i === 0 && p > 0.3) expect(g.id).toBe(r.top[k * LEVELS + level][0][0]); }); });
		every.forEach(([l, h], i) => r.attn[i].forEach((a, j) => expect(Math.abs(v.attn[l][h][at][j] - a)).toBeLessThan(2e-3)));
	});
});

const top = (tale: Tale, who: string, what: string, parts = full(), level = LEVELS - 1) => { const w = ids(tale, who, what); return guess(gpt, look(gpt, w, parts), level, w.length - 1); };

test('마지막 높이는 모델의 답과 같고, 첫 높이는 자기 낱말이다', () => {
	const w = ids('night', '서아', '쿠키'), z = gpt.forward(w).logits.at(-1)!, v = look(gpt, w, full());
	expect(guess(gpt, v, LEVELS - 1, w.length - 1, 1)[0].id).toBe(z.indexOf(Math.max(...z)));
	expect(guess(gpt, v, 0, w.length - 1)[0].text).toBe('되자');
	expect(tokenize(text('night', '서아', '쿠키')).length).toBe(11);
});

test('이름은 2층 4번 머리가 가져온다. 다른 머리는 하나씩 꺼도 답이 그대로다', () => {
	for (const who of WHO) for (const what of WHAT.night) {
		expect(top('night', who, what)[0]).toMatchObject({ text: who });
		expect(top('night', who, what, full(), 2)[0].text).toBe('할아버지');
		expect(top('night', who, what, full(), 3)[0].text).toBe(who);
		for (const [l, h] of every) { const g = top('night', who, what, without([[l, h]]), LEVELS - 1); if (l === 1 && h === 3) { expect(g[0].text).not.toBe(who); expect(g[0].p).toBeLessThan(0.25); } else { expect(g[0].text).toBe(who); expect(g[0].p).toBeGreaterThan(0.97); } }
		const rest = without(every.filter(([l, h]) => l > 0 && !(l === 1 && h === 3)));
		expect(heads(rest).length).toBe(7);
		expect(top('night', who, what, rest)[0].p).toBeGreaterThan(0.98);
		expect(top('night', who, what, without([], [0]))[0].text).not.toBe(who);
	}
});

test('어텐션을 모두 끄면 앞의 낱말을 바꿔도 이 자리의 값이 조금도 달라지지 않는다', () => {
	const none = without(every), end = (tale: Tale, who: string, what: string) => { const w = ids(tale, who, what), v = look(gpt, w, none); return v.flow.map((f) => Array.from(f.slice(-v.d))); };
	for (const tale of ['night', 'home'] as Tale[]) { const a = end(tale, WHO[0], WHAT[tale][0]); for (const who of WHO) for (const what of WHAT[tale]) expect(end(tale, who, what)).toEqual(a); }
	const w = ids('night', '서아', '쿠키'), a = look(gpt, w, full()), b = look(gpt, ids('night', '민수', '쿠키'), full());
	expect(Math.max(...a.flow[3].slice(-80).map((v, i) => Math.abs(v - b.flow[3][b.flow[3].length - 80 + i])))).toBeGreaterThan(0.1);
});

test('글에 쓴 사실: 읽기 전에는 어느 자리나 자기 낱말이 나오고, 어텐션을 모두 끄면 유나 11%이다', () => {
	for (const tale of ['night', 'home'] as Tale[]) for (const who of WHO) for (const what of WHAT[tale]) { const w = ids(tale, who, what), v = look(gpt, w, full()); w.forEach((id, t) => expect(guess(gpt, v, 0, t, 1)[0].id).toBe(id)); }
	for (const who of WHO) { const g = top('night', who, WHAT.night[0], without(every))[0]; expect(g.text).toBe('유나'); expect(Math.round(g.p * 100)).toBe(11); }
});

test('부품을 빼고 배운 값은 세 번씩이고, 글에 쓴 차이가 난다', () => {
	const of = (name: string) => PARTS.find((p) => p.name === name)!, avg = (a: readonly number[]) => a.reduce((x, y) => x + y, 0) / a.length, all = of('그대로');
	for (const p of PARTS) { expect(p.easy).toHaveLength(3); expect(p.story).toHaveLength(3); if (p.name !== '어텐션 빼기') expect(avg(p.easy)).toBe(1); }
	of('계산 빼기').story.forEach((v, i) => expect(all.story[i] - v).toBeGreaterThan(0.01));
	for (const n of ['어텐션 빼기', '정규화 빼기', '지름길 빼기']) expect(avg(all.story) - avg(of(n).story)).toBeGreaterThan(0.1);
});

test('물건은 층을 지나며 천천히 정해지기도 한다', () => {
	expect(top('home', '서아', '빵')[0].text).toBe('빵');
	expect(top('home', '서아', '사과')[0].text).toBe('사과');
	expect(top('home', '서아', '사과', full(), 5)[0].text).toBe('밤');
	expect(top('home', '서아', '빵', full(), 3)[0].text).toBe('빵');
});
