/*
  model.ts 의 GPT 를 kit/nn.ts 의 텐서로 적은 것. 값은 같고, 기울기를 구할 수 있다.
  미세 조정, LoRA, 지식 증류처럼 브라우저에서 가중치를 조금 배우게 할 때 쓴다. 빠르기는 model.ts 의 몇 분의 일이다.

  const w = trainable(gpt);                                   // 가중치를 베껴 배우는 값으로
  const loss = nn.crossEntropy(logitsOf(w, ids.slice(0, -1), 4), ids.slice(1));
  loss.backward(); new nn.Adam(Object.values(w), 1e-3).step();
*/
import * as nn from '#kit/nn.ts';
import type { Gpt } from './model.ts';

export type Weights = Record<string, nn.T>;
/** 가중치를 베껴 배울 수 있는 값으로 만든다. only 를 주면 그 이름만 배우고 나머지는 얼려 둔다 */
export const trainable = (m: Gpt, only: (name: string) => boolean = () => true): Weights => Object.fromEntries(Object.entries(m.weights).map(([k, w]) => [k, new nn.T(w.data.slice(), w.shape, only(k))]));

export interface GraphOptions {
	/** 완전연결 층 하나를 바꿔 끼운다. name 은 'h.0.qkv' 처럼, base 는 원래 셈 x·W + b. LoRA 라면 base() 에 x·A·B 를 더해 돌려준다 */
	lin?: (name: string, x: nn.T, base: () => nn.T) => nn.T;
	/** 빈 배열을 주면 층마다 주목 표 [머리, 자리, 자리] 를 담는다 */
	attn?: nn.T[];
}
/** 다음 조각의 점수 [자리, 어휘] */
export function logitsOf(w: Weights, ids: ArrayLike<number>, heads: number, opt: GraphOptions = {}): nn.T {
	const N = ids.length, d = w.wte.shape[1], dh = d / heads, layers = Object.keys(w).filter((k) => k.endsWith('.qkv.w')).length;
	const lin = (name: string, x: nn.T) => { const base = () => nn.add(nn.matmul(x, w[name + '.w']), w[name + '.b']); return opt.lin?.(name, x, base) ?? base(); };
	const ln = (name: string, x: nn.T) => nn.layerNorm(x, w[name + '.weight'], w[name + '.bias']);
	const hide = nn.tensor(Float32Array.from({ length: N * N }, (_, i) => (i % N > Math.floor(i / N) ? -1e9 : 0)), [N, N]);
	const eye = Array.from({ length: d }, (_, i) => i);
	let x = nn.add(nn.rows(w.wte, ids), nn.rows(w.wpe, Array.from({ length: N }, (_, i) => i)));
	for (let l = 0; l < layers; l++) {
		const h = nn.permute(lin(`h.${l}.qkv`, ln(`h.${l}.ln1`, x)), [1, 0]);
		const take = (k: number) => nn.permute(nn.reshape(nn.rows(h, eye.map((i) => k * d + i)), [heads, dh, N]), [0, 2, 1]);
		const q = take(0), k = take(1), v = take(2);
		const a = nn.softmax(nn.add(nn.scale(nn.matmul(q, nn.permute(k, [0, 2, 1])), 1 / Math.sqrt(dh)), hide));
		opt.attn?.push(a);
		x = nn.add(x, lin(`h.${l}.out`, nn.reshape(nn.permute(nn.matmul(a, v), [1, 0, 2]), [N, d])));
		x = nn.add(x, lin(`h.${l}.down`, nn.gelu(lin(`h.${l}.up`, ln(`h.${l}.ln2`, x)))));
	}
	return nn.matmul(ln('ln', x), nn.permute(w.wte, [1, 0]));
}
