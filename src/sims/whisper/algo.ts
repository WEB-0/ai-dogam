/*
  듣고 이어 쓰기. 소리 1초를 한꺼번에 들어 두고, 글자를 하나 쓸 때마다 앞에 쓴 글자와 소리를 함께 본다.
  맨 앞 글자 자리에는 시킨 일(받아쓰기, 한국어로)을 적는다. 그 뒤로는 모델이 한 글자씩 이어 쓰고, <끝> 을 쓰면 멈춘다.
  모델은 worlds/sound/model.ts 의 SeqModel. 위스퍼와 같은 짜임을 아주 작게 줄인 것이다.
*/
import { addHiss, KOREAN, load, WORDS, type SoundName, type Word } from '../../worlds/sound/audio.ts';
import { TOKENS, type Memory, type SeqModel, type Task } from '../../worlds/sound/model.ts';
import { josa } from '../../kit/format.ts';

/* ---------- 들려줄 소리 ---------- */
/** clip 은 worlds/sound 의 소리 이름, seed 는 섞을 잡음의 번호, said 는 들려준 말. 말이 없으면 null */
export interface Take { clip: SoundName; seed: number; said: Word | null }
/* 두 사람의 no 에는 같은 잡음을 섞는다. 그래야 달라진 것이 목소리뿐이다 */
export const TAKES = {
	stop: { clip: 'stop1', seed: 3, said: 'stop' },
	no: { clip: 'no1', seed: 6, said: 'no' },
	other: { clip: 'no2', seed: 6, said: 'no' },
	bell: { clip: 'bell', seed: 1, said: null }
} as const satisfies Record<string, Take>;
export type Key = keyof typeof TAKES;
/** 말소리의 times 배로 잡음을 섞은 1초 */
export const mixed = (q: Take, times = 0) => addHiss(load(q.clip), times, q.seed);

/* ---------- 한 글자씩 쓰기 ---------- */
export const END = 0;
/** 이 모델이 쓸 줄 아는 글자들. 시킨 일마다 다르다. 마지막은 <끝> */
export const KEYS: Record<Task, readonly number[]> = {
	받아쓰기: [...TOKENS.keys()].filter((k) => /^[a-z]$/.test(TOKENS[k])).concat(END),
	한국어로: [...TOKENS.keys()].filter((k) => /^[가-힣]$/.test(TOKENS[k])).concat(END)
};
/** 모델이 한 번에 쓸 수 있는 글자 수(<끝> 까지) */
export const LONGEST = 7;
export interface Letter {
	id: number; token: string;
	/** 앞 글자들과 소리를 보고 이 글자에 준 확률 */
	p: number;
	/** 이 자리에 글자마다 준 확률. 번호는 TOKENS */
	probs: Float32Array;
	/** 이 글자를 쓸 때 소리 50칸(0.02초씩)을 저마다 얼마나 들었나. 더하면 1 */
	cross: Float32Array;
	/** 독자가 바꾸어 놓은 글자인가 */
	own: boolean;
}
/** 끝까지 쓴다. own[i] 에 글자 번호를 넣으면 i번째에는 모델의 답 대신 그 글자를 놓고 이어 쓴다 */
export function write(model: SeqModel, memory: Memory, task: Task, own: readonly (number | null)[] = []): Letter[] {
	const ids = [TOKENS.indexOf(`<${task}>`)], out: Letter[] = [];
	while (out.length < LONGEST) {
		const s = model.next(memory, ids), id = own[out.length] ?? s.id;
		out.push({ id, token: TOKENS[id], p: s.probs[id], probs: s.probs, cross: s.cross, own: id !== s.id });
		if (id === END) break;
		ids.push(id);
	}
	return out;
}
export const read = (line: readonly Letter[]) => line.filter((q) => q.id !== END).map((q) => q.token).join('');
/** 글 전체의 확률. 글자마다 준 확률을 모두 곱한다 */
export const chance = (line: readonly Letter[]) => line.reduce((p, q) => p * q.p, 1);

/* ---------- 쓴 글 가르기 ---------- */
/** right 들려준 말 그대로, word 배운 다른 낱말, broken 배운 낱말이 아닌 글, none 글자 없음 */
export type Kind = 'right' | 'word' | 'broken' | 'none';
export const KINDS: readonly Kind[] = ['right', 'word', 'broken', 'none'];
const KNOWN: Record<Task, readonly string[]> = { 받아쓰기: WORDS, 한국어로: WORDS.map((w) => KOREAN[w]) };
/** 시킨 일대로 하면 나와야 하는 글. 말이 없는 소리면 빈 글 */
export const answer = (said: Word | null, task: Task = '받아쓰기') => (said ? (task === '받아쓰기' ? said : KOREAN[said]) : '');
export function judge(text: string, said: Word | null, task: Task = '받아쓰기'): Kind {
	return text === answer(said, task) ? 'right' : !text ? 'none' : KNOWN[task].includes(text) ? 'word' : 'broken';
}

/* ---------- 어디를 들었나 ---------- */
/** 소리 한 칸의 길이(초)와 칸의 수 */
export const CELL = 0.02, CELLS = 50;
/** 가장 많이 들은 자리(초)와, 들은 것의 share 만큼이 든 가장 짧은 구간(초). t번째 칸의 가운데가 0.02·t 초다 */
export function focus(cross: ArrayLike<number>, share = 0.8): { at: number; from: number; to: number } {
	const n = cross.length, sec = (v: number) => Math.min(1, Math.max(0, (v - 0.5) * CELL));
	let top = 0, a = 0, b = n;
	for (let t = 1; t < n; t++) if (cross[t] > cross[top]) top = t;
	for (let i = 0; i < n; i++) for (let j = i, s = 0; j < n && j + 1 - i < b - a; j++) if ((s += cross[j]) >= share) { a = i; b = j + 1; }
	return { at: top * CELL, from: sec(a), to: sec(b) };
}

/* ---------- 글로 적기 ---------- */
/** 확률을 짧게. 아주 작은 값도 0%로 뭉개지 않는다 */
export const percent = (v: number) => (v >= 0.0995 ? `${Math.round(100 * v)}%` : v >= 0.0005 ? `${(100 * v).toFixed(1)}%` : '거의 0%');
/** ‘stop’이라고, ‘left’라고 */
export const called = (word: string) => `${josa(`‘${word}’`, '이라')}고`;
