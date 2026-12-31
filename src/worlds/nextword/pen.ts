/* 이야기 GPT 로 글을 한 조각씩 이어 쓸 때 쓰는 것. 158 GPT 와 159 샘플링이 함께 쓴다 */
import { softmax } from '#kit/math.ts';
import { BOS, MASK, PAD, UNK, type Cache, type Gpt } from '../story/model.ts';

/* <시작>, <모름> 같은 표시는 글에 쓰지 않으므로 뽑히지 않게 한다. 다 배운 모델에서는 어차피 확률이 0에 가깝다 */
function chances(z: Float32Array): number[] { for (const k of [PAD, UNK, BOS, MASK]) z[k] = -Infinity; return softmax(z); }
/** 글 한 줄을 이어 쓰는 연필. 앞에서 계산한 것을 남겨 두고 새로 붙은 조각만 계산한다 */
export class Pen {
	private cache: Cache;
	constructor(readonly gpt: Gpt) { this.cache = gpt.cache(); }
	/** ids 다음에 올 조각의 확률 */
	next(ids: readonly number[]): number[] {
		let n = 0;
		while (n < this.cache.n && n < ids.length - 1 && this.cache.ids[n] === ids[n]) n++;
		this.cache.cut(n);
		return chances(this.gpt.forward(ids.slice(n), { cache: this.cache, last: true, attn: false }).logits[0]);
	}
	/** 마지막 두 조각만 보여 주었을 때의 확률 */
	near(ids: readonly number[]): number[] { return chances(this.gpt.forward(ids.slice(-2), { last: true, attn: false }).logits[0]); }
}
