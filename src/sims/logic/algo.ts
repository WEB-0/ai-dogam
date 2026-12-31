/* 네 사람이 과자를 먹었는지 안 먹었는지에 따른 열여섯 경우를 모두 늘어놓고, 단서와 어긋나는 경우를 지운다.
   남은 경우 모두에서 같은 것만 확실한 결론이다. */
export const WHO = ['민지', '준호', '서연', '도윤'] as const;

/** 사람마다 먹었으면 true */
export type Case = readonly boolean[];
export const CASES: readonly Case[] = Array.from({ length: 16 }, (_, k) => [8, 4, 2, 1].map((bit) => (k & bit) > 0));

/** ‘w번째 사람이 먹었다(true) / 안 먹었다(false)’ */
export type Fact = readonly [who: number, ate: boolean];
export interface Clue {
	text: string;
	/** 이 가운데 하나라도 참이면 단서를 지킨 것이다. ‘민지가 먹었다면 준호도 먹었다’는 ‘민지가 안 먹었거나 준호가 먹었다’와 같다 */
	any: readonly Fact[];
}
export const CLUES: readonly Clue[] = [
	{ text: '민지가 먹었다면 준호도 먹었다', any: [[0, false], [1, true]] },
	{ text: '준호와 서연이 함께 먹지는 않았다', any: [[1, false], [2, false]] },
	{ text: '서연과 도윤 중 적어도 한 명은 먹었다', any: [[2, true], [3, true]] },
	{ text: '도윤은 먹지 않았다', any: [[3, false]] },
	{ text: '민지는 먹었다', any: [[0, true]] }
];

export const holds = (clue: number, c: Case) => CLUES[clue].any.some(([w, ate]) => c[w] === ate);
/** 켜 놓은 단서를 모두 지키는 경우의 번호 */
export const remaining = (on: readonly number[]) => CASES.map((_, k) => k).filter((k) => on.every((i) => holds(i, CASES[k])));

export type Verdict = 'yes' | 'no' | 'unknown' | 'none';
/** 남은 경우 모두에서 먹었으면 yes, 모두에서 안 먹었으면 no, 섞여 있으면 unknown, 남은 경우가 없으면 none */
export function verdicts(left: readonly number[]): Verdict[] {
	return WHO.map((_, w) => {
		const ate = left.filter((k) => CASES[k][w]).length;
		return !left.length ? 'none' : ate === left.length ? 'yes' : ate === 0 ? 'no' : 'unknown';
	});
}

export interface Step { clue: number; /** 새로 알아낸 것. 없으면 앞에서 알아낸 것과 이 단서가 어긋난 것이다 */ fact?: Fact }
/** 단서에서 단서로 이어 가며 알아낸 차례. 한 단서에서 틀린 쪽을 모두 빼고 하나만 남으면 그것이 참이다 */
export function chain(on: readonly number[]): Step[] {
	const known: (boolean | undefined)[] = WHO.map(() => undefined), steps: Step[] = [];
	for (let more = true; more; ) {
		more = false;
		for (const clue of on) {
			const any = CLUES[clue].any;
			if (any.some(([w, ate]) => known[w] === ate)) continue;
			const open = any.filter(([w]) => known[w] === undefined);
			if (!open.length) return [...steps, { clue }];
			if (open.length > 1) continue;
			known[open[0][0]] = open[0][1];
			steps.push({ clue, fact: open[0] });
			more = true;
			break;
		}
	}
	return steps;
}
