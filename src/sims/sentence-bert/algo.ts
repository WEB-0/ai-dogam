/*
  문장 하나를 숫자 64개로 바꾸어 뜻을 견준다. 97번의 BERT(src/worlds/pretrained)를 문장쌍으로 더 가르친 것이고, 읽는 셈은 encoder.ts 가 한다.
  문장과 지도에서의 방향은 sentences.json, 가중치는 model.json 에 있다. 둘 다 tools/train/story_sentence.py 가 만든다. 직접 만듦, CC0.
  문장은 번호로 부른다. sentences.json 에는 '성적+이 올랐다' 처럼 적혀 있다('+' 는 어절 안에서 조각이 나뉘는 자리).
*/
import { unpack, type Packed } from '#kit/nn.ts';
import { BOS, EOS } from '../../worlds/story/tokens';
import { Encoder } from '../../worlds/pretrained/encoder';
import { em } from '../../worlds/pretrained/lay';
import { count, rare, weigh } from '../tf-idf/algo';
import file from './sentences.json';

export { MEASURED } from './measured';
export type Topic = '밥' | '영화' | '비' | '시험' | '시합';
/** 무엇으로 재는가: 낱말 점수(TF-IDF), 문장쌍을 배우기 전의 BERT, 배운 뒤 */
export type Way = 'words' | 'before' | 'after';
export interface Line { text: string; topic: Topic; /** 같은 소재 안에서 뜻을 가르는 이름. 소재와 이것이 모두 같으면 같은 뜻이다 */ side: string }

/** '##' 는 앞말에 붙는 조각 */
const cut = (t: string) => t.split(' ').flatMap((w) => w.split('+').map((p, i) => (i ? '##' + p : p)));
/** 낱말로 셀 때의 기본형. 조사와 어미는 빈 글자 */
const root = (p: string) => (file.base as Record<string, string>)[p] ?? p.replace('##', '');
const show = (t: string) => t.replaceAll('+', '');
const RAW = file.lines.map((l) => l[0]);
export const LINES: readonly Line[] = file.lines.map(([t, topic, side]) => ({ text: show(t), topic: topic as Topic, side }));
/** 앞에서부터 이만큼이 지도에 점으로 놓이는 문장. 나머지는 낱말을 바꿔 끼워야 나온다 */
export const SHOWN = file.shown;
/** 소재마다 바꿔 끼울 말. 자리마다 하나씩 고르면 문장이 된다. 모두 첫째 것이면 기준 문장 */
export const FRAMES = file.frames as Record<Topic, string[][]>;
export const TOPICS = Object.keys(FRAMES) as Topic[];
export const label = show;
/** 자리마다 고른 것을 이은 문장의 번호 */
export const made = (topic: Topic, pick: readonly number[]): number => RAW.indexOf(FRAMES[topic].map((s, i) => s[pick[i]]).join(' '));
export const same = (a: number, b: number) => LINES[a].topic === LINES[b].topic && LINES[a].side === LINES[b].side;

/* ---------- 낱말로 재기: 84번의 셈 그대로 ---------- */
/** 조사와 어미를 떼고 기본형으로 바꾼 낱말들 */
export const WORDS: readonly string[][] = RAW.map((t) => cut(t).map(root).filter(Boolean));
const COUNTS = count(WORDS), BAGS = COUNTS.docs.map((d) => weigh(COUNTS, d, rare));
const inner = (a: ReadonlyMap<string, number>, b: ReadonlyMap<string, number>) => { let s = 0; for (const [w, x] of a) s += x * (b.get(w) ?? 0); return s; };
/** 두 문장의 낱말 점수가 이루는 각의 코사인. 겹치는 낱말이 없으면 0 */
export const overlap = (a: number, b: number): number => inner(BAGS[a], BAGS[b]) / Math.sqrt(inner(BAGS[a], BAGS[a]) * inner(BAGS[b], BAGS[b]));
/** 화면에 적을 조각들. word 는 낱말로 셀 때의 기본형 */
export const parts = (i: number) => cut(RAW[i]).map((p) => ({ text: p.replace('##', ''), glue: p.startsWith('##'), word: root(p) }));
/** 두 문장에 함께 든 낱말 */
export const shared = (a: number, b: number): string[] => [...new Set(WORDS[a])].filter((w) => WORDS[b].includes(w));

/* ---------- 뜻으로 재기 ---------- */
export function cosine(u: ArrayLike<number>, v: ArrayLike<number>): number {
	let uv = 0, uu = 0, vv = 0;
	for (let i = 0; i < u.length; i++) { uv += u[i] * v[i]; uu += u[i] * u[i]; vv += v[i] * v[i]; }
	return uv / Math.sqrt(uu * vv);
}
export class Reader {
	private id: Map<string, number>;
	private got = new Map<number, Float32Array>();
	constructor(readonly enc: Encoder, pieces: readonly string[], private raw: Float32Array) { this.id = new Map(pieces.map((p, i) => [p, i])); }
	/** 모델에 넣을 조각 번호. <시작> 과 <끝> 으로 싼다 */
	ids(i: number): number[] { return [BOS, ...cut(RAW[i]).map((p) => this.id.get(p)!), EOS]; }
	/** 문장 하나를 읽어 숫자 64개로. 한 번 읽은 문장은 적어 둔 것을 쓴다 */
	vec(i: number): Float32Array {
		let v = this.got.get(i);
		if (!v) { v = this.enc.mean(this.enc.read(this.ids(i), { look: false }).z); this.got.set(i, v); }
		return v;
	}
	/** 문장쌍을 배우기 전의 BERT 가 준 숫자. 미리 셈해 둔 것 */
	old(i: number): Float32Array { const { d } = this.enc.config; return this.raw.subarray(i * d, (i + 1) * d); }
	like(way: Way, a: number, b: number): number { return a === b ? 1 : way === 'words' ? overlap(a, b) : way === 'after' ? cosine(this.vec(a), this.vec(b)) : cosine(this.old(a), this.old(b)); }
}
let reader: Promise<Reader> | undefined;
/** 가중치(약 190KB)는 처음 부를 때 한 번만 받는다. 받다가 끊기면 다음에 부를 때 다시 받는다 */
export const loadReader = (): Promise<Reader> => (reader ??= import('./model.json').then((m) => { const f = m.default as unknown as { pieces: string[]; before: Packed[string]; w: Packed }; return new Reader(new Encoder(unpack(f.w), 4), f.pieces, unpack({ v: f.before }).v.data); }).catch((e: unknown): never => { reader = undefined; throw e; }));

/** 지도 위의 문장 가운데 a 와 가장 닮은 것 */
export function closest(like: (i: number) => number, a: number): { i: number; v: number } {
	let best = { i: -1, v: -Infinity };
	for (let i = 0; i < SHOWN; i++) if (i !== a && like(i) > best.v) best = { i, v: like(i) };
	return best;
}

/* ---------- 지도: 기준 문장이 가운데 ---------- */
/** 닮은 정도가 s 인 문장을 놓는 거리. 길이가 1인 두 벡터의 끝 사이 거리(를 √2 로 나눈 것)라서 s 가 0이면 1 */
export const away = (s: number) => Math.sqrt(Math.max(0, 1 - s));
/** 소재의 기준 문장을 가운데 둘 때 i 번 문장이 놓이는 방향(라디안). 닮은 문장끼리 가까이 오도록 미리 골라 둔 것 */
export const turn = (way: Way, topic: Topic, i: number) => (file.turn[way][TOPICS.indexOf(topic)][i] * Math.PI) / 180;
export interface Point { x: number; y: number }
/**
 * 겹친 점을 옆으로 벌려 모두 보이고 누를 수 있게 한다. 낱말로 재면 낱말이 똑같은 두 문장이 늘 한자리에 온다.
 * 가운데 o 와의 거리(닮은 정도)는 그대로 두고 방향만 서로 밀어내, 사이가 gap 이 되게 한다. 가운데에 붙은 점은 그대로 둔다
 */
export function apart(at: readonly Point[], dots: readonly number[], o: Point, gap: number): Point[] {
	const r = at.map((p) => Math.hypot(p.x - o.x, p.y - o.y)), t = at.map((p) => Math.atan2(p.y - o.y, p.x - o.x)), free = dots.filter((i) => r[i] > gap);
	/* 서로 닿을 수 있는 짝과, 사이가 gap 이 되는 각 */
	const near = free.flatMap((i, k) => free.slice(k + 1).flatMap((j) => (Math.abs(r[i] - r[j]) < gap ? [{ i, j, need: Math.acos((r[i] ** 2 + r[j] ** 2 - gap ** 2) / (2 * r[i] * r[j])) }] : [])));
	for (let n = 0, moved = true; moved && n < 400; n++) {
		moved = false;
		for (const { i, j, need } of near) {
			const d = t[j] - t[i], turn = d - 2 * Math.PI * Math.round(d / (2 * Math.PI)), lack = need - Math.abs(turn);
			if (lack > 1e-3) { const s = (turn < 0 ? -0.7 : 0.7) * lack; t[i] -= s; t[j] += s; moved = true; }
		}
	}
	return at.map((p, i) => (r[i] > gap ? { x: o.x + r[i] * Math.cos(t[i]), y: o.y + r[i] * Math.sin(t[i]) } : p));
}
export interface Tag extends Point { i: number; w: number }
/** 글 상자(w × h)의 가운데를 점에서 t 방향으로 얼마나 떼어야 상자와 점 사이가 d 가 되는가 */
function reach(w: number, h: number, d: number, t: number): number {
	const x = Math.abs(Math.cos(t)), y = Math.abs(Math.sin(t));
	let lo = 0, hi = d + w + h;
	for (let n = 0; n < 16; n++) { const m = (lo + hi) / 2; if (Math.hypot(Math.max(0, x * m - w / 2), Math.max(0, y * m - h / 2)) < d) lo = m; else hi = m; }
	return hi;
}
/** 이름표를 놓을 때 아는 것. a 는 기준 문장, b 는 바꾼 문장, top 은 가장 닮은 문장(없으면 −1), dots 는 화면에 있는 점, r 은 점의 반지름 */
export interface Scene { W: number; H: number; fs: number; r: number; a: number; b: number; top: number; dots: readonly number[]; keep: readonly (Point & { w: number })[] }
/**
 * 점 곁에 문장을 적을 자리를 차례로 고른다. 다른 글, 점, 가장자리, 두 문장을 잇는 줄과 겹치지 않는 쪽을 고른다.
 * a 와 b 는 반드시 적고, 나머지는 겹치지 않는 자리가 없으면 적지 않는다. 돌려주는 (x, y) 는 글 상자의 왼쪽 위
 */
export function tags(at: readonly Point[], want: readonly number[], o: Scene): Tag[] {
	const h = o.fs * 1.24, put = [...o.keep], out: Tag[] = [], s = at[o.a], e = at[o.b], line = Array.from({ length: 31 }, (_, k) => ({ x: s.x + ((e.x - s.x) * k) / 30, y: s.y + ((e.y - s.y) * k) / 30 }));
	for (const i of want) {
		const p = at[i], w = em(LINES[i].text) * o.fs + 4, must = i === o.a || i === o.b;
		/* 바꾼 문장에는 고리가 둘려 있다. 뜻이 다른 문장의 이름은 두 문장에서 더 떨어뜨린다 */
		const ring = o.a === o.b ? o.r : o.r + 4, wide = (j: number) => (j === o.b ? ring : o.r) + (j !== i && (j === o.a || j === o.b) && !must && !same(i, o.a) ? 8 : 0), own = Math.hypot(e.x - p.x, e.y - p.y) < 6 ? ring : o.r;
		const close = o.dots.filter((j) => Math.abs(at[j].x - p.x) < w + 46 && Math.abs(at[j].y - p.y) < h + 46);
		let best: Tag | null = null, low = Infinity;
		for (const g of must ? [2, 8, 16] : [2, 7]) for (let k = 0; k < 24; k++) {
			const t = (k * Math.PI) / 12, m = reach(w, h, own + g, t), x0 = p.x + m * Math.cos(t) - w / 2, y0 = p.y + m * Math.sin(t) - h / 2, x = Math.min(Math.max(x0, 0), o.W - w), y = Math.min(Math.max(y0, 0), o.H - h);
			const over = (q: Point, r: number) => { const dx = q.x - Math.min(Math.max(q.x, x), x + w), dy = q.y - Math.min(Math.max(q.y, y), y + h); return dx * dx + dy * dy < r * r; };
			let cost = (Math.abs(x - x0) + Math.abs(y - y0)) * 0.03 + Math.abs(Math.sin(t)) * 0.2 + (g - 2) * 0.05;
			for (const q of put) { const u = Math.min(x + w, q.x + q.w) - Math.max(x, q.x), v = Math.min(y + h, q.y + h) - Math.max(y, q.y); if (u > 0 && v > 0) cost += 40 + (u * v) / h; }
			if (cost >= low) continue;
			for (const j of close) if (over(at[j], wide(j))) cost += j === o.a || j === o.b || j === o.top ? 8 : same(j, o.a) ? 3 : 2;
			if (cost < low && line.some((q) => over(q, 1))) cost += 1.6;
			if (cost < low) { low = cost; best = { i, x, y, w }; }
		}
		if (best && (must || low < 1.5)) { put.push(best); out.push(best); }
	}
	return out;
}
/** 문장 n 개를 모두 서로 견주는 짝의 수. 둘씩 함께 넣는 BERT 는 이만큼 읽어야 한다 */
export const pairs = (n: number) => (n * (n - 1)) / 2;
