import { describe, expect, it } from 'vitest';
import { DERIVED, EVERY, RULES, SEEN, infer, knownBy, stuck, survey, trace, type Id } from '../src/sims/expert-system/algo';

/* 바깥 기준: SymPy 1.14. ‘본 것 ∧ 켜 둔 규칙 ∧ 결론의 부정’을 만족하는 경우가 하나도 없으면 그 결론이 따라 나온다.
   규칙을 차례로 켜 보는 셈이 아니라 논리식을 풀어 구했다. [켜 둔 규칙, 192가지 화분마다 글자 하나].
   글자의 번호 − 48 의 여섯 자리가 air root thirst over under mite 차례다. */
const SYMPY: [number[], string][] = [
	[[0, 1, 2, 3, 4, 5], "000100030001000;00000000000100030001000;4444DDDD000100030001000;00000000000100030001000;4444DDDD000100030001000;00000000000100030001000;4444DDDDPPPQPPPSPPPQPPP[PPPPPPPPPPPQPPPSPPPQPPP[TTTTdddd"],
	[[1, 2, 3, 4, 5], "00000000000000000000000000000000000000004444DDDD00000000000000000000000000000000000000004444DDDD00000000000000000000000000000000000000004444DDDDPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPPTTTTdddd"],
	[[0, 2, 3, 4, 5], "00010001000100010000000000010001000100014444DDDD00010001000100010000000000010001000100014444DDDD00010001000100010000000000010001000100014444DDDDPPPQPPPQPPPQPPPQPPPPPPPPPPPQPPPQPPPQPPPQTTTTdddd"],
	[[0, 1, 3, 4, 5], "00010003000100030000000000010003000100034444DDDD00010003000100030000000000010003000100034444DDDD00010003000100030000000000010003000100034444DDDDPPPQPPPSPPPQPPPSPPPPPPPPPPPQPPPSPPPQPPPSTTTTdddd"],
	[[0, 1, 2, 4, 5], "000100030001000;00000000000100030001000;00000000000100030001000;00000000000100030001000;00000000000100030001000;00000000000100030001000;00000000PPPQPPPSPPPQPPP[PPPPPPPPPPPQPPPSPPPQPPP[PPPPPPPP"],
	[[0, 1, 2, 3, 5], "000100030001000;00000000000100030001000;44444444000100030001000;00000000000100030001000;44444444000100030001000;00000000000100030001000;44444444PPPQPPPSPPPQPPP[PPPPPPPPPPPQPPPSPPPQPPP[TTTTTTTT"],
	[[0, 1, 2, 3, 4], "000100030001000;00000000000100030001000;4444DDDD000100030001000;00000000000100030001000;4444DDDD000100030001000;00000000000100030001000;4444DDDD000100030001000;00000000000100030001000;4444DDDD"],
	[[0, 1, 2, 3, 4, 5, 6], "00010003DDDEDDDO0000DDDD00010003DDDEDDDO4444DDDD00010003DDDEDDDO0000DDDD00010003DDDEDDDO4444DDDD00010003DDDEDDDO0000DDDD00010003DDDEDDDO4444DDDDPPPQPPPSdddedddoPPPPddddPPPQPPPSdddedddoTTTTdddd"]
];
const ORDER = ['air', 'root', 'thirst', 'over', 'under', 'mite'] as const;
const WET = ['wet', 'tray', 'yellow', 'droop'] as const, DRY = ['dry', 'tip', 'droop'] as const, SIX = [0, 1, 2, 3, 4, 5];

describe('전문가 시스템', () => {
	it('화분은 192가지이고 젖은 채로 마른 흙은 없다', () => {
		expect(EVERY.length).toBe(192);
		expect(SEEN.length + DERIVED.length).toBe(14);
	});
	it('규칙 묶음 8가지 × 화분 192가지에서 SymPy 와 같은 결론을 낸다', () => {
		for (const [on, code] of SYMPY) {
			const mine = EVERY.map((seen) => { const k = knownBy(seen, infer(seen, on)); return String.fromCharCode(48 + ORDER.reduce((a, c, j) => a + (k.has(c) ? 1 << j : 0), 0)); }).join('');
			expect(mine).toBe(code);
		}
	});
	it('켜진 규칙은 저마다 켜질 때 조건을 다 알고 있었다', () => {
		for (const seen of EVERY) {
			const known = new Set<Id>(seen);
			for (const r of infer(seen, [0, 1, 2, 3, 4, 5, 6])) { for (const c of RULES[r].if) expect(known.has(c)).toBe(true); expect(known.has(RULES[r].then)).toBe(false); known.add(RULES[r].then); }
		}
	});
	it('젖은 화분은 규칙 1, 2, 3을 거쳐 과습에 이르고, 거꾸로 짚으면 3, 2, 1이다', () => {
		const fired = infer(WET, SIX);
		expect(fired).toEqual([0, 1, 2]);
		expect(trace('over', fired)).toEqual([2, 1, 0]);
		expect(infer(DRY, SIX)).toEqual([3, 4]);
		expect(infer(['spot', 'web'], SIX)).toEqual([5]);
	});
	it('사슬에 있는 규칙은 어느 하나만 꺼도 진단이 사라진다', () => {
		for (const [seen, goal] of [[WET, 'over'], [DRY, 'under']] as const)
			for (const r of trace(goal, infer(seen, SIX))) expect(knownBy(seen, infer(seen, SIX.filter((i) => i !== r))).has(goal)).toBe(false);
	});
	it('규칙 2를 끄면 규칙 3이 뿌리가 상했다는 것을 몰라 멈춘다', () => {
		const on = SIX.filter((i) => i !== 1);
		expect(stuck(knownBy(WET, infer(WET, on)), on)).toEqual({ rule: 2, lack: 'root' });
	});
	it('규칙 7을 더하면 젖은 화분에서 서로 어긋나는 두 진단이 함께 나온다', () => {
		const k = knownBy(WET, infer(WET, [...SIX, 6]));
		expect(k.has('over') && k.has('under')).toBe(true);
	});
	it('손으로 센 수와 같다', () => {
		// 과습 8 + 물 부족 16 + 응애 48 − 겹친 것(2 + 4) = 66
		expect(survey(SIX)).toEqual({ told: 66, harm: 0, mute: 126 });
		// 잎이 처진 96가지가 모두 물 부족이 되고, 그 가운데 흙이 젖은 것이 32가지다
		expect(survey([...SIX, 6])).toEqual({ told: 88, harm: 32, mute: 72 });
	});
});
