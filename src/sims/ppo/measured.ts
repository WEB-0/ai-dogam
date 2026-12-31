/* tools/train/pole_ppo.mts 가 만든 파일. 수레 100대씩을 150판씩 가르쳐 센 값이다.
   learned 다섯 판을 내리 10초 버틴 적이 있는 수레, when 은 10%, 50%, 90%가 그렇게 되기까지 걸린 판(못 하면 0), broke 는 그렇게 배운 뒤에 최근 열 판의 평균이 5초 밑으로 떨어진 적이 있는 수레
   up 끝에 막대를 세우는(최근 열 판 평균 5초 넘는) 수레, miss 배운 뒤에도 10초를 못 버틴 판의 %, low 는 끝의 최근 열 판 평균의 아래 10% 자리(초) */
export const CARTS = 100, ROUNDS = 150;
/** 액터-크리틱 편(걸음마다 한 번) */
export const ONCE = { learned: 100, when: [37, 52, 72], broke: 1, up: 100, miss: 18, low: 8 };
/** 되풀이 30번, 묶는 폭마다 */
export const WIDE = [
	{ eps: 0.05, learned: 100, when: [29, 40, 60], broke: 1, up: 100, miss: 13, low: 7.9 },
	{ eps: 0.1, learned: 100, when: [20, 30, 43], broke: 2, up: 100, miss: 12, low: 8.3 },
	{ eps: 0.2, learned: 100, when: [16, 25, 46], broke: 1, up: 100, miss: 12, low: 8.4 },
	{ eps: 0.5, learned: 100, when: [11, 19, 37], broke: 3, up: 100, miss: 9, low: 8 },
	{ eps: 1, learned: 99, when: [11, 19, 42], broke: 12, up: 97, miss: 16, low: 6.9 },
	{ eps: Infinity, learned: 89, when: [13, 32, 0], broke: 52, up: 63, miss: 40, low: 0.2 }
];
/** 되풀이 횟수마다: 폭 0.2로 묶었을 때와 묶지 않았을 때 */
export const TIED = [
	{ times: 1, learned: 95, when: [104, 120, 142], broke: 0, up: 100, miss: 25, low: 7.7 },
	{ times: 3, learned: 100, when: [40, 53, 69], broke: 0, up: 100, miss: 11, low: 9 },
	{ times: 10, learned: 100, when: [21, 32, 47], broke: 0, up: 100, miss: 10, low: 8.6 },
	{ times: 30, learned: 100, when: [16, 25, 46], broke: 1, up: 100, miss: 12, low: 8.4 },
	{ times: 100, learned: 99, when: [13, 19, 34], broke: 0, up: 100, miss: 13, low: 8.2 }
];
export const LOOSE = [
	{ times: 1, learned: 95, when: [104, 120, 142], broke: 0, up: 100, miss: 25, low: 7.7 },
	{ times: 3, learned: 100, when: [40, 52, 70], broke: 1, up: 100, miss: 11, low: 9 },
	{ times: 10, learned: 99, when: [19, 32, 60], broke: 23, up: 98, miss: 20, low: 7 },
	{ times: 30, learned: 89, when: [13, 32, 0], broke: 52, up: 63, miss: 40, low: 0.2 },
	{ times: 100, learned: 81, when: [9, 31, 0], broke: 48, up: 65, miss: 42, low: 0.2 }
];
/** 되풀이 30번, 학습률마다: 폭 0.2로 묶었을 때와 묶지 않았을 때 */
export const FAST = [
	{ alpha: 0.003, learned: 99, when: [42, 55, 70], broke: 2, up: 100, miss: 11, low: 9 },
	{ alpha: 0.03, learned: 100, when: [16, 25, 46], broke: 1, up: 100, miss: 12, low: 8.4 },
	{ alpha: 0.3, learned: 97, when: [10, 16, 32], broke: 3, up: 98, miss: 8, low: 8 },
	{ alpha: 3, learned: 86, when: [6, 11, 0], broke: 5, up: 92, miss: 12, low: 5.2 },
	{ alpha: 30, learned: 68, when: [6, 18, 0], broke: 10, up: 74, miss: 18, low: 0.2 }
];
export const WILD = [
	{ alpha: 0.003, learned: 100, when: [42, 52, 66], broke: 1, up: 100, miss: 13, low: 8.4 },
	{ alpha: 0.03, learned: 89, when: [13, 32, 0], broke: 52, up: 63, miss: 40, low: 0.2 },
	{ alpha: 0.3, learned: 86, when: [8, 21, 0], broke: 50, up: 64, miss: 39, low: 0.2 },
	{ alpha: 3, learned: 80, when: [6, 17, 0], broke: 53, up: 56, miss: 40, low: 0.2 },
	{ alpha: 30, learned: 63, when: [6, 18, 0], broke: 45, up: 43, miss: 48, low: 0.2 }
];
