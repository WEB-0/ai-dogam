/* 로지스틱 회귀. 특징을 하나의 점수 z 로 모은 뒤 S자 곡선에 넣어 확률로 바꾼다.
   특징은 평균 0, 표준편차 1로 맞춘 값으로 배우고, 화면에는 원래 단위로 바꾸어 보인다. */
import { sigmoid, solve } from '../../kit/math.ts';
export { sigmoid } from '../../kit/math.ts';

export interface Task {
	/** 맞춘 특징값. X[i] 는 i번째 펭귄의 특징들 */
	X: readonly (readonly number[])[];
	/** 1 맞다, 0 아니다 */
	t: readonly number[];
	mean: readonly number[]; sd: readonly number[];
}
/** 가중치(특징마다 하나)와 맨 뒤의 b */
export type Fit = readonly number[];

export function prepare(raw: readonly (readonly number[])[], t: readonly number[]): Task {
	const d = raw[0].length, n = raw.length, mean: number[] = [], sd: number[] = [];
	for (let j = 0; j < d; j++) { let m = 0, v = 0; for (const r of raw) m += r[j] / n; for (const r of raw) v += (r[j] - m) ** 2 / n; mean.push(m); sd.push(Math.sqrt(v)); }
	return { X: raw.map((r) => r.map((v, j) => (v - mean[j]) / sd[j])), t, mean, sd };
}
export const flat = (k: Task): Fit => new Array(k.mean.length + 1).fill(0);
const score = (f: Fit, x: readonly number[]) => { let z = f[f.length - 1]; for (let j = 0; j < x.length; j++) z += f[j] * x[j]; return z; };
/** 원래 단위의 특징을 넣은 점수 z */
export const z = (k: Task, f: Fit, raw: readonly number[]) => score(f, raw.map((v, j) => (v - k.mean[j]) / k.sd[j]));
/** 원래 단위의 특징을 넣은 확률 */
export const prob = (k: Task, f: Fit, raw: readonly number[]) => sigmoid(z(k, f, raw));
/** 원래 단위로 바꾼 가중치와 b: z = w·x + b */
export function plain(k: Task, f: Fit): { w: number[]; b: number } {
	const w = k.sd.map((s, j) => f[j] / s);
	return { w, b: f[f.length - 1] - w.reduce((s, v, j) => s + v * k.mean[j], 0) };
}
/** 틀린 정도: 정답에 준 확률이 낮을수록 커진다 (평균 로그 손실) */
export function loss(k: Task, f: Fit): number {
	let L = 0;
	k.X.forEach((x, i) => { const s = score(f, x); L += Math.log1p(Math.exp(k.t[i] ? -s : s)); });
	return L / k.X.length;
}
/** 기울기와, 원하면 이계도함수(헤세 행렬)까지 한 번에 더한다 */
function sums(k: Task, f: Fit, H?: number[][]): number[] {
	const g = new Array(f.length).fill(0), d = f.length - 1, n = k.X.length, v = new Array(f.length).fill(1);
	for (let i = 0; i < n; i++) {
		const x = k.X[i]; let s = f[d];
		for (let j = 0; j < d; j++) { v[j] = x[j]; s += f[j] * x[j]; }
		const p = sigmoid(s), e = (p - k.t[i]) / n, q = (p * (1 - p)) / n;
		for (let a = 0; a <= d; a++) { g[a] += e * v[a]; if (H) for (let b = 0; b <= d; b++) H[a][b] += q * v[a] * v[b]; }
	}
	return g;
}
export const grad = (k: Task, f: Fit) => sums(k, f);
/** 경사하강 한 걸음 */
export const learn = (k: Task, f: Fit, lr = 6): Fit => { const g = grad(k, f); return f.map((v, j) => v - lr * g[j]); };
/** 더 줄일 수 없을 때까지 (뉴턴 방법) */
export function best(k: Task): Fit {
	let f = flat(k);
	const m = f.length;
	for (let it = 0; it < 40; it++) {
		const H = Array.from({ length: m }, () => new Array(m).fill(0)), d = solve(H, sums(k, f, H));
		/* 너무 멀리 뛰어 도리어 나빠지면 반씩 줄인다 */
		let s = 1; const L = loss(k, f);
		while (s > 1e-6 && loss(k, f.map((v, j) => v - s * d[j])) > L) s /= 2;
		f = f.map((v, j) => v - s * d[j]);
		if (Math.max(...d.map(Math.abs)) < 1e-10) break;
	}
	return f;
}
export const right = (k: Task, f: Fit) => k.X.filter((x, i) => score(f, x) > 0 === (k.t[i] === 1)).length;
/** 견주어 볼 직선: 0과 1을 그대로 높이로 보고 맞춘 최소제곱 직선 */
export function line(x: readonly number[], t: readonly number[]): { slope: number; at0: number } {
	const n = x.length, mx = x.reduce((s, v) => s + v, 0) / n, mt = t.reduce((s, v) => s + v, 0) / n;
	let a = 0, b = 0;
	x.forEach((v, i) => { a += (v - mx) * (t[i] - mt); b += (v - mx) ** 2; });
	return { slope: a / b, at0: mt - (a / b) * mx };
}
