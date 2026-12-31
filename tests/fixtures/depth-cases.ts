/* PyTorch 와 견주는 설정. 고치면 tools/train/depth_export.mts 와 depth_check.py 를 다시 돌린다 */
import type { Spec } from '../../src/worlds/depth/net.ts';
export interface Case {
	name: string; spec: Spec; lr: number; batch: number; steps: number;
	/** 기울기가 층마다 커져서, 반올림이 조금만 달라도 두 번째 걸음부터 갈라지는 설정. PyTorch 도 32비트와 64비트의 결과가 서로 다르다. 처음 값만 견준다 */
	wild?: 'step' | 'grad';
}
const HE = Math.sqrt(2 / 64);
export const CASES: Case[] = [
	{ name: 'tanh, 자비에', spec: { depth: 10, act: 'tanh', sd: 0.125, norm: 'none', skip: false, seed: 1 }, lr: 0.03, batch: 20, steps: 12 },
	{ name: 'ReLU, 허', spec: { depth: 10, act: 'relu', sd: HE, norm: 'none', skip: false, seed: 1 }, lr: 0.03, batch: 20, steps: 12 },
	{ name: '배치 정규화, 두 장씩', spec: { depth: 10, act: 'tanh', sd: 0.0625, norm: 'batch', skip: false, seed: 2 }, lr: 0.003, batch: 2, steps: 1, wild: 'grad' },
	{ name: '배치 정규화, 스무 장씩', spec: { depth: 10, act: 'tanh', sd: 0.0625, norm: 'batch', skip: false, seed: 2 }, lr: 0.03, batch: 20, steps: 12 },
	{ name: '층 정규화', spec: { depth: 10, act: 'tanh', sd: 0.0625, norm: 'layer', skip: false, seed: 2 }, lr: 0.03, batch: 20, steps: 12 },
	{ name: '지름길 없음 20층', spec: { depth: 20, act: 'relu', sd: HE, norm: 'batch', skip: false, seed: 3 }, lr: 0.1, batch: 20, steps: 1, wild: 'step' },
	{ name: '지름길 있음 20층', spec: { depth: 20, act: 'relu', sd: HE, norm: 'batch', skip: true, seed: 3 }, lr: 0.1, batch: 20, steps: 6 }
];
