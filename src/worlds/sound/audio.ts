/*
  소리 꺼내기, 들려주기, 녹음하기. 계산 함수(stft, logMel, mfcc, griffinLim …)는 dsp.ts 에 있고 여기서도 꺼내 쓸 수 있다.
  녹음: Speech Commands v0.02 (Pete Warden, Google, CC BY 4.0). 세 사람이 여덟 낱말을 말한 24개. 크기를 맞추고 8비트로 줄였다.
  나머지 소리는 synth.ts 의 코드로 만든다.
*/
import one from './clips-1.json';
import two from './clips-2.json';
import three from './clips-3.json';
import { RATE, unpackSound } from './dsp';
import { bell, chirp, chord, scale, speak, tone, twins } from './synth';

export * from './dsp';
export const SOUND_SOURCE = '낱말 녹음 Speech Commands (Pete Warden, Google, CC BY 4.0)';

export const WORDS = ['yes', 'no', 'up', 'down', 'left', 'right', 'go', 'stop'] as const;
export type Word = (typeof WORDS)[number];
export const KOREAN: Record<Word, string> = { yes: '네', no: '아니오', up: '위로', down: '아래로', left: '왼쪽', right: '오른쪽', go: '가', stop: '멈춰' };
/** 녹음한 세 사람 */
export const SPEAKERS = ['짧고 빠르게 말하는 사람', '목소리가 높은 사람', '길고 느리게 말하는 사람'] as const;

const MADE = {
	tone: ['순음 (440Hz)', () => tone()],
	chord: ['화음 (도·미·솔)', () => chord()],
	scale: ['도레미파솔', () => scale()],
	bell: ['종소리', () => bell()],
	chirp: ['점점 높아지는 소리', () => chirp()],
	twins: ['가까운 두 음과 두 번의 딱', () => twins()],
	a: ['아', () => vowel('아')],
	e: ['에', () => vowel('에')],
	i: ['이', () => vowel('이')],
	o: ['오', () => vowel('오')],
	u: ['우', () => vowel('우')],
	ga: ['가', () => say('가')],
	na: ['나', () => say('나')],
	da: ['다', () => say('다')],
	ma: ['마', () => say('마')],
	sa: ['사', () => say('사')],
	ha: ['하', () => say('하')],
	sori: ['소리', () => say('소리')],
	nabi: ['나비', () => say('나비')],
	gicha: ['기차', () => say('기차')]
} satisfies Record<string, [string, () => Float32Array]>;
const say = (t: string) => speak(t, { seconds: 1 }).samples;
const vowel = (t: string) => speak(t, { seconds: 1, lengths: [2.6] }).samples;

export type MadeName = keyof typeof MADE;
/** 'yes1' 은 첫째 사람이 말한 yes */
export type ClipName = `${Word}${1 | 2 | 3}`;
export type SoundName = ClipName | MadeName;
export interface Sound { name: SoundName; label: string; kind: 'word' | 'made'; word?: Word; speaker?: 1 | 2 | 3 }
export const CLIPS: readonly (Sound & { name: ClipName; word: Word; speaker: 1 | 2 | 3 })[] = ([1, 2, 3] as const).flatMap((speaker) => WORDS.map((word) => ({ name: `${word}${speaker}` as const, label: word, kind: 'word' as const, word, speaker })));
export const SOUNDS: readonly Sound[] = [...CLIPS, ...(Object.keys(MADE) as MadeName[]).map((name) => ({ name, label: MADE[name][0], kind: 'made' as const }))];

const kept = new Map<SoundName, Float32Array>();
/** 이름으로 소리를 꺼낸다. 모두 1초(16000개), -1…1. 돌려준 배열은 마음대로 고쳐도 된다 */
export function load(name: SoundName): Float32Array {
	let x = kept.get(name);
	if (!x) {
		if (name in MADE) x = MADE[name as MadeName][1]();
		else {
			const w = name.slice(0, -1) as Word, b = [one, two, three][Number(name.slice(-1)) - 1]?.sounds[w];
			if (!b) throw new Error(`없는 소리입니다: ${name}`);
			x = unpackSound(b);
		}
		kept.set(name, x);
	}
	return x.slice();
}

/* ---------- 들려주기 ---------- */
export interface PlayOptions {
	/** 끝까지 들려주었거나 멈추었을 때 */
	onend?: () => void;
	/** 들려주는 동안 화면이 바뀔 때마다 지금 위치(초)를 알려 준다 */
	ontime?: (sec: number) => void;
	loop?: boolean;
}
let ctx: AudioContext | undefined, hush: (() => void) | undefined;
/** 소리를 들려준다. 단추를 누르는 동작 안에서 불러야 한다(그 전에는 조용히 넘어간다). 앞서 나던 소리는 멈춘다. 돌려준 함수를 부르면 멈춘다 */
export function play(samples: ArrayLike<number>, rate = RATE, { onend, ontime, loop = false }: PlayOptions = {}): () => void {
	hush?.();
	const silent = typeof AudioContext === 'undefined' || !samples.length || (typeof navigator !== 'undefined' && navigator.userActivation?.hasBeenActive === false);
	if (silent) { if (onend) queueMicrotask(onend); return () => {}; }
	const ac = (ctx ??= new AudioContext()), buf = ac.createBuffer(1, samples.length, rate), src = ac.createBufferSource(), gain = ac.createGain();
	void ac.resume();
	buf.copyToChannel(Float32Array.from(samples, (v) => Math.max(-1, Math.min(1, v))), 0);
	src.buffer = buf; src.loop = loop;
	src.connect(gain).connect(ac.destination);
	/* 갑자기 켜고 끄면 '딱' 소리가 나므로 아주 짧게 키우고 줄인다 */
	const t0 = ac.currentTime + 0.01, len = samples.length / rate;
	gain.gain.setValueAtTime(0, t0); gain.gain.linearRampToValueAtTime(1, t0 + 0.004);
	let live = true, raf = 0;
	const finish = () => { if (!live) return; live = false; cancelAnimationFrame(raf); if (hush === stop) hush = undefined; onend?.(); };
	const stop = () => { if (!live) return; const t = ac.currentTime; gain.gain.cancelScheduledValues(t); gain.gain.setValueAtTime(gain.gain.value, t); gain.gain.linearRampToValueAtTime(0, t + 0.02); src.stop(t + 0.03); finish(); };
	src.onended = finish;
	src.start(t0);
	if (ontime) {
		const tick = () => { if (!live) return; const s = Math.max(0, ac.currentTime - t0 - (ac.outputLatency || 0)); ontime(loop ? s % len : Math.min(len, s)); raf = requestAnimationFrame(tick); };
		raf = requestAnimationFrame(tick);
	}
	return (hush = stop);
}

/* ---------- 녹음하기 ---------- */
export type Recorded =
	| { ok: true; samples: Float32Array }
	| { ok: false; why: 'unsupported' | 'denied' | 'nomic' | 'failed'; message: string };
const SORRY = {
	unsupported: '이 화면에서는 마이크를 쓸 수 없습니다. 준비된 소리로 해 보세요.',
	denied: '마이크를 쓰도록 허락하지 않아서 녹음하지 못했습니다. 준비된 소리로 해 보세요.',
	nomic: '연결된 마이크를 찾지 못했습니다. 준비된 소리로 해 보세요.',
	failed: '녹음하지 못했습니다. 다시 하거나 준비된 소리로 해 보세요.'
} as const;
/** 마이크로 seconds 초를 녹음해 RATE 표본율로 돌려준다. 소리는 이 기기 밖으로 나가지 않는다. 못 하면 오류를 던지지 않고 까닭을 돌려준다 */
export async function record(seconds = 1, onstart?: () => void): Promise<Recorded> {
	const no = (why: keyof typeof SORRY): Recorded => ({ ok: false, why, message: SORRY[why] });
	if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined' || typeof OfflineAudioContext === 'undefined') return no('unsupported');
	let mic: MediaStream | undefined;
	try {
		mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
		const rec = new MediaRecorder(mic), bits: Blob[] = [];
		rec.ondataavailable = (e) => { if (e.data.size) bits.push(e.data); };
		await new Promise<void>((done, fail) => {
			rec.onstart = () => { onstart?.(); setTimeout(() => rec.state !== 'inactive' && rec.stop(), seconds * 1000 + 150); };
			rec.onstop = () => done();
			rec.onerror = () => fail(new Error('MediaRecorder'));
			rec.start();
		});
		const all = (await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await new Blob(bits, { type: rec.mimeType }).arrayBuffer())).getChannelData(0);
		const n = Math.round(seconds * RATE), samples = new Float32Array(n), tail = all.subarray(Math.max(0, all.length - n));
		samples.set(tail);
		/* 너무 작게 녹음되면 알아듣기 어려우니 크기를 키운다 */
		const peak = samples.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
		return { ok: true, samples: peak > 0.005 ? samples.map((v) => (v * 0.8) / peak) : samples };
	} catch (e) {
		const name = e instanceof Error ? e.name : '';
		return no(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : name === 'NotFoundError' || name === 'OverconstrainedError' ? 'nomic' : name === 'NotSupportedError' ? 'unsupported' : 'failed');
	} finally {
		mic?.getTracks().forEach((t) => t.stop());
	}
}
