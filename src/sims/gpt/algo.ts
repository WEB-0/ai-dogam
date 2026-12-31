/*
  이야기 GPT 가 배워 가는 네 길목. 배우기 전의 가중치는 여기서 난수로 만들고, 가운데 둘은 줄여 담은 파일을, 마지막은 여러 편이 함께 쓰는 worlds/story 의 모델을 부른다.
  길목의 가중치와 잰 값은 tools/train/story_stages.py 가 만들었다. 본 모델과 자료, 시드, 학습률, 묶음의 차례가 같다.
*/
import { T, unpack, type Packed } from '#kit/nn.ts';
import { rng } from '#kit/rng.ts';
import { BOS, EOS, Gpt, VOCAB, decode, loadGpt, piece } from '../../worlds/story/model.ts';
export { Pen } from '../../worlds/nextword/pen.ts';

/** 한 걸음마다 64조각짜리 글 32토막에서 다음 조각을 맞혀 본다 */
export const GUESSES = 64 * 32;
export const STEPS = [0, 100, 400, 8000] as const;

interface Big { shape: number[]; bits: number; /** 눈금 = exp(lo + 번호 × step) */ lo: number; step: number; rows: string; data: string }
interface Small { big: Record<string, Big>; small: Packed }
const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
/** 2·3비트로 줄여 담은 가중치를 되돌린다. 값 = (번호 − 단계 수 ÷ 2 + 1/2) × 그 줄의 눈금 */
export function widen(f: Small): Record<string, T> {
	const out = unpack(f.small);
	for (const k in f.big) {
		const { shape, bits, lo, step, rows, data } = f.big[k], half = 2 ** bits / 2 - 0.5, mark = bytes(rows), u = bytes(data), w = shape[1], a = new Float32Array(shape[0] * w);
		for (let i = 0, bit = 0; i < a.length; i++) {
			let v = 0;
			for (let j = 0; j < bits; j++, bit++) v = v * 2 + ((u[bit >> 3] >> (7 - (bit & 7))) & 1);
			a[i] = (v - half) * Math.exp(lo + mark[(i / w) | 0] * step);
		}
		out[k] = new T(a, shape);
	}
	return out;
}
/** 배우기 전: 가중치가 모두 0 가까이의 난수다. 학습을 시작할 때 쓴 것과 같은 크기로 뽑는다 */
export function fresh(seed = 1, d = 80, layers = 3, heads = 4, ctx = 64): Gpt {
	const r = rng(seed), w: Record<string, T> = {}, put = (k: string, shape: number[], sd: number) => { const a = new Float32Array(shape.reduce((x, y) => x * y, 1)); if (sd) for (let i = 0; i < a.length; i++) a[i] = r.normal(0, sd); w[k] = new T(a, shape); };
	const lin = (k: string, a: number, b: number, sd = 0.02) => { put(k + '.w', [a, b], sd); put(k + '.b', [b], 0); }, ln = (k: string) => { put(k + '.weight', [d], 0); w[k + '.weight'].data.fill(1); put(k + '.bias', [d], 0); };
	const deep = 0.02 / Math.sqrt(2 * layers);
	put('wte', [VOCAB.length, d], 0.02); put('wpe', [ctx, d], 0.02);
	for (let l = 0; l < layers; l++) { const h = `h.${l}.`; ln(h + 'ln1'); lin(h + 'qkv', d, 3 * d); lin(h + 'out', d, d, deep); ln(h + 'ln2'); lin(h + 'up', d, 4 * d); lin(h + 'down', 4 * d, d, deep); }
	ln('ln');
	return new Gpt(w, heads);
}
const made = new Map<number, Promise<Gpt>>();
export function loadStage(i: number): Promise<Gpt> {
	const get = (): Promise<Gpt> => (i === 0 ? Promise.resolve(fresh()) : i === 3 ? loadGpt() : (i === 1 ? import('./stage-100.json') : import('./stage-400.json')).then((m) => new Gpt(widen(m.default as unknown as Small), 4)));
	if (!made.has(i)) made.set(i, get().catch((e) => { made.delete(i); throw e; }));
	return made.get(i)!;
}

/** 조각 번호를 문장으로 나눈다. [시작, 끝) 은 ids 의 자리이고, 마침표로 끝난 문장만 온전한 문장으로 친다 */
export function sentences(ids: readonly number[], from = 1): { a: number; b: number; whole: boolean; text: string }[] {
	const out: { a: number; b: number; whole: boolean; text: string }[] = [];
	for (let i = from, a = from; i < ids.length; i++) {
		if (ids[i] === EOS || ids[i] === BOS) { a = i + 1; continue; }
		const stop = piece(ids[i]) === '.';
		if (stop || i === ids.length - 1 || ids[i + 1] === EOS) { out.push({ a, b: i + 1, whole: stop, text: decode(ids.slice(a, i + 1)) }); a = i + 1; }
	}
	return out;
}
interface Bloom { n: number; m: number; k: number; data: string }
const fnv = (s: string, h: number) => { for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; return h; };
/** 배운 글에 나온 문장 33,224가지를 줄여 담은 표. 나온 문장은 언제나 알아보고, 안 나온 문장을 나왔다고 하는 일은 100번에 한 번쯤이다 */
export async function loadHeard(): Promise<(sentence: string) => boolean> {
	const { m, k, data } = (await import('./heard.json')).default as Bloom, t = bytes(data);
	return (s) => {
		const a = fnv(s, 2166136261), b = (fnv(s, 84696351) | 1) >>> 0;
		for (let i = 0; i < k; i++) { const j = (a + i * b) % m; if (!((t[j >> 3] >> (7 - (j & 7))) & 1)) return false; }
		return true;
	};
}
