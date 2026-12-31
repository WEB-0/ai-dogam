/* ResNet. 층을 두 개씩 묶고, 묶음에 들어온 값을 그대로 더해 주는 지름길을 놓는다.
   신경망과 배우기는 73 가중치 초기화, 75 정규화와 함께 쓰는 worlds/depth 에 있다. 여기서 바꾸는 것은 층의 수와 지름길뿐이다. */
import { argmax } from '#kit/math.ts';
import * as nn from '#kit/nn.ts';
import { N, X, Y } from '../../worlds/depth/digits.ts';
import { CELLS, HE, type Deep, type Spec } from '../../worlds/depth/net.ts';
import { rms } from '../../worlds/depth/train.ts';

/** 가장 깊은 신경망의 층 수, 고치는 횟수(그림 200장을 20장씩 넣으니 모두 스무 번 본다), 학습률 */
export const DEEPEST = 30, STEPS = 200, RATE = 0.1;
export const spec = (depth: number, skip: boolean, seed = 1): Spec => ({ depth, act: 'relu', sd: HE, norm: 'batch', skip, seed });

/** 그림 200장을 모두 넣어 본 것. 묶음은 층 두 개다 */
export interface Survey {
	/** 묶음마다 ReLU 에 넣기 바로 전의 값. 그림마다 64개. 지름길이 있으면 들어온 값을 더한 뒤다 */
	z: readonly Float32Array[];
	/** 묶음마다 짝이 맞은 그림의 수 */
	pairs: readonly number[];
	/** 묶음마다 나온 값의 크기. 칠할 때 짙기를 맞춘다 */
	size: readonly number[];
	/** 그림마다 신경망이 읽은 숫자 */
	says: readonly number[];
	/** 맞힌 그림의 수 */
	right: number;
}
/** 배치 정규화가 쓸 평균과 폭. peek: 지금 함께 넣은 그림의 것(배우기 전), stat: 배우는 동안 모아 둔 것(배운 뒤) */
type Use = 'peek' | 'stat';
/**
 * 그림 200장을 part 장씩 나누어 넣어 본다. 배우는 동안 화면이 멈추지 않게, next() 한 번에 part 장을 넣거나 묶음 하나의 짝을 찾고 쉰다.
 * gone 은 빼 버릴 묶음. 신경망은 바뀌지 않는다. peek 이면 함께 넣은 그림에 따라 값이 달라지니 200장을 한꺼번에 넣는다
 */
export function* gauge(net: Deep, use: Use, gone?: ReadonlySet<number>, part = use === 'stat' ? 25 : N): Generator<undefined, Survey> {
	const room = (n: number) => new Float32Array(N * n), z = Array.from({ length: net.spec.depth / 2 }, () => room(CELLS)), h = z.map(() => room(CELLS)), score = room(10), mates: number[] = [];
	for (let i = 0; i < N; i += part) {
		net.freeze(true);
		const p = net.forward(nn.tensor(X.subarray(i * CELLS, (i + part) * CELLS), [part, CELLS]), use, gone);
		net.freeze(false);
		z.forEach((v, b) => { v.set(p.z[2 * b + 1].data, i * CELLS); h[b].set(p.h[2 * b + 1].data, i * CELLS); });
		score.set(p.logits.data, i * 10);
		yield;
	}
	for (const v of h) { mates.push(pairs(v)); yield; }
	const says = Y.map((_, i) => argmax(score.subarray(i * 10, i * 10 + 10)));
	return { z, pairs: mates, size: h.map(rms), says, right: says.filter((k, i) => k === Y[i]).length };
}
/** 쉬지 않고 한꺼번에 */
export function survey(net: Deep, use: Use, gone?: ReadonlySet<number>): Survey {
	const g = gauge(net, use, gone, N);
	let r = g.next();
	while (!r.done) r = g.next();
	return r.value;
}
/** 같은 씨앗이면 얕은 신경망의 층들은 깊은 신경망의 앞부분과 가중치가 같다. 배우기 전이라면 깊은 것 하나만 넣어 보고 잘라 쓰면 된다 */
export const front = (s: Survey, depth: number): Survey => ({ z: s.z.slice(0, depth / 2), pairs: s.pairs.slice(0, depth / 2), size: s.size.slice(0, depth / 2), says: [], right: 0 });

/** 그림마다 값 64개의 무늬가 가장 닮은 다른 그림을 짝으로 찾고, 짝이 같은 숫자인 그림을 센다. 닮은 정도는 상관계수. 아무렇게나 짝지으면 19장쯤이다 */
export function pairs(h: Float32Array): number {
	const n = h.length / CELLS, z = new Float32Array(h.length), best = new Float32Array(n).fill(-2), mate = new Int16Array(n);
	for (let i = 0; i < h.length; i += CELLS) {
		let u = 0, v = 0;
		for (let j = 0; j < CELLS; j++) u += h[i + j];
		u /= CELLS;
		for (let j = 0; j < CELLS; j++) v += (h[i + j] - u) ** 2;
		v = Math.sqrt(v) || 1;
		for (let j = 0; j < CELLS; j++) z[i + j] = (h[i + j] - u) / v;
	}
	for (let i = 1; i < n; i++) for (let q = 0; q < i; q++) {
		let s0 = 0, s1 = 0, s2 = 0, s3 = 0; // 네 줄로 나누어 더하면 세 배쯤 빠르다
		for (let j = 0, a = i * CELLS, b = q * CELLS; j < CELLS; j += 4) { s0 += z[a + j] * z[b + j]; s1 += z[a + j + 1] * z[b + j + 1]; s2 += z[a + j + 2] * z[b + j + 2]; s3 += z[a + j + 3] * z[b + j + 3]; }
		const s = s0 + s1 + s2 + s3;
		if (s > best[i]) { best[i] = s; mate[i] = q; }
		if (s > best[q]) { best[q] = s; mate[q] = i; }
	}
	return mate.reduce((c, k, i) => c + Number(Y[k] === Y[i]), 0);
}

/** 그림 pic 이 묶음 b 를 지날 때: 들어온 값 x, 두 층이 만든 값 f, 나가는 값 y. 지름길이 있으면 y = max(0, f + x) 이고, 묶음을 빼면 x 가 그대로 나간다 */
export function through(s: Survey, b: number, pic: number, skip: boolean, gone = false): { x: Float32Array; f: Float32Array; y: Float32Array } {
	const cut = (v: Float32Array) => v.slice(pic * CELLS, (pic + 1) * CELLS), pos = (v: Float32Array) => v.map((a) => Math.max(0, a));
	const x = b ? pos(cut(s.z[b - 1])) : cut(X), z = cut(s.z[b]);
	return { x, f: gone ? new Float32Array(CELLS) : skip ? z.map((a, i) => a - x[i]) : z, y: gone ? x : pos(z) };
}

/** 층 수마다 맞힌 그림의 비율(%). STEPS 번 고친 뒤, 가중치 다섯 벌(씨앗 1–5)의 평균. new 는 배운 적 없는 그림 1,000장. tests/resnet.test.ts 가 PyTorch 와 견준다 */
export const MEANS = {
	plain: { seen: [[2, 100], [6, 100], [10, 98.4], [14, 86], [18, 71.7], [20, 53.5], [22, 48.9], [26, 40.4], [30, 27.9]], new: [[2, 78.2], [6, 74.6], [10, 72.3], [14, 61.5], [18, 56.9], [20, 40.1], [22, 38.6], [26, 31.9], [30, 23]] },
	skip: { seen: [[2, 100], [6, 100], [10, 99.9], [14, 99.8], [18, 99.3], [20, 99.9], [22, 99.4], [26, 99.3], [30, 99.5]], new: [[2, 77.1], [6, 74], [10, 72.7], [14, 71.6], [18, 71.4], [20, 71.8], [22, 71.7], [26, 72.8], [30, 71.6]] }
} as const satisfies Record<string, Record<string, readonly (readonly [number, number])[]>>;

/**
 * 지름길이 없는 신경망을 열 배 오래(10 × STEPS 번) 가르친 뒤, 연습한 그림을 맞힌 비율(%). 가중치 다섯 벌(씨앗 1–5)의 평균이다.
 * 200장 가운데 맞힌 수는 20층이 197, 198, 183, 198, 197, 30층이 117, 80, 124, 61, 68. PyTorch 로 따로 배운 다섯 벌은 99.5%, 52%였다 (tools/train/resnet_facts.py long)
 */
export const LONGER = { d20: 97.3, d30: 45 };
