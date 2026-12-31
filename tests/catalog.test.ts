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
	console.log(CHAPTERS.map((c) => `${c.n}장 ${c.title} (${c.sections.reduce((s, q) => s + q.items.length, 0)})`).join('\n'));
	const ends = new Map<string, number>(); for (const e of ENTRIES) { const m = e.question.replace(/\?$/, '').slice(-5); ends.set(m, (ends.get(m) ?? 0) + 1); }
	console.log([...ends].sort((a, b) => b[1] - a[1]).slice(0, 8), '가장 긴 질문', Math.max(...ENTRIES.map((e) => e.question.length)));
});
