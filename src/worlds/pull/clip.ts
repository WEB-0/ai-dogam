/*
  그림과 문장을 같은 자리에 놓는 작은 CLIP. 그림 눈(eye.ts)과 글 읽는 신경망을 짝이 맞는 것끼리 가까워지게 함께 가르쳤다.

    const clip = await loadClip();
    const a = clip.eye.look(small(buildScene(spec).img)).vec;       // 그림 → 숫자 32개
    const b = clip.read(['공', '옆', '+에', '앉은', '강아지']);           // 문장(snaps.ts 의 조각) → 숫자 32개
    dot(a, b)                                                       // 닮은 정도 −1…1
    chances([dot(a, b), dot(a, c)], clip.heat)                      // 후보 문장마다의 확률. 합이 1

  글 읽는 쪽은 BERT 편과 같은 모양의 신경망(pretrained/encoder.ts)이고 가중치는 reader.json 에 있다. 배우게 하는 파이썬은 tools/train/clip.py.
*/
import { unpack, type Packed, type T } from '../../kit/nn.ts';
import { Encoder } from '../pretrained/encoder.ts';
import { linear, loadEye, unit, type Eye } from './eye.ts';
import { encode } from './snaps.ts';

/** 같은 자리끼리 곱해 더한 값. 길이가 1인 벡터끼리는 코사인 유사도와 같다 */
export function dot(a: ArrayLike<number>, b: ArrayLike<number>): number { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }
/** 닮은 정도에 heat 를 곱해 소프트맥스 */
export function chances(s: readonly number[], heat: number): number[] { const top = Math.max(...s), e = s.map((v) => Math.exp(heat * (v - top))), sum = e.reduce((a, b) => a + b, 0); return e.map((v) => v / sum); }

export class Clip {
	private enc: Encoder;
	private kept = new Map<string, Float32Array>();
	/** 닮은 정도에 곱하는 수. 함께 배웠다 */
	readonly heat: number;
	readonly eye: Eye;
	private w: Record<string, T>;
	constructor(eye: Eye, w: Record<string, T>) { const { 'proj.w': _a, 'proj.b': _b, heat, ...text } = w; this.eye = eye; this.w = w; this.enc = new Encoder(text, 4); this.heat = heat.data[0]; }
	/** 가중치의 수 */
	get count() { return this.eye.count + Object.values(this.w).reduce((s, v) => s + v.n, 0); }
	/** 문장을 숫자 32개로. 한 번 읽은 문장은 적어 둔 것을 쓴다 */
	read(pieces: readonly string[]): Float32Array {
		const key = pieces.join(' '); let v = this.kept.get(key);
		if (!v) this.kept.set(key, (v = unit(linear(this.w['proj.w'], this.w['proj.b'], this.enc.mean(this.enc.read(encode(pieces), { look: false }).z)))));
		return v;
	}
}
let clip: Promise<Clip> | undefined;
/** 가중치(두 파일에 약 200KB)는 처음 부를 때 한 번만 받는다 */
export const loadClip = (): Promise<Clip> => (clip ??= Promise.all([loadEye(), import('./reader.json')]).then(([e, m]) => new Clip(e, unpack(m.default as unknown as Packed))).catch((e: unknown): never => { clip = undefined; throw e; }));
