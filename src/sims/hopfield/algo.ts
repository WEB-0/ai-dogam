/*
  호프필드 네트워크. 칸 100개가 저마다 켜지면 1, 꺼지면 −1이고, 모든 칸이 서로 이어져 있다.
  외우는 일은 두 칸 사이의 가중치 w 를 정하는 일이고, 되살리는 일은 칸을 하나씩 다수결에 맞추는 일이다.
  모두 정수의 더하기와 곱하기라 어느 브라우저에서나 결과가 같다.
*/
import { rng, type Rng } from '../../kit/rng.ts';

/** 칸마다 1(켜짐, 먹) 또는 −1(꺼짐, 빈 칸) */
export type Cells = Int8Array;
export const SIDE = 10, N = SIDE * SIDE;
export interface Letter { name: string; cells: Cells }

const draw = (rows: string): Cells => Int8Array.from(rows.replaceAll(' ', ''), (c) => (c === '#' ? 1 : -1));
/** 외울 글자. 화면에서는 앞의 여덟 개를 차례로 외운다 */
export const LETTERS: readonly Letter[] = ([
	['ㄱ', '########## ########## ........## ........## ........## ........## ........## ........## ........## ........##'],
	['ㄴ', '##........ ##........ ##........ ##........ ##........ ##........ ##........ ##........ ########## ##########'],
	['ㅁ', '########## ########## ##......## ##......## ##......## ##......## ##......## ##......## ########## ##########'],
	['ㅅ', '....##.... ....##.... ....##.... ...####... ...####... ..##..##.. ..##..##.. .##....##. ##......## ##......##'],
	['ㅇ', '...####... .########. .##....##. ##......## ##......## ##......## ##......## .##....##. .########. ...####...'],
	['ㄹ', '########## ########## ........## ........## ########## ########## ##........ ##........ ########## ##########'],
	['ㅂ', '##......## ##......## ##......## ########## ########## ##......## ##......## ##......## ########## ##########'],
	['ㅈ', '########## ########## ....##.... ....##.... ...####... ...####... ..##..##.. .##....##. ##......## ##......##'],
	['ㅋ', '########## ########## ........## ........## ########## ########## ........## ........## ........## ........##'],
	['ㅌ', '########## ########## ##........ ##........ ########## ########## ##........ ##........ ########## ##########'],
	['ㅍ', '########## ########## ..##..##.. ..##..##.. ..##..##.. ..##..##.. ..##..##.. ..##..##.. ########## ##########'],
	['ㄷ', '########## ########## ##........ ##........ ##........ ##........ ##........ ##........ ########## ##########']
] as const).map(([name, rows]) => ({ name, cells: draw(rows) }));
export const SMILE: Letter = { name: '웃는 얼굴', cells: draw('..######.. .#......#. #..#..#..# #..#..#..# #........# #.#....#.# #..####..# #........# .#......#. ..######..') };
export const BLANK: Cells = new Int8Array(N).fill(-1);

/** 외우기. 두 칸의 값이 같은 그림마다 +1, 다른 그림마다 −1. 자기 자신과는 잇지 않는다 */
export function learn(pictures: readonly Cells[]): Float32Array {
	const n = pictures[0]?.length ?? N, W = new Float32Array(n * n);
	for (const p of pictures) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) W[i * n + j] += p[i] * p[j];
	for (let i = 0; i < n; i++) W[i * n + i] = 0;
	return W;
}
/** i 번 칸이 나머지 칸에서 받은 표: 켜라는 표와 끄라는 표 */
export function tally(W: Float32Array, s: Cells, i: number): { on: number; off: number } {
	const n = s.length;
	let on = 0, off = 0;
	for (let j = 0; j < n; j++) { const v = W[i * n + j] * s[j]; if (v > 0) on += v; else off -= v; }
	return { on, off };
}
/** 켜라는 표에서 끄라는 표를 뺀 값. 0보다 크면 켜지고 작으면 꺼진다 */
export const votes = (W: Float32Array, s: Cells, i: number): number => { const { on, off } = tally(W, s, i); return on - off; };
/** 에너지. 이어진 두 칸마다 (가중치 × 두 칸의 값)을 더해 부호를 바꾼 것 */
export function energy(W: Float32Array, s: Cells): number {
	let e = 0;
	for (let i = 0; i < s.length; i++) e -= (s[i] * votes(W, s, i)) / 2;
	return e;
}
export const differ = (a: Cells, b: Cells) => { let d = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d++; return d; };
export const opposite = (s: Cells): Cells => s.map((v) => -v);

/** 칸 하나가 바뀐 일. to 는 바뀐 뒤의 값, h 는 그 칸이 받은 표의 합 */
export interface Flip { i: number; to: number; h: number }
/**
 * 되살리기. 아무 차례로나 칸을 하나씩 살펴, 받은 표의 부호와 다르면 뒤집는다 (표가 비기면 그대로).
 * 모든 칸을 살펴도 바뀔 칸이 없으면 끝난다. 바뀐 칸만 차례로 돌려준다.
 */
export function recall(W: Float32Array, start: Cells, r: Pick<Rng, 'shuffle'>): Flip[] {
	const n = start.length, s = start.slice(), h = Float32Array.from(s, (_, i) => votes(W, s, i)), all = Array.from(s, (_, i) => i), out: Flip[] = [];
	for (let quiet = false; !quiet; ) {
		quiet = true;
		for (const i of r.shuffle(all)) {
			if (h[i] * s[i] >= 0) continue;
			quiet = false;
			s[i] = -s[i];
			out.push({ i, to: s[i], h: h[i] });
			for (let j = 0; j < n; j++) h[j] += 2 * s[i] * W[i * n + j];
		}
	}
	return out;
}
/** 앞에서 t 번 바뀐 뒤의 그림 */
export function after(start: Cells, flips: readonly Flip[], t = flips.length): Cells {
	const s = start.slice();
	for (let k = 0; k < t; k++) s[flips[k].i] = flips[k].to;
	return s;
}
/** 칸이 하나 바뀔 때마다의 에너지. 표의 합이 h 인 칸이 바뀌면 2|h| 내려간다 */
export function levels(W: Float32Array, start: Cells, flips: readonly Flip[]): number[] {
	const out = [energy(W, start)];
	for (const f of flips) out.push(out[out.length - 1] - 2 * Math.abs(f.h));
	return out;
}

/* ---------- 망가뜨리기 ---------- */
/** 맨 아래 줄부터 k 칸을 지운다 (끈다) */
export const wipe = (s: Cells, k: number): Cells => s.map((v, i) => (N - 1 - i < k ? -1 : v));
/** 뒤집을 칸의 차례. k 를 늘리면 앞에서 뒤집은 칸에 새 칸이 더해진다 */
const MESS = rng(11).shuffle(Array.from({ length: N }, (_, i) => i));
export function mess(s: Cells, k: number): Cells { const o = s.slice(); for (const i of MESS.slice(0, k)) o[i] = -o[i]; return o; }

/* ---------- 멈춘 그림이 무엇인지 ---------- */
/** same 넣은 그 글자, other 외운 다른 글자, inverse 켜짐과 꺼짐이 뒤바뀐 글자, mixed 외운 적 없는 그림 */
export type End = { kind: 'same' | 'other' | 'inverse' | 'mixed'; /** 그 글자, mixed 면 가장 닮은 글자의 번호 */ near: number; /** mixed 일 때 그 글자와 다른 칸 */ gap: number };
/** from 은 넣은 글자의 번호. 외운 글자가 아니면 −1 */
export function judge(s: Cells, pictures: readonly Cells[], from: number): End {
	const d = pictures.map((p) => differ(s, p));
	let near = 0, back = 0;
	d.forEach((v, k) => { if (v < d[near]) near = k; if (v > d[back]) back = k; });
	if (d[from] === 0) return { kind: 'same', near: from, gap: 0 };
	if (d[near] === 0) return { kind: 'other', near, gap: 0 };
	if (d[back] === s.length) return { kind: 'inverse', near: back, gap: 0 };
	return { kind: 'mixed', near, gap: d[near] };
}

/* ---------- 몇 장까지 외우나 ---------- */
export const HURT = 10, SETS = 2000;
/**
 * 그림 m 장을 외운 뒤, 한 장마다 HURT 칸을 뒤집어 넣고 한 칸도 틀리지 않게 되살린 비율.
 * alike 면 서로 닮은 글자 열두 개에서 m 개를, 아니면 칸마다 동전을 던져 만든 그림 m 장을 외운다. 묶음을 sets 번 바꾸어 평균 낸다.
 */
export function capacity(m: number, alike: boolean, sets = SETS, seed = 1): number {
	const r = rng(1000 * seed + m), all = Array.from({ length: N }, (_, i) => i);
	let ok = 0;
	for (let q = 0; q < sets; q++) {
		const ps = alike ? r.shuffle(LETTERS).slice(0, m).map((l) => l.cells) : Array.from({ length: m }, () => Int8Array.from({ length: N }, () => (r.next() < 0.5 ? 1 : -1)));
		const W = learn(ps);
		for (const p of ps) {
			const s = p.slice();
			for (const i of r.shuffle(all).slice(0, HURT)) s[i] = -s[i];
			if (differ(after(s, recall(W, s, r)), p) === 0) ok++;
		}
	}
	return ok / (sets * m);
}
/** 앞의 m 글자를 외운 뒤 한 글자의 HURT 칸을 뒤집어 넣었을 때, 외운 적 없는 그림에서 멈춘 비율. tries 번 넣어 본다 */
export function strays(m: number, tries: number, seed = 1): number {
	const ps = LETTERS.slice(0, m).map((l) => l.cells), W = learn(ps), all = Array.from({ length: N }, (_, i) => i), r = rng(seed);
	let n = 0;
	for (let q = 0; q < tries; q++) {
		const s = ps[q % m].slice();
		for (const i of r.shuffle(all).slice(0, HURT)) s[i] = -s[i];
		if (judge(after(s, recall(W, s, r)), ps, q % m).kind === 'mixed') n++;
	}
	return n / tries;
}
/** strays(5, 20000) 을 미리 재어 둔 값 */
export const STRAY = 0.342;
/** capacity 를 SETS 번으로 미리 재어 둔 값. 1장부터 차례로 */
export const MEASURED = {
	alike: [1, 1, 0.885, 0.739, 0.543, 0.393, 0.283, 0.225, 0.148, 0.111, 0.09, 0.07],
	random: [1, 1, 1, 1, 0.999, 0.999, 0.995, 0.987, 0.969, 0.944, 0.902, 0.853, 0.788, 0.717, 0.629, 0.555, 0.463, 0.397, 0.311, 0.259]
} as const;
