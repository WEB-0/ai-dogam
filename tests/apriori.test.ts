import { describe, expect, it } from 'vitest';
import { rng } from '../src/kit/rng';
import { ALL, apriori, count, has, rule, SETS, SLIPS } from '../src/sims/apriori/algo';

/** 물건 이름 첫 글자로 묶음을 적는다 */
const set = (t: string) => [...t].reduce((s, c) => s | (1 << '빵우라김물'.indexOf(c)), 0);

describe('연관 규칙', () => {
	it('어떤 영수증이든 묶음을 모두 세어 본 결과와 같다', () => {
		for (let seed = 0; seed < 300; seed++) {
			const r = rng(seed);
			const p = 0.2 + 0.7 * r.next();
			const slips = Array.from({ length: 12 }, () => [0, 1, 2, 3, 4].reduce((s, i) => s | (r.next() < p ? 1 << i : 0), 0));
			for (let min = 1; min <= 12; min++) {
				const { looks, skipped } = apriori(slips, min);
				const found = looks.filter((l) => l.ok).map((l) => l.s).sort((a, b) => a - b);
				const truth = Array.from({ length: ALL }, (_, i) => i + 1).filter((s) => slips.filter((t) => (t & s) === s).length >= min);
				expect(found).toEqual(truth);
				// 센 것과 건너뛴 것을 더하면 31가지이고, 건너뛴 것에는 놓친 묶음이 없다
				expect(looks.length + skipped.length).toBe(ALL);
				for (const s of skipped) expect(count(slips, s)).toBeLessThan(min);
			}
		}
	});

	it('물건을 더 얹은 묶음이 더 많이 나오는 일은 없다', () => {
		for (const a of SETS) for (const b of SETS) if (has(b, a)) expect(count(SLIPS, b)).toBeLessThanOrEqual(count(SLIPS, a));
	});

	/* 파이썬 mlxtend 0.25 의 apriori 와 association_rules 로 얻은 값 */
	it('쪽에 나오는 영수증 12장의 결과가 mlxtend 와 같다', () => {
		const text = (min: number) => apriori(SLIPS, min).looks.filter((l) => l.ok).map((l) => [...'빵우라김물'].filter((c) => l.s & set(c)).join('') + l.n).sort();
		expect(text(3)).toEqual(['김4', '김물3', '라5', '라김3', '라물4', '물10', '빵6', '빵물5', '빵우5', '빵우물4', '우6', '우물5']);
		expect(text(5)).toEqual(['라5', '물10', '빵6', '빵물5', '빵우5', '우6', '우물5']);
		expect([1, 2, 3, 4, 5, 6, 7].map((m) => text(m).length)).toEqual([19, 15, 12, 10, 7, 3, 1]);
		for (const [a, b, conf, lift] of [['빵', '우', 5 / 6, 1.666667], ['빵', '물', 5 / 6, 1], ['라', '김', 0.6, 1.8], ['라', '물', 0.8, 0.96], ['김', '라', 0.75, 1.8], ['물', '김', 0.3, 0.9]] as const) {
			const r = rule(SLIPS, set(a), set(b));
			expect(r.conf).toBeCloseTo(conf, 6);
			expect(r.lift).toBeCloseTo(lift, 5);
		}
	});

	it('글에 적은 숫자: 3번이면 17가지를 세고 14가지를 건너뛰며, 5번이면 12가지만 센다', () => {
		expect([1, 2, 3, 4, 5, 6, 7].map((m) => apriori(SLIPS, m).looks.length)).toEqual([21, 18, 17, 16, 12, 8, 5]);
		expect(apriori(SLIPS, 3).skipped.length).toBe(14);
		expect(apriori(SLIPS.map(() => ALL), 3).looks.length).toBe(31);
		expect(2 ** 20 - 1).toBeGreaterThan(1e6);
	});
});
