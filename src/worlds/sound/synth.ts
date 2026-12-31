/*
  코드로 만들어 내는 소리: 순음, 화음, 종소리, 처프, 그리고 목소리를 흉내 낸 한국어 음절.
  목소리는 성대의 떨림(주기 펄스)과 숨소리(잡음)를 입안의 울림(포먼트) 여럿에 차례로 통과시켜 만든다.
  포먼트 값과 자음의 길이는 한국어 말소리의 흔한 값을 어림해 손으로 정한 것이다. (직접 만든 소리, 공공 영역)
*/
import { rng } from '../../kit/rng';
import { RATE } from './dsp';

const fade = (x: Float32Array, sec = 0.01) => { const n = Math.round(sec * RATE); for (let i = 0; i < n && i < x.length; i++) { const g = 0.5 - 0.5 * Math.cos((Math.PI * i) / n); x[i] *= g; x[x.length - 1 - i] *= g; } return x; };
const level = (x: Float32Array, peak = 0.8) => { let m = 1e-9; for (const v of x) m = Math.max(m, Math.abs(v)); return x.map((v) => (v * peak) / m); };
const make = (sec: number, f: (t: number, i: number) => number) => Float32Array.from({ length: Math.round(sec * RATE) }, (_, i) => f(i / RATE, i));

/** 순음: 한 높이로만 떠는 소리 */
export const tone = (hz = 440, sec = 1) => fade(make(sec, (t) => 0.6 * Math.sin(2 * Math.PI * hz * t)));
/** 화음: 여러 순음의 합 (기본은 도·미·솔) */
export const chord = (hz: readonly number[] = [261.63, 329.63, 392], sec = 1) => level(fade(make(sec, (t) => hz.reduce((s, f) => s + Math.sin(2 * Math.PI * f * t), 0))), 0.7);
/** 종소리: 배음이 정수배가 아니고, 높은 소리부터 사라진다 */
export function bell(hz = 440, sec = 1): Float32Array {
	const part = [[0.5, 0.5, 0.9], [1, 1, 0.55], [1.2, 0.8, 0.5], [1.5, 0.35, 0.35], [2, 0.9, 0.38], [2.66, 0.45, 0.22], [3.01, 0.4, 0.18], [4.16, 0.3, 0.12], [5.43, 0.22, 0.08], [6.8, 0.15, 0.06]] as const;
	const x = make(sec, (t) => part.reduce((s, [k, a, d]) => s + (k * hz < RATE / 2 ? a * Math.exp(-t / d) * Math.sin(2 * Math.PI * k * hz * t) : 0), 0) * Math.min(1, t / 0.002));
	return level(tailOff(x));
}
const tailOff = (x: Float32Array, sec = 0.05) => { const n = Math.round(sec * RATE); for (let i = 0; i < n; i++) x[x.length - 1 - i] *= i / n; return x; };
/** 처프: 높이가 from 에서 to 까지 고르게 올라가는 소리 */
export const chirp = (from = 200, to = 7000, sec = 1) => fade(make(sec, (t) => 0.6 * Math.sin(2 * Math.PI * (from * t + ((to - from) * t * t) / (2 * sec)))));
/** 도레미파솔: 0.2초마다 한 음씩 */
export const scale = (hz: readonly number[] = [523.25, 587.33, 659.26, 698.46, 783.99], sec = 1) => { const d = sec / hz.length; return level(tailOff(make(sec, (t) => { const k = Math.min(hz.length - 1, Math.floor(t / d)), u = t - k * d; return Math.min(1, u / 0.005) * Math.exp(-u / 0.12) * [1, 0.4, 0.2, 0.1].reduce((s, a, h) => s + a * Math.sin(2 * Math.PI * hz[k] * (h + 1) * t), 0); }), 0.01), 0.7); };
/** 아주 가까운 두 음(1000, 1060Hz)과 아주 가까운 두 번의 '딱'(0.02초 간격). 창 길이를 정할 때 무엇을 얻고 잃는지 볼 때 쓴다 */
export const twins = () => make(1, (t, i) => 0.15 * (Math.sin(2 * Math.PI * 1000 * t) + Math.sin(2 * Math.PI * 1060 * t)) * Math.min(1, t / 0.02, (1 - t) / 0.02) + (i === 8000 || i === 8320 ? 0.68 : 0));

/* ---------- 목소리 ---------- */
export interface SpeakOptions {
	/** 목소리의 높이(Hz). 없으면 low 120, high 210 */
	pitch?: number;
	/** 말의 빠르기. 2면 두 배 빠르게 */
	speed?: number;
	/** low: 굵은 목소리, high: 가는 목소리 */
	voice?: 'low' | 'high';
	/** 소리 단위마다 길이를 몇 배로 할지. parts 와 같은 차례 */
	lengths?: readonly number[];
	/** 전체 길이(초). 남는 자리는 조용하게 두고 말을 가운데에 놓는다 */
	seconds?: number;
	seed?: number;
}
/** 소리 단위 하나와 그것이 들리는 때(초) */
export interface Part { text: string; from: number; to: number }
export interface Spoken { samples: Float32Array; parts: Part[] }

const CHO = [...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'], JUNG = [...'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'];
const JONG = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'];
/* 받침은 일곱 소리로만 난다 */
const CODA: Record<string, string> = { ㄲ: 'ㄱ', ㅋ: 'ㄱ', ㄳ: 'ㄱ', ㄺ: 'ㄱ', ㄵ: 'ㄴ', ㄶ: 'ㄴ', ㅅ: 'ㄷ', ㅆ: 'ㄷ', ㅈ: 'ㄷ', ㅊ: 'ㄷ', ㅌ: 'ㄷ', ㅎ: 'ㄷ', ㄼ: 'ㄹ', ㄽ: 'ㄹ', ㄾ: 'ㄹ', ㅀ: 'ㄹ', ㄻ: 'ㅁ', ㅍ: 'ㅂ', ㄿ: 'ㅂ', ㅄ: 'ㅂ' };
/** 글자를 소리 나는 대로 [첫소리, 가운뎃소리, 끝소리] 로 푼다. 이어 나는 받침과 닮아 가는 받침까지만 다룬다 */
export function sounds(text: string): [string, string, string][] {
	const s = [...text].filter((c) => c >= '가' && c <= '힣').map((c) => { const k = c.charCodeAt(0) - 0xac00; return [CHO[Math.floor(k / 588)], JUNG[Math.floor((k % 588) / 28)], JONG[k % 28]] as [string, string, string]; });
	s.forEach((a, i) => {
		const b = s[i + 1];
		if (b && b[0] === 'ㅇ' && CHO.includes(a[2]) && a[2] !== 'ㅇ') { b[0] = a[2]; a[2] = ''; }
		a[2] = CODA[a[2]] ?? a[2];
		if (b && 'ㄴㅁ'.includes(b[0])) a[2] = ({ ㄱ: 'ㅇ', ㄷ: 'ㄴ', ㅂ: 'ㅁ' } as Record<string, string>)[a[2]] ?? a[2];
		if (b && ((a[2] === 'ㄴ' && b[0] === 'ㄹ') || (a[2] === 'ㄹ' && b[0] === 'ㄴ'))) { a[2] = 'ㄹ'; b[0] = 'ㄹ'; }
	});
	return s;
}

/** 홀소리마다의 울림 높이(Hz). 앞의 둘이 어떤 홀소리로 들리는지를 거의 정한다 */
export const FORMANTS: Record<string, readonly [number, number, number, number]> = {
	ㅏ: [760, 1300, 2550, 3600], ㅐ: [560, 1850, 2600, 3600], ㅔ: [490, 1950, 2650, 3600], ㅣ: [290, 2250, 3000, 3650],
	ㅓ: [590, 1030, 2650, 3500], ㅗ: [430, 820, 2600, 3400], ㅜ: [340, 880, 2400, 3300], ㅡ: [390, 1420, 2450, 3400]
};
const GLIDE: Record<string, [string, string]> = { ㅑ: ['ㅣ', 'ㅏ'], ㅒ: ['ㅣ', 'ㅐ'], ㅕ: ['ㅣ', 'ㅓ'], ㅖ: ['ㅣ', 'ㅔ'], ㅛ: ['ㅣ', 'ㅗ'], ㅠ: ['ㅣ', 'ㅜ'], ㅘ: ['ㅗ', 'ㅏ'], ㅙ: ['ㅗ', 'ㅐ'], ㅚ: ['ㅗ', 'ㅔ'], ㅝ: ['ㅜ', 'ㅓ'], ㅞ: ['ㅜ', 'ㅔ'], ㅟ: ['ㅜ', 'ㅣ'], ㅢ: ['ㅡ', 'ㅣ'] };
type Place = 'lip' | 'tip' | 'back' | 'palate';
const STOP: Record<string, [Place, 'lax' | 'tense' | 'puff']> = { ㅂ: ['lip', 'lax'], ㅃ: ['lip', 'tense'], ㅍ: ['lip', 'puff'], ㄷ: ['tip', 'lax'], ㄸ: ['tip', 'tense'], ㅌ: ['tip', 'puff'], ㄱ: ['back', 'lax'], ㄲ: ['back', 'tense'], ㅋ: ['back', 'puff'], ㅈ: ['palate', 'lax'], ㅉ: ['palate', 'tense'], ㅊ: ['palate', 'puff'] };
/* 막은 자리에 따라 홀소리로 건너갈 때 출발하는 울림이 다르다 */
function locus(p: Place, v: readonly number[]): number[] {
	const to = p === 'lip' ? [800, 2150] : p === 'tip' ? [1750, 2750] : p === 'palate' ? [2050, 2850] : v[1] > 1500 ? [2350, 2800] : [v[1] + 250, 2150];
	return [240, v[1] + (to[0] - v[1]) * 0.65, v[2] + (to[1] - v[2]) * 0.65, v[3]];
}
const BURST: Record<Place, (v: readonly number[]) => [number, number, number]> = { lip: () => [900, 1400, 0.8], tip: () => [4300, 2200, 1.3], back: (v) => [Math.max(1100, v[1] * 1.12), 550, 1.5], palate: () => [3900, 1700, 0.9] };

/* 어느 때의 입 모양. f: 울림 높이, voice: 성대 떨림, breath: 숨소리, hiss: 좁은 틈의 마찰(높이, 폭), damp: 울림이 얼마나 무딘가 */
interface Key { t: number; f: readonly number[]; voice: number; breath: number; hiss: number; at: number; wide: number; damp: number }

/** 한글을 읽는다. 소리와 함께, 어느 소리 단위가 언제 들리는지도 돌려준다 */
export function speak(text: string, { voice = 'low', pitch = voice === 'low' ? 120 : 210, speed = 1, lengths, seconds, seed = 1 }: SpeakOptions = {}): Spoken {
	const S = sounds(text), keys: Key[] = [], parts: Part[] = [], lift: [number, number][] = [];
	let t = 0.03, begun = false;
	const key = (dt: number, k: Partial<Key>) => { const p = keys[keys.length - 1] ?? { t: 0, f: FORMANTS['ㅡ'], voice: 0, breath: 0, hiss: 0, at: 3000, wide: 2000, damp: 1 }; t += dt; keys.push({ ...p, ...k, t }); };
	const part = (text: string, body: (d: number) => void) => { const from = t; body((lengths?.[parts.length] ?? 1) / speed); parts.push({ text, from, to: t }); };
	key(-t, {}); t = 0.03;
	S.forEach(([c, v, z], i) => {
		const last = i === S.length - 1, [g, m] = GLIDE[v] ?? ['', v], main = FORMANTS[m], head = g ? FORMANTS[g] : main, stop = STOP[c], loud = 0.92 + 0.08 * Number(i === 0);
		let on = head as readonly number[];
		/* 첫소리 */
		if (stop) part(c, (d) => {
			const [p, how] = stop, [at, wide, amp] = BURST[p](head), mid = begun, hold = (mid ? { lax: 0.045, tense: 0.11, puff: 0.085 } : { lax: 0.01, tense: 0.01, puff: 0.01 })[how] * d;
			on = locus(p, head);
			if (mid) { key(0.012, { voice: how === 'lax' ? 0.16 : 0, breath: 0, f: on, damp: 2 }); key(hold, {}); }
			else key(hold, { voice: 0, breath: 0, f: on });
			const rub = p === 'palate' ? { lax: 0.045, tense: 0.03, puff: 0.065 }[how] * d : 0.009, air = (mid && how === 'lax' ? 0.004 : { lax: 0.04, tense: 0.004, puff: 0.07 }[how]) * d;
			key(0.001, { hiss: amp * (how === 'lax' ? 0.7 : 1), at, wide, damp: 1.3, voice: 0 });
			key(rub, {}); key(0.004, { hiss: 0, breath: how === 'puff' ? 0.5 : how === 'lax' ? 0.28 : 0.03, f: on });
			on = on.map((x, k) => x + (head[k] - x) * Math.min(0.75, air / 0.08));
			key(air, { f: on });
			if (how !== 'lax') lift.push([t, 0.1]);
		});
		else if (c === 'ㅅ' || c === 'ㅆ') part(c, (d) => {
			const soft = head[1] > 2000, k = c === 'ㅆ' ? 1.25 : 1;
			on = locus(soft ? 'palate' : 'tip', head);
			key(0.02, { voice: 0, breath: 0, f: on, damp: 1.3 }); key(0.03 * d, { hiss: 0.42 * k, at: soft ? 3900 : 5900, wide: soft ? 1900 : 2600 }); key(0.07 * k * d, {});
			key(0.012, { hiss: 0, breath: c === 'ㅆ' ? 0.02 : 0.2 }); key((c === 'ㅆ' ? 0.004 : 0.025) * d, {}); lift.push([t, 0.08]);
		});
		else if (c === 'ㅎ') part(c, (d) => { key(0.015, { voice: begun ? 0.25 : 0, breath: 0.4, f: head, damp: 1.5 }); key(0.055 * d, {}); lift.push([t, 0.05]); });
		else if (c === 'ㄴ' || c === 'ㅁ') part(c, (d) => { const f = c === 'ㅁ' ? [270, 1050, 2250, 3300] : [280, 1550, 2550, 3500]; key(0.012, { voice: 0.5, breath: 0, f, damp: 2.4 }); key(0.06 * d, {}); on = locus(c === 'ㅁ' ? 'lip' : 'tip', head).map((x, k) => (k ? x : 420)); key(0.006, { f: on, voice: 0.75, damp: 1.3 }); });
		else if (c === 'ㄹ') part(c, (d) => { on = [380, head[1] * 0.5 + 750, 2500, 3400]; const long = S[i - 1]?.[2] === 'ㄹ'; key(0.014, { voice: long ? 0.6 : 0.3, breath: 0, f: on, damp: 1.8 }); key((long ? 0.05 : 0.018) * d, {}); });
		/* 가운뎃소리 */
		part(v, (d) => {
			const len = (last ? 0.24 : 0.15) * d;
			key(begun || c !== 'ㅇ' ? 0.02 : 0.035, { voice: loud, breath: 0.02, hiss: 0, f: on.map((x, k) => x + (head[k] - x) * 0.4), damp: 1 }); key(0.03 * Math.min(1, d), { f: head });
			if (g) { key(0.02 * d, {}); key(0.075 * d, { f: main }); }
			key(len * 0.7, {}); key(len * 0.3, { voice: loud * (last && !z ? 0.7 : 0.9) });
		});
		begun = true;
		/* 끝소리 */
		if (z) part(z, (d) => {
			if ('ㄴㅁㅇ'.includes(z)) { const f = z === 'ㅁ' ? [270, 1050, 2250, 3300] : z === 'ㄴ' ? [280, 1550, 2550, 3500] : [280, 1000, 2350, 3300], via = locus(z === 'ㅁ' ? 'lip' : z === 'ㄴ' ? 'tip' : 'back', main); key(0.04, { f: via.map((x, k) => (k ? x : main[0] * 0.75)) }); key(0.012, { f, voice: 0.5, damp: 2.4 }); key((last ? 0.12 : 0.07) * d, {}); }
			else if (z === 'ㄹ') { key(0.05, { f: [370, 1300, 2750, 3500], voice: 0.65, damp: 1.6 }); key((last ? 0.11 : 0.05) * d, {}); }
			else { key(0.04, { f: locus(z === 'ㅂ' ? 'lip' : z === 'ㄷ' ? 'tip' : 'back', main), voice: 0.7 }); key(0.008, { voice: 0, breath: 0 }); key(0.05 * d, {}); }
		});
	});
	key(0.06, { voice: 0, breath: 0, hiss: 0 }); key(0.03, {});
	const samples = render(keys, lift, { pitch, size: voice === 'low' ? 1 : 1.16, seed });
	if (!seconds) return { samples, parts };
	const n = Math.round(seconds * RATE), out = new Float32Array(n), off = Math.max(0, (n - samples.length) >> 1);
	out.set(samples.subarray(0, n - off), off);
	return { samples: samples.length > n ? tailOff(out, 0.02) : out, parts: parts.map((p) => ({ ...p, from: p.from + off / RATE, to: p.to + off / RATE })) };
}

/* 입 모양의 흐름대로 소리를 낸다 */
function render(keys: Key[], lift: [number, number][], { pitch, size, seed }: { pitch: number; size: number; seed: number }): Float32Array {
	const end = keys[keys.length - 1].t, n = Math.ceil(end * RATE), x = new Float32Array(n), r = rng(seed), STEP = 32, OPEN = 0.62;
	const bw = [70, 95, 140, 220], fixed = [4500, 5500, 6500, 7500].map((f) => f * size).filter((f) => f < 7700), NF = 4 + fixed.length;
	/* 울림 하나: y = (1-B-C)·x + B·y₋₁ + C·y₋₂. 계수는 표본마다 조금씩 옮겨 딱딱 끊기는 소리를 막는다 */
	const B = new Float64Array(NF + 1), C = new Float64Array(NF + 1), dB = new Float64Array(NF + 1), dC = new Float64Array(NF + 1), y1 = new Float64Array(NF + 1), y2 = new Float64Array(NF + 1);
	const set = (k: number, f: number, b: number, first: boolean) => { const e = Math.exp((-Math.PI * b) / RATE), c = -e * e, q = 2 * e * Math.cos((2 * Math.PI * f) / RATE); if (first) { B[k] = q; C[k] = c; } dB[k] = (q - B[k]) / STEP; dC[k] = (c - C[k]) / STEP; };
	let at = 0, ph = 0, wob = 0, soft = 0, prev = 0, v = 0, h = 0, s = 0, dv = 0, dh = 0, ds = 0, f0 = pitch, shape = 1;
	for (let i = 0; i < n; i++) {
		if (i % STEP === 0) {
			const t = i / RATE;
			while (at < keys.length - 2 && keys[at + 1].t <= t) at++;
			const a = keys[at], b = keys[at + 1], u = Math.min(1, Math.max(0, (t - a.t) / Math.max(1e-6, b.t - a.t))), mix = (p: number, q: number) => p + (q - p) * u;
			for (let k = 0; k < 4; k++) set(k, mix(a.f[k], b.f[k]) * size, bw[k] * mix(a.damp, b.damp) * size, !i);
			fixed.forEach((f, k) => set(4 + k, f, 260 + 90 * k, !i));
			set(NF, Math.min(7600, mix(a.at, b.at)), mix(a.wide, b.wide), !i);
			dv = (mix(a.voice, b.voice) - v) / STEP; dh = (mix(a.breath, b.breath) - h) / STEP; ds = (mix(a.hiss, b.hiss) - s) / STEP;
			/* 말끝으로 갈수록 낮아지고, 거센소리·된소리 뒤에서는 조금 높다 */
			wob = 0.985 * wob + 0.0016 * r.normal();
			f0 = pitch * (1.07 - 0.2 * (t / end)) * (1 + wob + lift.reduce((q, [w, g]) => q + (t >= w - 0.02 ? g * Math.exp(-(t - w) / 0.12) : 0), 0));
		}
		v += dv; h += dh; s += ds;
		/* 성대: 열렸다가 확 닫히는 펄스 (닫히는 순간의 각은 두 표본에 걸쳐 다듬는다) */
		const st = f0 / RATE; ph += st;
		if (ph >= 1) { ph -= 1; shape = 1 + 0.03 * r.normal(); }
		const o = ph / OPEN;
		let g = o < 1 ? 2 * o - 3 * o * o : 0;
		const d = (ph - OPEN) / st;
		if (d > -1 && d < 0) g += 0.5 * (d + 1) ** 2; else if (d >= 0 && d < 1) g -= 0.5 * (1 - d) ** 2;
		soft += 0.7 * (g * shape - soft);
		const w = r.normal();
		let q = soft * v + w * h * 0.16 * (v > 0.2 ? (o < 1 ? 1 : 0.4) : 1);
		for (let k = 0; k <= NF; k++) { B[k] += dB[k]; C[k] += dC[k]; }
		for (let k = 0; k < NF; k++) { const y = (1 - B[k] - C[k]) * q + B[k] * y1[k] + C[k] * y2[k]; y2[k] = y1[k]; y1[k] = y; q = y; }
		/* 마찰음은 입 앞쪽의 좁은 틈에서 나므로 울림을 거치지 않고 따로 더한다 */
		const e = w - 0.9 * prev; prev = w;
		const y = (1 - B[NF] - C[NF]) * e * s + B[NF] * y1[NF] + C[NF] * y2[NF]; y2[NF] = y1[NF]; y1[NF] = y;
		x[i] = q + y * 0.16;
	}
	return fade(level(x, 0.85), 0.004);
}
