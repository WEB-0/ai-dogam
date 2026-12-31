/*
  그림 읽는 눈. 가까이서 본 운동장 그림(snaps.ts)과 거기에 붙은 문장의 짝만 보고 배웠다(CLIP 편). 종류 이름표나 상자는 본 적이 없다.

    const eye = await loadEye();
    const { patches, vec } = eye.look(small(buildScene(spec).img));     // 그림 한 장에 몇 밀리초
      patches   36×56. 6×6 칸마다 그 언저리에 무엇이 있는지 적은 숫자 56개. patches[칸 × 56 + i], 칸은 왼쪽 위부터 오른쪽으로
      vec       숫자 32개, 길이 1. 문장의 vec(clip.ts 의 read)과 곱해 더하면 그림과 문장의 닮은 정도가 된다
      seen      그림을 숫자 32개로 모을 때 칸마다 본 비율 36개 (머리 넷의 평균). 합이 1

  다른 모델에 이어 붙일 때는 patches 를 쓴다. 칸 하나가 낱말 하나처럼 들어간다. 화면의 96×96 좌표로 칸 하나는 16×16 이고, 합성곱을 다섯 번 지나 이웃 칸의 일도 조금 안다.
  그림의 한쪽을 가리고 싶으면 small() 을 거친 48×48 그림의 화소를 0.75 (모델이 0 으로 보는 값)로 채우고 다시 look 을 부른다.
  배우게 하는 파이썬은 tools/train/clip.py (Eye). 파이토치에서 patches 는 Eye.patches(x). 직접 만듦, CC0.
*/
import { unpack, type Packed, type T } from '../../kit/nn.ts';
import { conv, grid, type Layer } from '../scene/fast.ts';

/** 모델이 보는 그림 한 변의 화소 수, 칸의 수, 칸마다의 숫자, 모은 뒤의 숫자 */
export const SIDE = 48, CELLS = 6, WIDE = 56, OUT = 32;
const N = CELLS * CELLS, HEADS = 4;
/** 96×96 그림을 네 화소씩 평균 내어 48×48 로 줄인다. 값은 0…1, 1/255 단위 */
export function small(img: ArrayLike<number>): Float32Array {
	const o = new Float32Array(SIDE * SIDE * 3);
	for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) for (let c = 0; c < 3; c++) {
		const p = (y * 192 + x * 2) * 3 + c;
		o[(y * SIDE + x) * 3 + c] = Math.round(((img[p] + img[p + 3] + img[p + 288] + img[p + 291]) / 4) * 255) / 255;
	}
	return o;
}
/** 길이를 1로 맞춘다 */
export function unit(v: Float32Array): Float32Array { let s = 0; for (const x of v) s += x * x; s = Math.sqrt(s) || 1; return v.map((x) => x / s); }
/** y = W·x + b. W 는 [나가는 수, 들어오는 수] */
export function linear(w: T, b: T, x: Float32Array, at = 0): Float32Array {
	const [m, n] = w.shape, y = new Float32Array(m);
	for (let i = 0; i < m; i++) { let s = b.data[i]; for (let j = 0, p = i * n; j < n; j++) s += w.data[p + j] * x[at + j]; y[i] = s; }
	return y;
}

export interface Look { patches: Float32Array; vec: Float32Array; seen: Float32Array }
export class Eye {
	private layers: Layer[];
	private w: Record<string, T>;
	constructor(w: Record<string, T>) {
		this.w = w;
		this.layers = ['e1', 'e2', 'e3', 'e4', 'e5'].map((k, i) => {
			/* .w 는 나가는 채널마다 가장 큰 값이 1 이 되게 줄여 둔 것이라 .s 를 곱해 되돌린다 */
			const { data } = w[k + '.w'], s = w[k + '.s'].data, m = data.length / s.length;
			return { w: data.map((v, j) => v * s[Math.floor(j / m)]), b: w[k + '.b'].data, k: 3, stride: i === 2 || i === 4 ? 1 : 2, dil: 1, relu: true };
		});
	}
	get count() { return Object.entries(this.w).reduce((s, [k, v]) => s + (k.endsWith('.s') ? 0 : v.n), 0); }
	/** img: small() 을 거친 48×48×3 */
	look(img: Float32Array): Look {
		const n = SIDE * SIDE, x = new Float32Array(3 * n);
		for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) x[c * n + i] = (img[i * 3 + c] - 0.75) * 5;
		const { data } = this.layers.reduce((g, l) => conv(g, l), grid(x, 3, SIDE)), patches = new Float32Array(N * WIDE);
		for (let i = 0; i < N; i++) for (let c = 0; c < WIDE; c++) patches[i * WIDE + c] = data[c * N + i];
		return { patches, ...this.pool(patches) };
	}
	/** 조각 벡터 36개를 숫자 32개로 모은다. 모든 칸의 평균이 물음이 되어, 칸마다 얼마나 볼지 정한다 */
	pool(patches: Float32Array): { vec: Float32Array; seen: Float32Array } {
		const { w } = this, p = patches.map((v, i) => v + w.pos.data[i]), mid = new Float32Array(WIDE), dh = WIDE / HEADS, z = new Float32Array(WIDE), seen = new Float32Array(N);
		for (let i = 0; i < p.length; i++) mid[i % WIDE] += p[i] / N;
		const q = linear(w['q.w'], w['q.b'], mid), ks = Array.from({ length: N }, (_, i) => linear(w['k.w'], w['k.b'], p, i * WIDE)), vs = ks.map((_, i) => linear(w['v.w'], w['v.b'], p, i * WIDE));
		for (let h = 0; h < HEADS; h++) {
			const s = ks.map((k) => { let a = 0; for (let j = h * dh; j < (h + 1) * dh; j++) a += q[j] * k[j]; return a / Math.sqrt(dh); }), top = Math.max(...s), e = s.map((a) => Math.exp(a - top)), sum = e.reduce((a, b) => a + b, 0);
			e.forEach((a, i) => { a /= sum; seen[i] += a / HEADS; for (let j = h * dh; j < (h + 1) * dh; j++) z[j] += a * vs[i][j]; });
		}
		return { vec: unit(linear(w['out.w'], w['out.b'], z)), seen };
	}
}
let eye: Promise<Eye> | undefined;
/** 가중치(약 140KB)는 처음 부를 때 한 번만 받는다. 받다가 끊기면 다음에 부를 때 다시 받는다 */
export const loadEye = (): Promise<Eye> => (eye ??= import('./eye.json').then((m) => new Eye(unpack(m.default as unknown as Packed))).catch((e: unknown): never => { eye = undefined; throw e; }));
