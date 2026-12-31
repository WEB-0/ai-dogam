/* 표와 띠 그림이 함께 쓰는 칠하기 */
import type { Colors } from '#kit';
import { inks, shade } from '../../worlds/sound/picture.ts';

/** 진하기 표 S[시간][높이] 0…100 을 칸이 보이게 칠한다. up 이면 시간이 아래에서 위로 가고, 높은 소리가 왼쪽에 놓인다 */
export function strip(g: CanvasRenderingContext2D, S: readonly ArrayLike<number>[], x: number, y: number, w: number, h: number, c: Colors, up = false) {
	const n = S.length, rows = S[0].length, sheet = document.createElement('canvas'), W = up ? rows : n, H = up ? n : rows, img = new ImageData(W, H), ink = inks(c);
	for (let t = 0; t < n; t++) for (let k = 0; k < rows; k++) {
		const q = ink[shade(S[t][k] / 100)], p = (up ? (n - 1 - t) * W + (rows - 1 - k) : (rows - 1 - k) * W + t) * 4;
		img.data[p] = q[0]; img.data[p + 1] = q[1]; img.data[p + 2] = q[2]; img.data[p + 3] = 255;
	}
	sheet.width = W; sheet.height = H; sheet.getContext('2d')!.putImageData(img, 0, 0);
	g.imageSmoothingEnabled = false; g.drawImage(sheet, x, y, w, h);
}
/** 두 순간이 이만큼 다르면 가장 진하게 칠한다 (d 의 단위) */
export const DEEP = 9;
