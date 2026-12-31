/*
  되살리기 묶음(139 오토인코더, 140 VAE, 141 VQ-VAE)이 신경망에 넣어 보는 그림. 모두 28×28칸이고 0이 빈 종이, 1이 먹이다.

    people(7)               // 네 사람이 쓴 7. 버릇이 서로 다른 것을 시험 그림에서 골랐다 (신경망이 배울 때 보지 못한 글씨)
    ODD                     // 숫자가 아닌 그림 넷 { name, img }
    speckle(img, 0.2, 5)    // 칸 다섯에 하나꼴로 아무 짙기나 뿌린 그림. 셋째 값이 같으면 늘 같은 잡음이다
    differ(a, b)            // 짙기가 절반 넘게 다른 칸의 수
*/
import { rng } from '../../kit/rng.ts';
import { open } from '../digits/image.ts';
import { paint, SIDE, stroke, type Point } from '../digits/brush.ts';
import { PEOPLE } from './people.ts';

export const CELLS = SIDE * SIDE, EACH = 4;
let all: Float32Array | undefined;
export function people(d: number): Float32Array[] {
	all ??= open(SIDE, '', PEOPLE).images;
	return Array.from({ length: EACH }, (_, i) => all!.slice((d * EACH + i) * CELLS, (d * EACH + i + 1) * CELLS));
}

/** 28×28칸에 곧은 선으로 이어 그린다 */
function lines(...list: readonly (readonly Point[])[]): Float32Array {
	const img = new Float32Array(CELLS);
	for (const l of list) for (let i = 1; i < l.length; i++) stroke(img, l[i - 1][0], l[i - 1][1], l[i][0], l[i][1]);
	return img;
}
const star: Point[] = Array.from({ length: 6 }, (_, i) => { const a = (i * 4 * Math.PI) / 5; return [14 + 10.5 * Math.sin(a), 15 - 10.5 * Math.cos(a)] as const; });
const round = (cx: number, cy: number, r: number, from = 0, to = 2 * Math.PI): Point[] => Array.from({ length: 33 }, (_, i) => { const a = from + ((to - from) * i) / 32; return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as const; });
export const ODD: readonly { name: string; img: Float32Array }[] = [
	{ name: '집', img: lines([[4.5, 14], [14, 4.5], [23.5, 14]], [[7, 12.5], [7, 23.5], [21, 23.5], [21, 12.5]]) },
	{ name: '한글 가', img: lines([[4.5, 7], [14, 7], [13, 13], [10, 18], [5, 22]], [[20, 4], [20, 24]], [[20, 13], [25, 13]]) },
	{ name: '별', img: lines(star) },
	{ name: '웃는 얼굴', img: lines(round(14, 14, 10), [[10.5, 11], [10.5, 12]], [[17.5, 11], [17.5, 12]], round(14, 15, 5, 0.35, Math.PI - 0.35)) }
];

export function speckle(img: ArrayLike<number>, share: number, seed: number): Float32Array {
	const r = rng(seed);
	return Float32Array.from(img, (v) => { const hit = r.next() < share, ink = r.next(); return hit ? ink : v; });
}
export function differ(a: ArrayLike<number>, b: ArrayLike<number>): number {
	let n = 0;
	for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 0.5) n++;
	return n;
}
export { paint };
