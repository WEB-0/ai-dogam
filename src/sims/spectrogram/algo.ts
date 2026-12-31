/*
  스펙트로그램. 창 안의 물결에 높이가 다른 순음을 하나씩 곱해 더하며, 어느 높이의 소리가 얼마나 들었는지 잰다(푸리에 변환).
  창을 옮기며 잰 것을 나란히 칠하는 일은 worlds/sound/picture.ts 가 한다.
*/
import { fft, hann, RATE } from '../../worlds/sound/dsp.ts';
import { level } from '../../worlds/sound/picture.ts';
import { speak } from '../../worlds/sound/synth.ts';

/** 창의 길이(표본 수). 4 ms 에서 256 ms 까지 두 배씩 */
export const SIZES = [64, 128, 256, 512, 1024, 2048, 4096] as const;
/** 세로줄 사이의 간격. 긴 창은 조금 옮겨도 거의 같은 것을 보므로 성기게 잰다 */
export const hopOf = (win: number) => (win <= 128 ? 32 : Math.max(64, win / 16));

export interface Tone { hz: number; amp: number }
/** 처음에 섞어 두는 긴 음과 짧은 음 */
export const LONG: Tone = { hz: 440, amp: 0.45 }, SHORT: Tone = { hz: 1250, amp: 0.4 };
/** ‘아’ 하고 한 음을 길게 낸 목소리 1초. 목소리를 흉내 내어 만든 소리다 */
export const ah = () => speak('아', { voice: 'high', pitch: 220, seconds: 1, lengths: [2.6] }).samples;
/** 짧은 음이 나는 두 때(초). 그 사이 0.02초는 비어 있다 */
export const BEEPS = [[0.28, 0.49], [0.51, 0.72]] as const;
export const GAP = 0.5;
/** 1초 내내 나는 긴 음과, 두 번 끊어 나는 짧은 음을 더한 소리 */
export function duet(long: Tone, short: Tone): Float32Array {
	const x = new Float32Array(RATE), up = (u: number, d: number, r: number) => Math.max(0, Math.min(1, u / r, (d - u) / r));
	for (let i = 0; i < RATE; i++) {
		const t = i / RATE;
		x[i] = long.amp * up(t, 1, 0.01) * Math.sin(2 * Math.PI * long.hz * t) + short.amp * BEEPS.reduce((q, [a, b]) => q + up(t - a, b - a, 0.003), 0) * Math.sin(2 * Math.PI * short.hz * t);
	}
	return x;
}

/** 창에 짧은 음이 든 몫(0…1). 창의 가운데를 더 무겁게 친다 */
export function share(at: number, win: number): number {
	const w = hann(win); let all = 0, on = 0;
	for (let i = 0; i < win; i++) { const t = at + (i - win / 2) / RATE; all += w[i]; if (BEEPS.some(([a, b]) => t > a && t < b)) on += w[i]; }
	return on / all;
}

const N = 8192;
/** slice 가 재는 자리의 간격(Hz) */
export const STEP = RATE / N;
/** c번째 표본에 창의 한가운데를 놓았을 때 창 안의 값. 양 끝은 서서히 줄인다 */
export function inside(x: ArrayLike<number>, c: number, win: number): Float32Array {
	const w = hann(win), p = c - (win >> 1);
	return Float32Array.from(w, (g, i) => (p + i >= 0 && p + i < x.length ? x[p + i] * g : 0));
}
/** 창 안의 소리가 높이마다 얼마나 센가. v[k] 는 k·STEP Hz 의 세기이고, 크기 a 인 순음이 a 로 나온다. 0…top Hz 까지 */
export function slice(x: ArrayLike<number>, c: number, win: number, top: number): Float32Array {
	const a = new Float64Array(N), b = new Float64Array(N);
	a.set(inside(x, c, win)); fft(a, b);
	return Float32Array.from({ length: Math.round(top / STEP) + 1 }, (_, k) => (4 / win) * Math.hypot(a[k], b[k]));
}

export interface Hump { hz: number; up: number }
/** 눈에 띄는 봉우리. 그린 길이(level)가 low 를 넘고 양옆의 골보다 rise 넘게 솟은 것만, 낮은 음부터 */
export function humps(v: ArrayLike<number>, ref: number, rise = 0.18, low = 0.2): Hump[] {
	const L = Float32Array.from(v, (q) => level(q, ref)), n = L.length, out: Hump[] = [];
	for (let i = 1; i < n - 1; i++) {
		if (L[i] < low || L[i] <= L[i - 1] || L[i] < L[i + 1]) continue;
		let a = L[i], b = L[i];
		for (let k = i - 1; k >= 0 && L[k] <= L[i]; k--) a = Math.min(a, L[k]);
		for (let k = i + 1; k < n && L[k] <= L[i]; k++) b = Math.min(b, L[k]);
		/* 꼭대기 둘레의 세 점에 포물선을 맞추어 칸과 칸 사이의 자리까지 잰다 */
		const d = (L[i + 1] - L[i - 1]) / (2 * (2 * L[i] - L[i - 1] - L[i + 1]));
		if (L[i] - Math.max(a, b) >= rise) out.push({ hz: (i + d) * STEP, up: L[i] });
	}
	return out;
}
/** 고르게 떨리는 소리의 줄. 여리게 섞인 것까지 세되, 센 봉우리 바로 옆의 낮은 봉우리는 창으로 잘라 낼 때 생긴 곁가지라 뺀다 */
export function strands(v: ArrayLike<number>, ref: number): Hump[] {
	const h = humps(v, ref, 0.1, 0.14);
	return h.filter((q) => !h.some((b) => q.up < 0.32 * b.up && Math.abs(q.hz - b.hz) < 100));
}
/** hz 봉우리의 폭(Hz). 세기가 꼭대기의 절반으로 줄어드는 두 자리 사이. 그 전에 골을 만나면 옆 봉우리까지 재지 않게 골에서 멈춘다 */
export function width(v: ArrayLike<number>, hz: number): number {
	const p = Math.round(hz / STEP), half = v[p] / 2;
	const edge = (d: 1 | -1) => { let k = p; while (k + d >= 0 && k + d < v.length && v[k + d] > half && v[k + d] <= v[k]) k += d; const a = v[k], b = v[k + d]; return b === undefined || b > half ? k : k + (d * (a - half)) / (a - b); };
	return (edge(1) - edge(-1)) * STEP;
}
/** hz 봉우리에서 위로(축이 끝나면 아래로) 내려가 처음 만나는 골의 높이(Hz) */
export function valley(v: ArrayLike<number>, hz: number): number {
	const p = Math.round(hz / STEP);
	for (const d of [1, -1]) { let k = p; while (k + d > 0 && k + d < v.length - 1 && v[k + d] <= v[k]) k += d; if (k + d > 0 && k + d < v.length - 1) return k * STEP; }
	return hz;
}
/** 창 안의 물결에 hz 의 순음을 곱해 앞에서부터 더해 온 값 [지난 시간(ms), 값]. 마지막 값이 그 높이의 세기다 */
export function tally(x: ArrayLike<number>, c: number, win: number, hz: number): [number, number][] {
	const y = inside(x, c, win), every = Math.max(1, win >> 7), q = (2 * Math.PI * hz) / RATE, out: [number, number][] = [[0, 0]];
	let a = 0, b = 0;
	for (let i = 0; i < win; i++) { a += y[i] * Math.cos(q * i); b += y[i] * Math.sin(q * i); if ((i + 1) % every === 0) out.push([((i + 1) / RATE) * 1000, (4 / win) * Math.hypot(a, b)]); }
	return out;
}
/** 봉우리들이 가장 낮은 봉우리의 정수배 자리에 선 몫 (0…1). 고르게 떨리는 소리는 1에 가깝고, 바람 새는 소리는 낮다 */
export function evenness(h: readonly Hump[]): number {
	if (!h.length) return 0;
	let base = h[0].hz, n = 0;
	for (const q of h) { const k = Math.round(q.hz / base); if (k && Math.abs(q.hz / base - k) < 0.15) { n++; base = q.hz / k; } }
	return n / h.length;
}
/** 창 안의 소리 가운데 hz 보다 높은 쪽의 에너지가 차지하는 몫 (0…1) */
export function above(v: ArrayLike<number>, hz: number): number {
	let a = 0, b = 0;
	for (let k = 0; k < v.length; k++) { const e = v[k] * v[k]; a += e; if (k * STEP > hz) b += e; }
	return a ? b / a : 0;
}
