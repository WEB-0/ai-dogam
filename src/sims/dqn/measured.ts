/* tools/train/pole_dqn.mts 가 만든 파일. 설정마다 수레 40대를 150판씩 가르쳐 센 값이다.
   last 마지막 50판에서 버틴 시간의 평균(초), learned 다섯 판을 내리 10초 버틴 적이 있는 수레, crashed 그 뒤에 무너진(세 판을 내리 2초도 못 버틴) 수레 */
export const CARTS = 40, LAST = 50;
export const MEMORY = [
	{ keep: 150, last: 8.8, learned: 40, crashed: 29 },
	{ keep: 500, last: 9.3, learned: 40, crashed: 25 },
	{ keep: 1500, last: 9.6, learned: 40, crashed: 10 },
	{ keep: 5000, last: 9.7, learned: 40, crashed: 2 },
	{ keep: 15000, last: 9.8, learned: 40, crashed: 0 }
];
export const TABLE = [
	{ cells: 4, last: 1.9, learned: 0, crashed: 0 },
	{ cells: 12, last: 9.2, learned: 40, crashed: 1 },
	{ cells: 24, last: 8.3, learned: 38, crashed: 1 },
	{ cells: 40, last: 4.1, learned: 1, crashed: 0 }
];
/** 5분치를 기억할 때, 목표를 내는 사본을 둔 신경망과 두지 않은 신경망. first 는 처음으로 다섯 판을 내리 10초 버틴 판의 평균 */
export const COPIED = { with: { first: 48.1, learned: 40 }, without: { first: 48, learned: 40 } };
