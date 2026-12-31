/*
  LoRA 편의 계산. 이야기 GPT 의 층마다 하나씩 있는 어텐션 표 W(80 × 240)는 읽기만 하고, 옆에 붙인 좁은 표 A(80 × 폭)와 B(폭 × 240)를 곱해 더한다.
  들어온 값 x 가 나갈 때 x·W 이던 것이 x·W + x·A·B 가 된다. 화면에서는 빠르게 쓰려고 W + A·B 를 한 번 더해 둔 모델로 글을 쓴다. 결과는 같다.
  좁은 표는 tools/train/story_lora.py 가 폭마다 따로 배운 것을 8비트로 줄여 strips.json 에 담았다.
*/
import { T, unpack, type Packed } from '#kit/nn.ts';
import { rng } from '#kit/rng.ts';
import { EOS, begin, glued, idOf, kindOf, piece, type Gpt } from '../../worlds/story/model.ts';

/** 배워 둔 폭 */
export const RANKS = [1, 2, 4, 8, 16] as const;
export type Rank = (typeof RANKS)[number];
/** 가르친 일. echo: 문장마다 마지막 낱말을 한 번 더 말하기, zoo: 아이 대신 동물을 주인공으로 쓰기 */
export type Job = 'echo' | 'zoo';
/** 층 하나에 붙인 좁은 표 두 개. A 는 [80, 폭], B 는 [폭, 240] */
export interface Strip { A: T; B: T }
export type Strips = Record<Job, Record<Rank, Strip[]>>;

export const LAYERS = 3, IN = 80, OUT = 240;
/** 폭이 r 일 때 새로 배우는 숫자의 수 */
export const extra = (r: number) => LAYERS * (IN + OUT) * r;

/** 파일에 담긴 표를 층마다 A, B 로 나눈다 */
export function open(file: Record<Job, Record<string, Packed>>): Strips {
	const jobs = Object.entries(file).map(([job, by]) => [job, Object.fromEntries(Object.entries(by).map(([r, p]) => { const w = unpack(p); return [r, Array.from({ length: LAYERS }, (_, l) => ({ A: w[`${l}.A`], B: w[`${l}.B`] }))]; }))]);
	return Object.fromEntries(jobs) as Strips;
}
let strips: Promise<Strips> | undefined;
/** 좁은 표를 모두 받는다. 받다가 끊기면 잊고 다음에 다시 받는다 */
export const loadStrips = (): Promise<Strips> => (strips ??= import('./strips.json').then((m) => open(m.default as unknown as Record<Job, Record<string, Packed>>)).catch((e) => { strips = undefined; throw e; }));

/** 좁은 표 두 개를 곱한 표 [80 × 240]. W 와 크기가 같다 */
export function product({ A, B }: Strip): Float32Array {
	const [a, r] = A.shape, b = B.shape[1], o = new Float32Array(a * b);
	for (let i = 0; i < a; i++) for (let j = 0; j < b; j++) { let s = 0; for (let k = 0; k < r; k++) s += A.data[i * r + k] * B.data[k * b + j]; o[i * b + j] = s; }
	return o;
}
/** 층마다 좁은 표를 덧붙인 모델. 원래 모델의 숫자는 하나도 고치지 않는다 */
export const attach = (gpt: Gpt, by: readonly Strip[]): Gpt => gpt.remake((name, w) => {
	const l = /^h\.(\d+)\.qkv\.w$/.exec(name)?.[1];
	if (l !== undefined) return product(by[Number(l)]).map((v, i) => v + w.data[i]);
});

/* ---------- 글쓰기 ---------- */
const DOT = idOf('.', true);
/**
 * 다음 조각을 확률대로 하나 뽑는다. 점수마다 굼벨 잡음 -ln(-ln u) 를 더해 가장 큰 것을 고르면 소프트맥스 확률대로 뽑은 것과 같다.
 * 잡음은 '몇 번째 문장의 몇 번째 조각인가'로 정해지므로, 두 모델의 확률이 비슷한 자리에서는 같은 조각이 뽑힌다. 0–4번은 <시작> 같은 표시라서 <끝> 말고는 뽑지 않는다
 */
export function draw(z: Float32Array, seed: number, line: number, at: number): number {
	const r = rng((seed * 32 + line) * 64 + at);
	let best = EOS, top = -Infinity;
	for (let k = 0; k < z.length; k++) { const v = z[k] - Math.log(-Math.log(r.next())); if ((k > 4 || k === EOS) && v > top) { top = v; best = k; } }
	return best;
}
/** 이야기 한 편을 처음부터 쓴다. 조각 64개까지. 한 낱말짜리 문장(되풀이한 말)은 몇 번째 문장인지 셀 때 넣지 않아서, 되풀이가 끼어도 원래 이야기를 따라간다 */
export function write(gpt: Gpt, seed: number): number[] {
	const ids = begin(), c = gpt.cache(), { ctx } = gpt.config;
	let z = gpt.forward(ids, { cache: c, last: true, attn: false }).logits[0], line = 0, at = 0, words = 0;
	for (;;) {
		const k = draw(z, seed, line, at);
		ids.push(k);
		if (k === EOS || ids.length >= ctx) return ids;
		if (k === DOT) { if (words > 1) line++; at = words = 0; } else { at++; if (!glued(k)) words++; }
		z = gpt.step(k, c, { attn: false }).logits;
	}
}

/* ---------- 새로 배운 일을 얼마나 해냈나 ---------- */
export interface Line {
	/** 문장이 놓인 자리 [a, b) */
	a: number; b: number;
	/** 되풀이한 말이 끝나는 자리. 되풀이하지 않았으면 b 와 같다 */
	c: number;
	/** 제대로 되풀이했다, 다른 말을 했다, 되풀이하지 않았다, 글이 64조각에서 잘려 알 수 없다 */
	echo: 'right' | 'wrong' | 'none' | 'cut';
}
/** 글을 문장으로 나누고, 문장마다 마지막 낱말을 되풀이했는지 본다 */
export function listen(ids: readonly number[]): Line[] {
	const full: [number, number][] = [], out: Line[] = [], over = ids[ids.length - 1] !== EOS;
	let a = 1;
	for (let i = 1; i < ids.length; i++) if (ids[i] === DOT) { full.push([a, i + 1]); a = i + 1; }
	const tail = ids.slice(a).some((k) => k !== EOS), words = (p: readonly [number, number]) => ids.slice(p[0], p[1] - 1).filter((k) => !glued(k)).length;
	for (let i = 0; i < full.length; i++) {
		const [p, q] = full[i], next = full[i + 1];
		let s = q - 2;
		while (s > p && glued(ids[s])) s--;
		if (!next) { out.push({ a: p, b: q, c: q, echo: over ? 'cut' : 'none' }); continue; }
		const same = next[1] - next[0] === q - s && ids.slice(s, q).every((k, j) => k === ids[next[0] + j]);
		if (same || words(next) === 1) { out.push({ a: p, b: q, c: next[1], echo: same ? 'right' : 'wrong' }); i++; } else out.push({ a: p, b: q, c: q, echo: 'none' });
	}
	if (tail) out.push({ a, b: ids.length, c: ids.length, echo: 'cut' });
	return out;
}
/** 아이 이름 자리에 넣어 가르친 동물 */
export const ZOO: ReadonlySet<number> = new Set('고양이 강아지 토끼 다람쥐 오리 거북이 참새 나비'.split(' ').map((w) => idOf(w)));
export const isKid = (id: number): boolean => kindOf(id) === '이름';

/** 화면에 보일 글 토막 */
export interface Bit { text: string; kind: 'plain' | 'right' | 'wrong' | 'none' }
/** 조각마다 '몇 번째 문장의 몇 번째 조각'인가. write 가 잡음을 정할 때 세는 것과 같다 */
function spots(ids: readonly number[]): string[] {
	let line = 0, at = 0, words = 0;
	return ids.map((k, i) => { const s = `${line}.${at}`; if (!i) return ''; if (k === DOT) { if (words > 1) line++; at = words = 0; } else { at++; if (!glued(k)) words++; } return s; });
}
/** 조각마다 아이 대신 들어간 동물인가. 동물은 원래 이야기에도 나오므로 원래 모델이 쓴 글(base)과 견준다. 같은 자리에 아이 이름이 있었거나 원래 글에 없던 동물이면 그렇다고 본다 */
function guests(ids: readonly number[], base: readonly number[]): boolean[] {
	const old = new Map(spots(base).map((s, i) => [s, base[i]])), here = spots(ids);
	return ids.map((k, i) => ZOO.has(k) && (isKid(old.get(here[i]) ?? 0) || !base.includes(k)));
}
/** 글을 토막으로 나눈다. 가르친 대로 쓴 말은 right, 틀리게 쓴 말은 wrong, 했어야 하는데 하지 않은 자리는 none. base 는 원래 모델이 쓴 글 */
export function bits(ids: readonly number[], job: Job | null, base: readonly number[] = []): Bit[] {
	const fresh = job === 'zoo' ? guests(ids, base) : [], kind: Bit['kind'][] = ids.map((k, i) => (fresh[i] ? 'right' : job === 'zoo' && isKid(k) ? 'wrong' : 'plain')), miss = new Set<number>(), out: Bit[] = [];
	if (job === 'echo') for (const l of listen(ids)) { if (l.echo === 'none') miss.add(l.b); for (let i = l.b; i < l.c; i++) kind[i] = l.echo === 'right' ? 'right' : 'wrong'; }
	const add = (text: string, k: Bit['kind'], on: boolean) => { const last = out[out.length - 1]; if (last?.kind === k && on) last.text += text; else out.push({ text, kind: k }); };
	for (let i = 0; i <= ids.length; i++) {
		if (miss.has(i)) { add(' ', 'plain', true); add('빠뜨림', 'none', false); }
		if (i === ids.length || ids[i] < 5) continue;
		const gap = out.length > 0 && !glued(ids[i]);
		if (gap) add(' ', 'plain', true);
		add(piece(ids[i]), kind[i], kind[i] === 'plain' || !gap);
	}
	return out;
}
/** 가르친 대로 한 횟수와 할 수 있었던 횟수. echo 는 문장마다, zoo 는 아이나 아이 대신 들어간 동물이 나올 때마다 센다 */
export function tally(ids: readonly number[], job: Job, base: readonly number[] = []): { right: number; all: number } {
	if (job === 'zoo') { const right = guests(ids, base).filter(Boolean).length; return { right, all: right + ids.filter(isKid).length }; }
	const l = listen(ids).filter((x) => x.echo !== 'cut');
	return { right: l.filter((x) => x.echo === 'right').length, all: l.length };
}
/** 이야기 한 편의 점수 [가르친 대로 한 것, 모두]. echo 는 문장 수로, zoo 는 아이 이름이 하나도 없으면 1 로 센다 */
export const mark = (ids: readonly number[], job: Job): readonly [number, number] => { if (job === 'zoo') return [ids.some(isKid) ? 0 : 1, 1]; const t = tally(ids, job); return [t.right, t.all]; };
