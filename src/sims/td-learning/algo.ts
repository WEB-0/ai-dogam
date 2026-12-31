/* 한 줄 길을 아무렇게나 걷는 로봇이 칸의 값을 배우는 두 방법. 두 방법은 똑같은 걸음을 본다. */
import { rng } from '../../kit/rng.ts';
import { evaluateMix } from '../../worlds/room/plan.ts';
import { ends, next, parse, pay } from '../../worlds/room/room.ts';

/** 일곱 칸 한 줄. 왼쪽 끝은 웅덩이(−100), 오른쪽 끝은 목표(+100), 가운데에서 출발한다 */
export const LINE = parse(['x..S..G']);
export const CELLS = [1, 2, 3, 4, 5] as const;
/** 걷는 판 수 */
export const LAST = 100;
const RIGHT = 1, LEFT = 3, FAR = LINE.cols - 1;

/** 진짜 값: 오른쪽으로 갈 확률이 p 일 때의 연립방정식을 푼 것. 양 끝에는 거기서 받는 점수를 적는다 */
export function truth(p: number): number[] {
	const V = evaluateMix(LINE, () => [0, p, 0, 1 - p], 1);
	V[0] = pay(LINE, 0); V[FAR] = pay(LINE, FAR);
	return V;
}
/** e 번째 판에 지나는 칸. 씨앗이 같으면 확률을 바꾸어도 같은 난수를 쓴다 */
export function walk(seed: number, e: number, p: number): number[] {
	const r = rng(seed * 1009 + e * 7919 + 13), path = [LINE.start];
	for (let i = LINE.start; !ends(LINE, i); path.push(i)) i = next(LINE, i, r.next() < p ? RIGHT : LEFT);
	return path;
}
export const walks = (seed: number, p: number, n = LAST) => Array.from({ length: n }, (_, e) => walk(seed, e, p));

/** 고친 일 하나: 칸, 고치기 전, 고친 뒤, 무엇을 향해 옮겼나, 그 값을 어디서 가져왔나(칸 번호), 실제로 받은 점수인가 */
export interface Fix { cell: number; from: number; to: number; toward: number; src: number; real: boolean }

/** 몬테카를로: 판이 끝난 뒤, 지나온 칸을 모두 마지막에 받은 점수 쪽으로 옮긴다 */
export function byEnd(V: number[], path: readonly number[], alpha: number): Fix[] {
	const src = path[path.length - 1], got = pay(LINE, src);
	return [...new Set(path.slice(0, -1))].map((cell) => { const from = V[cell]; V[cell] += alpha * (got - from); return { cell, from, to: V[cell], toward: got, src, real: true }; });
}
/** TD: 칸 s 에서 t 로 한 걸음 간 바로 뒤, s 를 (받은 점수 + t 에 적힌 값) 쪽으로 옮긴다 */
export function byStep(V: number[], s: number, t: number, alpha: number): Fix {
	const from = V[s], real = ends(LINE, t), toward = real ? pay(LINE, t) : pay(LINE, t) + V[t];
	V[s] += alpha * (toward - from);
	return { cell: s, from, to: V[s], toward, src: t, real };
}
/** 처음 값: 가운데 다섯 칸은 0, 양 끝은 받는 점수 */
export const blank = () => LINE.cell.map((_, i) => (ends(LINE, i) ? pay(LINE, i) : 0));

/** 판을 마칠 때마다의 값. [0] 은 시작 전 */
export function learn(all: readonly (readonly number[])[], alpha: number): { mc: number[][]; td: number[][] } {
	const M = blank(), D = blank(), mc = [M.slice()], td = [D.slice()];
	for (const path of all) {
		byEnd(M, path, alpha);
		for (let k = 1; k < path.length; k++) byStep(D, path[k - 1], path[k], alpha);
		mc.push(M.slice()); td.push(D.slice());
	}
	return { mc, td };
}
/** 진짜 값과의 차이를 다섯 칸에서 평균 낸 것 */
export const off = (V: ArrayLike<number>, T: ArrayLike<number>) => CELLS.reduce((s, i) => s + Math.abs(V[i] - T[i]), 0) / CELLS.length;

/** 고치는 정도를 바꾸어 가며 로봇 여러 대로 100판씩 걸은 뒤의 차이를 더해 둔 것 */
export interface Survey { p: number; robots: number; mc: number[]; td: number[] }
export const ALPHAS = [0.02, 0.05, 0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];
export const survey = (p: number): Survey => ({ p, robots: 0, mc: ALPHAS.map(() => 0), td: ALPHAS.map(() => 0) });
/** 로봇 n 대를 더 돌린다. 한 대가 걸은 길을 모든 정도에 똑같이 보여 준다 */
export function more(s: Survey, n: number, T = truth(s.p)): void {
	for (let r = 0; r < n; r++, s.robots++) {
		const all = walks(s.robots + 1, s.p);
		ALPHAS.forEach((a, j) => {
			const M = blank(), D = blank();
			for (const path of all) {
				const got = path[path.length - 1] === FAR ? M[FAR] : M[0];
				let seen = 0;
				for (let k = 1; k < path.length; k++) { const i = path[k - 1]; D[i] += a * (D[path[k]] - D[i]); if (!(seen & (1 << i))) { seen |= 1 << i; M[i] += a * (got - M[i]); } }
			}
			s.mc[j] += off(M, T); s.td[j] += off(D, T);
		});
	}
}
