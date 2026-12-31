/* 깊은 신경망을 가르치고, 층마다 무슨 값이 흐르는지 들여다본다.
     const L = new Lesson(spec, 0.03);        // 그림 200장, 한 번에 20장씩, 경사하강법
     L.step();                                // 한 번 고친다. L.fixed 고친 횟수, L.right 맞힌 그림 수, L.broken 숫자가 넘쳐 멈춤
     const seen = look(L.net, ids);           // 그림 ids 를 넣어 층마다의 값(seen.h)과 돌아온 탓의 크기(seen.g)를 얻는다
     columns(seen, spec.act)                  // view.ts. Layers.svelte 가 그릴 수 있게 바꾼다
   열 층이면 step 은 1–3ms, look 은 40장에 4–8ms 걸린다. 화면에서는 Runner 한 번에 6ms 안쪽으로 나누어 돌린다. */
import * as nn from '#kit/nn.ts';
import { argmax } from '#kit/math.ts';
import { rng, type Rng } from '#kit/rng.ts';
import { N, X, Y } from './digits.ts';
import { CELLS, Deep, type Spec } from './net.ts';

const pick = (from: Float32Array, ids: readonly number[]) => {
	const d = new Float32Array(ids.length * CELLS);
	ids.forEach((id, i) => d.set(from.subarray(id * CELLS, (id + 1) * CELLS), i * CELLS));
	return nn.tensor(d, [ids.length, CELLS]);
};
/** 제곱평균제곱근. 값이 0에서 보통 얼마나 떨어져 있는가 */
export const rms = (a: ArrayLike<number>) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * a[i]; return Math.sqrt(s / a.length); };

export interface Look {
	/** 층마다 내보낸 값. 그림마다 64개씩 이어져 있다 */
	h: Float32Array[];
	/** 층마다 되돌아온 기울기의 크기 (제곱평균제곱근) */
	g: number[];
	/** 그림마다 숫자 0…9 의 점수 */
	logits: Float32Array;
}
/**
 * ids 의 그림을 batch 장씩 넣어 층마다 어떤 값이 나오고 기울기가 얼마나 되돌아오는지 본다. 신경망은 바뀌지 않는다.
 * back=false 면 기울기는 구하지 않는다
 */
export function look(net: Deep, ids: readonly number[], { batch = ids.length, back = true, use = 'peek' as 'peek' | 'stat', gone }: { batch?: number; back?: boolean; use?: 'peek' | 'stat'; gone?: ReadonlySet<number> } = {}): Look {
	const L = net.spec.depth, h = Array.from({ length: L }, () => new Float32Array(ids.length * CELLS)), sq = new Array<number>(L).fill(0), logits = new Float32Array(ids.length * 10);
	net.freeze(true);
	for (let s = 0; s < ids.length; s += batch) {
		const part = ids.slice(s, s + batch), p = net.forward(pick(X, part), use, gone);
		p.h.forEach((t, l) => h[l].set(t.data, s * CELLS));
		logits.set(p.logits.data, s * 10);
		if (back) { nn.crossEntropy(p.logits, part.map((i) => Y[i])).backward(); p.h.forEach((t, l) => { if (t.grad) for (const v of t.grad) sq[l] += v * v; }); }
	}
	net.freeze(false);
	return { h, g: sq.map((v) => Math.sqrt(v / (ids.length * CELLS))), logits };
}

/** 그림 200장을 섞어 batch 장씩 넣으며 고친다. 학습률은 한 번에 넣는 수에 맞춰 바꾼다 */
export class Lesson {
	net: Deep;
	/** 지금까지 넣은 그림의 수 */
	seen = 0;
	/** 숫자가 계산할 수 없을 만큼 커졌다 */
	broken = false;
	/** 그림마다, 가장 최근에 넣었을 때 맞혔으면 1 */
	#ok: Uint8Array | null = null;
	#opt: nn.SGD; #r: Rng; #order: number[]; #at = 0;
	constructor(spec: Spec, lr: number, public batch = 20) {
		this.net = new Deep(spec);
		this.#opt = new nn.SGD(this.net.params, (lr * batch) / 20);
		this.#r = rng(spec.seed + 100);
		this.#order = this.#r.shuffle(Array.from({ length: N }, (_, i) => i));
	}
	/** 다 고친 횟수. 숫자가 넘쳐 고치지 못한 차례는 세지 않는다 */
	fixed = 0;
	/** 그림 200장 가운데, 가장 최근에 넣었을 때 맞힌 것의 수. 배우는 동안 따로 재지 않아도 되고, 끝난 뒤의 수는 test() 로 잰다 */
	get right() { let s = 0; for (const v of (this.#ok ??= marks(this.net, X, Y))) s += v; return s; }
	/** 한 번 고친다. 넣은 그림에서 틀린 정도를 돌려준다 */
	step(): number {
		if (this.broken) return NaN;
		if (this.#at + this.batch > N) { this.#order = this.#r.shuffle(this.#order); this.#at = 0; }
		const ids = this.#order.slice(this.#at, (this.#at += this.batch));
		const o = this.net.forward(pick(X, ids)).logits, loss = nn.crossEntropy(o, ids.map((i) => Y[i])), ok = this.#ok;
		if (ok) ids.forEach((id, i) => (ok[id] = argmax(o.data.subarray(i * 10, i * 10 + 10)) === Y[id] ? 1 : 0));
		this.seen += ids.length;
		if (!(loss.item < 1e4)) { this.broken = true; return NaN; }
		loss.backward();
		this.#opt.step();
		this.fixed++;
		return loss.item;
	}
	/** 배운 그림 200장을 모두 넣어 본다. 배치 정규화는 모아 둔 평균과 분산을 쓴다 */
	test(gone?: ReadonlySet<number>) { return exam(this.net, X, Y, gone); }
}
/** 그림마다 맞히면 1, 틀리면 0. 신경망은 바뀌지 않는다 */
function marks(net: Deep, x: Float32Array, y: ArrayLike<number>): Uint8Array {
	const o = net.forward(nn.tensor(x, [y.length, CELLS]), 'peek').logits.data;
	return Uint8Array.from(y, (k, i) => (argmax(o.subarray(i * 10, i * 10 + 10)) === k ? 1 : 0));
}
/** 그림을 모두 넣어 틀린 정도와 맞힌 수를 잰다 */
export function exam(net: Deep, x: Float32Array, y: ArrayLike<number>, gone?: ReadonlySet<number>): { loss: number; right: number } {
	const n = y.length, o = net.forward(nn.tensor(x, [n, CELLS]), 'stat', gone).logits;
	let right = 0;
	for (let i = 0; i < n; i++) if (argmax(o.data.subarray(i * 10, i * 10 + 10)) === y[i]) right++;
	return { loss: nn.crossEntropy(o, y).item, right };
}
