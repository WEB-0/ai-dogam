/* 스펙트로그램. SciPy 의 stft 와 견주고(만드는 법 tools/train/spectrogram_ref.py), 글에 쓴 사실이 정말 그런지 센다. */
import { describe, expect, test } from 'vitest';
import { above, ah, duet, evenness, GAP, hopOf, humps, LONG, share, SHORT, SIZES, slice, STEP, strands, tally, valley, width } from '../src/sims/spectrogram/algo.ts';
import { load, RATE } from '../src/worlds/sound/audio.ts';
import { level, picture, strength } from '../src/worlds/sound/picture.ts';
import ref from './fixtures/spectrogram.json';

const at = (sec: number) => Math.round(sec * RATE), ms = (n: number) => (n * RATE) / 1000;
const sounds = { duet: duet(LONG, SHORT), yes: load('yes2') };
/** 창 하나만큼의 소리. 한가운데를 재려면 slice(…, win / 2, win, …) */
const cut = (win: number, f: (t: number) => number) => Float32Array.from({ length: win }, (_, i) => f((2 * Math.PI * i) / RATE));
/** 두 음의 자리에 저마다 봉우리가 섰는가 */
const apart = (v: Float32Array, a: number, b: number, full: number) => { const h = humps(v, full), near = Math.abs(a - b) / 4; return h.some((q) => Math.abs(q.hz - a) < near) && h.some((q) => Math.abs(q.hz - b) < near); };

describe('SciPy 의 stft 와 같은 값', () => {
	for (const name of ['duet', 'yes'] as const) test(name, () => {
		expect(ref[name].map((r) => r.win)).toEqual([...SIZES]);
		for (const r of ref[name]) {
			expect(hopOf(r.win)).toBe(r.hop);
			const S = strength(sounds[name], r.win, r.hop, r.nfft, r.nfft / 2 + 1);
			expect(S.length).toBe(r.frames);
			let sum = 0, max = 0, gap = 0;
			for (const f of S) for (const v of f) { sum += v; if (v > max) max = v; }
			r.at.forEach((t, i) => r.k.forEach((k, j) => (gap = Math.max(gap, Math.abs(S[t][k] - r.S[i][j])))));
			expect(Math.abs(sum / r.sum - 1)).toBeLessThan(1e-5);
			expect(Math.abs(max / r.max - 1)).toBeLessThan(1e-5);
			expect(gap / r.max).toBeLessThan(1e-5);
			/* 화면 오른쪽의 봉우리(8192칸으로 잰 것)도 같은 자리에서 같은 값 */
			const t = r.at[2], v = slice(sounds[name], t * r.hop, r.win, 4000), step = 8192 / r.nfft;
			r.k.forEach((k, j) => expect(Math.abs(v[k * step] - r.S[2][j]) / r.max).toBeLessThan(1e-5));
		}
	});
	test('그림의 칸은 그 자리의 세기에 제곱근을 씌운 것이다', () => {
		const p = picture(sounds.duet, { win: 512, hop: 64, top: 2000, ref: 0.5 }), col = p.S[at(0.39) / 64 | 0], row = (hz: number) => Math.floor((hz / 2000) * col.length);
		/* 변환한 칸 사이를 곧게 이어 칠하므로 1% 남짓 낮게 나온다 */
		expect(Math.abs(col[row(440)] / level(0.45, 0.5) - 1)).toBeLessThan(0.02);
		expect(Math.abs(col[row(1250)] / level(0.4, 0.5) - 1)).toBeLessThan(0.02);
		expect(col[row(840)]).toBeLessThan(0.05);
		expect(Math.max(...picture(sounds.yes, { win: 512, hop: 64, top: 8000 }).S.flatMap((c) => [...c]))).toBe(1);
	});
});

describe('글에 쓴 사실', () => {
	test('순음의 세기는 그 순음의 크기다', () => {
		for (const win of [256, 512, 1024]) for (let hz = 200; hz <= 1900; hz += 85) for (const amp of [0.05, 0.3, 0.5]) {
			const v = slice(cut(win, (t) => amp * Math.sin(hz * t + hz)), win / 2, win, 2000), h = humps(v, amp);
			expect(h.length).toBe(1);
			expect(Math.abs(h[0].hz - hz)).toBeLessThan(1);
			expect(Math.abs(Math.max(...v) / amp - 1)).toBeLessThan(0.01);
		}
	});
	test('처음 화면: 봉우리가 440 Hz 와 1,250 Hz 에 서고, 폭은 2/T 쯤이다', () => {
		for (const win of SIZES) {
			const v = slice(sounds.duet, at(0.39), win, 2000), h = humps(v, 0.5);
			expect(h.length).toBe(2);
			if (win >= 256) expect(h.map((q) => Math.round(q.hz))).toEqual([440, 1250]);
			expect(width(v, h[0].hz) / ((2 * RATE) / win)).toBeGreaterThan(0.95);
			expect(width(v, h[0].hz) / ((2 * RATE) / win)).toBeLessThan(1.1);
		}
	});
	test('두 음이 2.5/T 만큼 떨어지면 늘 갈라지고, 1/T 이면 갈라지지 않는다', () => {
		for (const win of [256, 512, 1024, 2048]) {
			const seen = [1, 2, 2.5].map((d) => {
				let n = 0;
				for (const f of [400, 620, 930]) for (let p = 0; p < 12; p++) { const g = f + (d * RATE) / win; if (apart(slice(cut(win, (t) => 0.25 * Math.sin(f * t) + 0.25 * Math.sin(g * t + (p * Math.PI) / 6)), win / 2, win, 2000), f, g, 0.25)) n++; }
				return n;
			});
			expect(seen[0]).toBe(0);
			expect(seen[1]).toBeGreaterThan(5);
			expect(seen[1]).toBeLessThan(31);
			expect(seen[2]).toBe(36);
		}
	});
	test('440 Hz 와 490 Hz: 16 ms 창에서는 붙고 64 ms 창에서는 갈라진다', () => {
		const x = duet(LONG, { hz: 490, amp: 0.25 });
		for (let t = 0.32; t < 0.455; t += 0.0025) {
			expect(apart(slice(x, at(t), ms(16), 2000), 440, 490, 0.5)).toBe(false);
			expect(apart(slice(x, at(t), ms(64), 2000), 440, 490, 0.5)).toBe(true);
		}
		expect(humps(slice(x, at(0.4), ms(16), 2000), 0.5).length).toBe(1);
	});
	test('창이 길수록 0.02초 끊긴 틈이 메워진다', () => {
		const k = Math.round(1250 / STEP), seen = SIZES.map((win) => Math.sqrt(slice(sounds.duet, at(GAP), win, 2000)[k] / slice(sounds.duet, at(0.385), win, 2000)[k]));
		SIZES.forEach((win, i) => {
			const q = Math.sqrt(share(GAP, win));
			expect(Math.abs(q - seen[i])).toBeLessThan(0.12);
			if (win <= 512) expect(Math.max(q, seen[i])).toBeLessThan(0.35);
			if (win === 1024) { expect(Math.min(q, seen[i])).toBeGreaterThan(0.35); expect(Math.max(q, seen[i])).toBeLessThan(0.75); }
			if (win >= 2048) expect(Math.min(q, seen[i])).toBeGreaterThan(0.75);
		});
	});
	test('‘아’는 봉우리 여덟 개가 223 Hz 의 배수 자리에 선다', () => {
		const x = ah(), full = picture(x, { win: 512, hop: 64, top: 2000 }).ref, h = strands(slice(x, at(0.3), 512, 2000), full);
		expect(h.length).toBe(8);
		expect(Math.round(h[0].hz)).toBe(223);
		h.forEach((q, i) => expect(Math.abs(q.hz / (h[0].hz * (i + 1)) - 1)).toBeLessThan(0.005));
		/* 창을 어디에 두어도 센 봉우리 옆의 곁가지를 배음으로 세지 않는다. 2,000 Hz 위에도 배음이 더 있다 */
		for (const win of [256, 512, 1024, 2048]) for (let t = 0.13; t < 0.86; t += 0.01) { const s = strands(slice(x, at(t), win, 2000), full); expect(s.length).toBeGreaterThan(5); expect(s.length).toBeLessThan(11); for (const q of s) expect(Math.abs(q.hz / s[0].hz - Math.round(q.hz / s[0].hz))).toBeLessThan(0.2); }
		const high = strands(slice(x, at(0.3), 512, 8000), full); expect(high[high.length - 1].hz).toBeGreaterThan(2500);
	});
	test('화면이 두 음을 못 가른다고 말하는 것은, 두 음이 봉우리 폭의 1.6배 안에 있을 때뿐이다', () => {
		const lv = (l: number) => 0.5 * l * l;
		for (const [a, b] of [[0.95, 0.9], [0.95, 0.5], [0.32, 1], [1, 0.32]]) for (const win of [256, 512, 1024]) for (let d = 1.65; d < 9; d += 0.35) for (const f of [440, 930]) {
			const g = f + (d * 2 * RATE) / win; if (g > 1900) continue;
			const v = slice(cut(win, (t) => lv(a) * Math.sin(f * t) + lv(b) * Math.sin(g * t)), win / 2, win, 2000), h = humps(v, 0.5, 0.12);
			for (const q of [f, g]) expect(h.some((p) => Math.abs(p.hz - q) < (g - f) / 4)).toBe(true);
			/* 화면에 적는 봉우리의 폭에 옆 봉우리가 섞이지 않는다 */
			for (const q of h) { const w = width(v, q.hz) / ((2 * RATE) / win); expect(w).toBeGreaterThan(0.6); expect(w).toBeLessThan(1.35); }
		}
	});
	test('도레미파솔은 음마다 가장 센 봉우리가 그 음의 높이에 선다', () => {
		const x = load('scale'), full = picture(x, { win: 512, hop: 64, top: 2000 }).ref;
		[523.25, 587.33, 659.26, 698.46, 783.99].forEach((hz, i) => { const h = humps(slice(x, at(0.1 + i * 0.2), 512, 2000), full); expect(Math.abs(h[0].hz / hz - 1)).toBeLessThan(0.005); expect(h[0].up).toBe(Math.max(...h.map((q) => q.up))); });
	});
	test('yes 의 앞은 낮은 곳에, 뒤의 s 는 높은 곳에 세기가 몰린다', () => {
		expect(above(slice(sounds.yes, at(0.22), 512, 8000), 3000)).toBeLessThan(0.05);
		for (const t of [0.42, 0.46, 0.5, 0.55, 0.6]) expect(above(slice(sounds.yes, at(t), 512, 8000), 3000)).toBeGreaterThan(0.9);
	});
	test('목소리의 봉우리는 고르게 놓이고, s 와 잡음의 봉우리는 그렇지 않다', () => {
		const full = picture(sounds.yes, { win: 512, hop: 64, top: 8000 }).ref * 0.6, seen = (t: number) => humps(slice(sounds.yes, at(t), 512, 8000), full);
		for (const t of [0.18, 0.2, 0.22, 0.24, 0.26, 0.28]) { expect(seen(t).length).toBeGreaterThan(4); expect(evenness(seen(t))).toBeGreaterThan(0.7); }
		for (const t of [0.45, 0.5, 0.55]) expect(evenness(seen(t))).toBeLessThan(0.6);
	});
	test('곱해서 더해 온 값의 끝은 그 높이의 세기이고, 골에서는 0 가까이로 돌아온다', () => {
		const v = slice(sounds.duet, at(0.39), 512, 2000), low = valley(v, 440), a = tally(sounds.duet, at(0.39), 512, 440), b = tally(sounds.duet, at(0.39), 512, low);
		expect(low).toBeCloseTo(440 + (2 * RATE) / 512, -1);
		expect(a[a.length - 1][1]).toBeCloseTo(0.45, 2);
		expect(b[b.length - 1][1]).toBeLessThan(0.01);
		expect(Math.max(...b.map((q) => q[1]))).toBeGreaterThan(0.05);
		expect(tally(sounds.duet, at(0.39), 512, 400 * STEP).at(-1)![1]).toBeCloseTo(v[400], 4);
	});
});
