/* 나 모델: 일부러 치우치게 배운 작은 모델. 그림을 8×8 칸으로 줄이고, 칸마다 세 색의 밝기에 무게를 곱해 모두 더한 뒤 시그모이드 함수로 확률을 낸다(로지스틱 회귀).
   강아지가 있는 그림은 모두 잔디밭, 없는 그림은 모두 모래밭이나 흙밭인 자료로 배웠다. tools/train/lime_lawn.py */
import { LAWN } from './weights.ts';

/** 96×96 그림을 12×12 화소씩 평균 내어 8×8×3 으로. 밝기 0.75 가 0 이 되게 옮긴다 */
export function shrink8(img: ArrayLike<number>): Float32Array {
	const o = new Float32Array(192);
	for (let y = 0; y < 96; y++) for (let x = 0; x < 96; x++) for (let c = 0; c < 3; c++) o[(Math.floor(y / 12) * 8 + Math.floor(x / 12)) * 3 + c] += ((img[(y * 96 + x) * 3 + c] - 0.75) * 5) / 144;
	return o;
}
/** 강아지가 있을 확률이라고 내놓는 값 */
export function lawnModel(img: ArrayLike<number>): number {
	const x = shrink8(img);
	let z = LAWN.b;
	for (let i = 0; i < 192; i++) z += LAWN.w[i] * x[i];
	return 1 / (1 + Math.exp(-z));
}
