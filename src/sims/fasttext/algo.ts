/*
  FastText: 낱말의 벡터는 글자 조각 벡터를 모두 더한 것이다. 그래서 배운 적 없는 낱말도 조각만 있으면 벡터가 나온다.
  조각 벡터는 worlds/words/pieces.json(그 폴더의 낱말에서 나온 조각)과 more.json(읽는 사람이 칠 만한 말과 흔한 말의 조각)에 미리 담겨 있다.
  more.json 은 tools/train/fasttext.py 가 만든다. 같은 표에서 뽑아 같은 방법으로 64차원으로 줄였으므로 섞어 더해도 된다.
*/
import { ngrams } from '../../worlds/words/ngrams.ts';
import { DIM, find, nearest, vec, WORDS } from '../../worlds/words/words.ts';
import test from './test.json';

let piece: (text: string) => Float32Array | undefined = () => undefined, raw = new Uint8Array(), row = new Map<string, number>();
/** 두 표에 든 조각의 수 */
export const PIECES = 8181;
/** 조각 표를 받아 온다. 받기 전에는 조각마다 벡터가 없는 것으로 친다. 돌려주는 값은 more.json 에 든 조각의 수 */
export async function load(): Promise<number> {
	const [a, b] = await Promise.all([import('../../worlds/words/pieces.ts'), import('./more.json')]), more = b.default;
	piece = a.piece; raw = Uint8Array.from(atob(more.vec), (c) => c.charCodeAt(0)); row = new Map(more.grams.split(' ').map((g, i) => [g, i]));
	return row.size;
}
/** 줄마다 첫 바이트는 가장 큰 값(2의 거듭제곱 꼴), 나머지는 값 두 개씩 4비트로 담겨 있다 */
function open4(i: number): Float32Array {
	const o = new Float32Array(DIM), p = i * (DIM / 2 + 1), unit = 2 ** (raw[p] / 16) / 7;
	for (let d = 0; d < DIM / 2; d++) { const b = raw[p + 1 + d]; o[2 * d] = ((b >> 4) - 8) * unit; o[2 * d + 1] = ((b & 15) - 8) * unit; }
	return o;
}
/** 조각 하나의 벡터. 표에 없으면 undefined */
export function pieceOf(text: string): Float32Array | undefined { const i = row.get(text); return piece(text) ?? (i === undefined ? undefined : open4(i)); }

export interface Part {
	id: string; text: string;
	/** 글자 수(앞뒤 표시도 한 칸). 0 은 낱말 전체 */ n: number;
	/** 낱말의 앞쪽 조각이면 -1, 뒤쪽이면 1, 한가운데면 0 */ side: -1 | 0 | 1;
	vec?: Float32Array;
}
/** 낱말을 조각으로 나눈다. 배운 낱말이면 <낱말> 전체도 조각 하나로 친다. 앞쪽 조각부터 뒤쪽 조각 차례로 돌려준다 */
export function cut(word: string): Part[] {
	const half = ([...word].length + 1) / 2, all = ngrams(word).map((p) => ({ ...p, c: p.at + (p.n - 1) / 2 }));
	if (find(word) >= 0) all.push({ text: `<${word}>`, n: 0, at: 0, c: half });
	return all.sort((a, b) => a.c - b.c || a.n - b.n).map((p) => ({ id: `${p.n}-${p.at}`, text: p.text, n: p.n, side: Math.sign(p.c - half) as -1 | 0 | 1, vec: pieceOf(p.text) }));
}
/** 어느 조각을 더할까 */
export const MODES = ['모두', '두 글자', '세 글자', '앞쪽', '뒤쪽'] as const;
export type Mode = (typeof MODES)[number];
export const uses = (m: Mode, p: Part): boolean => m === '모두' || (p.n > 0 && (m === '두 글자' ? p.n === 2 : m === '세 글자' ? p.n === 3 : m === '앞쪽' ? p.side < 0 : p.side > 0));
export const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => { let s = 0; for (let d = 0; d < DIM; d++) s += a[d] * b[d]; return s; };
export interface Sum { /** 길이를 1로 맞춘 벡터 */ vec: Float32Array; /** 맞추기 전의 길이. 0 이면 더할 조각이 없었다 */ length: number }
/** 조각을 더한다. on 은 조각마다 곱할 값(1 이면 그대로, 0 이면 뺌) */
export function total(parts: readonly Part[], on: (p: Part, i: number) => number = () => 1): Sum {
	const o = new Float32Array(DIM);
	parts.forEach((p, i) => { const k = p.vec ? on(p, i) : 0; if (k) for (let d = 0; d < DIM; d++) o[d] += k * p.vec![d]; });
	const length = Math.sqrt(dot(o, o));
	return { vec: o.map((x) => x / (length || 1)), length };
}
export interface Near { w: string; v: number; kind: string }
export const close = (v: ArrayLike<number>, k: number, except: readonly string[] = []): Near[] => nearest(v, k, except.filter((w) => find(w) >= 0)).map(([i, c]) => ({ w: WORDS[i].w, v: c, kind: WORDS[i].kind }));
/** 더한 벡터와 낱말 w 의 가까운 정도를 조각마다 나눈다. 모두 더하면 가까운 정도(코사인)가 된다 */
export function shares(parts: readonly Part[], s: Sum, w: string, on: (p: Part, i: number) => number = () => 1): number[] {
	const t = vec(w);
	return parts.map((p, i) => (p.vec ? (on(p, i) * dot(p.vec, t)) / (s.length || 1) : 0));
}

export interface Frame { /** 벡터를 그림의 자리로 */ at: (v: ArrayLike<number>, scale?: number) => [number, number] }
const unit = (v: number[]) => { const l = Math.hypot(...v); return l > 1e-6 ? v.map((x) => x / l) : undefined; };
/** 그림은 앞쪽 조각의 합과 뒤쪽 조각의 합이 함께 놓이는 평면이다. 가로는 조각을 모두 더한 방향, 위가 앞쪽 조각이 끄는 쪽이다 */
export function frame(parts: readonly Part[]): Frame {
	const a = total(parts).vec, less = (v: ArrayLike<number>) => { const x = dot(v, a); return Array.from({ length: DIM }, (_, d) => v[d] - x * a[d]); };
	const f = total(parts, (p) => +(p.side < 0)), b = total(parts, (p) => +(p.side > 0)), flat = Array.from({ length: DIM }, (_, d) => +(d === 0));
	const up = unit(less(Array.from(f.vec, (x, d) => x * f.length - b.vec[d] * b.length))) ?? unit(less(flat))!;
	return { at: (v, k = 1) => [dot(v, a) * k, dot(v, up) * k] };
}

/** 배운 559개에 없는 시험 낱말. 뜻으로 볼 때 옳은 갈래를 결과를 보기 전에 적어 두었다 */
export const TEST = Object.entries(test as unknown as Record<string, [string, string[]]>).map(([w, [type, kinds]]) => ({ w, type, kinds }));
export const TYPES = [...new Set(TEST.map((t) => t.type))];
/** 가장 가까운 낱말이 옳은 갈래인가 */
export const right = (t: { w: string; kinds: readonly string[] }, m: Mode = '모두'): boolean => { const s = total(cut(t.w), (p) => +uses(m, p)); return s.length > 0 && t.kinds.includes(close(s.vec, 1)[0].kind); };
/** 낱말의 종류마다 맞은 수와 전체 */
export const trial = (m: Mode) => TYPES.map((type) => { const all = TEST.filter((t) => t.type === type); return { type, ok: all.filter((t) => right(t, m)).length, n: all.length }; });
