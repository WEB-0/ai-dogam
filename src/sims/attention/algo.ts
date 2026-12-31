/*
  어텐션: 영어 낱말을 하나 쓸 때마다 원문을 읽으며 남긴 숫자 줄을 모두 다시 보고, 지금 필요한 줄을 많이 섞는다.
  모델은 src/worlds/memory/translate.ts. 92번의 16칸 모델과 칸 수가 같고 같은 문장으로 배웠다.
  (한 줄만 보는 모델은 24,000번, 이 모델은 8,000번 고쳐 배웠다. 덜 배우고도 모두 맞힌다)
*/
import { follow, Net, phrases, type Clause, type File, type Kind, type Pair, type Slot } from '../../worlds/memory/translate.ts';
import seq from '../../worlds/memory/seq.json' with { type: 'json' };
import file from '../../worlds/memory/att.json' with { type: 'json' };

const base = seq as unknown as Omit<File, 'net'> & { nets: Record<16, File['net']>; rates: Record<16, number[]>; full: Clause[][] }, own = file as unknown as { net: File['net']; rates: number[] };
/** 92번의 모델(마지막 줄 하나만 보고 쓴다)과 어텐션을 단 모델 */
export const LAST = new Net(base.ko, base.en, base.nets[16]), ALL = new Net(base.ko, base.en, own.net);
export const FULL = base.full;
/** 길이 3–12 마다 제대로 옮긴 낱말의 비율 (배우지 않은 문장 1,000개씩, 3낱말은 124개) */
export const RATES = { last: base.rates[16], all: own.rates };

/** 쓴 낱말 t 가 어떤 말인가. head 는 그 덩어리의 뜻이 담긴 원문 낱말의 자리(모르면 -1) */
export interface Role { kind: Kind; /** 덩어리 안에서 몇 번째 낱말인가, 모두 몇 낱말인가 */ k: number; of: number; head: number }
export function role(words: readonly string[], seen: readonly Slot[], pair: Pair, t: number): Role {
	const list = phrases(words), i = list.findIndex((p) => p.from <= t && t < p.to), p = list[i];
	const home = (q: Slot | undefined) => (q?.want ? pair.at.findIndex((k) => q.want!.from <= k && k < q.want!.to) : -1);
	const s = seen.findIndex((q) => q.got?.from === p.from);
	/* a·an 은 바로 뒤에 오는 말, and 는 앞마디의 끝말(‘–고’)에서 나온다 */
	const head = p.kind === 'a' ? home(seen[s + 1]) : p.kind === 'and' ? pair.ko.findIndex((w) => w.endsWith('고')) : home(seen[s]);
	return { kind: p.kind, k: t - p.from, of: p.to - p.from, head };
}
/** 앞에 쓴 말만으로 정해지는 낱말인가: on 다음의 Sunday, last 다음의 week, in 다음의 the, 마디 첫머리 the 다음의 teacher */
export function sure(words: readonly string[], t: number): boolean {
	const p = phrases(words).find((p) => p.from <= t && t < p.to)!;
	return t > p.from && follow(words.slice(p.from, t)).length === 1;
}
