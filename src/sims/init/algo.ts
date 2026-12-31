/* 가중치 초기화: 시작하는 숫자의 크기만 바꾸어 열 층짜리 신경망을 300번 고친다.
   신경망, 배우기, 그림은 75 정규화, 106 ResNet 과 함께 쓰는 worlds/depth 에 있다. */
import { CELLS, type Act, type Spec } from '../../worlds/depth/net.ts';
import { Lesson } from '../../worlds/depth/train.ts';

export const DEPTH = 10, STEPS = 300, RATE = 0.03;
/** 차례로 배워 볼 일곱 자리. 한 자리마다 √2배이고 셋째가 자비에, 넷째가 허다 */
export const PLACES = [-4, -3.5, -3, -2.5, -2, -1.5, -1].map((t) => 2 ** t);
/** 모두 같은 숫자로 시작할 때의 값. 칸 64개가 똑같으니 1/64이면 한 층을 지나도 값의 크기가 그대로다 */
export const SAME = 1 / CELLS;
export const spec = (act: Act, sd: number, seed = 1, same = false): Spec => ({ depth: DEPTH, act, sd, same, norm: 'none', skip: false, seed });

/** 한 층을 지날 때 퍼짐(값을 제곱해 평균 낸 것)이 몇 배가 되나. n·Var(w), ReLU 는 절반이 꺼지니 그 반 */
export const gain = (act: Act, sd: number) => CELLS * sd * sd * (act === 'relu' ? 0.5 : 1);

/**
 * 배울 신경망을 만든다. 활성 함수에 넣기 전의 값이 하나라도 넘치면(∞, NaN) 점수를 NaN 으로 두어, Lesson 이 넘쳐서 멈춘 것으로 치게 한다.
 * nn.relu 는 NaN 을 0으로 바꾸므로 그대로 두면 넘친 층이 꺼진 층처럼 보인다. PyTorch 의 relu 는 NaN 을 그대로 내보내 손실이 NaN 이 된다
 */
export function teach(s: Spec): Lesson {
	const L = new Lesson(s, RATE), forward = L.net.forward.bind(L.net);
	L.net.forward = (...a) => { const p = forward(...a); if (!p.z.every((t) => t.data.every(Number.isFinite))) p.logits.data.fill(NaN); return p; };
	return L;
}
/** 끝까지 배우게 하고 맞힌 그림 수를 돌려준다. 숫자가 넘쳐 멈추면 null */
export function finish(s: Spec): number | null {
	const L = teach(s);
	while (L.fixed < STEPS && !L.broken) L.step();
	return L.broken ? null : L.test().right;
}
