import { describe, expect, it } from 'vitest';
import { CASES, CLUES, chain, holds, remaining, verdicts } from '../src/sims/logic/algo';

/* 바깥 기준: SymPy 1.14 의 satisfiable 로 구한 값. 단서 다섯 개를 켜고 끄는 32가지마다 [남은 경우의 수, 사람마다의 결론].
   y 는 ‘먹지 않았다’를 더하면 풀 수 없다(반드시 먹었다), n 은 그 반대, ? 는 둘 다 풀 수 있다, x 는 처음부터 풀 수 없다. */
const SYMPY: [number, string][] = [
	[16, '????'], [12, '????'], [12, '????'], [8, '????'], [12, '????'], [9, '????'], [8, '????'], [5, '????'],
	[8, '???n'], [6, '???n'], [6, '???n'], [4, '???n'], [4, '??yn'], [3, '??yn'], [2, '?nyn'], [1, 'nnyn'],
	[8, 'y???'], [4, 'yy??'], [6, 'y???'], [2, 'yyn?'], [6, 'y???'], [3, 'yy??'], [4, 'y???'], [1, 'yyny'],
	[4, 'y??n'], [2, 'yy?n'], [3, 'y??n'], [1, 'yynn'], [2, 'y?yn'], [1, 'yyyn'], [1, 'ynyn'], [0, 'xxxx']
];
const ON = SYMPY.map((_, mask) => CLUES.map((_, i) => i).filter((i) => (mask >> i) & 1));
const LETTER = { yes: 'y', no: 'n', unknown: '?', none: 'x' } as const;

describe('논리 추론', () => {
	it('열여섯 경우는 모두 다르다', () => {
		expect(new Set(CASES.map((c) => c.join())).size).toBe(16);
	});
	it('문장의 뜻과 식이 같다', () => {
		for (const c of CASES) {
			const [min, jun, seo, dow] = c;
			expect(holds(0, c)).toBe(min ? jun : true);
			expect(holds(1, c)).toBe(!(jun && seo));
			expect(holds(2, c)).toBe(seo || dow);
			expect(holds(3, c)).toBe(!dow);
			expect(holds(4, c)).toBe(min);
		}
	});
	it('단서를 켜는 32가지 모두에서 SymPy 와 같은 결론을 낸다', () => {
		ON.forEach((on, i) => {
			const left = remaining(on);
			expect([left.length, verdicts(left).map((v) => LETTER[v]).join('')]).toEqual(SYMPY[i]);
		});
	});
	it('단서를 이어 가며 알아낸 것은 경우를 모두 따진 결론과 같다', () => {
		for (const on of ON) {
			const left = remaining(on), v = verdicts(left), steps = chain(on);
			expect(steps.some((s) => !s.fact)).toBe(left.length === 0);
			if (!left.length) continue;
			expect(steps.length).toBe(v.filter((x) => x !== 'unknown').length);
			for (const s of steps) expect(v[s.fact![0]]).toBe(s.fact![1] ? 'yes' : 'no');
		}
	});
	it('어느 네 단서를 켜도 한 가지가 남고, 다섯을 모두 켜면 남는 것이 없다', () => {
		for (const on of ON) if (on.length === 4) expect(remaining(on).length).toBe(1);
		expect(remaining([0, 1, 2, 3, 4])).toEqual([]);
	});
	it('단서를 더 켜서 경우가 늘어나는 일은 없다', () => {
		for (const on of ON) for (let i = 0; i < CLUES.length; i++) if (!on.includes(i)) expect(remaining([...on, i]).length).toBeLessThanOrEqual(remaining(on).length);
	});
});
