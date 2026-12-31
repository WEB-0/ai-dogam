/* 입력 2 → 숨은 칸 2 → 답 1. 칸은 저마다 들어온 값에 가중치를 곱해 더하고 tanh 로 눌러 내보낸다. 편향은 없다.
   틀린 정도 L = (답 − 정답)² / 2.  ‘탓’은 그 값을 조금 키울 때 L 이 변하는 빠르기, 곧 기울기다. */

/** 가중치 여섯 개의 차례: 가로→1, 세로→1, 가로→2, 세로→2, 1→답, 2→답 */
export type W = readonly number[];
export interface Case { x: readonly [number, number]; /** 정답: 동그라미 1, 세모 −1 */ t: number }
export interface Ahead { h: readonly [number, number]; y: number; /** 틀린 만큼, 답 − 정답 */ e: number; L: number }
export interface Blame { y: number; h: readonly [number, number]; w: readonly number[] }

/** 앞으로: 왼쪽에서 오른쪽으로 값을 채운다 */
export function ahead(w: W, { x, t }: Case): Ahead {
	const h1 = Math.tanh(w[0] * x[0] + w[1] * x[1]), h2 = Math.tanh(w[2] * x[0] + w[3] * x[1]);
	const y = Math.tanh(w[4] * h1 + w[5] * h2), e = y - t;
	return { h: [h1, h2], y, e, L: (e * e) / 2 };
}
/** tanh 칸의 기울기. 값이 −1이나 1에 붙을수록 0에 가깝다 */
export const slope = (v: number) => 1 - v * v;

/** 뒤로: 틀린 만큼에서 시작해 오른쪽에서 왼쪽으로 곱해 간다. 가중치는 건드리지 않는다 */
export function back(w: W, { x }: Case, a: Ahead): Blame {
	const g = new Array<number>(6), h: [number, number] = [0, 0], out = a.e * slope(a.y);
	for (const k of [0, 1] as const) {
		g[4 + k] = out * a.h[k]; // 선의 탓: 들어온 값을 곱한다
		h[k] = out * w[4 + k]; // 왼쪽 칸으로 넘기는 탓: 가중치를 곱한다
		for (const j of [0, 1] as const) g[2 * k + j] = h[k] * slope(a.h[k]) * x[j];
	}
	return { y: a.e, h, w: g };
}
/** 선 i 의 탓을 이루는 세 숫자 */
export function parts(i: number, { x }: Case, a: Ahead, b: Blame) {
	if (i > 3) return { from: b.y, slope: slope(a.y), into: a.h[i - 4] };
	const k = i >> 1;
	return { from: b.h[k], slope: slope(a.h[k]), into: x[i & 1] };
}
/** 역전파 없이 재기: 선 하나를 d 만큼 키우고 앞으로 다시 계산한다. passes 는 앞으로 계산한 횟수 */
export function shake(w: W, c: Case, d = 0.01) {
	let passes = 0;
	const L = (v: W) => { passes++; return ahead(v, c).L; }, base = L(w);
	const g = w.map((_, i) => (L(w.map((v, j) => (j === i ? v + d : v))) - base) / d);
	return { g, passes };
}
/** 고치기(경사하강): 탓의 반대쪽으로 조금 옮긴다 */
export const fix = (w: W, b: Blame, lr: number): W => w.map((v, i) => v - lr * b.w[i]);
