/*
  손글씨 숫자를 알아맞히는 작은 신경망 둘. 합성곱(cnn)과 완전연결(mlp).
  MNIST 로 tools/train/digits.py 가 학습했고, 셈은 모두 이 브라우저에서 한다.
  두 모델의 뒤쪽(784 → 32 → 10)은 크기가 같다. 앞에 합성곱 두 층이 있느냐만 다르다.
*/
import * as nn from '#kit/nn.ts';
import { softmax } from '#kit/math.ts';
import { SIDE } from './brush.ts';
import cnnFile from './cnn.json';
import mlpFile from './mlp.json';

export { accuracy, shift_accuracy } from './measured.ts';

/* ---------- 모델 ---------- */
/** 층의 크기. 합성곱 층은 [채널, 세로, 가로] */
export const CNN_SHAPES = { input: [1, 28, 28], conv1: [8, 28, 28], pool1: [8, 14, 14], conv2: [16, 14, 14], pool2: [16, 7, 7], hidden: [32], logits: [10] } as const;
export const MLP_SHAPES = { input: [784], hidden: [32], logits: [10] } as const;

/** 층마다의 텐서. conv1·conv2·hidden 은 ReLU 를 지난 값이다. 여러 장이면 맨 앞에 장 수가 붙는다 */
export interface CnnGraph { input: nn.T; conv1: nn.T; pool1: nn.T; conv2: nn.T; pool2: nn.T; hidden: nn.T; logits: nn.T }
export interface MlpGraph { input: nn.T; hidden: nn.T; logits: nn.T }

export interface CnnOut {
	/** 숫자 0…9 마다의 확률 */
	probs: number[];
	/** 소프트맥스 전의 점수 */
	logits: number[];
	/** 8×28×28. 채널 c 의 (y, x) 는 (c·28 + y)·28 + x 번째 */
	conv1: Float32Array;
	/** 8×14×14 */
	pool1: Float32Array;
	/** 16×14×14 */
	conv2: Float32Array;
	/** 16×7×7 */
	pool2: Float32Array;
	/** 32 */
	hidden: Float32Array;
}
export interface MlpOut { probs: number[]; logits: number[]; hidden: Float32Array }

export interface Net<Out, Graph, Name extends string, Shapes> {
	/** 28×28 그림 한 장(0…1, 784개)을 넣는다 */
	forward(img: ArrayLike<number>): Out;
	/** 같은 셈을 텐서로 한다. 784×n 개짜리 텐서를 넣고 backward() 를 부르면 input 과 모든 층의 grad 가 채워진다 */
	graph(img: nn.T): Graph;
	/** 학습된 가중치. 합성곱 w 는 [나가는 채널, 들어오는 채널, 세로, 가로], 완전연결 w 는 [들어오는 수, 나가는 수] */
	params: Record<Name, nn.T>;
	shapes: Shapes;
	/** 가중치의 수 */
	count: number;
}
export type Cnn = Net<CnnOut, CnnGraph, 'conv1.w' | 'conv1.b' | 'conv2.w' | 'conv2.b' | 'fc1.w' | 'fc1.b' | 'fc2.w' | 'fc2.b', typeof CNN_SHAPES>;
export type Mlp = Net<MlpOut, MlpGraph, 'fc1.w' | 'fc1.b' | 'fc2.w' | 'fc2.b', typeof MLP_SHAPES>;

const weights = <N extends string>(file: unknown) => nn.unpack(file as nn.Packed) as Record<N, nn.T>;
const total = (p: Record<string, nn.T>) => Object.values(p).reduce((s, t) => s + t.n, 0);

/* 입력 텐서와 그 모양을 맞춘 것. 기울기를 구하지 않는 텐서를 넣어도 가운데 층의 기울기는 나오게 한다 */
function entry(img: nn.T, shape: readonly number[], track: boolean): [nn.T, nn.T] {
	const full = [img.n / (SIDE * SIDE), ...shape];
	const input = track && !img.need ? new nn.T(img.data, img.shape, true) : img;
	return [input, nn.reshape(input, full)];
}

export function cnnFrom(file: unknown): Cnn {
	const p = weights<keyof Cnn['params']>(file);
	const pad = (p['conv1.w'].shape[2] - 1) / 2;
	const run = (img: nn.T, track: boolean): CnnGraph => {
		const [input, x] = entry(img, [1, SIDE, SIDE], track);
		const conv1 = nn.relu(nn.conv2d(x, p['conv1.w'], p['conv1.b'], { pad })), pool1 = nn.maxPool(conv1);
		const conv2 = nn.relu(nn.conv2d(pool1, p['conv2.w'], p['conv2.b'], { pad: (p['conv2.w'].shape[2] - 1) / 2 })), pool2 = nn.maxPool(conv2);
		const hidden = nn.relu(nn.add(nn.matmul(nn.reshape(pool2, [x.shape[0], 784]), p['fc1.w']), p['fc1.b']));
		return { input, conv1, pool1, conv2, pool2, hidden, logits: nn.add(nn.matmul(hidden, p['fc2.w']), p['fc2.b']) };
	};
	return {
		params: p, shapes: CNN_SHAPES, count: total(p),
		graph: (img) => run(img, true),
		forward(img) {
			const g = run(nn.tensor(img, [SIDE * SIDE]), false), logits = Array.from(g.logits.data);
			return { probs: softmax(logits), logits, conv1: g.conv1.data, pool1: g.pool1.data, conv2: g.conv2.data, pool2: g.pool2.data, hidden: g.hidden.data };
		}
	};
}
export function mlpFrom(file: unknown): Mlp {
	const p = weights<keyof Mlp['params']>(file);
	const run = (img: nn.T, track: boolean): MlpGraph => {
		const [input, x] = entry(img, [SIDE * SIDE], track);
		const hidden = nn.relu(nn.add(nn.matmul(x, p['fc1.w']), p['fc1.b']));
		return { input, hidden, logits: nn.add(nn.matmul(hidden, p['fc2.w']), p['fc2.b']) };
	};
	return {
		params: p, shapes: MLP_SHAPES, count: total(p),
		graph: (img) => run(img, true),
		forward(img) {
			const g = run(nn.tensor(img, [SIDE * SIDE]), false), logits = Array.from(g.logits.data);
			return { probs: softmax(logits), logits, hidden: g.hidden.data };
		}
	};
}
/** 합성곱 신경망. 부를 때마다 가중치를 새로 풀어 주므로 한 번 불러 두고 쓴다 */
export const loadCnn = (): Cnn => cnnFrom(cnnFile);
/** 완전연결 신경망 (784-32-10) */
export const loadMlp = (): Mlp => mlpFrom(mlpFile);

/** 점수 가운데 k번 답의 것만 꺼낸 숫자 하나. score(g.logits, 7).backward() 처럼 쓴다 (Grad-CAM) */
export function score(logits: nn.T, k: number): nn.T {
	const one = new Float32Array(10); one[k] = 1;
	return nn.sum(nn.mul(logits, nn.tensor(one, [10])));
}

/* ---------- 그림 다듬기 ---------- */
/** 그림을 오른쪽으로 dx칸, 아래로 dy칸 옮긴다. 빈자리는 0, 밖으로 나간 부분은 잘린다 */
export function slide(img: ArrayLike<number>, dx: number, dy = 0): Float32Array {
	const out = new Float32Array(SIDE * SIDE);
	for (let y = Math.max(0, dy); y < Math.min(SIDE, SIDE + dy); y++) for (let x = Math.max(0, dx); x < Math.min(SIDE, SIDE + dx); x++) out[y * SIDE + x] = img[(y - dy) * SIDE + x - dx];
	return out;
}

/**
 * 직접 그린 그림을 MNIST 와 같은 꼴로 맞춘다.
 * 긴 쪽이 20칸이 되게 크기를 바꾸고, 무게중심을 한가운데(MNIST 는 15번째 칸의 가운데)로 옮긴다.
 * 빈 그림은 빈 그림 그대로 돌려준다.
 */
export function normalize(img: ArrayLike<number>): Float32Array {
	const out = new Float32Array(SIDE * SIDE);
	let l = SIDE, r = -1, t = SIDE, b = -1, m = 0, cx = 0, cy = 0;
	for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
		const v = img[y * SIDE + x];
		m += v; cx += v * (x + 0.5); cy += v * (y + 0.5);
		if (v > 0.1) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); }
	}
	if (r < 0) return out;
	cx /= m; cy /= m;
	/* 점 하나처럼 아주 작은 그림은 2.5배까지만 키운다 */
	const k = Math.min(2.5, 20 / Math.max(r - l + 1, b - t + 1)), S = 4;
	const at = (x: number, y: number) => (x < 0 || y < 0 || x >= SIDE || y >= SIDE ? 0 : img[y * SIDE + x]);
	let top = 0;
	for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
		/* 칸 하나를 4×4 로 잘게 나누어 원래 그림에서 읽고 평균 낸다 */
		let s = 0;
		for (let i = 0; i < S; i++) for (let j = 0; j < S; j++) {
			const u = (x + (j + 0.5) / S - 14.5) / k + cx - 0.5, v = (y + (i + 0.5) / S - 14.5) / k + cy - 0.5;
			const x0 = Math.floor(u), y0 = Math.floor(v), fx = u - x0, fy = v - y0;
			s += (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
		}
		top = Math.max(top, (out[y * SIDE + x] = s / (S * S)));
	}
	for (let i = 0; i < out.length; i++) out[i] /= top;
	return out;
}
