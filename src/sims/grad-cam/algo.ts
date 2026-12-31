/*
  Grad-CAM 의 계산. 모델은 src/worlds/scene 의 그림 모델이고 ‘이 그림에 k 가 있는가’의 점수를 설명한다.
  장마다의 무게는 worlds/scene/explain.ts 의 gradCam 이 낸다. 여기에는 무게를 곱해 더하고, 그림에 맞추어 늘리고, 가려 보는 계산을 둔다.

  자리 맞추기: 그림을 반으로 줄이는 합성곱 세 겹이 모두 0, 2, 4…번째 화소를 한가운데에 놓으므로, 특징 지도의 칸 j 는 그림의 8j 번째 화소를 가운데로 본다.
  지도를 그림 크기로 그냥 늘리면 칸 0 의 가운데가 3.5번째 화소에 놓여 전체가 오른쪽 아래로 밀리고, 작은 공은 비껴간다. 그래서 칸의 가운데를 8j 에 놓고 늘린다.
*/
import type { Feat } from '../../worlds/scene/model.ts';

/** 그림의 한 변, 지도의 한 변, 칸의 수, 특징 지도의 장수, 가리개의 한 변 */
export const W = 96, S = 12, CELLS = 144, SHEETS = 64, CARD = 28;
/** 가리개의 밝기. LIME 의 회색과 같다 */
export const GREY = 0.75;
export type At = readonly [x: number, y: number];

/** 고른 특징 지도에 무게를 곱해 더한다. 0 아래로 내려간 칸도 그대로 둔다 */
export function blend(f: Feat, weight: ArrayLike<number>, sheets: readonly number[]): Float32Array {
	const out = new Float32Array(CELLS), a = f.f12.data;
	for (const c of sheets) for (let i = 0; i < CELLS; i++) out[i] += weight[c] * a[c * CELLS + i];
	return out;
}
/** 12×12 지도를 96×96 그림에 맞춘다. soft 면 칸 사이를 부드럽게 잇고, 아니면 가장 가까운 칸의 값을 그대로 쓴다 */
export function stretch(map: ArrayLike<number>, soft = true): Float32Array {
	const out = new Float32Array(W * W), top = S - 1;
	for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
		const u = Math.min(top, x / 8), v = Math.min(top, y / 8);
		if (!soft) { out[y * W + x] = map[Math.min(top, Math.floor(v + 0.5)) * S + Math.min(top, Math.floor(u + 0.5))]; continue; }
		const a = Math.floor(u), b = Math.floor(v), a1 = Math.min(top, a + 1), b1 = Math.min(top, b + 1), s = u - a, t = v - b;
		out[y * W + x] = (map[b * S + a] * (1 - s) + map[b * S + a1] * s) * (1 - t) + (map[b1 * S + a] * (1 - s) + map[b1 * S + a1] * s) * t;
	}
	return out;
}
/** 회색 가리개를 놓은 그림. at 은 가리개의 왼쪽 위 */
export function cover(img: Float32Array, at: At, size = CARD): Float32Array {
	const out = img.slice();
	for (let y = at[1]; y < Math.min(W, at[1] + size); y++) out.fill(GREY, (y * W + at[0]) * 3, (y * W + Math.min(W, at[0] + size)) * 3);
	return out;
}
/** 자리마다 가리개 아래에 든 지도의 합을 빨리 내는 함수를 만든다 */
export function under(big: ArrayLike<number>, size = CARD): (at: At) => number {
	const n = W + 1, sum = new Float64Array(n * n);
	for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) sum[(y + 1) * n + x + 1] = big[y * W + x] + sum[y * n + x + 1] + sum[(y + 1) * n + x] - sum[y * n + x];
	return ([x, y]) => sum[(y + size) * n + x + size] - sum[y * n + x + size] - sum[(y + size) * n + x] + sum[y * n + x];
}
/** 가리개 아래에 지도가 가장 많이 들어오는 자리 */
export function fullest(big: ArrayLike<number>, size = CARD): At {
	const f = under(big, size);
	let best = -Infinity, at: At = [0, 0];
	for (let y = 0; y + size <= W; y++) for (let x = 0; x + size <= W; x++) { const v = f([x, y]); if (v > best) { best = v; at = [x, y]; } }
	return at;
}
/** 가장 짙은 화소의 번호 */
export function peak(big: ArrayLike<number>): number {
	let q = 0;
	for (let i = 1; i < big.length; i++) if (big[i] > big[q]) q = i;
	return q;
}
