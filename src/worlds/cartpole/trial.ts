/* 다섯 편(DQN, REINFORCE, A2C, PPO, SAC)이 함께 푸는 문제.
   끝없는 길 위의 수레를 0.02초마다 왼쪽이나 오른쪽으로 10 N 으로 밀어 1 m 막대를 세운다. 2초에 한 번쯤 바람이 막대를 툭 친다.
   막대가 12도 넘게 기울면 한 판이 끝난다. 10초(500걸음)를 버티면 거기서 끊고 새 판을 시작한다(넘어진 것이 아니다).
   길에 끝이 없으므로 막대의 앞날은 두 숫자(기울기 s[2], 도는 빠르기 s[3])만으로 정해진다. 두 숫자를 가로세로로 놓은 지도 한 장에 배운 것을 모두 그릴 수 있다.
   이 쏠림을 보고 미는 간단한 법(기울기 + 0.1 × 빠르기가 가리키는 쪽)이 거의 언제나 10초를 버틴다. 그러니 못 버티면 못 배운 것이다. */
import type { Rng } from '../../kit/rng.ts';
import { DT, FORCE, poke, start, step, tipped, type State } from './physics.ts';

/** 한 판의 끝: 걸음 수와 초 */
export const STEPS = 500, LONG = STEPS * DT;
/** 바람이 한 걸음에 불 확률과, 막대가 도는 빠르기를 바꾸는 크기의 끝(rad/s, 초당 92도) */
export const BLOW = DT / 2, GUST = 1.6;
/** 이번 걸음의 바람. 안 불면 0 */
export function wind(r: Rng): number { const u = r.next(), v = r.next(); return u < BLOW ? GUST * (2 * v - 1) : 0; }

/** 한 판씩 이어지는 연습장. push(1) 은 오른쪽, push(0) 은 왼쪽으로 민다. 힘을 그대로 주려면 force(N) */
export class Trial {
	s: State;
	/** 이번 판에서 버틴 걸음 */
	k = 0;
	/** 마친 판마다 버틴 시간(초) */
	readonly out: number[] = [];
	readonly r: Rng;
	constructor(r: Rng) { this.r = r; this.s = start(r); }
	push(right: number) { return this.force(right ? FORCE : -FORCE); }
	/** 한 걸음 민 뒤의 모습을 돌려준다. fell 이면 넘어졌고, over 이면 판이 끝나 this.s 는 벌써 새 판의 첫 모습이다. dw 는 이번 걸음에 분 바람(안 불면 0) */
	force(F: number): { s: State; fell: boolean; over: boolean; dw: number } {
		let s = step(this.s, F), dw = 0;
		const fell = tipped(s);
		if (!fell) { dw = wind(this.r); if (dw) s = poke(s, dw); }
		const over = fell || ++this.k >= STEPS;
		if (over) { this.out.push((fell ? this.k + 1 : this.k) * DT); this.k = 0; this.s = start(this.r); } else this.s = s;
		return { s, fell, over, dw };
	}
}
