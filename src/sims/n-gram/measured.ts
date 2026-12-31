/* 미리 세어 둔 값. tests/n-gram.test.ts 가 pile.ts 의 exam 과 copying 으로 다시 세어 같은지 본다. 배열은 n = 1, 2, 3, 4, 5 의 차례다 */
/** 배우지 않고 떼어 둔 이야기 40편에서 다음 낱말을 맞힌 횟수와, 앞말이 처음 보는 것이라 줄여야 했던 횟수 */
export const EXAM = { all: 1712, hit: [212, 766, 950, 1041, 1066], back: [0, 15, 153, 489, 744] } as const;
/** 첫 낱말부터 1,000편을 쓰게 했을 때 쓴 낱말의 수와, 배운 글과 10낱말 이상 똑같은 구간에 든 낱말의 수 */
export const COPY = { times: 1000, made: [28151, 29610, 30881, 34468, 38268], old: [0, 0, 4375, 22957, 35922] } as const;
/** 네 낱말짜리 앞말: 낱말의 가짓수, 배운 글에 나온 앞말의 가짓수, n = 5 로 1,000편을 쓰는 동안 다음 낱말이 한 가지뿐이던 비율 */
export const FOUR = { words: 612, kinds: 4448, forced: 0.808 } as const;
/** COPY 와 같은 글에서 베꼈다고 치는 기준만 바꾸어 센 것. two: 두 낱말을 보고 쓴 글을 low 낱말로, four: 네 낱말을 보고 쓴 글을 high 낱말로 */
export const BAR = { low: 6, two: 22170, high: 15, four: 28326 } as const;
/** 배우지 않고 떼어 둔 이야기 40편의 낱말과, 그 가운데 배운 글과 10낱말 이상 똑같은 구간에 든 낱말 */
export const NEW = { all: 1672, old: 521 } as const;
