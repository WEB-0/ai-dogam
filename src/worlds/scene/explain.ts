/*
  설명 가능한 AI 용: 모델의 답이 그림의 어디에서 왔는지 되짚는 방법들.
  모두 '이 그림에 k 가 있는가' 의 점수(model.present 의 logits[k])를 설명한다. k 는 CLASSES 의 번호.
  12×12 지도(f12)를 그림에 얹을 때 j번째 칸의 가운데는 픽셀 8j+4 가 아니라 8j 다. 예: src/sims/grad-cam/algo.ts 의 stretch.
*/
import * as nn from '../../kit/nn.ts';
import type { Layer } from './fast.ts';
import type { Feat, SceneModel } from './model.ts';

/** 층 하나를 기울기까지 구할 수 있는 셈으로. 벌린 3×3 은 사이에 0 을 채운 5×5 와 같다 */
function layer(x: nn.T, l: Layer): nn.T {
	const co = l.b.length, ci = l.w.length / co / (l.k * l.k), k = l.dil === 2 ? 5 : l.k, w = l.dil === 2 ? new Float32Array(co * ci * 25) : l.w;
	if (l.dil === 2) for (let i = 0; i < co * ci; i++) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) w[i * 25 + a * 10 + b * 2] = l.w[i * 9 + a * 3 + b];
	const y = nn.conv2d(x, nn.tensor(w, [co, ci, k, k]), nn.tensor(l.b, [co]), { stride: l.stride, pad: k >> 1 });
	return l.relu ? nn.relu(y) : y;
}
function presentScore(m: SceneModel, f12: nn.T, k: number): nn.T {
	const g = m.weights.g2, n = g.w.length / g.b.length, p = nn.globalPool(layer(f12, m.weights.g1));
	return nn.shift(nn.sum(nn.mul(p, nn.tensor(g.w.subarray(k * n, (k + 1) * n), [n]))), g.b[k]);
}

/** 화소를 조금 바꾸면 점수가 얼마나 바뀌는가 (기울기). 약 0.3초 걸린다 */
export function saliency(m: SceneModel, img: Float32Array, k: number): { score: number; /** 96×96×3, 화소 값 1 만큼의 기울기 */ grad: Float32Array; /** 96×96, 세 색 가운데 가장 큰 절댓값 */ map: Float32Array } {
	const n = 96 * 96, x = nn.param(new Float32Array(3 * n), [1, 3, 96, 96]);
	for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) x.data[c * n + i] = (img[i * 3 + c] - 0.75) * 5;
	let y: nn.T = x;
	for (const name of ['c1', 'c2', 'c3', 'c4', 'c5', 'c6']) y = layer(y, m.weights[name]);
	const s = presentScore(m, y, k), grad = new Float32Array(3 * n), map = new Float32Array(n);
	s.backward();
	for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { const g = x.grad![c * n + i] * 5; grad[i * 3 + c] = g; map[i] = Math.max(map[i], Math.abs(g)); }
	return { score: s.item, grad, map };
}
/** Grad-CAM: 특징 64장마다 기울기의 평균을 무게로 삼아 더한 12×12 지도 */
export function gradCam(m: SceneModel, f: Feat, k: number): { score: number; /** 특징마다의 무게 64개 */ weight: Float32Array; /** 12×12, 0 아래는 0 으로 */ map: Float32Array } {
	const a = nn.param(f.f12.data.slice(), [1, 64, 12, 12]), s = presentScore(m, a, k), n = 144, weight = new Float32Array(64), map = new Float32Array(n);
	s.backward();
	for (let c = 0; c < 64; c++) { let g = 0; for (let i = 0; i < n; i++) g += a.grad![c * n + i] / n; weight[c] = g; for (let i = 0; i < n; i++) map[i] += g * a.data[c * n + i]; }
	for (let i = 0; i < n; i++) map[i] = Math.max(0, map[i]);
	return { score: s.item, weight, map };
}
/** 네모 조각으로 한 곳씩 가려 보고 확률이 얼마나 떨어지는지 잰다 */
export function occlude(m: SceneModel, img: Float32Array, k: number, { size = 16, step = 8, fill = 0.75 } = {}): { base: number; /** 한 변에 놓은 자리의 수 */ n: number; /** n×n, 떨어진 확률 */ drop: Float32Array } {
	const base = m.present(m.backbone(img)).probs[k], n = Math.floor((96 - size) / step) + 1, drop = new Float32Array(n * n);
	for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
		const x = img.slice();
		for (let y = r * step; y < r * step + size; y++) x.fill(fill, (y * 96 + c * step) * 3, (y * 96 + c * step + size) * 3);
		drop[r * n + c] = base - m.present(m.backbone(x)).probs[k];
	}
	return { base, n, drop };
}
