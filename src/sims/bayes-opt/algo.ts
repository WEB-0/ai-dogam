/* 몇 번 재어 본 값으로 곡선 전체를 짐작하고(가우시안 과정), 그 짐작을 보고 다음에 잴 자리를 고른다. */
export interface Look { x: number; y: number }
/** 재기 전의 믿음: 어디든 50점쯤이고 흔히 20점까지 벗어난다. 10도 떨어지면 맛이 꽤 달라진다. 점수는 1점 단위로 적으니 0.5점쯤 어긋난다 */
export const PRIOR = { mean: 50, spread: 20, reach: 10, slip: 0.5 } as const;
const V = PRIOR.spread ** 2;

/** 두 온도의 맛이 얼마나 비슷하리라고 보는지. 1이면 똑같고, 멀어지면 0으로 간다 */
export const alike = (a: number, b: number): number => Math.exp(-((a - b) ** 2) / (2 * PRIOR.reach ** 2));
/* 자리는 모두 0.5도 간격 위에 있으므로 떨어진 거리마다 한 번만 세어 둔다 */
const NEAR = Float64Array.from({ length: 321 }, (_, i) => V * alike(0, i / 2));
const shared = (a: number, b: number) => NEAR[Math.abs(a - b) * 2];

/** 곡선 전체에 대한 믿음. 자리마다 예측한 값과 모르는 폭(분산)을 둔다 */
export interface Mind { at: readonly number[]; mean: Float64Array; vari: Float64Array; /** 잴 때마다 배운 몫. 두 자리가 아직 얼마나 함께 움직이는지 구할 때 쓴다 */ rows: readonly Float64Array[] }
export const blank = (at: readonly number[]): Mind => ({ at, mean: new Float64Array(at.length).fill(PRIOR.mean), vari: new Float64Array(at.length).fill(V), rows: [] });
/** 지금까지 배운 것을 빼고도 두 자리가 함께 움직이는 정도(공분산) */
function together(m: Mind, i: number, j: number): number { let c = shared(m.at[i], m.at[j]); for (const r of m.rows) c -= r[i] * r[j]; return c; }

/** i번째 자리에서 y가 나왔을 때 곡선 전체의 믿음을 고친다.
    새 예측 = 앞의 예측 + 끌려가는 정도 × (잰 값 − 앞의 예측) */
export function learn(m: Mind, i: number, y: number): Mind {
	const n = m.at.length, d = Math.sqrt(m.vari[i] + PRIOR.slip ** 2), off = (y - m.mean[i]) / d;
	const row = new Float64Array(n), mean = new Float64Array(n), vari = new Float64Array(n);
	for (let j = 0; j < n; j++) {
		const c = together(m, i, j) / d;
		row[j] = c; mean[j] = m.mean[j] + c * off; vari[j] = Math.max(0, m.vari[j] - c * c);
	}
	return { at: m.at, mean, vari, rows: [...m.rows, row] };
}
export const study = (at: readonly number[], seen: readonly Look[]): Mind => seen.reduce((m, p) => learn(m, at.indexOf(p.x), p.y), blank(at));
/** i 에서 예측이 빗나간 만큼의 몇 배나 j 의 예측이 끌려가는지 */
export const pull = (m: Mind, i: number, j: number): number => together(m, i, j) / (m.vari[i] + PRIOR.slip ** 2);

/** 다음에 재 볼 만한 정도: 예측한 값에 모르는 폭을 bold 배 얹는다 */
export const worth = (m: Mind, j: number, bold: number): number => m.mean[j] + bold * Math.sqrt(m.vari[j]);
/** 재 볼 만한 정도가 가장 높은 자리의 번호. 이미 잰 자리는 빼고, 온도는 1도 단위로만 맞출 수 있다 */
export function pickNext(m: Mind, seen: readonly Look[], bold: number): number {
	let best = -1, high = -Infinity;
	for (let j = 0; j < m.at.length; j++) { const w = worth(m, j, bold); if (w > high && Number.isInteger(m.at[j]) && !seen.some((p) => p.x === m.at[j])) { best = j; high = w; } }
	return best;
}
/** 정한 횟수를 다 쓸 때까지 맡긴다 */
export function search(f: (x: number) => number, start: readonly number[], at: readonly number[], bold: number, times: number): Look[] {
	const seen: Look[] = start.map((x) => ({ x, y: Math.round(f(x)) }));
	let m = study(at, seen);
	while (seen.length < times) { const j = pickNext(m, seen, bold), y = Math.round(f(at[j])); seen.push({ x: at[j], y }); m = learn(m, j, y); }
	return seen;
}
export const best = (seen: readonly Look[]): Look => seen.reduce((a, b) => (b.y > a.y ? b : a));

/** 봉우리 두 개짜리 곡선과 처음에 재 볼 두 자리를 아무렇게나 짓는다 */
export function twoPeaks(next: () => number): { f: (x: number) => number; start: [number, number] } {
	const u = (a: number, b: number) => a + (b - a) * next();
	let a = 0, b = 0;
	do { a = u(146, 214); b = u(146, 214); } while (Math.abs(a - b) < 28);
	const high = u(50, 62), low = high * u(0.45, 0.75), wa = u(6, 11), wb = u(6, 11), p = Math.round(u(144, 216));
	let q = p;
	while (Math.abs(p - q) < 8) q = Math.round(u(144, 216));
	return { f: (x) => 35 + low * Math.exp(-((x - a) ** 2) / (2 * wa * wa)) + high * Math.exp(-((x - b) ** 2) / (2 * wb * wb)), start: [p, q] };
}
/** 고르게 나눈 여덟 자리: 80도 폭을 여덟 칸으로 나눈 한가운데 */
export const EVEN: readonly number[] = [145, 155, 165, 175, 185, 195, 205, 215];
const DEGREES = Array.from({ length: 81 }, (_, i) => 140 + i);
/** 곡선 n개에서, 여덟 번 안에 꼭대기의 near점 안쪽까지 찾은 비율. bolds 마다 하나씩, 마지막은 고르게 쟀을 때 */
export function contest(next: () => number, n: number, bolds: readonly number[], near = 3): { found: number[]; even: number } {
	const found = bolds.map(() => 0);
	let even = 0;
	for (let c = 0; c < n; c++) {
		const { f, start } = twoPeaks(next), goal = Math.max(...DEGREES.map(f)) - near;
		bolds.forEach((k, i) => { if (best(search(f, start, DEGREES, k, EVEN.length)).y >= goal) found[i]++; });
		if (Math.max(...EVEN.map((x) => Math.round(f(x)))) >= goal) even++;
	}
	return { found: found.map((v) => v / n), even: even / n };
}
