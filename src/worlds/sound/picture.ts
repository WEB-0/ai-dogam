/*
  소리 그림. 소리를 다루는 여러 편이 같은 모양으로 쓴다. 부품 다섯 개가 이 폴더에 있다.

    Wave.svelte         물결. 가로는 시간(초), 위아래는 -1…1. 먹색
    Spectrogram.svelte  가로는 시간, 세로는 높낮이(Hz), 진할수록 센 소리. 파랑
    Spectrum.svelte     한 순간의 높낮이를 옆으로 누운 봉우리로. 길수록 센 소리. Spectrogram 의 오른쪽에 둔다
    Lens.svelte         시간축을 따라 끌어 옮기는 주황 창. Wave 와 Spectrogram 의 children 안에 넣는다
    Listen.svelte       들어 보기 단추. 지금 들리는 자리(초)를 head 로 알려 준다

  보통은 이렇게 쓴다 (본보기: src/sims/spectrogram/index.svelte).
    let at = $state(0.4);                                        // 창의 한가운데(초)
    const pic = $derived(picture(x, { win: 512, top: 4000 }));   // 소리 → 칠할 표 { S, step, top, ref }
    <Wave {x} label="‘yes’의 물결" left={44}>
      {#snippet children(s)}<Lens {s} {at} len={0.032} label="창" onmove={(sec) => (at = sec)} />{/snippet}
    </Wave>
    <Spectrogram {...pic} sec={1} label="‘yes’의 스펙트로그램" left={44} />

  - 위아래 그림의 left 를 같게 주면 시간축이, 옆 그림과 height 와 bottom 을 같게 주면 세로축이 맞는다. 너비는 놓인 자리에 맞춘다.
  - left 는 세로 눈금 글자가 들어갈 자리다. 큰 화면 44, 휴대전화 38 이면 ‘2,000’까지 들어간다.
  - children(s) 의 s 는 #kit 의 Scale 이다. s.x(초), s.y(Hz 또는 값) 로 자리를 얻고, #kit 의 Handle 도 그대로 쓴다.
  - 이미 0…1 인 표(dsp.ts 의 logMel, 모델이 낸 확률)는 picture 없이 S 에 바로 넣고, 세로 눈금은 yticks 로 적는다.
  - 세기는 순음의 크기로 잰다(크기 0.5 인 순음이 0.5). 약한 소리도 보이게 제곱근을 씌워 칠하니(level) 화면 어딘가에 밝힌다.
  - 여러 소리를 견줄 때는 ref 를 같게 준다. 주지 않으면 소리마다 가장 센 곳이 가장 진해진다.
  - 소리에 맞춘 다른 표(시간 칸마다의 글자 확률 등)를 아래에 둘 때는 left 를 같게 준다. 세로 눈금 글자가 필요 없으면 yticks={[]}, 시간 눈금이 필요 없으면 bottom={0}.
    본보기: src/sims/ctc/index.svelte (소리를 잘라 쓰고, 표의 한 칸이 그림의 0.02초와 꼭 맞는다)
  - 잡음의 크기를 조작으로 둘 때는 dsp.ts 의 addHiss(x, 말소리의 몇 배, 씨앗). 그림의 ref 는 잡음이 없는 소리의 것을 그대로 쓴다.
  - 맞는지 보는 검사: tests/spectrogram.test.ts (SciPy 의 stft 와 견준다)
*/
import type { Scale } from '../../kit/scale';
import type { Colors, Tone } from '../../kit/theme.svelte';
import { fft, hann, HOP, RATE, WIN, type Frames } from './dsp';

/** 값과 화면 자리를 잇는 눈금. m 은 안쪽 여백(px) */
export function frame(w: number, h: number, xd: [number, number], yd: [number, number], m: { l: number; r: number; t: number; b: number }, c: Colors): Scale {
	const l = m.l, r = w - m.r, t = m.t, b = h - m.b, ux = (r - l) / (xd[1] - xd[0]), uy = (b - t) / (yd[1] - yd[0]);
	return { w, h, l, r, t, b, xd, yd, ux, uy, c, x: (v) => l + (v - xd[0]) * ux, y: (v) => b - (v - yd[0]) * uy, ix: (p) => xd[0] + (p - l) / ux, iy: (p) => yd[0] + (b - p) / uy };
}

/** 물결을 SVG 의 선으로. 표본이 화면 점보다 훨씬 많으면 가장 큰 값과 작은 값 사이를 칠하는 면(solid)으로 바꾼다 */
export function trace(x: ArrayLike<number>, rate: number, s: Scale): { d: string; solid: boolean } {
	const a = s.xd[0] * rate, b = s.xd[1] * rate, W = Math.max(1, Math.round(s.r - s.l)), per = (b - a) / W, y = (v: number) => s.y(Math.max(s.yd[0], Math.min(s.yd[1], v))).toFixed(1);
	if (per <= 6) {
		let d = '';
		for (let i = Math.max(0, Math.ceil(a)); i <= b && i < x.length; i++) d += `${d ? 'L' : 'M'}${s.x(i / rate).toFixed(1)} ${y(x[i])}`;
		return { d, solid: false };
	}
	/* 옆 점까지 조금 겹쳐 보아야 고른 소리의 가장자리가 톱니처럼 보이지 않는다 */
	const up: string[] = [], down: string[] = [];
	for (let p = 0; p <= W; p++) {
		const i0 = Math.max(0, Math.round(a + (p - 1.2) * per)), i1 = Math.min(x.length - 1, Math.round(a + (p + 1.2) * per));
		let lo = i0 <= i1 ? x[i0] : 0, hi = lo;
		for (let i = i0; i <= i1; i++) { if (x[i] < lo) lo = x[i]; if (x[i] > hi) hi = x[i]; }
		const q = (s.l + p).toFixed(0); up.push(`${q} ${y(hi)}`); down.push(`${q} ${y(lo)}`);
	}
	return { d: `M${up.join('L')}L${down.reverse().join('L')}Z`, solid: true };
}

/** 세기 → 그림에 칠할 0…1. ref 는 가장 진하게 칠할 세기. 그보다 세면 1을 넘으니 색을 고를 때만 자른다 */
export const level = (v: number, ref = 1) => Math.sqrt(Math.max(0, v / ref));

/** 창을 hop 씩 옮기며 잰 세기 F[t][k]. t·hop 번째 표본 둘레에서 k·rate/nfft Hz 의 소리가 얼마나 센가. 크기 a 인 순음이 a 로 나온다.
    dsp.ts 의 stft 에 4/win 을 곱한 것과 같은 값이고, 앞의 bins 개만 셈해서 끌어 움직이는 동안에도 빠르다 */
export function strength(x: ArrayLike<number>, win: number, hop: number, nfft: number, bins: number): Frames {
	const frames = Math.floor(x.length / hop) + 1, w = hann(win), half = win >> 1, g = 2 / win, a = new Float64Array(nfft), b = new Float64Array(nfft), out: Frames = [];
	const cut = (t: number, o: Float64Array) => { o.fill(0); for (let p = t * hop - half, i = Math.max(0, -p), z = Math.min(win, x.length - p); i < z; i++) o[i] = x[p + i] * w[i]; };
	/* 세로줄 두 개를 복소수 하나로 묶어 한 번에 변환한다 */
	for (let t = 0; t < frames; t += 2) {
		cut(t, a); cut(t + 1, b); fft(a, b);
		const p = new Float32Array(bins), q = new Float32Array(bins);
		for (let k = 0; k < bins; k++) {
			const m = (nfft - k) & (nfft - 1), r1 = a[k] + a[m], i1 = b[k] - b[m], r2 = b[k] + b[m], i2 = a[m] - a[k];
			p[k] = g * Math.sqrt(r1 * r1 + i1 * i1); q[k] = g * Math.sqrt(r2 * r2 + i2 * i2);
		}
		out.push(p); if (t + 1 < frames) out.push(q);
	}
	return out;
}

export interface PictureOptions {
	/** 창의 길이(표본 수, 2의 거듭제곱) */
	win?: number;
	/** 세로줄 사이의 간격(표본 수) */
	hop?: number;
	/** 세로축의 위 끝(Hz) */
	top?: number;
	/** 가장 진하게 칠할 세기. 없으면 이 소리에서 가장 센 곳 */
	ref?: number;
	/** 세로 칸의 수 */
	rows?: number;
	rate?: number;
}
export interface Picture { S: Frames; step: number; top: number; ref: number }
/** 소리 → 스펙트로그램에 칠할 표. S[t][r] 은 t·step 초 둘레에서, 0…top Hz 를 고르게 나눈 칸 가운데 아래에서 r번째 칸의 level */
export function picture(x: ArrayLike<number>, { win = WIN, hop = HOP, top = 4000, ref, rows = 320, rate = RATE }: PictureOptions = {}): Picture {
	/* 0을 채워 두 배로 변환하면 봉우리 하나가 칸 여럿에 걸쳐 매끄럽게 그려진다 */
	const nfft = Math.max(512, 2 * 2 ** Math.ceil(Math.log2(win))), per = ((top / rows) * nfft) / rate, last = nfft / 2, F = strength(x, win, hop, nfft, Math.min(last, Math.ceil(per * rows) + 1) + 1);
	let peak = 1e-9;
	const S = F.map((f) => {
		const o = new Float32Array(rows);
		for (let r = 0; r < rows; r++) {
			const c = (r + 0.5) * per, i = Math.min(last - 1, Math.floor(c));
			let v = f[i] + (f[i + 1] - f[i]) * Math.min(1, c - i);
			for (let k = Math.ceil(c - per / 2), z = Math.min(last, c + per / 2); k <= z; k++) if (f[k] > v) v = f[k];
			if (v > peak) peak = v;
			o[r] = v;
		}
		return o;
	}), full = ref ?? peak;
	for (const o of S) for (let r = 0; r < rows; r++) o[r] = level(o[r], full);
	return { S, step: hop / rate, top, ref: full };
}

/** 0…1 을 256단계로 나눈 색. 종이색에서 tone 으로 짙어진다. 1보다 큰 값은 가장 진한 색 */
export function inks(c: Colors, tone: Tone = 'model'): [number, number, number][] {
	const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), p = hex(c.paper), q = hex(c[tone]);
	return Array.from({ length: 256 }, (_, i) => p.map((v, k) => Math.round(v + ((q[k] - v) * i) / 255)) as [number, number, number]);
}
export const shade = (v: number) => (v >= 1 ? 255 : v <= 0 ? 0 : Math.round(v * 255));
