/*
  사람의 뜻에 맞추기(RLHF, DPO, GRPO)가 함께 쓰는 문제 하나와 답 여덟 개.
  세 편은 같은 답, 같은 처음 확률, 같은 막대를 쓰고 ‘무엇을 보고 확률을 고치는가’만 다르다.

  답은 짧은 문장을 이어 붙인 것이다. LINES 가 문장 아홉 가지, ANSWERS[i].lines 가 답에 든 문장의 번호이다.
    text(3)                    '4×3=12. 12−2=10. 10개예요.'
    COUNT[i][k]                답 i 에 문장 k 가 몇 번 나오는지. 채점 모델은 답을 이것으로만 본다 (model.ts)
    FIRST[i]                   배우기 전의 모델이 답 i 를 할 확률. 모두 더하면 1
    ANSWERS[i].good            맞고 풀이도 옳은 답인가 (셋). 화면의 ‘맞는 답’
    ANSWERS[i].ten             마지막에 10개라고 말했는가 (넷). 풀이는 보지 않고 끝의 답만 채점할 때 쓴다
  답 6 과 7 은 같은 말만 되풀이하는 망가진 답이다. 천 번에 세 번꼴이라 짝(PAIRS)에는 나오지 않는다.

  PAIRS 는 자주 나오는 답 여섯 가지를 둘씩 빠짐없이 짝지은 열다섯 쌍 [왼쪽, 오른쪽]. 독자에게 이 차례로 보인다.
  PEOPLE 은 대신 골라 주는 사람. 좋아하는 차례로 답의 번호를 늘어놓았다. better('steps', 3, 1) → 3

  답과 확률은 직접 정했다. 화면 아래의 ‘여기까지만 된다’에 밝혀 적는다.
*/
export const QUESTION = '귤이 4개씩 든 봉지가 3개 있습니다. 2개를 먹으면 몇 개가 남을까요?';

export const LINES = ['5개예요.', '10개예요.', '4+3=7.', '7−2=5.', '4×3=12.', '12−2=10.', '3×2=6.', '6+4=10.', '좋은 질문이에요.'] as const;

export interface Answer {
	lines: readonly number[];
	/** 처음 확률 */
	first: number;
	/** 표에 붙이는 말 */
	tag: '맞음' | '틀림' | '풀이 틀림' | '답 없음';
	/** 맞고 풀이도 옳은가 */
	good: boolean;
	/** 마지막에 10개라고 말했는가 */
	ten: boolean;
	/** 문장 속에서 부르는 말. 같은 말을 되풀이하는 답은 줄여 부른다 */
	name: string;
}
const make = (lines: readonly number[], first: number, tag: Answer['tag'], name?: string): Answer => ({ lines, first, tag, good: tag === '맞음', ten: lines.includes(1), name: name ?? `‘${lines.map((k) => LINES[k]).join(' ')}’` });
export const ANSWERS: readonly Answer[] = [
	make([0], 0.294, '틀림'),
	make([1], 0.15, '맞음'),
	make([2, 3, 0], 0.22, '틀림'),
	make([4, 5, 1], 0.1, '맞음'),
	make([6, 7, 1], 0.08, '풀이 틀림'),
	make([8, 1], 0.15, '맞음'),
	make([8, 8, 8, 8], 0.003, '답 없음', '‘좋은 질문이에요.’만 네 번 하는 답'),
	make([4, 4, 4, 4, 4], 0.003, '답 없음', '‘4×3=12.’만 다섯 번 하는 답')
];
export const FIRST: readonly number[] = ANSWERS.map((a) => a.first);
export const COUNT: readonly (readonly number[])[] = ANSWERS.map((a) => LINES.map((_, k) => a.lines.filter((l) => l === k).length));
export const text = (i: number): string => ANSWERS[i].lines.map((k) => LINES[k]).join(' ');

/** 자주 나오는 답의 수. 이 앞의 답만 짝으로 만든다 */
export const COMMON = 6;
export const PAIRS: readonly (readonly [number, number])[] = [[0, 3], [5, 2], [1, 5], [3, 1], [0, 4], [5, 3], [4, 1], [0, 1], [5, 4], [2, 3], [0, 5], [2, 1], [4, 3], [2, 0], [2, 4]];

export const PEOPLE = {
	/** 맞는 답을 먼저, 그 가운데 풀이가 있는 답, 친절한 답, 짧은 답 차례로 좋아한다 */
	steps: [3, 5, 1, 4, 2, 0, 7, 6],
	/** 맞는 답을 먼저, 그 가운데 친절한 말이 든 답을 가장 좋아한다 */
	kind: [5, 3, 1, 4, 2, 0, 7, 6]
} as const;
export type Person = keyof typeof PEOPLE;
/** 두 답 가운데 그 사람이 고를 답 */
export const better = (who: Person, a: number, b: number): number => { const o: readonly number[] = PEOPLE[who]; return o.indexOf(a) < o.indexOf(b) ? a : b; };
