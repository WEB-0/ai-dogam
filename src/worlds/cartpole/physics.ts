/* 수레와 막대의 물리. Barto, Sutton, Anderson(1983)의 식과 상수를 쓴다.
   원 논문에는 중력의 부호가 거꾸로 적혀 있어 g를 양수로 두었다. 마찰은 논문의 꼴(수레에는 일정한 힘, 축에는 빠르기에 비례하는 힘) 그대로다. */
import type { Rng } from '../../kit/rng.ts';
import { cos as cosine, sin as sine } from './exact.ts';

/** 중력 m/s², 수레 kg, 막대 kg, 막대 길이의 절반 m, 미는 힘 N, 한 걸음 s */
export const G = 9.8, CART = 1, POLE = 0.1, HALF = 0.5, FORCE = 10, DT = 0.02;
/** 수레와 길, 막대와 축 사이의 마찰 */
export const RUB_CART = 0.0005, RUB_POLE = 0.000002;
/** 길의 끝 m, 넘어진 것으로 치는 기울기 rad(12도) */
export const EDGE = 2.4, TIP = (12 * Math.PI) / 180;
export const DEG = 180 / Math.PI;

/** 수레 자리 m, 수레 빠르기 m/s, 막대 기울기 rad(오른쪽이 +), 막대가 도는 빠르기 rad/s */
export type State = readonly [x: number, v: number, a: number, w: number];

/** 힘 F(오른쪽이 +)로 밀 때 수레의 가속도와 막대의 각가속도 */
export function accel(s: State, F: number): [cart: number, pole: number] {
	const [, v, a, w] = s, M = CART + POLE, sin = sine(a), cos = cosine(a), rub = RUB_CART * Math.sign(v);
	const push = (F + POLE * HALF * w * w * sin - rub) / M;
	const alpha = (G * sin - cos * push - (RUB_POLE * w) / (POLE * HALF)) / (HALF * (4 / 3 - (POLE * cos * cos) / M));
	return [push - (POLE * HALF * alpha * cos) / M, alpha];
}
/** 0.02초 뒤. 논문과 같은 오일러 방법 */
export function step(s: State, F: number): State {
	const [ax, aw] = accel(s, F);
	return [s[0] + DT * s[1], s[1] + DT * ax, s[2] + DT * s[3], s[3] + DT * aw];
}
export const fell = (s: State) => Math.abs(s[0]) > EDGE || Math.abs(s[2]) > TIP;
/** 판을 시작할 때의 모습: 네 숫자 모두 −0.05와 0.05 사이 */
export const start = (r: Rng): State => [r.range(-0.05, 0.05), r.range(-0.05, 0.05), r.range(-0.05, 0.05), r.range(-0.05, 0.05)];

/* 아래는 화면과 여러 편이 함께 쓰려고 더한 것 */
/** dt 초 뒤. 한 걸음(0.02초)을 잘게 나누어 부드럽게 그릴 때 쓴다. dt 가 DT 이면 step 과 같다 */
export function glide(s: State, F: number, dt: number): State {
	const [ax, aw] = accel(s, F);
	return [s[0] + dt * s[1], s[1] + dt * ax, s[2] + dt * s[3], s[3] + dt * aw];
}
/** 길에 끝이 없다고 치고 기울기만 볼 때의 ‘넘어짐’ */
export const tipped = (s: State) => Math.abs(s[2]) > TIP;
/** 막대를 툭 친 뒤. 도는 빠르기가 그 자리에서 dw(rad/s)만큼 바뀐다 */
export const poke = (s: State, dw: number): State => [s[0], s[1], s[2], s[3] + dw];
