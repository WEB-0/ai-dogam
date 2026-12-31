/* N-gram 이 배울 이야기 160편과, 배우지 않고 떼어 둔 40편 */
import type { Rng } from '#kit/rng.ts';
import { rng } from '#kit/rng.ts';
import { STORIES } from '../../worlds/story/corpus.ts';
import { BOS, EOS, encode } from '../../worlds/story/tokens.ts';
import { Grams } from './algo.ts';

export const LEARNED = STORIES.filter((s) => s.seen), KEPT = STORIES.filter((s) => !s.seen);
export const grams = new Grams(LEARNED.map((s) => s.text));
/** 시작하는 말 다음에 이만큼까지 쓴다 */
export const ROOM = 48;
/** 씨앗과 n 이 같으면 언제나 같은 글을 쓴다 */
export const pen = (seed: number, n: number): Rng => rng(seed * 10 + n);

/** 떼어 둔 글에서 다음 낱말을 맞힌 비율과, 앞말이 처음 보는 것이라 줄여야 했던 비율. 가장 많이 온 낱말을 답으로 낸다 */
export function exam(n: number): { hit: number; back: number; all: number } {
	let hit = 0, back = 0, all = 0;
	for (const s of KEPT) {
		const ids = [BOS, ...encode(s.text), EOS];
		for (let i = 1; i < ids.length; i++) { const l = grams.look(ids.slice(0, i), n); all++; if (grams.tally(l.places)[0].id === ids[i]) hit++; if (l.used < l.want) back++; }
	}
	return { hit, back, all };
}
/** 첫 낱말부터 times 편을 쓰게 하고, 쓴 낱말과 그 가운데 배운 글과 least 낱말 이상 똑같은 구간에 든 낱말을 센다 */
export function copying(n: number, times: number, least?: number): { made: number; old: number } {
	let made = 0, old = 0;
	for (let s = 1; s <= times; s++) {
		const ids = grams.write([BOS], n, pen(s, n), 1 + ROOM);
		made += ids.length - 1 - (ids[ids.length - 1] === EOS ? 1 : 0);
		for (const x of grams.copied(ids, 1, least)) old += x.b - x.a;
	}
	return { made, old };
}
/** 떼어 둔 이야기에서 배운 글과 똑같은 구간에 든 낱말. 틀로 지은 이야기라 새 글에도 똑같은 데가 있다 */
export function shared(): { all: number; old: number } {
	let all = 0, old = 0;
	for (const s of KEPT) { const ids = [BOS, ...encode(s.text), EOS]; all += ids.length - 2; for (const x of grams.copied(ids, 1)) old += x.b - x.a; }
	return { all, old };
}
