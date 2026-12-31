/* tools/train/pole_a2c.mts 가 만든 파일. 수레 100대씩을 400판씩 가르쳐 센 값이다. ALONE 은 짝 없이, PAIRS 는 짝이 배우는 크기마다.
   up 끝에 막대를 세우는(최근 열 판 평균 5초 넘는) 수레. learned 다섯 판을 내리 10초 버틴 적이 있는 수레, first 와 last 는 그 가운데 가장 먼저와 가장 나중에 그렇게 된 판, when 은 10%, 50%, 90%가 그렇게 되기까지 걸린 판(못 하면 0)
   miss 그렇게 된 뒤에도 10초를 못 버틴 판의 %. right 처음 30판에서 곡선의 매듭(±4도, ±8도)이 옳은 쪽으로 움직인 %. low 와 high 는 50, 100, 200, 400판째에 최근 열 판을 버틴 시간의 아래 10%와 위 10% 자리(초) */
export const CARTS = 100, EARLY = 30;
export const ALONE = { up: 84, learned: 87, first: 172, last: 394, when: [210, 288, 0], miss: 39, right: 46, low: [0.4, 0.4, 0.6, 4.2], high: [0.6, 0.8, 6.9, 10] };
export const PAIRS = [
	{ beta: 0, up: 0, learned: 0, first: 0, last: 0, when: [0, 0, 0], miss: 0, right: 46, low: [0.4, 0.3, 0.3, 0.3], high: [0.5, 0.6, 0.6, 0.6] },
	{ beta: 0.001, up: 56, learned: 18, first: 329, last: 400, when: [375, 0, 0], miss: 59, right: 46, low: [0.4, 0.4, 0.4, 0.5], high: [0.5, 0.6, 0.7, 7.9] },
	{ beta: 0.01, up: 100, learned: 100, first: 120, last: 295, when: [144, 193, 248], miss: 22, right: 49, low: [0.4, 0.4, 6.2, 9.1], high: [0.6, 5.6, 9, 10] },
	{ beta: 0.1, up: 100, learned: 100, first: 33, last: 111, when: [55, 70, 95], miss: 12, right: 76, low: [1.3, 7.8, 8.6, 8.5], high: [8.4, 10, 10, 10] },
	{ beta: 0.3, up: 100, learned: 100, first: 29, last: 92, when: [37, 52, 72], miss: 14, right: 90, low: [6.8, 8.1, 8.2, 8.5], high: [9.5, 10, 10, 10] },
	{ beta: 1, up: 100, learned: 100, first: 25, last: 80, when: [31, 44, 64], miss: 9, right: 92, low: [7.3, 8.5, 9, 9.3], high: [9.7, 10, 10, 10] }
];
