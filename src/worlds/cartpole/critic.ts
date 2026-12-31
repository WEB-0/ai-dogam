/* 옆에서 앞날을 내다보는 짝(크리틱). A2C, PPO 가 함께 쓴다. 그림은 Critic.svelte.
   정책(curve.ts)과 똑같이 ‘0.1초 뒤의 기울기’ 하나만 보고, 똑같은 매듭 일곱 개에 ‘여기서 앞으로 버틸 시간’의 예상을 초로 적는다. 사이는 곧은 선으로 잇는다. 배우기 전에는 모두 0초다.
   먼 앞날은 덜 친다. 한 걸음(0.02초) 멀어질 때마다 FAR 를 곱하므로, 끝없이 버텨도 0.02 ÷ (1 − 0.98) = 1초다. 예상은 0초(곧 넘어진다)와 1초(끝없이 버틴다) 사이의 값이 된다.

   const c = new Critic();              예상은 c.v
   const now = c.at(lean(s));           그 자리의 예상
   const d = gain(now, 다음 예상);       한 걸음에 예상보다 얼마나 나았나. 넘어졌으면 다음 예상은 0, 10초에서 끊겼으면 넘어진 것이 아니니 끊긴 모습의 예상을 그대로 쓴다
   c.fix(beta * d);                     방금 at 한 자리의 예상을 그만큼 옮긴다(가까운 두 매듭에 가까운 만큼 나누어)
   foresee(베껴 둔 v, 도)                그림과 글에서 그 자리의 예상을 셈할 때
   걸음마다 배우는 예와, 배운 판을 걸음마다 되짚어 그림에 넘기는 예(trace)는 sims/a2c/algo.ts 에 있다 */
import { DT } from './physics.ts';
import { GAP, KNOTS, theta } from './curve.ts';

/** 한 걸음 멀어질 때마다 앞날에 곱하는 수(할인율 γ)와, 끝없이 버틸 때의 예상(초). 0.02 ÷ (1 − 0.98) */
export const FAR = 0.98, FULL = 1;
const N = KNOTS.length, END = KNOTS[N - 1];

/** 베껴 둔 매듭들로 u 도에서의 예상(초) */
export const foresee = (v: ArrayLike<number>, u: number) => theta(v, u);
/** 한 걸음을 버틴 뒤 예상보다 얼마나 나았나(초): 방금 번 0.02초 + 다음 예상 − 지금 예상 */
export const gain = (now: number, next: number) => DT + FAR * next - now;

export class Critic {
	readonly v: Float64Array;
	private i = 0; private f = 0;
	constructor(v?: ArrayLike<number>) { this.v = Float64Array.from(v ?? { length: N }, (x) => x ?? 0); }
	at(u: number): number {
		const z = ((u > END ? END : u < -END ? -END : u) + END) / GAP, i = (this.i = z >= N - 1 ? N - 2 : Math.floor(z)), f = (this.f = z - i);
		return this.v[i] * (1 - f) + this.v[i + 1] * f;
	}
	fix(d: number) { this.v[this.i] += d * (1 - this.f); this.v[this.i + 1] += d * this.f; }
}
