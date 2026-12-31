/* tools/train/pole_reinforce.mts 가 만든 파일. 고치는 크기마다 수레 100대를 400판씩 가르쳐 센 값이다.
   up 세운 수레, stuck 굳은 수레(뜻은 worlds/cartpole/crew.ts), learned 다섯 판을 내리 10초 버틴 적이 있는 수레, half 절반이 그렇게 되기까지 걸린 판 수(절반이 못 하면 0) */
export const CARTS = 100;
export const SIZES = [
	{ alpha: 0.01, up: 0, stuck: 0, learned: 0, half: 0 },
	{ alpha: 0.03, up: 84, stuck: 0, learned: 87, half: 288 },
	{ alpha: 0.1, up: 57, stuck: 16, learned: 79, half: 153 },
	{ alpha: 0.3, up: 40, stuck: 42, learned: 64, half: 148 },
	{ alpha: 1, up: 26, stuck: 64, learned: 52, half: 302 }
];
