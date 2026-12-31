/*
  Seq2Seq: 읽는 쪽이 문장을 숫자 한 줄로 줄이고, 쓰는 쪽은 그 한 줄만 보고 다른 말로 쓴다.
  모델과 문장은 src/worlds/memory/translate.ts 에 있다. 여기에는 이 쪽에서만 하는 일(칸 지우기, 두 문장 섞기)이 있다.
*/
import { Net, phrases, slots, type Clause, type File, type Slot } from '../../worlds/memory/translate.ts';
import type { Part } from '../../worlds/memory/English.svelte';
import file from '../../worlds/memory/seq.json' with { type: 'json' };

export const SIZES = [8, 16, 32] as const;
export type Size = (typeof SIZES)[number];
const data = file as unknown as Omit<File, 'net'> & { nets: Record<Size, File['net']>; rates: Record<Size, number[]>; whole: Record<Size, number[]>; lost: Record<Size, number[]>; kinds: number[]; full: Clause[][] };
export const NETS = Object.fromEntries(SIZES.map((c) => [c, new Net(data.ko, data.en, data.nets[c])])) as Record<Size, Net>;
/** 배울 때 빼 둔 짝으로만 만든 두 마디 문장들. 첫 문장은 맞힌 비율이 평균에 가장 가까운 것 */
export const FULL = data.full;
/** 길이 3–12 마다 제대로 옮긴 낱말의 비율 (배우지 않은 문장 1,000개씩, 3낱말은 124개) */
export const RATES = data.rates;
/** 12낱말 문장에서 갈래마다 틀린 비율: 누가, 했다, 어떤, 무엇, 어디, 언제 */
export const LOST = data.lost;
/** 길이 3–12 마다 만들 수 있는 서로 다른 문장의 수 */
export const KINDS = data.kinds;

/** 지운 칸은 0 으로 */
export const erase = (line: readonly number[], off: ReadonlySet<number>) => line.map((v, i) => (off.has(i) ? 0 : v));
/** 두 줄을 섞는다. t 는 뒤 줄의 몫 */
export const blend = (a: readonly number[], b: readonly number[], t: number) => a.map((v, i) => (1 - t) * v + t * b[i]);

/** 바른 번역과 견준 것을 화면의 덩어리로 */
export const judged = (s: readonly Slot[]): Part[] => s.map((q) => ({ words: q.got?.text.split(' ') ?? [], ok: q.ok, note: q.ok ? undefined : (q.want?.text ?? '없던 말'), right: !!q.want }));
/** 섞은 줄로 쓴 번역의 덩어리가 어느 문장에서 왔나 */
export function origin(got: readonly string[], a: readonly string[], b: readonly string[]): Part[] {
	const A = phrases(a), B = phrases(b);
	return phrases(got).map((p) => {
		const w = p.text.split(' '); if (p.kind === 'a' || p.kind === 'and') return { words: w, ok: true };
		const x = A.some((q) => q.text === p.text), y = B.some((q) => q.text === p.text);
		return { words: w, ok: x || y, note: x && y ? '둘 다' : x ? '위' : y ? '아래' : '없던 말' };
	});
}
