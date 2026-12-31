import { describe, expect, test } from 'vitest';
import ref from './sound.ref.json';
import { CLIPS, load, SOUNDS, type ClipName } from '../src/worlds/sound/audio';
import * as D from '../src/worlds/sound/dsp';
import { collapse, loadCtc, loadSeq, loadWave, loadWaveSamples, toWave, wordLogProb } from '../src/worlds/sound/model';
import { FORMANTS, sounds, speak } from '../src/worlds/sound/synth';

/** 두 숫자열의 가장 큰 차이 */
const gap = (a: ArrayLike<number>, b: ArrayLike<number>) => { expect(a.length).toBe(b.length); let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };
const flat = (S: D.Frames) => S.flatMap((r) => [...r]);
const top = (a: ArrayLike<number>) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i])); return m; };

describe('소리 계산이 numpy, scipy 와 같다', () => {
	const x = load('yes1');
	test('stft', () => {
		const S = D.stft(x), W = D.stft(x, { win: 1024, hop: 256 });
		expect(S.length).toBe(100); expect(S[0].length).toBe(257);
		expect(gap(flat(ref.stft.at.map((t) => S[t])), ref.stft.S) / top(ref.stft.S)).toBeLessThan(1e-5);
		expect(gap(flat(ref.stft.wideAt.map((t) => W[t])), ref.stft.wide) / top(ref.stft.wide)).toBeLessThan(1e-5);
	});
	test('멜 필터, 로그 멜, MFCC', () => {
		const F = D.melFilter(), M = D.logMel(x), C = D.mfcc(x);
		expect(gap(F.map((r) => r.reduce((s, v) => s + v, 0)), ref.filter.rows)).toBeLessThan(1e-4);
		expect(gap(Array.from(F[0], (_, k) => F.reduce((s, r) => s + r[k], 0)), ref.filter.cols)).toBeLessThan(1e-4);
		expect(gap(flat(ref.stft.at.map((t) => M[t])), ref.mel)).toBeLessThan(1e-5);
		expect(gap(flat(ref.stft.at.map((t) => C[t])), ref.mfcc)).toBeLessThan(2e-3);
	});
	test('그리핀-림', () => {
		const S = D.stft(x), y = D.griffinLim(S, { iters: 4, start: new Float32Array(16000) });
		expect(gap(y.filter((_, i) => i % 101 === 0), ref.griffin)).toBeLessThan(1e-4);
		const gaps = [0, 5, 20, 60].map((iters) => D.spectralGap(S, D.griffinLim(S, { iters })));
		console.log('그리핀-림 되풀이 0, 5, 20, 60번의 어긋남', gaps.map((v) => v.toFixed(3)).join(' '));
		for (let i = 1; i < gaps.length; i++) expect(gaps[i]).toBeLessThan(gaps[i - 1]);
		expect(gaps[3]).toBeLessThan(0.12);
	});
	test('표본율 바꾸기', () => {
		const tone = (rate: number, n: number, f = [310, 1250, 3300]) => Float32Array.from({ length: n }, (_, i) => f.reduce((s, h) => s + Math.sin((2 * Math.PI * h * i) / rate + h), 0) / f.length);
		expect(gap(D.resample(tone(48000, 48000), 48000, 16000).slice(4000, 4060), ref.resample.down)).toBeLessThan(2e-3);
		expect(gap(D.resample(tone(8000, 8000), 8000, 16000).slice(4000, 4060), ref.resample.up)).toBeLessThan(2e-3);
		expect(gap(D.resample(tone(44100, 44100), 44100, 16000).slice(4000, 12000), tone(16000, 16000).slice(4000, 12000))).toBeLessThan(2e-3);
		/* 새 표본율로 담을 수 없는 10000Hz 는 사라져야 한다 */
		expect(D.rms(D.resample(tone(48000, 48000, [10000]), 48000, 16000).slice(200, -200))).toBeLessThan(1e-3);
	});
	test('μ-law, 푸리에 변환 되돌리기, 잡음', () => {
		expect(Array.from({ length: 41 }, (_, i) => D.muEncode(-1 + i / 20))).toEqual(ref.mu);
		for (let q = 0; q < 256; q++) expect(D.muEncode(D.muDecode(q))).toBe(q);
		const re = Float64Array.from({ length: 64 }, (_, i) => Math.sin(i * i)), im = new Float64Array(64), a = re.slice(); D.fft(a, im); D.fft(a, im, true);
		expect(gap(a, re)).toBeLessThan(1e-12);
		for (const kind of ['white', 'pink'] as const) for (const snr of [20, 5, 0]) { const y = D.addNoise(x, snr, kind); expect(20 * Math.log10(D.rms(x) / D.rms(y.map((v, i) => v - x[i])))).toBeCloseTo(snr, 3); }
		/* 분홍 잡음은 높이가 두 배가 될 때마다 3dB 씩 작아진다 */
		const P = D.stft(D.noise('pink', 64000)), band = (a: number, b: number) => 10 * Math.log10(P.reduce((s, r) => s + r.slice(a, b).reduce((q, v) => q + v * v, 0), 0) / (b - a));
		expect(band(16, 32) - band(64, 128)).toBeGreaterThan(5); expect(band(16, 32) - band(64, 128)).toBeLessThan(7);
	});
});

describe('소리 모음', () => {
	test('모두 1초이고 넘치지 않는다', () => {
		expect(CLIPS.length).toBe(24);
		for (const s of SOUNDS) { const x = load(s.name); expect(x.length, s.name).toBe(16000); expect(top(x), s.name).toBeLessThanOrEqual(1); expect(D.rms(x), s.name).toBeGreaterThan(0.01); }
	});
	test('꺼낸 소리를 고쳐도 원본은 그대로다', () => { const a = load('bell'); a.fill(0); expect(D.rms(load('bell'))).toBeGreaterThan(0.01); });
	test('만든 홀소리의 울림(F1, F2)이 정한 값과 맞는다', () => {
		for (const [name, v] of [['a', 'ㅏ'], ['e', 'ㅔ'], ['i', 'ㅣ'], ['o', 'ㅗ'], ['u', 'ㅜ']] as const) {
			const x = D.resample(load(name), 16000, 10000).slice(4600, 5400), w = D.hann(800), y = x.map((s, i) => (s - 0.97 * (x[i - 1] ?? s)) * w[i]), N = 12;
			/* 선형 예측으로 목소리의 울림만 뽑는다 (레빈슨-더빈) */
			const R = Array.from({ length: N + 1 }, (_, k) => y.reduce((s, q, i) => s + q * (y[i + k] ?? 0), 0)); let a = [1], e = R[0] * 1.0001;
			for (let i = 1; i <= N; i++) { let k = 0; for (let j = 0; j < i; j++) k -= a[j] * R[i - j]; k /= e; const b = [...a, 0]; a = b.map((q, j) => q + k * (b[i - j] ?? 0)); e *= 1 - k * k; }
			const env = Array.from({ length: 500 }, (_, i) => { let p = 0, q = 0; a.forEach((c, j) => { const t = (Math.PI * i * j) / 500; p += c * Math.cos(t); q += c * Math.sin(t); }); return -Math.log(p * p + q * q); });
			const peaks = env.flatMap((q, i) => (i > 15 && q > (env[i - 1] ?? 0) && q > (env[i + 1] ?? 0) ? [i * 10] : []));
			expect(Math.abs(peaks[0] - FORMANTS[v][0]), `${name} F1 ${peaks[0]}`).toBeLessThan(60); expect(Math.abs(peaks[1] - FORMANTS[v][1]), `${name} F2 ${peaks[1]}`).toBeLessThan(110);
		}
	});
	test('글자를 소리 나는 대로 푼다', () => {
		const say = (s: string) => sounds(s).flat().join('');
		expect(say('음악')).toBe('ㅇㅡㅁㅏㄱ'); expect(say('국물')).toBe('ㄱㅜㅇㅁㅜㄹ'); expect(say('신라')).toBe('ㅅㅣㄹㄹㅏ'); expect(say('꽃')).toBe('ㄲㅗㄷ');
		const { parts, samples } = speak('안녕하세요'); expect(parts.map((p) => p.text).join('')).toBe('ㅏㄴㄴㅕㅇㅎㅏㅅㅔㅛ');
		for (let i = 1; i < parts.length; i++) expect(parts[i].from).toBeCloseTo(parts[i - 1].to, 6);
		expect(parts.at(-1)!.to).toBeLessThan(samples.length / 16000);
	});
});

describe('모델이 PyTorch 와 같은 값을 낸다', () => {
	const names = ref.names as ClipName[];
	test('글자 확률 모델 (CTC)', async () => {
		const m = await loadCtc(); let worst = 0;
		names.forEach((n, i) => { const h = m.run(load(n)); expect(h.probs.length).toBe(50); worst = Math.max(worst, gap(flat(h.probs), ref.ctc[i])); expect(h.text).toBe(ref.ctcText[i]); expect(wordLogProb(h.probs, n.slice(0, -1))).toBeCloseTo(-ref.ctcLoss[i], 2); });
		console.log('CTC 확률의 가장 큰 차이', worst.toExponential(1)); expect(worst).toBeLessThan(1e-3);
		expect(collapse([0, 1, 1, 0, 1, 2]).length).toBe(3);
	});
	test('한 글자씩 쓰는 모델', async () => {
		const m = await loadSeq(); let p = 0, c = 0;
		for (const [i, r] of ref.seq.entries()) {
			const mem = m.encode(load(names[i >> 1]));
			r.ids.forEach((_, j) => { const s = m.next(mem, r.ids.slice(0, j + 1)); p = Math.max(p, gap(s.probs, r.probs.slice(j * s.probs.length, (j + 1) * s.probs.length))); if (j === r.ids.length - 1) c = Math.max(c, gap(s.cross, r.cross)); });
		}
		console.log('글자 확률의 가장 큰 차이', p.toExponential(1), '교차 어텐션', c.toExponential(1)); expect(p).toBeLessThan(1e-3); expect(c).toBeLessThan(1e-3);
	});
	test('다음 표본 모델', async () => {
		const m = await loadWave(); let worst = 0;
		for (const r of ref.wave) { const s = m.start(); let p: Float32Array | undefined; for (const q of r.q) p = m.next(s, q, r.cond); worst = Math.max(worst, gap(p!, r.probs)); }
		console.log('다음 표본 확률의 가장 큰 차이', worst.toExponential(1)); expect(worst).toBeLessThan(1e-3);
		/* 나누어 만들어도 한 번에 만든 것과 같다 */
		const s = m.start(4), a = [...m.generate(300, { state: s, cond: 2 }), ...m.generate(200, { state: s, cond: 2 })], b = m.generate(500, { seed: 4, cond: 2 });
		expect(gap(a, b)).toBe(0); expect(toWave(b).length).toBe(500);
		const made = await loadWaveSamples(); expect(made.map((q) => q.name)).toEqual(['real', 'made', 'early', 'short']); for (const q of made) { expect(q.samples.length).toBe(16000); expect(D.rms(q.samples)).toBeGreaterThan(0.02); }
	});
	test('저장된 녹음 24개를 읽는다', async () => {
		const c = await loadCtc(), s = await loadSeq(); let a = 0, b = 0, k = 0; const miss: string[] = [];
		for (const q of CLIPS) { const x = load(q.name), h = c.run(x).text, w = s.run(x).text, t = s.run(x, '한국어로').text; a += Number(h === q.word); b += Number(w === q.word); k += 1; if (h !== q.word || w !== q.word) miss.push(`${q.name}: ${h} / ${w} / ${t}`); }
		console.log(`맞힌 수 CTC ${a}/${k}, 한 글자씩 ${b}/${k}`, miss.join(', ')); expect(a).toBeGreaterThanOrEqual(22); expect(b).toBeGreaterThanOrEqual(22);
	});
});
