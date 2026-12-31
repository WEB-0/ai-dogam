/*
  글자 조각 3천여 개의 벡터(64차원). 낱말 벡터는 조각 벡터를 모두 더한 것과 방향이 같다. 그래서 처음 보는 낱말도 조각만 있으면 벡터를 만들 수 있다.
  파일이 300KB쯤 되므로 화면에서는 await import('…/pieces.ts') 로 필요할 때 부른다. 출처와 라이선스는 words.ts 와 같다. 만드는 법은 tools/train/words.py

  - 표에는 words.ts 의 낱말과 UNSEEN 의 낱말을 나눈 조각만 있다. 다른 낱말을 넣으면 없는 조각이 생기고, 있는 조각만으로 셈한다(missing 으로 알려 준다).
  - 목록에 있는 낱말은 <고양이> 처럼 낱말 전체도 조각 하나로 친다. 원래 방식이 그렇다. 목록에 없는 말은 두 글자·세 글자 조각만 쓴다.
*/
import { unpack, type Packed } from '#kit/nn.ts';
import { ngrams, type Piece } from './ngrams.ts';
import file from './pieces.json';
import { DIM, vec, type Ref } from './words.ts';

const M = unpack({ vec: file.vec } as unknown as Packed).vec.data;
const AT = new Map((file.grams as string[]).map((g, i) => [g, i]));

/** 목록(WORDS)에 없는 말. 조각이 모두 표에 있어 제대로 셈할 수 있다. 가까운 낱말을 찾아 보면 어떤 것은 뜻을 맞히고 어떤 것은 생김새에 속는다 */
export const UNSEEN: readonly { w: string; kind: '합친 말' | '조사나 어미가 붙은 말' | '틀리게 쓴 말' | '생김새에 속는 말' }[] = (file.unseen as [string, never][]).map(([w, kind]) => ({ w, kind }));

/** 조각 하나의 벡터. 표에 없으면 undefined. 길이는 1이 아니다. 길수록 낱말의 방향을 세게 끌어당긴다. piece('<강') */
export function piece(text: string): Float32Array | undefined { const i = AT.get(text); return i === undefined ? undefined : M.slice(i * DIM, (i + 1) * DIM); }

export interface Built {
	/** 조각을 모두 더해 길이를 1로 맞춘 벡터. nearest(vec) 에 넣는다. 아는 조각이 하나도 없으면 모두 0 */ vec: Float32Array;
	/** 더한 조각. 낱말 전체인 조각은 whole 이 true */ parts: (Piece & { vec: Float32Array; whole: boolean })[];
	/** 표에 없어 빠진 조각 */ missing: string[];
	/** 길이를 맞추기 전, 더한 벡터의 길이 */ length: number;
}
/** 낱말을 조각으로 나누고 조각 벡터를 더해 벡터를 만든다 */
export function build(word: string): Built {
	const w = word.trim(), all = [{ text: `<${w}>`, n: [...w].length + 2, at: 0, whole: true }, ...ngrams(w).map((p) => ({ ...p, whole: false }))];
	const parts: Built['parts'] = [], missing: string[] = [], sum = new Float32Array(DIM);
	for (const p of all) { const v = piece(p.text); if (v) { parts.push({ ...p, vec: v }); for (let d = 0; d < DIM; d++) sum[d] += v[d]; } else if (!p.whole) missing.push(p.text); }
	const length = Math.sqrt(sum.reduce((s, x) => s + x * x, 0));
	return { vec: sum.map((x) => x / (length || 1)), parts, missing, length };
}
/** 만든 벡터가 낱말 target 과 가까운 까닭을 조각마다 나눈다. amount 를 모두 더하면 두 벡터의 코사인이 된다. why(build('떡뽁이'), '거북이') → 이> 가 가장 크다 */
export function why(b: Built, target: Ref): { text: string; amount: number }[] {
	const t = vec(target);
	return b.parts.map((p) => { let s = 0; for (let d = 0; d < DIM; d++) s += p.vec[d] * t[d]; return { text: p.text, amount: s / (b.length || 1) }; }).sort((x, y) => y.amount - x.amount);
}
