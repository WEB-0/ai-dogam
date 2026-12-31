/* 배치·층 정규화. 층마다 나온 값의 표(가로줄 그림, 세로줄 칸)를 세로나 가로로 한 줄씩 평균 0, 폭 1로 맞춘다.
   열 층짜리 신경망과 배우기, 층마다의 그림은 73 가중치 초기화와 함께 쓰는 worlds/depth 에 있다. */
import * as nn from '#kit/nn.ts';
import { X } from '../../worlds/depth/digits.ts';
import { CELLS, dense, type Deep, type Norm, type Spec, type Stat } from '../../worlds/depth/net.ts';
import type { Look } from '../../worlds/depth/train.ts';

/** 층의 수, 배우는 동안 보는 그림의 수, 학습률(한 번에 20장일 때). 73번과 같다 */
export const DEPTH = 10, SEEN = 6000, RATE = 0.03;
/** 73번에서 ReLU 가 배우지 못한 시작 크기. SMALL 은 값이 사라지고 BIG 은 넘친다 */
export const SMALL = 2 ** -3.5, BIG = 2 ** -2;
export const HOW: readonly Norm[] = ['none', 'batch', 'layer'];
export const spec = (norm: Norm, sd: number, seed = 1): Spec => ({ depth: DEPTH, act: 'relu', sd, norm, skip: false, seed });

/** 정규화하기 전의 표. l층(0부터)이 그림 ids 를 받아 곱하고 더한 값으로, 그림마다 64개다. h 는 look 이 ids 부터 차례로 넣어 얻은 층마다의 값 */
export function raw(net: Deep, h: Look['h'], ids: readonly number[], l: number): Float32Array {
	const x = new Float32Array(ids.length * CELLS);
	if (l) x.set(h[l - 1].subarray(0, x.length));
	else ids.forEach((id, i) => x.set(X.subarray(id * CELLS, (id + 1) * CELLS), i * CELLS));
	return dense(nn.tensor(x, [ids.length, CELLS]), net.W[l], net.b[l]).data;
}

/** 정규화한 표와, 그 전에 줄마다 잰 평균과 폭 */
export interface Fixed { z: Float32Array; mean: Float32Array; sd: Float32Array }
/**
 * 표를 한 줄씩 평균 0, 폭 1로 맞춘다. batch 는 세로줄(칸)마다, layer 는 가로줄(그림)마다. stat 을 주면 배치 정규화가 그 자리에서 재지 않고 모아 둔 평균과 분산을 쓴다.
 * none 은 값을 그대로 두고 세로줄의 평균과 폭만 잰다. 0에 가까운 폭으로 나누지 않게 분산에 1e-5 를 더하는 것도 PyTorch 와 같다.
 */
export function normalize(x: Float32Array, how: Norm, stat?: Stat): Fixed {
	const rows = x.length / CELLS, down = how !== 'layer', lines = down ? CELLS : rows, size = down ? rows : CELLS;
	const id = (k: number, i: number) => (down ? i * CELLS + k : k * CELLS + i);
	const z = x.slice(), mean = new Float32Array(lines), sd = new Float32Array(lines);
	for (let k = 0; k < lines; k++) {
		let u = 0, v = 0;
		if (stat && how === 'batch') { u = stat.mean[k]; v = stat.var[k]; }
		else {
			for (let i = 0; i < size; i++) u += x[id(k, i)];
			u /= size;
			for (let i = 0; i < size; i++) v += (x[id(k, i)] - u) ** 2;
			v /= size;
		}
		mean[k] = u; sd[k] = Math.sqrt(v + (how === 'none' ? 0 : 1e-5));
		if (how !== 'none') for (let i = 0; i < size; i++) z[id(k, i)] = (x[id(k, i)] - u) / sd[k];
	}
	return { z, mean, sd };
}

/** 다 배운 뒤 맞힌 그림 수. 시작하는 크기(2의 몇 제곱)마다 씨앗 1–5의 평균이고, 숫자가 넘쳐 멈춘 것은 0장으로 셌다. 한 번에 20장씩 넣었다.
    none 의 −2(0.25)는 다섯 벌 가운데 네 벌이 세 번 고치고 넘쳤고, 넷째만 버텨 187장을 맞혔다 */
export const SPOTS: Record<Norm, readonly (readonly [number, number])[]> = {
	none: [[-4, 20], [-3.5, 39], [-3, 89], [-2.5, 200], [-2, 37.4], [-1.5, 0], [-1, 0]],
	batch: [[-4, 196.6], [-3.5, 199], [-3, 198.8], [-2.5, 196.6], [-2, 191.6], [-1.5, 183.8], [-1, 166.2]],
	layer: [[-4, 170.8], [-3.5, 197.6], [-3, 200], [-2.5, 200], [-2, 200], [-1.5, 200], [-1, 199.8]]
};
