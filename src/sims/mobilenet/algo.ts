/* 보통 합성곱과 쪼갠 합성곱의 곱셈을 세고, 두 방식으로 만든 작은 숫자 읽기 모델을 돌린다. 모델은 tools/train/mobilenet.py 가 학습했다. */
import * as nn from '#kit/nn.ts';
import { softmax } from '#kit/math.ts';
import { SIDE } from '../../worlds/digits/brush.ts';
import fullFile from './full.json';
import splitFile from './split.json';

/** 들어오는 그림의 수와 필터 한 변. 화면의 층에서는 8장, 3×3칸 */
export const INPUTS = 8, K = 3, NINE = K * K;

/** 결과 그림의 점 하나를 만들 때의 곱셈. 만들 그림이 n장, 들어오는 그림이 m장 */
export const whole = (n: number, m = INPUTS) => n * m * NINE;
export const scan = (m = INPUTS) => m * NINE;
export const mix = (n: number, m = INPUTS) => n * m;
export const split = (n: number, m = INPUTS) => scan(m) + mix(n, m);
/** 쪼갠 쪽이 보통의 몇 배인가. m 은 지워지고 1/n + 1/9 만 남는다 */
export const ratio = (n: number) => 1 / n + 1 / NINE;

/** 숫자 읽기 모델의 층. 3×3 합성곱(28×28 → 14×14, 8장) 다음에 [들어오는 그림, 만들 그림, 건너뛰는 칸, 결과 한 변] 셋, 끝에 그림마다 평균 내어 열 점수로 */
export const FIRST = { out: 8, side: 14 } as const;
export const BODY = [[8, 16, 1, 14], [16, 16, 2, 7], [16, 32, 1, 7]] as const;
/** 숫자 한 장을 읽는 데 드는 곱셈을 종류대로 나눈 것. 가장자리 밖의 빈칸(0)과 곱하는 것도 센다. 첫 층과 마지막 점수는 두 모델 모두 보통 곱셈이다 */
export function bill(parted: boolean): { whole: number; scan: number; mix: number } {
	const out = { whole: FIRST.side ** 2 * NINE * FIRST.out + BODY[2][1] * 10, scan: 0, mix: 0 };
	for (const [m, n, , side] of BODY) if (parted) { out.scan += side * side * scan(m); out.mix += side * side * mix(n, m); } else out.whole += side * side * whole(n, m);
	return out;
}
export const cost = (parted: boolean) => { const b = bill(parted); return b.whole + b.scan + b.mix; };

export interface Read { probs: number[]; logits: number[]; /** 첫 층이 만든 그림 여덟 장. 8×14×14 */ first: Float32Array }
export interface Reader { read(img: ArrayLike<number>): Read; parted: boolean; /** 가중치의 수 */ size: number }

export function reader(file: unknown, parted: boolean): Reader {
	const p = nn.unpack(file as nn.Packed), size = Object.values(p).reduce((s, t) => s + t.n, 0);
	return {
		parted, size,
		read(img) {
			let x = nn.relu(nn.conv2d(nn.tensor(img, [1, 1, SIDE, SIDE]), p['first.w'], p['first.b'], { stride: 2, pad: 1 }));
			const first = x.data;
			BODY.forEach(([m, , stride], i) => {
				if (!parted) { x = nn.relu(nn.conv2d(x, p[`conv${i + 1}.w`], p[`conv${i + 1}.b`], { stride, pad: 1 })); return; }
				/* 장마다 훑기: 그림마다 필터 한 장씩 */
				x = nn.relu(nn.conv2d(x, p[`scan${i + 1}.w`], p[`scan${i + 1}.b`], { stride, pad: 1, groups: m }));
				/* 장끼리 섞기: 같은 자리의 값끼리 1×1 */
				x = nn.relu(nn.conv2d(x, p[`mix${i + 1}.w`], p[`mix${i + 1}.b`]));
			});
			const logits = Array.from(nn.add(nn.matmul(nn.globalPool(x), p['fc.w']), p['fc.b']).data);
			return { logits, probs: softmax(logits), first };
		}
	};
}
export const loadFull = () => reader(fullFile, false);
export const loadSplit = () => reader(splitFile, true);

/**
 * 두 모델이 한 장을 읽는 데 걸린 시간(밀리초). 번갈아 여러 번 재어 가장 짧은 것을 고른다. 다른 일이 끼어들면 길어지기만 하기 때문이다.
 * 시계가 0.1밀리초보다 잘게 재지 못하므로, 두 쪽 모두 한 번 잴 때 3밀리초쯤 걸리도록 여러 장을 묶는다.
 */
export function stopwatch(a: Reader, b: Reader, img: ArrayLike<number>, rounds = 24, clock = () => performance.now()): [number, number] {
	const lap = (m: Reader, k: number) => { const s = clock(); for (let i = 0; i < k; i++) m.read(img); return (clock() - s) / k; };
	/* 앞의 몇 번은 브라우저가 코드를 빠르게 바꾸는 동안이라 버린다 */
	for (let i = 0; i < 30; i++) { a.read(img); b.read(img); }
	const both = [a, b], many = both.map((m) => Math.max(1, Math.round(3 / Math.max(0.01, lap(m, 5))))), best: [number, number] = [Infinity, Infinity];
	for (let i = 0; i < rounds; i++) both.forEach((m, k) => (best[k] = Math.min(best[k], lap(m, many[k]))));
	return best;
}
