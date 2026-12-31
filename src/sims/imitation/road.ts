/* 위에서 내려다본 고리 모양의 굽은 길, 자동차, 잘 달리는 사람. 길이의 단위는 m. 차는 시계 반대 방향으로 돈다. */
import { clamp } from '../../kit/math.ts';

export interface Car { x: number; y: number; /** 차가 바라보는 방향(라디안) */ a: number }
/** 그림의 크기와, 길 가운데에서 가장자리까지의 거리 */
export const W = 56, H = 45, HALF = 3.5;
/* 길 가운데 선은 이 점들이 끌어당기는 대로 부드럽게 휜다(3차 B-스플라인). 첫 점 가까이가 출발선이다 */
const PULL = [[27, 7.5], [40, 7], [51, 8], [51, 21], [46, 31], [37, 30], [28, 25], [20, 33], [11, 40], [4, 32], [7, 20], [12, 6]], FINE = 400;
const fine = PULL.flatMap((b, i) => {
	const n = PULL.length, a = PULL[(i + n - 1) % n], c = PULL[(i + 1) % n], d = PULL[(i + 2) % n];
	return Array.from({ length: FINE }, (_, k) => { const t = k / FINE; return [0, 1].map((j) => ((1 - t) ** 3 * a[j] + (3 * t ** 3 - 6 * t * t + 4) * b[j] + (-3 * t ** 3 + 3 * t * t + 3 * t + 1) * c[j] + t ** 3 * d[j]) / 6); });
});
const past = [0]; fine.forEach((p, i) => { const q = fine[(i + 1) % fine.length]; past.push(past[i] + Math.hypot(q[0] - p[0], q[1] - p[1])); });
/** 한 바퀴의 길이 */
export const LAP = past[fine.length];
/** 길 가운데 선에 0.5 m 쯤마다 찍은 점의 수, 자리, 그 자리에서 길이 뻗은 방향 */
export const N = Math.round(LAP / 0.5), X = new Float64Array(N), Y = new Float64Array(N);
for (let i = 0, k = 0; i < N; i++) { const s = (i * LAP) / N; while (past[k + 1] < s) k++; const t = (s - past[k]) / (past[k + 1] - past[k]), p = fine[k], q = fine[(k + 1) % fine.length]; X[i] = p[0] + t * (q[0] - p[0]); Y[i] = p[1] + t * (q[1] - p[1]); }
export const A = Float64Array.from(X, (_, i) => Math.atan2(Y[(i + 1) % N] - Y[(i + N - 1) % N], X[(i + 1) % N] - X[(i + N - 1) % N]));

/** 가장 가까운 길 가운데 점의 번호와, 가운데에서 벗어난 거리(가는 쪽에서 보아 왼쪽이 +) */
export function near(x: number, y: number): { i: number; off: number } {
	let b = 0, bd = Infinity;
	for (let i = 0; i < N; i++) { const d = (X[i] - x) ** 2 + (Y[i] - y) ** 2; if (d < bd) { bd = d; b = i; } }
	return { i: b, off: Math.sqrt(bd) * Math.sign(Math.cos(A[b]) * (y - Y[b]) - Math.sin(A[b]) * (x - X[b])) };
}
/** 길 가운데 i 번 점에서 왼쪽으로 off 만큼 옮긴 자리에, 길을 따라 놓은 차 */
export const place = (i: number, off = 0): Car => ({ x: X[i] - Math.sin(A[i]) * off, y: Y[i] + Math.cos(A[i]) * off, a: A[i] });

/** 운전대를 끝까지 돌렸을 때 1 m 달리는 동안 도는 각도(라디안), 사람이 바라보는 앞쪽 거리(m) */
export const TURN = 0.2, AHEAD = 6;
const turned = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
/** 사람이 바라보는 곳: 길 가운데의 6 m 앞. 차에서 거기까지의 가로와 세로 */
export function aim(c: { x: number; y: number }): [number, number] { const j = (near(c.x, c.y).i + Math.round((AHEAD * N) / LAP)) % N; return [X[j] - c.x, Y[j] - c.y]; }
/** 잘 달리는 사람: 바라보는 곳 쪽으로 운전대를 돌린다. −1(오른쪽 끝)에서 1(왼쪽 끝) */
export function person(c: Car): number {
	const [dx, dy] = aim(c), b = turned(Math.atan2(dy, dx) - c.a);
	return clamp(Math.abs(b) > Math.PI / 2 ? Math.sign(b) : (2 * Math.sin(b)) / Math.hypot(dx, dy) / TURN, -1, 1);
}
/** 운전대를 u 만큼 돌린 채 1 m 달린다 */
export function go(c: Car, u: number): Car {
	const t = clamp(u, -1, 1) * TURN;
	return { x: c.x + Math.cos(c.a + t / 2), y: c.y + Math.sin(c.a + t / 2), a: turned(c.a + t) };
}
