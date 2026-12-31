/* 3×3 창으로 사진을 훑는 계산. 밝기를 0…100 정수로 두어서 화면에 적힌 셈이 끝자리까지 맞는다. */
import { gray96, type PhotoName } from '#data/photos.ts';

/** 사진 한 변의 칸 수 */
export const N = 48;
/** 창이 놓이는 자리는 가장자리 한 줄을 뺀 46×46 */
export const M = N - 2;
/** 숫자 아홉 개. 왼쪽 위부터 가로로 읽는다 */
export type Nine = readonly number[];

export const FILTERS = {
	v: { name: '세로 테두리', k: [-1, 0, 1, -2, 0, 2, -1, 0, 1] as Nine },
	h: { name: '가로 테두리', k: [-1, -2, -1, 0, 0, 0, 1, 2, 1] as Nine },
	blur: { name: '흐리게', k: [1, 1, 1, 1, 1, 1, 1, 1, 1] as Nine },
	sharp: { name: '또렷하게', k: [0, -1, 0, -1, 5, -1, 0, -1, 0] as Nine }
};
export type FilterKey = keyof typeof FILTERS;

/** 쓸 사진과, 96×96 그림에서 잘라 낼 자리(왼쪽, 위, 한 변), 처음에 창을 놓을 곳(줄, 칸) */
export const SHOTS = {
	coffee: { name: '커피 잔', box: [16, 0, 72], home: [21, 5] },
	brick: { name: '벽돌담', box: [20, 20, 48], home: [25, 13] },
	rocket: { name: '로켓', box: [16, 24, 72], home: [27, 19] },
	cat: { name: '고양이', box: [8, 4, 72], home: [25, 22] }
} as const satisfies Partial<Record<PhotoName, unknown>>;
export type ShotKey = keyof typeof SHOTS;

/** 잘라서 48×48칸으로 줄인 사진(칸마다 덮은 넓이만큼 평균). 0 검정 … 100 흰색 */
export function shot(name: ShotKey): Uint8Array {
	const g = gray96(name), [x0, y0, side] = SHOTS[name].box, r = side / N, out = new Uint8Array(N * N);
	const part = (from: number) => { const p: [number, number][] = []; for (let j = Math.floor(from); j < from + r - 1e-9; j++) p.push([j, Math.min(from + r, j + 1) - Math.max(from, j)]); return p; };
	for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
		let s = 0;
		for (const [y, a] of part(y0 + i * r)) for (const [x, b] of part(x0 + j * r)) s += a * b * g[y * 96 + x];
		out[i * N + j] = Math.floor((s / (r * r)) * 100 + 0.5);
	}
	return out;
}

/** 창의 한가운데가 r줄 c칸일 때 창 아래에 놓이는 밝기 아홉 개 */
export function under(p: ArrayLike<number>, r: number, c: number): number[] {
	const out: number[] = [];
	for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) out.push(p[(r + i) * N + c + j]);
	return out;
}
/** 같은 자리끼리 곱해서 모두 더한다 */
export const weigh = (x: Nine, w: Nine) => x.reduce((s, v, i) => s + v * w[i], 0);

/** 창으로 사진 전체를 훑은 결과. 창 한가운데 자리에 적으므로 가장자리 한 줄은 0으로 비어 있다 */
export function sweep(p: ArrayLike<number>, w: Nine): Int32Array {
	const out = new Int32Array(N * N);
	for (let r = 1; r <= M; r++) for (let c = 1; c <= M; c++) {
		let s = 0;
		for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) s += w[i * 3 + j] * p[(r + i - 1) * N + c + j - 1];
		out[r * N + c] = s;
	}
	return out;
}
