import { expect, test } from 'vitest';
import { CHAPTERS, ENTRIES, PARTS, STARTER } from '../src/data/catalog';

test('1–175번이 빠짐없이 한 번씩만 나온다', () => {
	expect(ENTRIES.length).toBe(175);
	expect(ENTRIES.map((e) => e.n).sort((a, b) => a - b)).toEqual(Array.from({ length: 175 }, (_, i) => i + 1));
	expect(new Set(ENTRIES.map((e) => e.slug)).size).toBe(175);
	expect(new Set(ENTRIES.map((e) => e.question)).size).toBe(175);
	for (const e of ENTRIES) { expect(e.slug).toMatch(/^[a-z0-9-]+$/); expect(e.question.length).toBeGreaterThan(8); expect(e.year).toBeGreaterThan(1700); expect(e.full?.[1], `${e.n} 정식 이름`).toBeTruthy(); }
	expect(STARTER.length).toBe(19);
	for (const c of CHAPTERS) expect(PARTS[c.part]).toBeTruthy();
	/* 장은 차례대로 번호가 붙고, 대분류는 뒤섞이지 않으며, 이름은 겹치지 않는다. 묶음이 하나뿐이면 장과 같은 이름이라 목차에 한 번만 나온다 */
	expect(CHAPTERS.map((c) => c.n)).toEqual(CHAPTERS.map((_, i) => i + 1));
	expect(CHAPTERS.map((c) => c.part)).toEqual(CHAPTERS.map((c) => c.part).sort((a, b) => a - b));
	for (const key of ['title', 'slug'] as const) expect(new Set(CHAPTERS.map((c) => c[key])).size).toBe(CHAPTERS.length);
	const secs = CHAPTERS.flatMap((c) => c.sections.map((s) => s.title)); expect(new Set(secs).size).toBe(secs.length);
	for (const c of CHAPTERS) expect(c.sections.length === 1 ? c.sections[0].title === c.title : c.sections.every((s) => s.title !== c.title), c.title).toBe(true);
	console.log(CHAPTERS.map((c) => `${c.n}장 ${c.title} (${c.sections.reduce((s, q) => s + q.items.length, 0)})`).join('\n'));
	const ends = new Map<string, number>(); for (const e of ENTRIES) { const m = e.question.replace(/\?$/, '').slice(-5); ends.set(m, (ends.get(m) ?? 0) + 1); }
	console.log([...ends].sort((a, b) => b[1] - a[1]).slice(0, 8), '가장 긴 질문', Math.max(...ENTRIES.map((e) => e.question.length)));
});
