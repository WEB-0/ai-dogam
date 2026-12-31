/* 길쭉한 골짜기를 내려가는 네 가지 방법. 식은 PyTorch 의 torch.optim 과 같다(tests/optimizers.test.ts 에서 걸음마다 견준다). */
import type { V2, Valley } from '../../worlds/valley/valley.ts';

export type Method = 'gd' | 'momentum' | 'rmsprop' | 'adam';
export const METHODS: Method[] = ['gd', 'momentum', 'rmsprop', 'adam'];

/** 세로가 가로보다 k 배 가파른 골짜기. k 가 22 이면 worlds/valley 의 좁고 긴 골짜기(RAVINE)와 같다 */
export const STEEP = 2.2; // 세로 방향으로 1칸 떨어진 자리의 기울기
export function stretched(k: number): Valley {
	const a = STEEP / k, f = (8 * a + 5.324) / 6.124; // 네 귀퉁이 높이에 맞춘 등고선
	return { key: `stretched-${k}`, name: `${k}배`, at: (x, y) => [(a * x * x + STEEP * y * y) / 2, a * x, STEEP * y], start: START, levels: [0.05, 0.15, 0.3, 0.55, 0.9, 1.4, 2, 2.8, 3.8, 5].map((v) => v * f), low: [0, 0] };
}
export const START: V2 = [-3.6, 1.1];

/** 방법마다 기억해 두는 것: 지난 걸음의 흐름 m, 요즘 기울기의 크기 v (제곱의 평균) */
export interface Memo { m: V2; v: V2; t: number }
export const blank = (): Memo => ({ m: [0, 0], v: [0, 0], t: 0 });
export const KEEP = 0.9, KEEP2 = 0.999, TINY = 1e-8;

/** 기울기 g 를 보고 한 걸음. 움직인 만큼과 새 기억을 돌려준다 */
export function step(method: Method, g: V2, s: Memo, lr: number): { d: V2; s: Memo } {
	const t = s.t + 1, two = (f: (i: 0 | 1) => number): V2 => [f(0), f(1)];
	if (method === 'gd') return { d: two((i) => -lr * g[i]), s: { ...s, t } };
	if (method === 'momentum') { const m = two((i) => KEEP * s.m[i] + g[i]); return { d: two((i) => -lr * m[i]), s: { ...s, m, t } }; }
	if (method === 'rmsprop') { const v = two((i) => KEEP * s.v[i] + (1 - KEEP) * g[i] ** 2); return { d: two((i) => (-lr * g[i]) / (Math.sqrt(v[i]) + TINY)), s: { ...s, v, t } }; }
	const m = two((i) => KEEP * s.m[i] + (1 - KEEP) * g[i]), v = two((i) => KEEP2 * s.v[i] + (1 - KEEP2) * g[i] ** 2);
	const a = 1 - KEEP ** t, b = 1 - KEEP2 ** t; // 처음 몇 걸음은 평균이 덜 찼으므로 그만큼 키워 준다
	return { d: two((i) => (-lr * m[i]) / a / (Math.sqrt(v[i] / b) + TINY)), s: { m, v, t } };
}

export const lost = (p: V2) => !(Math.abs(p[0]) < 30 && Math.abs(p[1]) < 30);
/** n 걸음 내려간 자리들. 지도 밖으로 멀리 튀어 나가면 거기서 그친다 */
export function walk(method: Method, land: Valley, from: V2, lr: number, n: number): V2[] {
	const out: V2[] = [from]; let p = from, s = blank();
	for (let i = 0; i < n && !lost(p); i++) { const [, gx, gy] = land.at(p[0], p[1]); const r = step(method, [gx, gy], s, lr); s = r.s; p = [p[0] + r.d[0], p[1] + r.d[1]]; out.push(p); }
	return out;
}

/** 바닥 둘레의 고리. 여기에 들어와 다시 나가지 않으면 도착한 것이다 */
export const RING = 0.3, FAR = 1500;
/** 도착한 걸음 수. 닿지 못하거나 튀어 나가면 Infinity. less 를 주면 그보다 적을 때만 끝까지 센다.
 *  수백만 걸음을 세어야 하므로 step 을 부르지 않고 같은 셈을 한 줄로 풀어 쓴다(둘이 같은지 시험에서 확인한다) */
export function arrival(method: Method, land: Valley, from: V2, lr: number, less = Infinity): number {
	let [x, y] = from, mx = 0, my = 0, vx = 0, vy = 0, pa = 1, pb = 1, since = x * x + y * y <= RING * RING ? 0 : Infinity;
	for (let i = 1; i <= FAR; i++) {
		const [, gx, gy] = land.at(x, y);
		if (method === 'gd') { x -= lr * gx; y -= lr * gy; }
		else if (method === 'momentum') { mx = KEEP * mx + gx; my = KEEP * my + gy; x -= lr * mx; y -= lr * my; }
		else if (method === 'rmsprop') { vx = KEEP * vx + (1 - KEEP) * gx * gx; vy = KEEP * vy + (1 - KEEP) * gy * gy; x -= (lr * gx) / (Math.sqrt(vx) + TINY); y -= (lr * gy) / (Math.sqrt(vy) + TINY); }
		else {
			mx = KEEP * mx + (1 - KEEP) * gx; my = KEEP * my + (1 - KEEP) * gy; vx = KEEP2 * vx + (1 - KEEP2) * gx * gx; vy = KEEP2 * vy + (1 - KEEP2) * gy * gy; pa *= KEEP; pb *= KEEP2;
			x -= (lr * mx) / (1 - pa) / (Math.sqrt(vx / (1 - pb)) + TINY); y -= (lr * my) / (1 - pa) / (Math.sqrt(vy / (1 - pb)) + TINY);
		}
		if (!(Math.abs(x) < 30 && Math.abs(y) < 30)) return Infinity;
		if (x * x + y * y > RING * RING) since = Infinity; else if (since === Infinity) since = i;
		if (i >= less - 1 && since >= less) return Infinity;
	}
	return since;
}
/** 학습률을 촘촘히 바꿔 가며 내려가 보고 가장 적은 걸음으로 도착하는 것을 고른다 */
export const RATES = Array.from({ length: 141 }, (_, i) => 10 ** (-3 + i / 40));
export function tune(method: Method, land: Valley, from: V2): { lr: number; steps: number } {
	let best = { lr: RATES[0], steps: Infinity };
	for (let i = RATES.length - 1; i >= 0; i--) { const n = arrival(method, land, from, RATES[i], best.steps); if (n < best.steps) best = { lr: RATES[i], steps: n }; }
	return best;
}
