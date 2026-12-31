/* 추세 + 하루 무늬 + 요일 무늬 + 휴일을 한꺼번에 맞춘다.
   추세는 자정마다 꺾일 수 있는 꺾은선이고, 꺾인 크기를 모두 더한 것에 벌점을 준다.
   풀 문제: ½ Σ(값 − 합)² + λ Σ|꺾임|,  λ = σ² / τ. τ 가 크면 벌점이 작아져 쉽게 꺾인다.
   σ 를 남은 출렁임으로 고쳐 가며 풀면 원래 프로그램이 찾는 답(사후 확률이 가장 큰 값)과 같아진다.
   같은 무늬를 넣은 Prophet 1.6.0 과 견준 값은 tests/prophet.test.ts 에 있다. */
import { rng } from '../../kit/rng.ts';

const DAY = 24, FREE = 57; // 벌점을 받지 않는 값: 높이, 기울기, 시각 24, 쉬는 날의 시각 24, 요일 7
/** 꺾일 수 있는 자리는 지난 기록의 앞 80%에만 둔다(원래 프로그램의 기본값) */
const SPAN = 0.8;

/** 며칠째 날을 어느 요일처럼 볼까 (0 월 … 6 일) */
export type Kind = (day: number) => number;

/** 처음 days 일을 배우는 데 필요한 표. 꺾임이 아닌 값들은 미리 소거해 둔다 */
export interface Table { days: number; top: number; knots: number; G: Float64Array[]; g: Float64Array; rest: number; back: (bend: ArrayLike<number>) => Float64Array }

function factor(A: Float64Array[]): void { // 숄레스키 분해. 아래쪽에 덮어쓴다
	const n = A.length;
	for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
		let s = A[i][j]; for (let k = 0; k < j; k++) s -= A[i][k] * A[j][k];
		A[i][j] = i === j ? Math.sqrt(s) : s / A[j][j];
	}
}
function solve(L: Float64Array[], b: ArrayLike<number>): Float64Array {
	const n = L.length, x = Float64Array.from(b as number[]);
	for (let i = 0; i < n; i++) { let s = x[i]; for (let k = 0; k < i; k++) s -= L[i][k] * x[k]; x[i] = s / L[i][i]; }
	for (let i = n - 1; i >= 0; i--) { let s = x[i]; for (let k = i + 1; k < n; k++) s -= L[k][i] * x[k]; x[i] = s / L[i][i]; }
	return x;
}
const square = (n: number) => Array.from({ length: n }, () => new Float64Array(n));
const dot = (a: Float64Array, b: Float64Array) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

export function table(y: ArrayLike<number>, days: number, kind: Kind): Table {
	const knots = Math.floor(days * SPAN + 1e-9);
	const A = square(FREE), P = Array.from({ length: knots }, () => new Float64Array(FREE)), Q = new Float64Array(FREE);
	const G = square(knots), g = new Float64Array(knots);
	let yy = 0, top = 0;
	/* 하루의 시각 h/24 를 더한 것과 제곱해 더한 것. 하루 안에서는 추세가 곧아서 이 둘이면 된다 */
	const s1 = 11.5, s2 = 4324 / 576;
	for (let d = 0; d < days; d++) {
		const k = kind(d), rest = k > 4, w = 50 + k;
		let y0 = 0, y1 = 0;
		for (let h = 0; h < DAY; h++) {
			const v = y[d * DAY + h], t = d + h / DAY;
			y0 += v; y1 += (v * h) / DAY; yy += v * v; if (v > top) top = v;
			for (const c of rest ? [2 + h, 26 + h] : [2 + h]) { Q[c] += v; A[c][0]++; A[c][1] += t; A[w][c]++; }
			A[2 + h][2 + h]++; if (rest) { A[26 + h][26 + h]++; A[26 + h][2 + h]++; }
		}
		Q[0] += y0; Q[1] += d * y0 + y1; Q[w] += y0;
		const t1 = DAY * d + s1; // 하루 동안 t 를 더한 것
		A[0][0] += DAY; A[1][0] += t1; A[1][1] += DAY * d * d + 2 * d * s1 + s2; A[w][0] += DAY; A[w][1] += t1; A[w][w] += DAY;
		for (let j = 0; j < knots && j < d; j++) {
			const a = d - j - 1, p = P[j], sum = DAY * a + s1;
			g[j] += a * y0 + y1; p[0] += sum; p[1] += DAY * a * d + (a + d) * s1 + s2; p[w] += sum;
			for (let h = 0; h < DAY; h++) { p[2 + h] += a + h / DAY; if (rest) p[26 + h] += a + h / DAY; }
			for (let l = 0; l <= j; l++) { const b = d - l - 1; G[j][l] += DAY * a * b + (a + b) * s1 + s2; }
		}
	}
	/* 시각과 요일의 값은 서로 상수를 주고받을 수 있어 아주 작은 값을 더해 하나로 정한다 */
	for (let a = 2; a < FREE; a++) A[a][a] += 1e-5;
	factor(A);
	const Aq = solve(A, Q), Ap = P.map((p) => solve(A, p));
	for (let j = 0; j < knots; j++) { g[j] -= dot(P[j], Aq); for (let l = 0; l <= j; l++) { G[j][l] -= dot(P[j], Ap[l]); G[l][j] = G[j][l]; } }
	return { days, top, knots, G, g, rest: yy - dot(Q, Aq), back: (bend) => { const b = Aq.slice(); for (let j = 0; j < knots; j++) if (bend[j]) for (let a = 0; a < FREE; a++) b[a] -= Ap[j][a] * bend[j]; return b; } };
}

/** ½ δᵀGδ − gᵀδ + λΣ|δ| 를 가장 작게 하는 δ. 꺾일 자리를 하나씩 더하고, 부호가 뒤집힌 것은 뺀다(활성 집합) */
export function bends(G: Float64Array[], g: ArrayLike<number>, lambda: number, start?: ArrayLike<number>): Float64Array {
	const S = g.length, x = new Float64Array(S), sign = new Int8Array(S);
	const settle = () => {
		for (;;) {
			const on: number[] = []; for (let j = 0; j < S; j++) if (sign[j]) on.push(j);
			if (!on.length) return;
			const L = on.map((j) => Float64Array.from(on, (l) => G[j][l])); factor(L);
			const z = solve(L, on.map((j) => g[j] - lambda * sign[j]));
			let step = 1, out = -1;
			on.forEach((j, i) => { if (z[i] * sign[j] <= 0) { const r = x[j] / (x[j] - z[i] || 1); if (out < 0 || r < step) { step = r; out = j; } } });
			on.forEach((j, i) => (x[j] += step * (z[i] - x[j])));
			if (out < 0) return;
			x[out] = 0; sign[out] = 0;
		}
	};
	if (start) for (let j = 0; j < S; j++) if (start[j]) { x[j] = start[j]; sign[j] = Math.sign(start[j]); }
	settle();
	for (let it = 0; it < 12 * S; it++) {
		let most = lambda * 1e-7 + 1e-7, at = -1, s = 0;
		for (let j = 0; j < S; j++) if (!sign[j]) { let r = g[j]; for (let l = 0; l < S; l++) if (x[l]) r -= G[j][l] * x[l]; if (Math.abs(r) - lambda > most) { most = Math.abs(r) - lambda; at = j; s = Math.sign(r); } }
		if (at < 0) break;
		sign[at] = s; settle();
	}
	return x;
}

export interface Fit {
	days: number;
	/** 첫날 0시의 높이와 하루 기울기 */ base: number; slope: number;
	/** 첫째, 둘째 … 자정에서 기울기가 바뀐 만큼(하루에 몇 회) */ bend: Float64Array;
	/** 시각마다 하나씩, 이레를 고르게 본 하루 */ day: Float64Array;
	/** 월요일 0시부터 168개. 하루 무늬를 빼고 남은 요일의 몫 */ week: Float64Array;
	/** 맞추고 남은 출렁임 */ sigma: number;
}

/** easy 는 추세가 꺾이기 쉬운 정도(원래 프로그램의 changepoint_prior_scale 과 같은 눈금) */
export function fit(T: Table, easy: number): Fit {
	const { G, g, knots, days } = T, n = days * DAY, tau = (easy * T.top) / days;
	let s2 = T.rest / n, bend: Float64Array | undefined;
	for (let it = 0; it < 30; it++) {
		bend = bends(G, g, s2 / tau, bend);
		let r = T.rest; for (let j = 0; j < knots; j++) if (bend[j]) { r -= 2 * g[j] * bend[j]; for (let l = 0; l < knots; l++) r += bend[j] * G[j][l] * bend[l]; }
		const now = r / n, done = Math.abs(now / s2 - 1) < 1e-7;
		s2 = now; if (done) break;
	}
	const b = T.back(bend!), full = new Float64Array(168), day = new Float64Array(DAY);
	for (let k = 0; k < 7; k++) for (let h = 0; h < DAY; h++) full[k * DAY + h] = b[2 + h] + (k > 4 ? b[26 + h] : 0) + b[50 + k];
	const mid = full.reduce((s, v) => s + v, 0) / 168;
	for (let i = 0; i < 168; i++) day[i % DAY] += (full[i] - mid) / 7;
	return { days, base: b[0] + mid, slope: b[1], bend: bend!, day, week: full.map((v, i) => v - mid - day[i % DAY]), sigma: Math.sqrt(s2) };
}

/** 첫날 0시부터 h시간째의 추세 */
export function trend(f: Fit, h: number): number {
	const t = h / DAY; let v = f.base + f.slope * t;
	for (let j = 0; j < f.bend.length && j + 1 < t; j++) v += f.bend[j] * (t - j - 1);
	return v;
}
/** 마지막 기울기. 앞날은 이 기울기로 곧게 뻗는다 */
export const lastSlope = (f: Fit) => f.bend.reduce((s, v) => s + v, f.slope);
/** 꺾인 크기의 평균 */
export const roughness = (f: Fit) => f.bend.reduce((s, v) => s + Math.abs(v), 0) / f.bend.length;

export interface Parts { trend: number; day: number; week: number; holiday: number }
/** h시간째의 값을 이루는 네 조각. 휴일은 ‘다른 요일처럼 볼 때 달라지는 만큼’이라 여느 날에는 0 이다 */
export function parts(f: Fit, h: number, kind: Kind): Parts {
	const d = Math.floor(h / DAY), q = h % DAY, own = f.week[(d % 7) * DAY + q];
	return { trend: trend(f, h), day: f.day[q], week: own, holiday: f.week[kind(d) * DAY + q] - own };
}

/** 하루의 한가운데(0시부터 23시까지를 고르게 본 자리) */
export const noon = (d: number) => d * DAY + 11.5;
/** 그날의 평균에서 무늬와 휴일의 몫을 뺀 값. 추세가 맞추려는 점이다 */
export function bare(f: Fit, y: ArrayLike<number>, d: number, kind: Kind): number {
	let s = 0;
	for (let h = d * DAY; h < (d + 1) * DAY; h++) { const p = parts(f, h, kind); s += y[h] - p.day - p.week - p.holiday; }
	return s / DAY;
}
/** 지난 날마다 점에서 추세까지의 틈 */
export const gaps = (f: Fit, y: ArrayLike<number>, kind: Kind) => Float64Array.from({ length: f.days }, (_, d) => bare(f, y, d, kind) - trend(f, noon(d)));

/** 앞으로 추세가 흔들리는 모양을 여러 번 그려 둔 것. 꺾인 크기의 평균이 1이고, 하루의 출렁임이 1일 때의 값 */
export interface Futures { off: Float64Array[]; noise: Float64Array[] }
/** 앞으로도 지난날만큼 자주, 그만큼 크게 꺾인다고 본다(원래 프로그램과 같은 가정). 0일 뒤, 1일 뒤 … days일 뒤 */
export function futures(days: number, tries = 1000, seed = 3): Futures {
	const r = rng(seed), off = Array.from({ length: days + 1 }, () => new Float64Array(tries)), noise = off.map(() => new Float64Array(tries));
	const wait = () => -Math.log(1 - r.next()) / SPAN; // 꺾이는 자리는 하루에 SPAN 번꼴로 아무 때나 온다
	for (let k = 0; k < tries; k++) {
		let at = wait(), slope = 0, v = 0;
		for (let i = 1; i <= days; i++) {
			v += slope;
			while (at < i) { const by = -Math.log(1 - r.next()) * (r.next() < 0.5 ? -1 : 1); slope += by; v += by * (i - at); at += wait(); }
			off[i][k] = v;
		}
		for (let i = 0; i <= days; i++) noise[i][k] = r.normal(0, 1);
	}
	return { off, noise };
}
/** 하루 값이 열에 여덟 번 들어올 폭. 추세가 더 꺾일 몫(rough)에 하루하루의 출렁임(sigma)을 얹는다 */
export const band = (F: Futures, rough: number, sigma: number) => F.off.map((o, i) => o.map((v, k) => Math.abs(rough * v + sigma * F.noise[i][k])).sort()[Math.floor(0.8 * o.length)]);
