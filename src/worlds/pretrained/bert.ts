/*
  작은 이야기 세계(src/worlds/story)의 BERT. 조각 하나를 가리면 앞뒤를 모두 보고 무엇이었는지 맞힌다. 셈은 모두 이 브라우저에서 한다.
  층 3, 머리 4, d 64, 가중치 148,736개. 이야기 GPT 와 같은 글로 처음부터 배웠다. 학습은 tools/train/story_bert.py. 직접 만듦, CC0.

    const bert = await loadBert();                       // Encoder (encoder.ts)
    const ids = wrap('서아는 공원에서 자전거를 탔다.');       // <시작> … <끝> 으로 싼 조각 번호
    const p = fill(bert, ids, 4);                        // 4번 자리를 가렸을 때 조각마다의 확률
    best(p, 5)                                           // 높은 것부터 다섯
    nudge(bert, ids, 4, 6, p).by                         // 6번 조각이 그 답에 준 영향 (0~1). 글 하나를 다 재려면 조각 수만큼 불러야 한다
    ahead(gpt, ids, 4)                                   // 같은 자리를 앞만 보고 맞히는 이야기 GPT 의 확률

  글을 상자로 늘어놓고 빈칸과 줄을 그리는 그림은 Blank.svelte, 앞뒤를 보며 읽는 셈만 쓰려면 encoder.ts.
  파이썬에서 이어 가르치려면 story_bert.py 의 read_bert(). 문장 하나를 숫자로 바꾸려면 bert.mean(bert.read(ids).z).
*/
import { unpack, type Packed } from '#kit/nn.ts';
import { argmax, softmax } from '#kit/math.ts';
import { BOS, EOS, MASK, encode, piece, type Gpt } from '../story/model.ts';
import { Encoder, type Read, type ReadOptions } from './encoder.ts';

export { MEASURED } from './measured.ts';

let bert: Promise<Encoder> | undefined;
/** 가중치 파일(약 200KB)은 처음 부를 때 한 번만 받는다. 받다가 끊기면 다음에 부를 때 다시 받는다 */
export const loadBert = (): Promise<Encoder> => (bert ??= import('./bert.json').then((m) => new Encoder(unpack(m.default as unknown as Packed), 4)).catch((e: unknown): never => { bert = undefined; throw e; }));

/** 글을 조각 번호로 바꾸고 <시작> 과 <끝> 으로 싼다. BERT 에는 이것을 넣는다 */
export const wrap = (text: string): number[] => [BOS, ...encode(text), EOS];
/** at 자리를 <가림> 으로 바꾼 것 */
export const hide = (ids: readonly number[], at: number): number[] => ids.map((k, i) => (i === at ? MASK : k));
/** at 자리를 가리고 읽는다. 확률과, 그때 자리마다의 숫자와 본 비율 */
export function look(m: Encoder, ids: readonly number[], at: number, opt?: ReadOptions): Read & { p: number[] } {
	const r = m.read(hide(ids, at), opt);
	return { ...r, p: softmax(Array.from(m.score(r.z, at))) };
}
/** at 자리를 가렸을 때 조각마다의 확률 */
export const fill = (m: Encoder, ids: readonly number[], at: number): number[] => look(m, ids, at, { look: false }).p;
/** 같은 자리를 앞의 조각만 보고 맞히는 이야기 GPT 의 확률 */
export const ahead = (gpt: Gpt, ids: readonly number[], at: number): number[] => softmax(Array.from(gpt.forward(ids.slice(0, at), { last: true, attn: false }).logits[0]));

/** at 에 더해 i 까지 가렸을 때 답이 얼마나 달라지는가. by 는 옮겨 간 확률의 합(0~1), left 는 첫째이던 답에 남은 확률. p 는 at 만 가렸을 때의 확률 */
export function nudge(m: Encoder, ids: readonly number[], at: number, i: number, p: readonly number[]): { by: number; left: number } {
	const q = i === at ? p : fill(m, hide(hide(ids, at), i), at);
	return { by: q.reduce((s, v, k) => s + Math.abs(v - p[k]), 0) / 2, left: q[argmax(p)] };
}

export interface Guess { id: number; text: string; p: number }
/** 높은 것부터 k 개 */
export const best = (p: readonly number[], k = 5): Guess[] => p.map((_, i) => i).sort((a, b) => p[b] - p[a]).slice(0, k).map((id) => ({ id, text: piece(id), p: p[id] }));
