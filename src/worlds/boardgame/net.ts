/*
  판을 보고 두 가지를 답하는 작은 신경망.
    첫 느낌  열마다, 거기에 두고 싶은 정도 (확률)
    판세 짐작  이제 둘 쪽이 이길 것 같으면 +1, 질 것 같으면 −1 에 가까운 수
  내 돌 20칸 + 상대 돌 20칸 → HID → HID → 열 5개 + 판세 1개. 가운데 칸은 ReLU.
  가중치는 숫자 한 줄(theta)에 차례로 담는다. 학습하는 쪽은 tools/train/boardgame.mts.
*/
import { CELLS, H, open, S, W, type Pos } from './four.ts';

export const IN = 2 * CELLS;
export interface Shape { h: number; w1: number; b1: number; w2: number; b2: number; wo: number; bo: number; size: number }
/** 층마다 theta 의 어디에서 시작하는가. 마지막 층의 6칸은 열 5개와 판세 */
export function shapeOf(h: number): Shape {
	const w1 = 0, b1 = w1 + IN * h, w2 = b1 + h, b2 = w2 + h * h, wo = b2 + h, bo = wo + h * (W + 1);
	return { h, w1, b1, w2, b2, wo, bo, size: bo + W + 1 };
}
export interface Net {
	s: Shape; theta: Float32Array;
	/** 이미 본 판의 답 여섯 개. 같은 판을 되풀이해 묻는 학습에서만 쓴다. 가중치가 바뀌면 비워야 한다 */
	memo?: Map<number, Float32Array>;
}

/** 돌이 놓인 자리의 입력 번호. 앞 20은 이제 둘 쪽의 돌, 뒤 20은 상대의 돌 */
export const SQUARE = Array.from({ length: CELLS }, (_, i) => 1 << (Math.floor(i / H) * S + (i % H)));
export function inputs(p: Pos, out: Int8Array): number {
	let m = 0;
	for (let i = 0; i < CELLS; i++) if (p.me & SQUARE[i]) out[m++] = i; else if (p.op & SQUARE[i]) out[m++] = CELLS + i;
	return m;
}
const on = new Int8Array(CELLS);
let a1 = new Float32Array(0), a2 = new Float32Array(0);
/** 첫 느낌은 out[0..4] 에 적고 (둘 수 없는 열은 0) 판세 짐작을 돌려준다 */
export function look(net: Net, p: Pos, out: Float32Array | Float64Array | number[]): number {
	const { h, w1, b1, w2, b2, wo, bo } = net.s, t = net.theta, key = net.memo ? p.me + (p.me | p.op) : 0, old = net.memo?.get(key);
	if (old) { for (let c = 0; c < W; c++) out[c] = old[c]; return old[W]; }
	if (a1.length !== h) { a1 = new Float32Array(h); a2 = new Float32Array(h); }
	const m = inputs(p, on);
	for (let j = 0; j < h; j++) a1[j] = t[b1 + j];
	for (let i = 0; i < m; i++) { const o = w1 + on[i] * h; for (let j = 0; j < h; j++) a1[j] += t[o + j]; }
	for (let j = 0; j < h; j++) a2[j] = t[b2 + j];
	for (let i = 0; i < h; i++) { const v = a1[i]; if (v > 0) { const o = w2 + i * h; for (let j = 0; j < h; j++) a2[j] += v * t[o + j]; } }
	const all = p.me | p.op;
	let top = -Infinity, sum = 0, value = 0;
	for (let c = 0; c <= W; c++) {
		let z = t[bo + c];
		for (let j = 0; j < h; j++) if (a2[j] > 0) z += a2[j] * t[wo + j * (W + 1) + c];
		if (c === W) value = Math.fround(Math.tanh(z)); // tanh 와 exp 의 끝자리는 브라우저마다 다를 수 있다. 32비트로 맞추면 어디서나 같은 나무가 자란다
		else if (open(all, c)) { out[c] = z; if (z > top) top = z; } else out[c] = -Infinity;
	}
	for (let c = 0; c < W; c++) sum += out[c] = Math.fround(Math.exp(out[c] - top));
	for (let c = 0; c < W; c++) out[c] = Math.fround(out[c] / sum);
	if (net.memo) { const keep = new Float32Array(W + 1); for (let c = 0; c < W; c++) keep[c] = out[c]; keep[W] = value; net.memo.set(key, keep); }
	return value;
}
