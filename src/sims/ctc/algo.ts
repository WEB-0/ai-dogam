/*
  CTC. 소리 칸마다 나온 글자 확률에서 글의 점수를 낸다.
  칸마다 글자를 하나씩 고른 것이 ‘길’이다. 이어진 같은 글자를 하나로 합치고 빈칸을 지우면 글이 되고,
  같은 글이 되는 길의 확률을 모두 더한 것이 그 글의 점수다. 글자 번호는 worlds/sound/model.ts 의 LETTERS (0번이 빈칸).
*/
import { addHiss, load, type ClipName, type Frames } from '../../worlds/sound/audio.ts';
import { LETTERS, wordLogProb } from '../../worlds/sound/model.ts';

/* ---------- 들려줄 소리 ---------- */
/** 한 칸은 표본 320개, 0.02초. 화면에는 말이 있는 18칸(0.36초)만 잘라 쓴다 */
export const CELL = 320, T = 18;
/** from 은 자르기 시작하는 칸, seed 는 섞을 잡음의 번호, rows 는 표에 줄을 따로 두는 글자, top 은 소리 그림의 위 끝(Hz) */
export interface Take { clip: ClipName; from: number; seed: number; rows: string; top: number }
/** 말소리의 times 배로 잡음을 섞어 잘라 낸 소리. 앞에 반 칸을 더 둔다. ear 는 모델이 듣는 18칸, eye 는 그 칸들이 가로줄에 꼭 맞게 놓이는 그림용 */
export function cut(q: Pick<Take, 'clip' | 'from' | 'seed'>, times = 0): { ear: Float32Array; eye: Float32Array } {
	const all = load(q.clip), a = q.from * CELL - CELL / 2;
	const y = addHiss(Float32Array.from({ length: T * CELL + CELL / 2 }, (_, i) => all[a + i] ?? 0), times, q.seed);
	return { ear: y.subarray(CELL / 2), eye: y.subarray(0, T * CELL) };
}

export const TAKES = {
	go: { clip: 'go3', from: 14, seed: 28, rows: 'gondt', top: 4000 },
	stop: { clip: 'stop2', from: 17, seed: 19, rows: 'stopu', top: 8000 },
	yes: { clip: 'yes2', from: 3, seed: 21, rows: 'yeslt', top: 8000 },
	right: { clip: 'right3', from: 15, seed: 3, rows: 'right', top: 4000 }
} as const satisfies Record<string, Take>;
export type Word = keyof typeof TAKES;

/* ---------- 길에서 글로 ---------- */
export interface Run { k: number; from: number; to: number }
/** 걸음 1: 이어진 같은 글자를 하나로. [from, to) 칸이 글자 k 하나가 된다 */
export function merge(path: readonly number[]): Run[] {
	const out: Run[] = [];
	path.forEach((k, t) => { const last = out[out.length - 1]; if (last?.k === k) last.to = t + 1; else out.push({ k, from: t, to: t + 1 }); });
	return out;
}
/** ‘··gg·oo’ → 글자 번호 */
export const spell = (s: string) => [...s].map((c) => LETTERS.indexOf(c));
/** 걸음 2까지: 빈칸을 지우고 남은 글 */
export const read = (path: readonly number[]) => merge(path).filter((r) => r.k).map((r) => LETTERS[r.k]).join('');

/** 길 하나의 확률. 칸마다 고른 글자의 확률을 모두 곱한다 */
export const alone = (P: Frames, path: readonly number[]) => path.reduce((p, k, t) => p * P[t][k], 1);
/** 글의 점수. 이 글이 되는 모든 길의 확률을 더한 것. 하나씩 세지 않고 칸마다 같은 자리에 온 길끼리 더하며 나아간다 */
export const score = (P: Frames, text: string) => Math.exp(wordLogProb(P, text));
/** cells 칸에서 이 글이 되는 길의 수. 같은 글자가 잇달으면 그 사이에 빈칸이 꼭 있어야 해서 그만큼 준다 */
export function ways(cells: number, text: string): number {
	const n = text.length, top = cells + n - [...text].filter((c, i) => c === text[i - 1]).length;
	let r = 1;
	for (let i = 1; i <= 2 * n; i++) r = (r * (top - 2 * n + i)) / i;
	return Math.round(r);
}

/* ---------- 확률이 큰 길, 점수가 큰 글 ---------- */
export interface Way { path: number[]; p: number }
/** 확률이 큰 길 n개, 큰 것부터. 칸마다 따로 고르므로 앞칸까지의 n등 안에서만 이어 가도 놓치는 길이 없다 */
export function ranked(P: Frames, n: number): Way[] {
	interface Step { p: number; k: number; prev?: Step }
	let best: Step[] = [{ p: 1, k: 0 }];
	for (const row of P) {
		const next: Step[] = [], order = [...row.keys()].sort((a, b) => row[b] - row[a]);
		best.forEach((prev, i) => { for (let j = 0; j < order.length && (i + 1) * (j + 1) <= n; j++) next.push({ p: prev.p * row[order[j]], k: order[j], prev }); });
		best = next.sort((a, b) => b.p - a.p).slice(0, n);
	}
	return best.map((q) => { const path: number[] = []; for (let s = q; s.prev; s = s.prev) path.unshift(s.k); return { path, p: q.p }; });
}
export interface Text { text: string; p: number }
/** 점수가 큰 글 n개, 큰 것부터. 앞에서부터 글을 늘려 가며 그럴듯한 width 개만 남기고(접두 빔 탐색), 마지막에 점수를 끝까지 다시 잰다 */
export function leaders(P: Frames, n: number, width = 40): Text[] {
	/* 글마다 [빈칸으로 끝난 길의 합, 글자로 끝난 길의 합] */
	let beam = new Map<string, [number, number]>([['', [1, 0]]]);
	for (const row of P) {
		const next = new Map<string, [number, number]>(), add = (s: string, blank: number, letter: number) => { const q = next.get(s); if (q) { q[0] += blank; q[1] += letter; } else next.set(s, [blank, letter]); };
		for (const [s, [b, l]] of beam) {
			const last = s ? LETTERS.indexOf(s[s.length - 1]) : 0;
			add(s, (b + l) * row[0], last ? l * row[last] : 0);
			for (let k = 1; k < row.length; k++) if (row[k] > 1e-5) add(s + LETTERS[k], 0, (k === last ? b : b + l) * row[k]);
		}
		beam = new Map([...next].sort((x, y) => y[1][0] + y[1][1] - x[1][0] - x[1][1]).slice(0, width));
	}
	return [...beam.keys()].slice(0, 2 * n + 4).map((text) => ({ text, p: score(P, text) })).sort((a, b) => b.p - a.p).slice(0, n);
}
