/* 틀린 정도를 높이로 나타낸 골짜기. 가로와 세로는 모델이 가진 숫자 두 개다. */
export type V2 = readonly [number, number];
export interface Valley {
	key: string; name: string;
	/** 높이와 기울기 [L, ∂L/∂x, ∂L/∂y] */
	at: (x: number, y: number) => readonly [number, number, number];
	start: V2;
	levels: number[];
	/** 가장 낮은 곳 */
	low: V2;
}
export const DOMAIN = { x: [-4, 4] as [number, number], y: [-2.2, 2.2] as [number, number] };

/** 깊이 a, 너비 s 인 웅덩이 하나 */
const pit = (a: number, cx: number, cy: number, s: number) => (x: number, y: number) => {
	const dx = x - cx, dy = y - cy, e = a * Math.exp(-(dx * dx + dy * dy) / (2 * s * s));
	return [-e, (e * dx) / (s * s), (e * dy) / (s * s)] as const;
};
const p1 = pit(1.25, -2.05, 0.65, 0.8), p2 = pit(2.0, 1.85, -0.55, 0.95);
const seq = (a: number, b: number, n: number) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));

export const TWO: Valley = {
	key: 'two', name: '골짜기 둘',
	at: (x, y) => { const a = p1(x, y), b = p2(x, y); return [2.02 + 0.05 * x * x + 0.16 * y * y + a[0] + b[0], 0.1 * x + a[1] + b[1], 0.32 * y + a[2] + b[2]]; },
	start: [-0.55, 1.75], levels: seq(0.25, 3.4, 15), low: [1.75, -0.51]
};
export const BOWL: Valley = { key: 'bowl', name: '둥근 그릇', at: (x, y) => [0.2 * x * x + 0.4 * y * y, 0.4 * x, 0.8 * y], start: [-3.4, 1.7], levels: seq(0.1, 4.6, 14), low: [0, 0] };
export const RAVINE: Valley = { key: 'ravine', name: '좁고 긴 골짜기', at: (x, y) => [0.05 * x * x + 1.1 * y * y, 0.1 * x, 2.2 * y], start: [-3.6, 1.1], levels: [0.05, 0.15, 0.3, 0.55, 0.9, 1.4, 2, 2.8, 3.8, 5], low: [0, 0] };
export const VALLEYS = [TWO, BOWL, RAVINE];

/** 한 걸음: 기울기의 반대쪽으로 학습률만큼 */
export function descend(v: Valley, p: V2, lr: number): V2 { const [, gx, gy] = v.at(p[0], p[1]); return [p[0] - lr * gx, p[1] - lr * gy]; }
