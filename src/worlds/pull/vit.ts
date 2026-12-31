/*
  그림을 조각으로 잘라 한 줄로 읽는 작은 비전 트랜스포머(ViT). 계산은 모두 이 브라우저에서 한다. ViT 편이 쓰고, 조각을 가리고 채우는 편이 이어받는다.

    const tiles = cut(img);                 // 28×28 그림 → 7×7칸 조각 열여섯 장. 왼쪽 위부터 오른쪽으로, 다음 줄로. cut(img, 4) 는 마흔아홉 장
    glue(tiles)                             // 조각 → 28×28 그림
    const vit = loadVit();                  // 자리 번호를 더하는 모델. loadNowhere() 는 자리 번호 없이 배운 같은 모양의 모델
    const r = vit.read(tiles);              // tiles[k] 는 k번 자리에 놓인 조각
    r.probs                                 // 숫자 0…9 마다의 확률
    r.attn[층][머리][보는 칸][보이는 칸]        // 한 줄의 합은 1. 0번 칸은 답 칸, k + 1 번 칸은 k번 자리의 조각
    vit.read(tiles, new Set([5]))           // 5번 자리의 조각을 빼고 읽는다. 줄이 그만큼 짧아질 뿐이라 몇 장을 빼도 된다

  다른 모델에 쓰기: Layers 는 숫자 d 개짜리 칸이 늘어선 줄이면 무엇이든 받는 트랜스포머 층이다. 가중치 이름은
    h.0.ln1.weight, h.0.ln1.bias, h.0.qkv.w [d, 3d], h.0.qkv.b, h.0.out.w [d, d], h.0.ln2.*, h.0.up.w [d, m], h.0.down.w [m, d], …
  이고 w 는 모두 [들어오는 수, 나가는 수] 다. 이름의 앞머리(h)는 바꿀 수 있어서 한 파일에 두 벌(읽는 쪽 h, 그리는 쪽 g)을 넣어도 된다.
  조각을 그림으로 보이고 끌고 누르는 것은 Patches.svelte, 한 줄로 늘어놓고 호를 긋는 것은 Row.svelte, 숫자 열 개의 막대는 Ten.svelte.
  배우게 하는 파이썬은 tools/train/vit.py (PyTorch 판과, 몇 배 빠른 C 판 vit_kernel.c). 재어 둔 값은 measured.ts.
  손글씨 6만 장(MNIST)으로 배웠다. 출처 표시는 src/worlds/digits/data.ts 의 SOURCE.
*/
import { unpack, type Packed, type T } from '#kit/nn.ts';
import { softmax } from '#kit/math.ts';
import vitFile from './vit.json';
import nowhereFile from './nowhere.json';

/** 그림 한 변의 칸 수 */
export const SIDE = 28;

/** 그림을 side×side 칸 조각으로 자른다 */
export function cut(img: ArrayLike<number>, side = 7): Float32Array[] {
	const g = SIDE / side;
	return Array.from({ length: g * g }, (_, k) => {
		const t = new Float32Array(side * side), top = Math.floor(k / g) * side, left = (k % g) * side;
		for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) t[y * side + x] = img[(top + y) * SIDE + left + x];
		return t;
	});
}
/** 자리마다 놓인 조각을 다시 그림 한 장으로 붙인다. 없는 조각(undefined)은 빈 종이로 둔다 */
export function glue(tiles: readonly (ArrayLike<number> | undefined)[]): Float32Array {
	const g = Math.sqrt(tiles.length), side = SIDE / g, img = new Float32Array(SIDE * SIDE);
	tiles.forEach((t, k) => { if (t) for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) img[(Math.floor(k / g) * side + y) * SIDE + (k % g) * side + x] = t[y * side + x]; });
	return img;
}

/* ---------- 계산 ---------- */
type Weights = Record<string, T>;
/** y = x·w + b 를 칸마다. x [n × a], w [a × m] */
export function linear(x: Float32Array, n: number, w: T, b: T): Float32Array {
	const [a, m] = w.shape, W = w.data, B = b.data, y = new Float32Array(n * m);
	for (let t = 0; t < n; t++) {
		const o = t * m;
		for (let j = 0; j < m; j++) y[o + j] = B[j];
		for (let i = 0; i < a; i++) { const v = x[t * a + i]; if (v !== 0) for (let j = 0, p = i * m; j < m; j++) y[o + j] += v * W[p + j]; }
	}
	return y;
}
/** 층 정규화: 칸마다 숫자 d 개를 평균 0, 표준편차 1로 맞춘 뒤 배운 수를 곱하고 더한다 */
export function norm(x: Float32Array, n: number, gain: T, bias: T): Float32Array {
	const d = gain.n, y = new Float32Array(n * d);
	for (let t = 0; t < n; t++) {
		let u = 0, s = 0;
		for (let i = 0; i < d; i++) u += x[t * d + i];
		u /= d;
		for (let i = 0; i < d; i++) s += (x[t * d + i] - u) ** 2;
		s = 1 / Math.sqrt(s / d + 1e-5);
		for (let i = 0; i < d; i++) y[t * d + i] = (x[t * d + i] - u) * s * gain.data[i] + bias.data[i];
	}
	return y;
}
const gelu = (x: number) => 0.5 * x * (1 + Math.tanh(0.7978845608 * (x + 0.044715 * x * x * x)));

/** 트랜스포머의 층들. 서로 보기(어텐션)와 칸마다 하는 계산을 번갈아 한다 */
export class Layers {
	readonly count: number;
	constructor(readonly w: Weights, readonly heads: number, readonly name = 'h') { this.count = Object.keys(w).filter((k) => k.startsWith(name + '.') && k.endsWith('.qkv.w')).length; }
	/** x [칸 × d] 를 모든 층에 차례로 넣는다. attn[층][머리] 는 [보는 칸 × 보이는 칸] 을 한 줄로 이은 것 */
	run(input: Float32Array, n: number): { x: Float32Array; attn: Float32Array[][] } {
		const d = input.length / n, H = this.heads, h = d / H, root = Math.sqrt(h), x = input.slice(), attn: Float32Array[][] = [];
		for (let l = 0; l < this.count; l++) {
			const w = (k: string) => this.w[`${this.name}.${l}.${k}`], q = linear(norm(x, n, w('ln1.weight'), w('ln1.bias')), n, w('qkv.w'), w('qkv.b')), y = new Float32Array(n * d), looks: Float32Array[] = [];
			for (let e = 0; e < H; e++) {
				const a = new Float32Array(n * n), at = e * h;
				for (let t = 0; t < n; t++) {
					let top = -Infinity, sum = 0;
					for (let j = 0; j < n; j++) { let s = 0; for (let i = 0; i < h; i++) s += q[t * 3 * d + at + i] * q[j * 3 * d + d + at + i]; a[t * n + j] = s /= root; if (s > top) top = s; }
					for (let j = 0; j < n; j++) sum += a[t * n + j] = Math.exp(a[t * n + j] - top);
					for (let j = 0; j < n; j++) { const v = (a[t * n + j] /= sum); for (let i = 0; i < h; i++) y[t * d + at + i] += v * q[j * 3 * d + 2 * d + at + i]; }
				}
				looks.push(a);
			}
			attn.push(looks);
			const o = linear(y, n, w('out.w'), w('out.b')); for (let i = 0; i < x.length; i++) x[i] += o[i];
			const u = linear(norm(x, n, w('ln2.weight'), w('ln2.bias')), n, w('up.w'), w('up.b')); for (let i = 0; i < u.length; i++) u[i] = gelu(u[i]);
			const v = linear(u, n, w('down.w'), w('down.b')); for (let i = 0; i < x.length; i++) x[i] += v[i];
		}
		return { x, attn };
	}
}

export interface Seen {
	/** 숫자 0…9 마다의 확률 */
	probs: number[];
	/** 소프트맥스 전의 점수 */
	logits: number[];
	/** [층][머리][보는 칸][보이는 칸]. 0 은 답 칸, k + 1 은 k번 자리. 뺀 자리의 줄과 칸은 모두 0 */
	attn: number[][][][];
	/** 읽은 자리의 번호. 뺀 자리는 들어 있지 않다 */
	seats: number[];
	/** 마지막 층을 지나 정규화한 숫자 [(1 + 읽은 자리) × d]. 맨 앞이 답 칸 */
	z: Float32Array;
}
export class Vit {
	/** 조각 한 변의 칸 수, 조각 수, 칸마다의 숫자 수 */
	readonly side: number; readonly n: number; readonly d: number;
	readonly layers: Layers;
	constructor(readonly w: Weights, heads = 4) {
		const [a, d] = w['cut.w'].shape;
		this.side = Math.sqrt(a); this.n = (SIDE / this.side) ** 2; this.d = d; this.layers = new Layers(w, heads);
	}
	/** 가중치의 수 */
	get count() { return Object.values(this.w).reduce((s, t) => s + t.n, 0); }
	/** 자리마다 놓인 조각을 읽는다. off 는 뺄 자리 */
	read(tiles: readonly ArrayLike<number>[], off?: ReadonlySet<number>): Seen {
		const { w, d, n } = this, seats = Array.from({ length: n }, (_, k) => k).filter((k) => !off?.has(k)), N = seats.length + 1, P = this.side * this.side;
		const flat = new Float32Array(seats.length * P); seats.forEach((k, i) => flat.set(tiles[k], i * P));
		const x = new Float32Array(N * d); x.set(w.cls.data); x.set(linear(flat, seats.length, w['cut.w'], w['cut.b']), d);
		if (w.wpe) seats.forEach((k, i) => { for (let j = 0; j < d; j++) x[(i + 1) * d + j] += w.wpe.data[k * d + j]; });
		const r = this.layers.run(x, N), z = norm(r.x, N, w['ln.weight'], w['ln.bias']), logits = Array.from(linear(z.subarray(0, d), 1, w['head.w'], w['head.b']));
		const at = [0, ...seats.map((k) => k + 1)], empty = () => new Array<number>(n + 1).fill(0);
		const attn = r.attn.map((l) => l.map((a) => { const m = Array.from({ length: n + 1 }, empty); at.forEach((p, i) => at.forEach((q, j) => (m[p][q] = a[i * N + j]))); return m; }));
		return { probs: softmax(logits), logits, attn, seats, z };
	}
}
/** 자리 번호를 더하는 ViT. 부를 때마다 가중치를 새로 풀므로 한 번 불러 두고 쓴다 */
export const loadVit = (): Vit => new Vit(unpack(vitFile as unknown as Packed));
/** 자리 번호 없이 배운 ViT. 조각을 어떻게 뒤섞어도 답이 같다 */
export const loadNowhere = (): Vit => new Vit(unpack(nowhereFile as unknown as Packed));
