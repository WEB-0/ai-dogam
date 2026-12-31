/*
  소리를 숫자로 다루는 셈. 화면이나 스피커 없이도 돈다.
  소리는 -1…1 사이의 숫자를 1초에 16000개 늘어놓은 것(Float32Array)이고,
  스펙트로그램처럼 시간에 따라 바뀌는 표는 S[시간 칸][높이 칸] 꼴(Frames)로 돌려준다.
*/
import { rng } from '../../kit/rng';

/** 1초에 담는 표본의 수 */
export const RATE = 16000;
/** 창 길이 25ms, 건너뛰는 길이 10ms. 1초가 100칸이 된다 */
export const WIN = 400, HOP = 160;
export const MELS = 40;
/** S[시간 칸][높이 칸] */
export type Frames = Float32Array[];

/* ---------- 푸리에 변환 ---------- */
const plans = new Map<number, { cos: Float64Array; sin: Float64Array; rev: Uint32Array }>();
function plan(n: number) {
	let p = plans.get(n);
	if (!p) {
		if (n < 2 || n & (n - 1)) throw new Error(`푸리에 변환의 길이는 2의 거듭제곱이어야 합니다: ${n}`);
		const cos = new Float64Array(n / 2), sin = new Float64Array(n / 2), rev = new Uint32Array(n), bits = Math.log2(n);
		for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos((2 * Math.PI * i) / n); sin[i] = -Math.sin((2 * Math.PI * i) / n); }
		for (let i = 0; i < n; i++) rev[i] = (rev[i >> 1] >> 1) | ((i & 1) << (bits - 1));
		plans.set(n, (p = { cos, sin, rev }));
	}
	return p;
}
/** 제자리 고속 푸리에 변환. 길이는 2의 거듭제곱. inverse 는 거꾸로(1/n 까지 나눈다) */
export function fft(re: Float64Array, im: Float64Array, inverse = false): void {
	const n = re.length, { cos, sin, rev } = plan(n), sg = inverse ? -1 : 1;
	for (let i = 0; i < n; i++) {
		const j = rev[i];
		if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
	}
	for (let len = 2; len <= n; len <<= 1) {
		const h = len >> 1, st = n / len;
		for (let s = 0; s < n; s += len) for (let k = 0, q = 0; k < h; k++, q += st) {
			const c = cos[q], d = sg * sin[q], a = s + k, b = a + h, x = re[b] * c - im[b] * d, y = re[b] * d + im[b] * c;
			re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
		}
	}
	if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}
const pow2 = (n: number) => 2 ** Math.ceil(Math.log2(Math.max(2, n)));
const hanns = new Map<number, Float64Array>();
/** 가장자리를 0으로 부드럽게 줄이는 창 (Hann) */
export function hann(n: number): Float64Array {
	let w = hanns.get(n);
	if (!w) hanns.set(n, (w = Float64Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n))));
	return w;
}

/* ---------- 짧은 시간 푸리에 변환 ---------- */
export interface StftOptions {
	/** 창 길이(표본 수) */
	win?: number;
	/** 다음 칸까지 건너뛰는 표본 수 */
	hop?: number;
	/** 푸리에 변환의 길이. 없으면 win 보다 크거나 같은 가장 작은 2의 거듭제곱 */
	nfft?: number;
}
interface Complex { re: Float64Array; im: Float64Array; frames: number; bins: number }
/* 실수 두 칸을 복소수 하나로 묶어 한 번에 변환한다. t번째 칸의 가운데는 표본 t·hop, 소리 바깥은 0 */
function analyze(x: ArrayLike<number>, win: number, hop: number, n: number): Complex {
	const frames = Math.max(1, Math.ceil(x.length / hop)), bins = n / 2 + 1, w = hann(win), half = win >> 1;
	const re = new Float64Array(frames * bins), im = new Float64Array(frames * bins), a = new Float64Array(n), b = new Float64Array(n);
	const cut = (t: number, o: Float64Array) => { o.fill(0); if (t < frames) for (let i = 0, p = t * hop - half; i < win; i++, p++) if (p >= 0 && p < x.length) o[i] = x[p] * w[i]; };
	for (let t = 0; t < frames; t += 2) {
		cut(t, a); cut(t + 1, b); fft(a, b);
		for (let k = 0; k < bins; k++) {
			const q = (n - k) % n, p = t * bins + k;
			re[p] = (a[k] + a[q]) / 2; im[p] = (b[k] - b[q]) / 2;
			if (t + 1 < frames) { re[p + bins] = (b[k] + b[q]) / 2; im[p + bins] = (a[q] - a[k]) / 2; }
		}
	}
	return { re, im, frames, bins };
}
/* 칸들을 겹쳐 더해 소리로 되돌린다 */
function rebuild({ re, im, frames, bins }: Complex, win: number, hop: number, length: number): Float32Array {
	const n = (bins - 1) * 2, w = hann(win), half = win >> 1, sum = new Float64Array(length), wt = new Float64Array(length), a = new Float64Array(n), b = new Float64Array(n);
	const put = (t: number, o: Float64Array) => { for (let i = 0, p = t * hop - half; i < win; i++, p++) if (p >= 0 && p < length) { sum[p] += o[i] * w[i]; wt[p] += w[i] * w[i]; } };
	for (let t = 0; t < frames; t += 2) {
		const two = t + 1 < frames, p = t * bins, q = p + bins;
		for (let k = 0; k < bins; k++) {
			const r1 = re[p + k], edge = k === 0 || k === n / 2, i1 = edge ? 0 : im[p + k], r2 = two ? re[q + k] : 0, i2 = two && !edge ? im[q + k] : 0, m = (n - k) % n;
			a[k] = r1 - i2; b[k] = i1 + r2; a[m] = r1 + i2; b[m] = r2 - i1;
		}
		fft(a, b, true); put(t, a); if (two) put(t + 1, b);
	}
	return Float32Array.from(sum, (v, i) => (wt[i] > 1e-8 ? v / wt[i] : 0));
}
/** 크기 스펙트럼. S[t][k] 는 t·hop 번째 표본 둘레에서 binHz(k) 높이의 소리가 얼마나 센가 */
export function stft(x: ArrayLike<number>, { win = WIN, hop = HOP, nfft = pow2(win) }: StftOptions = {}): Frames {
	const { re, im, frames, bins } = analyze(x, win, hop, nfft);
	return Array.from({ length: frames }, (_, t) => Float32Array.from({ length: bins }, (_, k) => Math.hypot(re[t * bins + k], im[t * bins + k])));
}
/** k번째 칸의 높이(Hz). bins 는 S[t].length */
export const binHz = (k: number, bins: number, rate = RATE) => (k * rate) / 2 / (bins - 1);
/** 크기를 데시벨로. 가장 센 곳이 0, floor 보다 작은 값은 floor */
export function toDb(S: Frames, floor = -80): Frames {
	let top = 1e-12;
	for (const r of S) for (const v of r) if (v > top) top = v;
	return S.map((r) => r.map((v) => Math.max(floor, 20 * Math.log10(Math.max(v, 1e-12) / top))));
}

/* ---------- 그리핀-림: 크기만 보고 소리 되살리기 ---------- */
export interface GriffinOptions extends StftOptions {
	iters?: number;
	/** 만들 소리의 길이(표본 수) */
	length?: number;
	seed?: number;
	/** 앞서 구한 소리에서 이어서 되풀이한다 */
	start?: ArrayLike<number>;
}
/** 크기 스펙트럼에는 위상이 없다. 아무 위상에서 시작해 '소리로 만들고 다시 재기' 를 되풀이하며 맞춰 간다 */
export function griffinLim(S: Frames, { win = WIN, hop = HOP, iters = 40, length = S.length * hop, seed = 1, start }: GriffinOptions = {}): Float32Array {
	const bins = S[0].length, n = (bins - 1) * 2, r = rng(seed);
	const fit = (c: Complex): Complex => {
		for (let t = 0, p = 0; t < c.frames; t++) for (let k = 0; k < bins; k++, p++) {
			const m = t < S.length ? S[t][k] : 0, z = Math.hypot(c.re[p], c.im[p]);
			if (z > 1e-12) { c.re[p] *= m / z; c.im[p] *= m / z; } else { c.re[p] = m; c.im[p] = 0; }
		}
		return c;
	};
	let x: Float32Array;
	if (start) x = Float32Array.from({ length }, (_, i) => start[i] ?? 0);
	else {
		const c: Complex = { re: new Float64Array(S.length * bins), im: new Float64Array(S.length * bins), frames: S.length, bins };
		for (let i = 0; i < c.re.length; i++) { const a = 2 * Math.PI * r.next(); c.re[i] = Math.cos(a); c.im[i] = Math.sin(a); }
		x = rebuild(fit(c), win, hop, length);
	}
	for (let i = 0; i < iters; i++) x = rebuild(fit(analyze(x, win, hop, n)), win, hop, length);
	return x;
}
/** 되살린 소리의 스펙트럼이 바라던 것과 얼마나 다른가 (0이면 똑같다) */
export function spectralGap(S: Frames, x: ArrayLike<number>, { win = WIN, hop = HOP }: StftOptions = {}): number {
	const Q = stft(x, { win, hop, nfft: (S[0].length - 1) * 2 });
	let a = 0, b = 0;
	S.forEach((r, t) => r.forEach((v, k) => { a += (v - (Q[t]?.[k] ?? 0)) ** 2; b += v * v; }));
	return Math.sqrt(a / (b || 1));
}

/* ---------- 멜, MFCC ---------- */
export const hzToMel = (f: number) => 2595 * Math.log10(1 + f / 700);
export const melToHz = (m: number) => 700 * (10 ** (m / 2595) - 1);
/** 세모꼴 필터 n개. F[필터][주파수 칸]. 낮은 소리는 촘촘하게, 높은 소리는 성기게 본다 */
export function melFilter(n = MELS, nfft = 512, rate = RATE, lo = 60, hi = rate / 2): Frames {
	const a = hzToMel(lo), b = hzToMel(hi), edge = Array.from({ length: n + 2 }, (_, i) => melToHz(a + ((b - a) * i) / (n + 1)));
	return Array.from({ length: n }, (_, i) => Float32Array.from({ length: nfft / 2 + 1 }, (_, k) => {
		const f = (k * rate) / nfft;
		return Math.max(0, Math.min((f - edge[i]) / (edge[i + 1] - edge[i]), (edge[i + 2] - f) / (edge[i + 2] - edge[i + 1])));
	}));
}
/** 필터의 가운데 높이(Hz) */
export const melHz = (i: number, n = MELS, lo = 60, hi = RATE / 2) => melToHz(hzToMel(lo) + ((hzToMel(hi) - hzToMel(lo)) * (i + 1)) / (n + 1));
const banks = new Map<number, { from: number; w: Float32Array }[]>();
function bank(n: number) {
	let b = banks.get(n);
	if (!b) banks.set(n, (b = melFilter(n).map((r) => { const from = r.findIndex((v) => v > 0); return { from, w: r.slice(from, r.findLastIndex((v) => v > 0) + 1) }; })));
	return b;
}
/** 로그 멜 스펙트로그램. M[t][i] 는 0…1: 1은 가장 센 곳, 0은 그보다 80dB 넘게 작은 곳. 받아쓰는 모델이 보는 그림이다 */
export function logMel(x: ArrayLike<number>, mels = MELS): Frames {
	const { re, im, frames, bins } = analyze(x, WIN, HOP, 512), f = bank(mels), out: Frames = [];
	let top = -Infinity;
	for (let t = 0; t < frames; t++) out.push(Float32Array.from(f, ({ from, w }) => {
		let s = 0;
		for (let i = 0, p = t * bins + from; i < w.length; i++, p++) s += w[i] * (re[p] * re[p] + im[p] * im[p]);
		const v = Math.log10(Math.max(s, 1e-10));
		if (v > top) top = v;
		return v;
	}));
	for (const r of out) for (let i = 0; i < r.length; i++) r[i] = Math.max(0, r[i] - top + 8) / 8;
	return out;
}
/** 코사인 변환(DCT-II, 크기를 지키는 꼴)의 앞 n개 */
export function dct(v: ArrayLike<number>, n = v.length): Float32Array {
	const N = v.length;
	return Float32Array.from({ length: n }, (_, k) => {
		let s = 0;
		for (let i = 0; i < N; i++) s += v[i] * Math.cos((Math.PI * k * (2 * i + 1)) / (2 * N));
		return s * Math.sqrt((k ? 2 : 1) / N);
	});
}
/** 멜 주파수 켑스트럼 계수. 로그 멜(dB)의 큰 모양만 숫자 n개로 줄인다. C[t][0] 은 전체 크기 */
export const mfcc = (x: ArrayLike<number>, n = 13): Frames => logMel(x).map((r) => dct(r.map((v) => v * 80 - 80), n));

/* ---------- 표본율 바꾸기 ---------- */
/** 1초에 from 개인 소리를 to 개인 소리로. 새 표본율로 담을 수 없는 높은 소리는 걸러 낸다 */
export function resample(x: ArrayLike<number>, from: number, to: number): Float32Array {
	if (from === to) return Float32Array.from(x);
	const step = from / to, cut = Math.min(1, to / from) * 0.95, reach = Math.ceil(24 / cut), n = Math.round(x.length / step), out = new Float32Array(n);
	for (let i = 0; i < n; i++) {
		const c = i * step, a = Math.max(0, Math.ceil(c - reach)), b = Math.min(x.length - 1, Math.floor(c + reach));
		let s = 0;
		for (let k = a; k <= b; k++) { const d = c - k, z = Math.PI * d * cut, u = d / (reach + 1); s += x[k] * (z ? Math.sin(z) / z : 1) * cut * (0.42 + 0.5 * Math.cos(Math.PI * u) + 0.08 * Math.cos(2 * Math.PI * u)); }
		out[i] = s;
	}
	return out;
}

/* ---------- 8비트로 줄이기 (μ-law) ---------- */
/** -1…1 을 0…255 로. 작은 소리일수록 눈금을 촘촘하게 쓴다 */
export const muEncode = (v: number) => { const a = Math.min(1, Math.abs(v)), f = (Math.sign(v) * Math.log1p(255 * a)) / Math.log(256); return Math.floor(((f + 1) / 2) * 255 + 0.5); };
export const muDecode = (q: number) => { const f = (2 * q) / 255 - 1; return (Math.sign(f) * (256 ** Math.abs(f) - 1)) / 255; };
/** base64 로 묶은 μ-law 소리를 푼다 */
export function unpackSound(b64: string): Float32Array {
	const s = atob(b64), x = new Float32Array(s.length);
	for (let i = 0; i < x.length; i++) x[i] = muDecode(s.charCodeAt(i));
	return x;
}

/* ---------- 잡음, 말이 있는 곳 ---------- */
export type NoiseKind = 'white' | 'pink';
/** 세기(제곱평균제곱근)가 1인 잡음. white 는 모든 높이가 고르고, pink 는 낮은 소리일수록 세다 */
export function noise(kind: NoiseKind, n: number, seed = 1): Float32Array {
	const r = rng(seed);
	let x = Float64Array.from({ length: kind === 'pink' ? pow2(n) : n }, () => r.normal());
	if (kind === 'pink') {
		const N = x.length, im = new Float64Array(N);
		fft(x, im);
		x[0] = im[0] = 0;
		for (let k = 1; k <= N / 2; k++) { const g = 1 / Math.sqrt(k); x[k] *= g; im[k] *= g; if (k < N / 2) { x[N - k] *= g; im[N - k] *= g; } }
		fft(x, im, true);
		x = x.subarray(0, n);
	}
	const s = rms(x);
	return Float32Array.from(x, (v) => v / s);
}
export function rms(x: ArrayLike<number>): number { let s = 0; for (let i = 0; i < x.length; i++) s += x[i] * x[i]; return Math.sqrt(s / Math.max(1, x.length)); }
/** 신호 대 잡음비가 snr dB 가 되게 잡음을 섞는다. 세기는 소리 전체의 평균으로 잰다 */
export function addNoise(x: ArrayLike<number>, snr: number, kind: NoiseKind = 'white', seed = 1): Float32Array {
	const n = noise(kind, x.length, seed), g = rms(x) * 10 ** (-snr / 20);
	return n.map((v, i) => x[i] + v * g);
}
/** 말소리의 times 배로 잡음을 섞는다 (0이면 그대로, 1이면 말소리와 같은 세기). addNoise 와 같은 것을 데시벨 대신 배로 적는다 */
export const addHiss = (x: ArrayLike<number>, times: number, seed = 1): Float32Array => (times ? addNoise(x, -20 * Math.log10(times), 'white', seed) : Float32Array.from(x));
/** 말이 있는 구간 [시작, 끝) 의 시간 칸. 앞뒤의 조용한 곳을 뺄 때 쓴다 */
export function speechSpan(x: ArrayLike<number>): [number, number] {
	const e = stft(x).map((r) => 10 * Math.log10(r.reduce((s, v, k) => s + (k > 2 ? v * v : 0), 1e-9))), sorted = [...e].sort((a, b) => a - b), top = sorted[sorted.length - 1], floor = sorted[Math.floor(sorted.length * 0.1)];
	const cut = Math.max(top - 35, floor + 0.35 * (top - floor));
	/* 큰 덩어리에서 시작해, 0.18초 안쪽의 틈(받침 앞에서 입을 막은 때)을 건너 이어진 곳까지 넓힌다 */
	let a = e.indexOf(top), b = a;
	for (let t = a, gap = 0; t >= 0 && gap <= 18; t--) if (e[t] > cut) { a = t; gap = 0; } else gap++;
	for (let t = b, gap = 0; t < e.length && gap <= 18; t++) if (e[t] > cut) { b = t; gap = 0; } else gap++;
	return [Math.max(0, a - 1), Math.min(e.length, b + 2)];
}
/** 긴 녹음에서 가장 시끄러운 n개 표본(기본 1초)을 잘라 낸다 */
export function loudest(x: Float32Array, n = RATE): Float32Array {
	if (x.length <= n) { const o = new Float32Array(n); o.set(x, (n - x.length) >> 1); return o; }
	let s = 0, best = 0, at = 0;
	for (let i = 0; i < x.length; i++) { s += x[i] * x[i] - (i >= n ? x[i - n] * x[i - n] : 0); if (i >= n - 1 && s > best) { best = s; at = i - n + 1; } }
	return x.slice(at, at + n);
}
