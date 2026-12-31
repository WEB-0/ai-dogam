/*
  세 사람이 여덟 곳을 옮겨 다니는 이야기. 차례로 읽는 기계 셋(90 RNN, 91 LSTM·GRU, 100 맘바)이 같은 이야기를 읽고 같은 물음에 답한다.
  낱말과 문장은 words.json 에 있고, 학습하는 tools/train/memory.py 도 그것을 읽는다. 고치면 다시 배우게 해야 한다.

    const lines = tale(3);                 // 12문장. 첫 문장에서 민수가 움직이고, 그 뒤로는 다른 두 사람과 풍경만 나온다
    lines.with(0, move(0, 4))              // 첫 문장만 ‘민수는 병원에 갔다’로 바꾼 이야기
    lines[0].words                         // ['민수는', '시장에', '갔다']
    lines[0].who, lines[0].to              // 0(민수), 2(시장). 풍경 문장은 둘 다 −1
    truth(lines, 5)                        // 여섯 번째 문장까지 읽었을 때 세 사람이 있는 곳 [2, 0, −1]. 아직 안 나온 사람은 −1
    since(lines, 5)                        // 마지막으로 움직인 뒤 지나간 문장 수 [5, 1, −1]
    quiz(rng(1), 200)                      // 맞힌 비율을 잴 때 쓰는, 학습 때와 같은 방식으로 뽑은 이야기 200편
    alike(lines, 0, 1)                     // 그 자리에 넣어 볼 만한 다른 낱말들(시장에 → 공원에, 학교에 …). 흔적을 잴 때 쓴다
*/
import W from './words.json';
import { rng, type Rng } from '../../kit/rng.ts';

export const PEOPLE = W.people, PLACES = W.places;
export type Words = readonly [string, string, string];
export interface Line { words: Words; /** 움직인 사람. 풍경 문장은 −1 */ who: number; /** 간 곳 */ to: number }
export const SCENES = W.scenes.map((s) => s.split(' ') as unknown as Words);
export const move = (who: number, to: number): Line => ({ words: [PEOPLE[who] + '는', PLACES[to] + '에', W.go], who, to });
const scene = (words: Words): Line => ({ words, who: -1, to: -1 });
/** 기계가 아는 낱말. 차례가 가중치의 줄 차례와 같다 */
export const VOCAB: string[] = [...new Set([...PEOPLE.map((p) => p + '는'), ...PLACES.map((p) => p + '에'), W.go, ...SCENES.flat()])];
export const ID = new Map(VOCAB.map((w, i) => [w, i]));
/** 한 이야기의 문장 수. 이보다 긴 이야기는 배우지 않았다 */
export const LENGTH = 12;

/** 화면에 쓰는 이야기. 민수는 첫 문장에서만 움직이고, 다른 사람은 그곳에 가지 않는다. 같은 풍경이 두 번 나오지 않고, 있던 곳으로 다시 가지 않는다 */
export function tale(seed: number): Line[] {
	const r = rng(seed), views = r.shuffle(SCENES.slice()), to = r.int(PLACES.length), at = [to, -1, -1], out = [move(0, to)];
	while (out.length < LENGTH) {
		if (r.next() < 0.5) { out.push(scene(views[out.length])); continue; }
		const who = 1 + r.int(2); let go = r.int(PLACES.length); while (at.includes(go)) go = r.int(PLACES.length);
		at[who] = go; out.push(move(who, go));
	}
	return out;
}
/** 학습 때와 같은 방식으로 뽑은 이야기 n편: 열 문장에 다섯 반 꼴로 누군가 움직인다 */
export function quiz(r: Rng, n: number): Line[][] {
	return Array.from({ length: n }, () => Array.from({ length: LENGTH }, (_, t) => (t === 0 || r.next() < 0.55 ? move(r.int(PEOPLE.length), r.int(PLACES.length)) : scene(r.pick(SCENES)))));
}
export function truth(lines: readonly Line[], upto: number): number[] {
	const at = PEOPLE.map(() => -1);
	for (let t = 0; t <= upto; t++) if (lines[t].who >= 0) at[lines[t].who] = lines[t].to;
	return at;
}
export function since(lines: readonly Line[], upto: number): number[] {
	const at = PEOPLE.map(() => -1);
	for (let t = 0; t <= upto; t++) if (lines[t].who >= 0) at[lines[t].who] = t;
	return at.map((t) => (t < 0 ? -1 : upto - t));
}
/** t번째 문장의 w번째 낱말 자리에 넣어 볼 같은 갈래의 다른 낱말들 */
export function alike(lines: readonly Line[], t: number, w: number): string[] {
	const now = lines[t].words[w], move = lines[t].who >= 0;
	const all = move && w === 0 ? PEOPLE.map((p) => p + '는') : move && w === 1 ? PLACES.map((p) => p + '에') : SCENES.map((s) => s[w]);
	return [...new Set(all)].filter((x) => x !== now).slice(0, 8);
}
