/*
  안내문을 읽고 답하고, 도구를 부르는 글도 쓰는 작은 언어 모델. 셈은 모두 이 브라우저에서 한다.
  층 3, 머리 4, d 64 인 디코더(가중치 약 14만 5천 개). 머리 둘은 멀든 가깝든 뜻만 보고, 둘은 자리를 회전(RoPE)으로 알려 주고 먼 곳의 점수를 깎아(ALiBi) 가까운 곳을 먼저 본다.
  지어낸 마을의 글을 끝없이 새로 만들어 처음부터 가르쳤다. 학습은 tools/train/lookup.py, 가중치는 8비트로 줄여 담았다. 화면의 마을(village.ts)은 배울 때 쓰지 않았다.
  마지막 층의 첫째 머리는 ‘베껴 쓰는 머리’다. 답에 숫자나 요일을 쓸 때 앞글의 어느 조각을 볼지 배울 때 함께 알려 주었다. t.look 이 그 머리가 본 정도다.

  const t = lm.read(encode('<물음> 도서관은 몇 시에 닫나요?'));   // 글을 읽혀 두고
  lm.write(t, ['<끝>']);                                          // 뒤를 이어 쓰게 한다. t.ids, t.look, t.sure 에 결과가 쌓인다
*/
import { unpack, type Packed, type T } from '#kit/nn.ts';
import file from './lm.json';
import { BOS, idOf } from './tokens.ts';

const BASE = 1000, HEADS = 4;
/** 머리마다, 한 조각 멀어질 때 깎는 점수. 0 인 머리는 자리를 돌리지도 않는다 */
const LEAN = [0, 0, 0.1, 0.6];
interface Layer { ln1: Float32Array[]; q: Float32Array[]; k: Float32Array[]; v: Float32Array[]; o: Float32Array[]; ln2: Float32Array[]; up: Float32Array[]; down: Float32Array[] }

/** 지금까지 읽고 쓴 글. 앞에서 셈한 값(키와 값)을 담아 두어 새 조각만 셈한다 */
export interface Text {
	ids: number[];
	/** 다음 조각의 점수 (소프트맥스 전) */
	next: Float32Array;
	/** 이 글에서 모델이 스스로 쓴 조각의 번째들 */
	made: number[];
	/** 모델이 쓴 조각마다 그때의 확률 */
	sure: number[];
	/** 모델이 쓴 조각마다, 그것을 고르기 직전에 베껴 쓰는 머리가 앞의 자리들을 본 정도 */
	look: Float32Array[];
	keys: Float32Array[]; vals: Float32Array[];
}
function norm(x: Float32Array, [g, b]: Float32Array[]): Float32Array {
	const d = x.length, y = new Float32Array(d);
	let u = 0, s = 0;
	for (let i = 0; i < d; i++) u += x[i];
	u /= d;
	for (let i = 0; i < d; i++) s += (x[i] - u) ** 2;
	s = 1 / Math.sqrt(s / d + 1e-5);
	for (let i = 0; i < d; i++) y[i] = (x[i] - u) * s * g[i] + b[i];
	return y;
}
/** y = x·W + b. W 는 [나가는 수 × 들어오는 수]로 뒤집어 두어 한 줄씩 곱해 더한다 */
function lin(x: Float32Array, [w, b]: Float32Array[]): Float32Array {
	const m = x.length, n = b.length, y = new Float32Array(n);
	for (let j = 0, o = 0; j < n; j++) { let s = b[j]; for (let i = 0; i < m; i += 4, o += 4) s += x[i] * w[o] + x[i + 1] * w[o + 1] + x[i + 2] * w[o + 2] + x[i + 3] * w[o + 3]; y[j] = s; }
	return y;
}
function flip(w: Float32Array, a: number, b: number): Float32Array {
	const y = new Float32Array(a * b);
	for (let i = 0; i < a; i++) for (let j = 0; j < b; j++) y[j * a + i] = w[i * b + j];
	return y;
}
export class LM {
	readonly d: number; readonly vocab: number; readonly count: number;
	private wte: Float32Array; private ln: Float32Array[]; private layers: Layer[];
	constructor(w: Record<string, T>, readonly heads = HEADS) {
		[this.vocab, this.d] = w.wte.shape; this.wte = w.wte.data; this.count = Object.values(w).reduce((s, t) => s + t.n, 0);
		const ln = (k: string) => [w[k + '.weight'].data, w[k + '.bias'].data], mat = (k: string) => [flip(w[k + '.w'].data, ...(w[k + '.w'].shape as [number, number])), w[k + '.b'].data];
		this.ln = ln('ln');
		this.layers = Array.from({ length: Object.keys(w).filter((k) => k.endsWith('.q.w')).length }, (_, l) => { const p = `h.${l}.`; return { ln1: ln(p + 'ln1'), q: mat(p + 'q'), k: mat(p + 'k'), v: mat(p + 'v'), o: mat(p + 'o'), ln2: ln(p + 'ln2'), up: mat(p + 'up'), down: mat(p + 'down') }; });
	}
	/** 글을 새로 시작해 ids 를 읽힌다. 맨 앞에는 <시작> 이 저절로 붙는다 */
	read(ids: readonly number[] = []): Text {
		const t: Text = { ids: [], next: new Float32Array(this.vocab), made: [], sure: [], look: [], keys: this.layers.map(() => new Float32Array(64 * this.d)), vals: this.layers.map(() => new Float32Array(64 * this.d)) };
		return this.give(t, [BOS, ...ids]);
	}
	/** 뒤에 글을 더 붙여 읽힌다 (도구가 돌려준 결과처럼) */
	give(t: Text, ids: readonly number[]): Text { ids.forEach((id, i) => this.push(t, id, i === ids.length - 1)); return t; }
	/** 조각 하나를 읽고 다음 조각의 점수를 구한다 */
	private push(t: Text, id: number, score = true) {
		const { d, heads: H } = this, dh = d / H, n = dh / 2, p = t.ids.length, root = Math.sqrt(dh);
		const x = this.wte.slice(id * d, (id + 1) * d);
		const { cos, sin } = (this.angle[p] ??= { cos: Array.from({ length: n }, (_, i) => Math.cos(p * BASE ** (-i / n))), sin: Array.from({ length: n }, (_, i) => Math.sin(p * BASE ** (-i / n))) });
		const turn = (a: Float32Array) => { for (let h = 0; h < d; h += dh) if (LEAN[h / dh]) for (let i = 0; i < n; i++) { const u = a[h + i], v = a[h + n + i]; a[h + i] = u * cos[i] - v * sin[i]; a[h + n + i] = u * sin[i] + v * cos[i]; } return a; };
		this.layers.forEach((w, l) => {
			if (t.keys[l].length < (p + 1) * d) for (const c of [t.keys, t.vals]) { const big = new Float32Array(c[l].length * 2); big.set(c[l]); c[l] = big; }
			const z = norm(x, w.ln1), K = t.keys[l], V = t.vals[l];
			K.set(turn(lin(z, w.k)), p * d); V.set(lin(z, w.v), p * d);
			if (!score && l === this.layers.length - 1) return; // 다음 조각을 물을 자리가 아니면 마지막 층의 나머지는 쓰이지 않는다
			const q = turn(lin(z, w.q)), y = new Float32Array(d);
			for (let h = 0; h < d; h += dh) {
				const a = new Float32Array(p + 1), lean = LEAN[h / dh];
				let top = -Infinity, sum = 0;
				for (let j = 0; j <= p; j++) { let s = 0; for (let i = 0, o = j * d + h; i < dh; i++) s += q[h + i] * K[o + i]; a[j] = s = s / root - lean * (p - j); if (s > top) top = s; }
				for (let j = 0; j <= p; j++) sum += a[j] = Math.exp(a[j] - top);
				for (let j = 0; j <= p; j++) { a[j] /= sum; for (let i = 0, o = j * d + h; i < dh; i++) y[h + i] += a[j] * V[o + i]; }
				if (!h && l === this.layers.length - 1) this.last = a;
			}
			const o = lin(y, w.o); for (let i = 0; i < d; i++) x[i] += o[i];
			const u = lin(norm(x, w.ln2), w.up); for (let i = 0; i < u.length; i++) if (u[i] < 0) u[i] = 0;
			const f = lin(u, w.down); for (let i = 0; i < d; i++) x[i] += f[i];
		});
		t.ids.push(id);
		if (score) { const z = norm(x, this.ln), s = t.next = new Float32Array(this.vocab); for (let k = 0, o = 0; k < this.vocab; k++) { let a = 0; for (let i = 0; i < d; i++) a += z[i] * this.wte[o++]; s[k] = a; } }
	}
	private last: Float32Array = new Float32Array(1);
	private angle: { cos: number[]; sin: number[] }[] = [];
	/** 가장 높은 조각 하나를 골라 이어 쓴다. 고른 조각의 번호를 돌려준다 */
	step(t: Text): number {
		const z = t.next, look = this.last;
		let k = 0, s = 0;
		for (let i = 1; i < z.length; i++) if (z[i] > z[k]) k = i;
		for (let i = 0; i < z.length; i++) s += Math.exp(z[i] - z[k]);
		t.made.push(t.ids.length); t.sure.push(1 / s); t.look.push(look);
		this.push(t, k);
		return k;
	}
	/** 지금까지의 글을 베낀다. 다른 조각을 써 보는 데 쓴다 */
	fork(t: Text): Text { return { ...t, ids: [...t.ids], made: [...t.made], sure: [...t.sure], look: [...t.look], keys: t.keys.map((a) => a.slice()), vals: t.vals.map((a) => a.slice()) }; }
	/** stop 가운데 하나가 나올 때까지 이어 쓴다. 새로 쓴 조각들을 돌려준다 */
	write(t: Text, stop: readonly string[], most = 60): number[] {
		const end = new Set(stop.map(idOf)), from = t.ids.length;
		for (let i = 0; i < most; i++) if (end.has(this.step(t))) break;
		return t.ids.slice(from);
	}
}
/** 점수를 확률로 */
export function odds(z: Float32Array): Float32Array {
	let top = -Infinity, sum = 0;
	for (const v of z) if (v > top) top = v;
	const p = z.map((v) => Math.exp(v - top));
	for (const v of p) sum += v;
	return p.map((v) => v / sum);
}
export const lm = new LM(unpack(file as unknown as Packed));
