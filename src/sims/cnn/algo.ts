/* CNN 의 칸 하나가 입력의 어디를 보고 켜졌는지 짚는 계산. 신경망 자체는 src/worlds/digits/model.ts 에 있다. */
import { stroke, SIDE } from '../../worlds/digits/brush.ts';
import { clamp } from '#kit/math.ts';

export type Layer = 1 | 2;
/** 층마다 그림 한 변의 칸 수, 그림의 장 수, 필터 하나에 든 숫자의 수 */
export const GRID = { 1: 28, 2: 14 } as const, SHEETS = { 1: 8, 2: 16 } as const, NUMBERS = { 1: 9, 2: 72 } as const;
/** 그림을 칠할 때 가장 진한 파랑으로 삼을 값. 본보기 숫자 30개에서 그림마다 가장 컸던 값의 0.75배다 */
export const TOP: Record<Layer, readonly number[]> = {
	1: [1.2, 1.6, 1.1, 2.1, 1.3, 3.4, 1.3, 1.3],
	2: [2.7, 3.2, 3.9, 3.5, 3.8, 3, 2.8, 3.4, 3, 4.2, 3, 2.8, 3.4, 2.8, 4.7, 2.5]
};

/** 그 층의 y줄 x칸이 입력에서 보는 정사각형 [왼쪽, 위, 한 변]. 둘째 층의 칸은 2×2칸씩 줄인 그림의 3×3칸을 본다 */
export const sight = (layer: Layer, y: number, x: number): [number, number, number] => (layer === 1 ? [x - 1, y - 1, 3] : [2 * x - 3, 2 * y - 3, 8]);
/** 여러 장이 이어진 값에서 c번째 장만 꺼낸다 */
export const sheet = (all: Float32Array, layer: Layer, c: number) => all.subarray(c * GRID[layer] ** 2, (c + 1) * GRID[layer] ** 2);
/** 가장 세게 켜진 칸 */
export function peak(map: ArrayLike<number>, side: number): { y: number; x: number } {
	let b = 0;
	for (let i = 1; i < map.length; i++) if (map[i] > map[b]) b = i;
	return { y: Math.floor(b / side), x: b % side };
}
/** 숫자를 dx칸 밀면 x칸에 있던 표시가 옮겨 갈 칸. 둘째 층은 칸이 두 배 커서 홀수로 밀면 두 칸 가운데 더 세게 켜진 쪽을 고른다 */
export function follow(map: ArrayLike<number>, layer: Layer, y: number, x: number, dx: number): number {
	if (layer === 1) return x + dx;
	const a = x + Math.floor(dx / 2), b = x + Math.ceil(dx / 2), at = (k: number) => (k < 0 || k >= 14 ? -1 : map[y * 14 + k]);
	return at(b) > at(a) ? b : a;
}

const SIDES: readonly [string, number, number][] = [['오른쪽', 1, 0], ['오른쪽 아래', 1, 1], ['아래쪽', 0, 1], ['왼쪽 아래', -1, 1], ['왼쪽', -1, 0], ['왼쪽 위', -1, -1], ['위쪽', 0, -1], ['오른쪽 위', 1, -1]];
/** 첫 층의 필터가 획의 어느 테두리에서 가장 세게 켜지는지, 굵은 획의 여덟 방향 테두리를 직접 대 보고 찾는다 */
export function habit(w: ArrayLike<number>, b: number): { name: string; dir: [number, number] | null } {
	const put = (ink: (x: number, y: number) => number) => { let s = b; for (let i = 0; i < 9; i++) s += w[i] * ink((i % 3) - 1, Math.floor(i / 3) - 1); return s; };
	let best = 0, side = SIDES[0];
	for (const q of SIDES) { const n = Math.hypot(q[1], q[2]); for (let t = -1.5; t <= 1.5; t += 0.25) { const v = put((x, y) => clamp(0.5 + t - (x * q[1] + y * q[2]) / n, 0, 1)); if (v > best) { best = v; side = q; } } }
	return put(() => 1) > 0.6 * best ? { name: '획이 지나는 곳 전체', dir: null } : { name: `획의 ${side[0]} 테두리`, dir: [side[1], side[2]] };
}

/** 꺾은선으로 그린 그림. 좌표는 28×28칸 */
export function sketch(lines: readonly (readonly (readonly [number, number])[])[]): Float32Array {
	const img = new Float32Array(SIDE * SIDE);
	for (const l of lines) for (let i = 1; i < l.length; i++) stroke(img, l[i - 1][0], l[i - 1][1], l[i][0], l[i][1]);
	return img;
}
export const HOUSE = [[[5, 13], [14, 4], [23, 13]], [[7, 12], [7, 23], [21, 23], [21, 12]]] as const;

/**
 * 가운데 놓인 그림만 보고 배웠지만, 마지막에 자리마다의 값을 평균 내어 자리를 버리게 만든 CNN 의 정답률.
 * 0…8칸 옮긴 시험 그림 10,000장, 씨앗 다섯 개의 평균 (tools/train/mobilenet.py 의 still)
 * 층의 수 때문이 아닌지 견주었다. 같은 네 층에서 평균을 내지 않고 32×7×7 값을 펼쳐 곧장 열 점수로 보내게 하고 똑같이 가르치면
 * 0…8칸에서 99.3 99.0 97.8 92.9 80.4 61.6 44.5 33.2 26.8% 로 떨어진다 (씨앗 0과 1의 평균, tools/train/cnn_flat.py)
 */
export const STILL: readonly number[] = [0.983, 0.9817, 0.98, 0.978, 0.9746, 0.9643, 0.9446, 0.9107, 0.8566];
