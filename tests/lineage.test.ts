import { describe, expect, it } from 'vitest';
import { byNumber, ENTRIES } from '#data/catalog.ts';
import { ancestors, heirs, lane, LANES, LINKS } from '#data/lineage.ts';

describe('이어진 관계', () => {
	it('없는 번호, 자기 자신, 되풀이된 짝이 없다', () => {
		const seen = new Set<string>();
		for (const [a, b] of LINKS) { expect(byNumber.has(a) && byNumber.has(b) && a !== b, `${a}→${b}`).toBe(true); expect(seen.has(`${a}-${b}`), `${a}→${b}`).toBe(false); seen.add(`${a}-${b}`); }
	});
	it('뒤에 나온 것을 이어받지 않는다', () => { for (const [a, b] of LINKS) expect(byNumber.get(a)!.year, `${a}→${b}`).toBeLessThanOrEqual(byNumber.get(b)!.year); });
	it('돌고 돌아 자기에게 오지 않는다', () => { for (const e of ENTRIES) { expect(ancestors(e.n).has(e.n), String(e.n)).toBe(false); expect(heirs(e.n).has(e.n), String(e.n)).toBe(false); } });
	it('까닭은 한 줄에 들어가고 줄마다 자리가 있다', () => {
		for (const [a, b, why] of LINKS) { expect(why.length, `${a}→${b} ${why}`).toBeLessThanOrEqual(32); expect(/[—!]|다\.$/.test(why), why).toBe(false); }
		for (const e of ENTRIES) expect(LANES[lane(e)], String(e.n)).toBeTruthy();
	});
});
