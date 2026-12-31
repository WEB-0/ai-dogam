/* 4비트로 묶은 숫자 그림을 풀고 다루는 함수. 화면에서는 data.ts 에서 꺼내 쓴다. */
export interface Digits {
	/** 0…1 값. 0이 빈 종이, 1이 먹. 그림마다 side² 개씩 이어져 있다 (one 으로 꺼낸다) */
	images: Float32Array;
	labels: number[];
	/** 그림의 수 */
	n: number;
	/** 그림 한 변의 칸 수 */
	side: number;
}
export function open(side: number, labels: string, data: string): Digits {
	const bin = atob(data), images = new Float32Array(bin.length * 2);
	for (let i = 0; i < bin.length; i++) { const b = bin.charCodeAt(i); images[2 * i] = (b >> 4) / 15; images[2 * i + 1] = (b & 15) / 15; }
	return { images, labels: Array.from(labels, Number), n: labels.length, side };
}
/** i번째 그림 (복사하지 않은 조각) */
export const one = (d: Digits, i: number): Float32Array => d.images.subarray(i * d.side * d.side, (i + 1) * d.side * d.side);

/** 28×28 그림을 digits8 과 같은 방법으로 8×8 로 줄인다. 가장자리 두 줄을 빼고 3×3 칸씩 평균 낸다. 직접 쓴 숫자는 먼저 normalize 한다 */
export function shrink(img: ArrayLike<number>): Float32Array {
	const out = new Float32Array(64);
	for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) out[Math.floor(y / 3) * 8 + Math.floor(x / 3)] += img[(y + 2) * 28 + x + 2] / 9;
	return out;
}
