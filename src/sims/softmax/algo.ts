/* 소프트맥스 회귀. 종마다 점수를 하나씩 매기고, e 를 점수만큼 거듭제곱한 뒤 합으로 나누어 확률로 바꾼다.
   특징은 평균 0, 표준편차 1로 맞춘 값으로 배우고, 그림에는 원래 단위(mm)의 식으로 바꾸어 쓴다. */
import { softmax, solve } from '../../kit/math.ts';

export interface Task { X: readonly (readonly [number, number])[]; y: readonly number[]; mean: readonly [number, number]; sd: readonly [number, number] }
/** 종마다 [가중치 1, 가중치 2, 상수] */
export type Fit = readonly (readonly number[])[];
/** 가중치가 끝없이 커지지 않게 주는 벌점의 세기 (scikit-learn 의 C=1 과 같다) */
const penalty = (k: Task) => 1 / k.X.length;

export function prepare(raw: readonly (readonly [number, number])[], y: readonly number[]): Task {
	const n = raw.length, m = [0, 0] as [number, number], s = [0, 0] as [number, number];
	for (const j of [0, 1] as const) { for (const r of raw) m[j] += r[j] / n; for (const r of raw) s[j] += (r[j] - m[j]) ** 2 / n; s[j] = Math.sqrt(s[j]); }
	return { X: raw.map((r) => [(r[0] - m[0]) / s[0], (r[1] - m[1]) / s[1]] as const), y, mean: m, sd: s };
}
export const flat = (): Fit => [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
const scores = (f: Fit, x: readonly [number, number]) => f.map((w) => w[0] * x[0] + w[1] * x[1] + w[2]);

/** 원래 단위의 특징에 곱할 수로 바꾼 식. add 는 종마다 점수에 더한 수 */
export function plain(k: Task, f: Fit, add: readonly number[] = [0, 0, 0]): number[][] {
	return f.map((w, c) => { const a = w[0] / k.sd[0], b = w[1] / k.sd[1]; return [a, b, w[2] - a * k.mean[0] - b * k.mean[1] + add[c]]; });
}
/** 세 종의 점수 */
export const at = (q: readonly (readonly number[])[], x: number, y: number) => q.map((w) => w[0] * x + w[1] * y + w[2]);

/** 기울기와, 원하면 이계도함수(헤세 행렬)까지 한 번에 더한다 */
function sums(k: Task, f: Fit, H?: number[][]): number[][] {
	const g = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], n = k.X.length, r = penalty(k), p = [0, 0, 0], v = [0, 0, 1];
	for (let i = 0; i < n; i++) {
		const [x, y] = k.X[i];
		v[0] = x; v[1] = y;
		let top = -Infinity, s = 0;
		for (let c = 0; c < 3; c++) { const w = f[c], z = w[0] * x + w[1] * y + w[2]; p[c] = z; if (z > top) top = z; }
		for (let c = 0; c < 3; c++) s += p[c] = Math.exp(p[c] - top);
		for (let c = 0; c < 3; c++) p[c] /= s;
		for (let c = 0; c < 3; c++) { const e = (p[c] - (k.y[i] === c ? 1 : 0)) / n, q = g[c]; q[0] += e * x; q[1] += e * y; q[2] += e; }
		if (H) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) { const q = (p[a] * ((a === b ? 1 : 0) - p[b])) / n; for (let u = 0; u < 3; u++) { const row = H[a * 3 + u], m = q * v[u]; for (let w = 0; w < 3; w++) row[b * 3 + w] += m * v[w]; } }
	}
	for (let c = 0; c < 3; c++) { g[c][0] += r * f[c][0]; g[c][1] += r * f[c][1]; }
	return g;
}
export const grad = (k: Task, f: Fit) => sums(k, f);
export const learn = (k: Task, f: Fit, lr = 2): Fit => { const g = grad(k, f); return f.map((w, c) => w.map((v, j) => v - lr * g[c][j])); };
/** 정답에 준 확률의 로그를 평균 내어 부호를 바꾼 값 (벌점은 뺐다) */
export function loss(k: Task, f: Fit): number { let L = 0; k.X.forEach((x, i) => (L -= Math.log(softmax(scores(f, x))[k.y[i]]))); return L / k.X.length; }
/** 벌점까지 더한, 실제로 줄이는 값 */
export const goal = (k: Task, f: Fit) => loss(k, f) + (penalty(k) / 2) * f.reduce((s, w) => s + w[0] ** 2 + w[1] ** 2, 0);
/** 더 줄일 수 없을 때까지 (뉴턴 방법) */
export function best(k: Task): Fit {
	let f = flat();
	const r = penalty(k);
	for (let it = 0; it < 60; it++) {
		const H = Array.from({ length: 9 }, (_, i) => Array.from({ length: 9 }, (_, j) => (i === j ? 1e-6 + (i % 3 < 2 ? r : 0) : 0)));
		const d = solve(H, sums(k, f, H).flat()), before = goal(k, f);
		let s = 1; const go = () => f.map((w, c) => w.map((v, j) => v - s * d[c * 3 + j]));
		while (s > 1e-6 && goal(k, go()) > before) s /= 2;
		f = go();
		if (Math.max(...d.map(Math.abs)) < 1e-7) break;
	}
	return f;
}
export const right = (k: Task, f: Fit) => k.X.filter((x, i) => { const z = scores(f, x); return z.indexOf(Math.max(...z)) === k.y[i]; }).length;

/** 세 점수가 모두 같아지는 자리. 점수가 자리에 따라 달라지지 않으면 없다 */
export function tie(q: readonly (readonly number[])[]): [number, number] | null {
	const [a, b, c] = q, A = a[0] - b[0], B = a[1] - b[1], C = a[0] - c[0], D = a[1] - c[1], det = A * D - B * C;
	if (Math.abs(det) < 1e-9) return null;
	const u = b[2] - a[2], v = c[2] - a[2];
	return [(u * D - B * v) / det, (A * v - u * C) / det];
}
/** 두 종의 확률이 같으면서 나머지 한 종보다 높은 경계. 세 점수가 같은 자리에서 뻗어 나가는 방향 */
export const ray = (q: readonly (readonly number[])[], a: number, b: number, c: number): [number, number] => {
	const d: [number, number] = [q[b][1] - q[a][1], q[a][0] - q[b][0]], up = (q[a][0] - q[c][0]) * d[0] + (q[a][1] - q[c][1]) * d[1];
	return up > 0 ? d : [-d[0], -d[1]];
};
/** 더하면 꼭 100이 되는 정수 퍼센트. 버린 몫이 큰 차례로 1씩 돌려준다 */
export function shares(p: readonly number[]): number[] {
	const v = p.map((x) => Math.floor(x * 100 + 1e-9)), left = 100 - v.reduce((a, b) => a + b, 0);
	p.map((x, i) => [x * 100 - v[i], i] as const).sort((a, b) => b[0] - a[0]).slice(0, left).forEach(([, i]) => v[i]++);
	return v;
}
