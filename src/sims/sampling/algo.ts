/*
  다음 조각 하나를 뽑는 법. 점수를 온도로 나누어 확률로 바꾸고, 위에서 k개 또는 더해서 p까지만 남긴 뒤 하나를 뽑는다.
  모델은 worlds/story 의 이야기 GPT 를 그대로 쓴다. 여기서 바꾸는 것은 뽑는 법뿐이다.
*/
import type { Rng } from '#kit/rng.ts';
import type { Pen } from '../../worlds/nextword/pen.ts';
import { EOS, piece } from '../../worlds/story/model.ts';

/** k 0 과 p 1 은 거르지 않음 */
export interface How { T: number; k: number; p: number }
/** 한 자리의 점수. order 는 점수가 높은 차례로 놓은 조각 번호, z 는 그 차례의 점수(1등을 0으로 맞췄다) */
export interface Scores { order: Uint16Array; z: Float64Array }

/** 확률에서 점수를 되찾는다. 소프트맥스는 점수에 같은 수를 더해도 같으므로 ln(확률)을 점수로 써도 된다 */
export function rank(q: ArrayLike<number>): Scores {
	const order = Uint16Array.from(q, (_, i) => i).sort((a, b) => q[b] - q[a] || a - b);
	return { order, z: Float64Array.from(order, (i) => Math.log(q[i] / q[order[0]])) };
}
/** 점수를 온도로 나눈 소프트맥스. 온도 0 은 1등을 그대로 고르는 것으로 한다 */
export function soften(z: Float64Array, T: number): Float64Array {
	const w = T > 0 ? z.map((v) => Math.exp(v / T)) : z.map((_, i) => (i ? 0 : 1)), s = w.reduce((a, b) => a + b, 0);
	return w.map((v) => v / s);
}
/** 거르고 나서 남는 개수. 위에서 k개, 또는 큰 것부터 더해 p 에 처음 닿을 때까지 */
export function kept(q: Float64Array, { T, k, p }: How): number {
	if (T <= 0) return 1;
	const top = k > 0 ? Math.min(k, q.length) : q.length;
	if (p >= 1) return top;
	let all = 0, s = 0, n = 0;
	for (let i = 0; i < top; i++) all += q[i];
	while (n < top && s < p * all - 1e-12) s += q[n++];
	return Math.max(1, n);
}
/** 남은 것 가운데 확률대로 하나. 몇 등을 뽑았는지 돌려준다 */
export function draw(s: Scores, how: How, r: Rng): number {
	const q = soften(s.z, how.T);
	return r.weighted(q.subarray(0, kept(q, how)));
}

export interface Line { ids: number[]; /** 조각마다 온도를 걸기 전의 확률 */ p: number[] }
export const LONG = 16;
export const ended = ({ ids }: Line) => ids.length >= LONG || (ids.length > 0 && (ids[ids.length - 1] === EOS || piece(ids[ids.length - 1]) === '.'));
/** 같은 앞말로 여러 줄을 이어 쓴다. 모델의 점수는 뽑는 법과 상관없으므로 한 번 계산한 자리는 적어 두고 다시 쓴다 */
export class Writer {
	private memo = new Map<string, { s: Scores; q: Float64Array }>();
	/** pens 는 줄마다 하나씩. 줄이 갈라져도 앞에서 하던 계산을 이어 간다 */
	constructor(private pens: readonly Pen[], readonly prompt: readonly number[]) {}
	/** 그 자리의 점수와, 온도를 걸기 전의 확률 */
	at(ids: readonly number[], pen = 0) {
		const key = ids.join();
		let m = this.memo.get(key);
		if (!m) { const s = rank(this.pens[pen % this.pens.length].next(ids)); this.memo.set(key, (m = { s, q: soften(s.z, 1) })); }
		return m;
	}
	/** 마침표나 <끝> 이 나올 때까지, 많아야 max 조각을 쓴다 */
	line(r: Rng, how: How, max = LONG, pen = 0): Line {
		const ids = [...this.prompt], out: Line = { ids: [], p: [] };
		while (out.ids.length < max && !ended(out)) {
			const { s, q } = this.at(ids, pen), j = draw(s, how, r), id = s.order[j];
			ids.push(id); out.ids.push(id); out.p.push(q[j]);
		}
		return out;
	}
}
/** 점수를 짧은 글자로 담고 되돌린다. 모델을 받기 전의 첫 화면에 쓴다 (1000분의 1까지) */
export function unzip(order: string, z: string): Scores {
	const u16 = (s: string) => new Uint16Array(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer);
	return { order: u16(order), z: Float64Array.from(u16(z), (v) => (v === 65535 ? -Infinity : -v / 1000)) };
}
