/* 가우시안 혼합 모델. 무리마다 기울어진 타원 모양의 점 구름을 두고, 점을 비율로 나누어 맡긴 뒤(E) 구름을 다시 맞춘다(M). */
export type Pt = readonly [number, number];
/** 점 구름 하나 */
export interface Cloud {
	/** 전체에서 차지하는 몫. 모두 더하면 1 */
	share: number;
	/** 가운데 */
	mu: Pt;
	/** 퍼진 모양: 가로 분산, 가로와 세로가 함께 변하는 정도, 세로 분산 */
	S: readonly [number, number, number];
}
/** 이 구름에서 p 자리에 점이 나올 법한 정도 (몫까지 곱한 값) */
export function score(c: Cloud, p: Pt): number {
	const [a, b, d] = c.S, det = a * d - b * b, x = p[0] - c.mu[0], y = p[1] - c.mu[1];
	return (c.share * Math.exp(-0.5 * (d * x * x - 2 * b * x * y + a * y * y) / det)) / (2 * Math.PI * Math.sqrt(det));
}
/** 점 하나가 무리마다 속한 비율. 더하면 1 */
export function split(clouds: readonly Cloud[], p: Pt): number[] {
	/* 아주 먼 점에서도 0으로 나누지 않게 지수의 가장 큰 값을 빼고 셈한다 */
	const log = clouds.map((c) => { const [a, b, d] = c.S, det = a * d - b * b, x = p[0] - c.mu[0], y = p[1] - c.mu[1]; return Math.log(c.share) - 0.5 * Math.log(det) - (0.5 * (d * x * x - 2 * b * x * y + a * y * y)) / det; });
	const top = Math.max(...log), e = log.map((v) => Math.exp(v - top)), s = e.reduce((u, v) => u + v, 0);
	return e.map((v) => v / s);
}
/** 나누기(E): 점마다 무리에 속한 비율 */
export const divide = (pts: readonly Pt[], clouds: readonly Cloud[]): number[][] => pts.map((p) => split(clouds, p));
/** 다시 맞추기(M): 속한 비율만큼만 점을 쳐서 가운데와 퍼진 모양을 구한다. 비율의 합이 1보다 큰 점은 그만큼 여러 번 있는 것으로 친다 */
export function refit(pts: readonly Pt[], R: readonly (readonly number[])[], K: number): Cloud[] {
	const all = R.reduce((s, r) => s + r.reduce((u, v) => u + v, 0), 0);
	return Array.from({ length: K }, (_, k) => {
		let n = 0, x = 0, y = 0, xx = 0, xy = 0, yy = 0;
		pts.forEach((p, i) => { const r = R[i][k]; n += r; x += r * p[0]; y += r * p[1]; });
		n = Math.max(n, 1e-12); x /= n; y /= n;
		pts.forEach((p, i) => { const r = R[i][k], u = p[0] - x, v = p[1] - y; xx += r * u * u; xy += r * u * v; yy += r * v * v; });
		return { share: n / all, mu: [x, y], S: [xx / n + 1e-6, xy / n, yy / n + 1e-6] };
	});
}
/** 로그 가능도: 이 구름들에서 지금의 점들이 나올 법한 정도. 클수록 잘 맞는다 */
export const fitness = (pts: readonly Pt[], clouds: readonly Cloud[]): number => pts.reduce((s, p) => s + Math.log(clouds.reduce((t, c) => t + score(c, p), 0)), 0);

/** 맞추어 가는 과정의 한 장면. R 은 마지막으로 나눈 비율이고 아직 나누지 않았으면 null */
export interface Scene { did: 'start' | 'split' | 'fit'; clouds: Cloud[]; R: number[][] | null; fit: number }
/** 나누기와 다시 맞추기를 번갈아 한다. 로그 가능도가 tol 만큼도 오르지 않으면 한 번 더 나누고 끝낸다 */
export function em(pts: readonly Pt[], start: readonly Cloud[], tol = 0.03, most = 300): Scene[] {
	let clouds = start.slice(), fit = fitness(pts, clouds), R = divide(pts, clouds);
	const out: Scene[] = [{ did: 'start', clouds, R: null, fit }, { did: 'split', clouds, R, fit }];
	for (let n = 0, up = Infinity; n < most && up >= tol; n++) {
		clouds = refit(pts, R, clouds.length);
		const next = fitness(pts, clouds); up = next - fit; fit = next;
		out.push({ did: 'fit', clouds, R, fit });
		R = divide(pts, clouds);
		out.push({ did: 'split', clouds, R, fit });
	}
	return out;
}
/** 같은 자리 at 에 many 마리를 share 비율로 나누어 넣고 구름을 한 번 다시 맞춘다. 원래 점들의 비율 R 은 그대로 쓴다 */
export const join = (pts: readonly Pt[], R: readonly (readonly number[])[], at: Pt, share: readonly number[], many: number): Cloud[] => refit([...pts, at], [...R, share.map((v) => v * many)], share.length);

/** 타원을 그릴 때 쓰는 두 축. 길이는 표준편차, angle 은 긴 축이 가로축과 이루는 각. kx, ky 는 화면에서 눈금 하나의 길이 */
export function axes(S: Cloud['S'], kx = 1, ky = 1): { long: number; short: number; angle: number } {
	const a = S[0] * kx * kx, b = S[1] * kx * ky, d = S[2] * ky * ky, m = (a + d) / 2, h = Math.hypot((a - d) / 2, b);
	return { long: Math.sqrt(m + h), short: Math.sqrt(Math.max(m - h, 0)), angle: 0.5 * Math.atan2(2 * b, a - d) };
}
/** 구름에서 나온 점의 90%가 드는 타원은 표준편차의 이만큼이다 */
export const NINETY = Math.sqrt(-2 * Math.log(0.1));
