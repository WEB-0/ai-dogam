/*
  맘바: 낱말마다 얼마나 써넣을지 고르는 상태 공간 모델. 이야기와 묻는 법은 90·91번과 같고(src/worlds/memory), 가중치는 tools/train/memory.py 가 배웠다.

    const m = new Mamba(packed as Packed);
    const plan = m.plan(lines);     // 낱말마다의 써넣는 비율 write 와 새 내용 fresh. 기억을 보지 않으므로 모든 낱말의 것이 한꺼번에 나온다
    const steps = m.run(plan);      // 차례로 읽기: h ← (1 − write)·h + write·fresh. 90·91번의 Step 과 모양이 같다. m.read(lines) 는 둘을 한 번에
    merge(plan)                     // 한꺼번에 읽기: [합친 횟수][낱말] → 기억 24칸. 마지막 것이 read 의 h 와 같다
    longer(tale(16), 16)            // 그 이야기에 이어지는 120문장짜리 이야기

  맘바 논문(arXiv 2312.00752)의 정리 1 에 나오는 가장 작은 꼴이다. 칸마다 상태 하나, A = −1 이면
  e^(−Δ) 가 남기는 비율이고, Δ = softplus(z) 라서 써넣는 비율 1 − e^(−Δ) 는 σ(z) 와 같다.
*/
import { unpack, type Packed } from '../../kit/nn.ts';
import { sigmoid, softmax } from '../../kit/math.ts';
import { rng } from '../../kit/rng.ts';
import type { Reads, Step } from '../../worlds/memory/cells.ts';
import { ID, move, PEOPLE, PLACES, SCENES, truth, type Line } from '../../worlds/memory/tale.ts';

/** 낱말 하나가 기억에 하는 일 */
export interface Word { /** 써넣는 비율 0…1 */ write: Float64Array; /** 새 내용 */ fresh: Float64Array }

export class Mamba implements Reads {
	readonly n: number;
	/** 낱말마다 미리 곱해 둔 I·x + Ib */
	#x: Float64Array[]; #look: number; #w: Record<string, Float64Array>; #full: number;
	/** full: 띠에 가장 짙게 칠할 기억의 크기. 이야기 200편에서 잰 크기의 99%가 이 안에 든다(맘바 20, 고르지 않는 기계 8) */
	constructor(p: Packed, full = 20) {
		const w = unpack(p), [V, E] = w.emb.shape, n = (this.n = w.D.shape[0]); this.#full = full;
		this.#w = Object.fromEntries(Object.entries(w).map(([k, t]) => [k, Float64Array.from(t.data)])); this.#look = w.K.shape[0];
		this.#x = Array.from({ length: V }, (_, v) => { const z = this.#w.Ib.slice(); for (let e = 0; e < E; e++) for (let j = 0; j < n; j++) z[j] += this.#w.emb[v * E + e] * this.#w.I[e * n + j]; return z; });
	}
	#mul(u: Float64Array, W: Float64Array, b: Float64Array): Float64Array {
		const m = b.length, o = b.slice();
		for (let i = 0; i < u.length; i++) for (let j = 0; j < m; j++) o[j] += u[i] * W[i * m + j];
		return o;
	}
	plan(lines: readonly Line[]): Word[] {
		const { n } = this, w = this.#w, x = lines.flatMap((l) => l.words.map((s) => this.#x[ID.get(s)!]));
		return x.map((_, i) => {
			const u = new Float64Array(n);
			for (let k = 0; k < this.#look && k <= i; k++) for (let j = 0; j < n; j++) u[j] += x[i - k][j] * w.K[k * n + j]; // 지금 낱말과 바로 앞 낱말 둘을 섞는다
			for (let j = 0; j < n; j++) u[j] *= sigmoid(u[j]);
			return { write: this.#mul(u, w.D, w.Db).map(sigmoid), fresh: this.#mul(u, w.B, w.Bb) };
		});
	}
	/** 띠에 칠하는 값 −1…1. 크기의 제곱근에 맞춰, 작은 값도 보이고 큰 값이 옅어지는 것도 보이게 한다 */
	shade(h: Float64Array): Float64Array { return h.map((v) => Math.sign(v) * Math.min(1, Math.sqrt(Math.abs(v) / this.#full))); }
	run(plan: readonly Word[]): Step[] {
		let h = new Float64Array(this.n);
		return plan.map(({ write, fresh }) => { const old = h; h = old.map((v, j) => (1 - write[j]) * v + write[j] * fresh[j]); return { mem: this.shade(h), out: h, write, fresh, keep: write.map((g) => 1 - g) }; });
	}
	read(lines: readonly Line[]): Step[] { return this.run(this.plan(lines)); }
	answer(s: Pick<Step, 'out'>): number[][] {
		const M = PLACES.length, z = this.#mul(s.out, this.#w.U, this.#w.c);
		return PEOPLE.map((_, p) => softmax(Array.from(z.subarray(p * M, (p + 1) * M))));
	}
}

/**
 * 한꺼번에 읽기. 낱말 하나의 일은 ‘a배로 남기고 b를 더한다’이고, 이런 일 둘을 잇달아 하는 것은 하나로 합칠 수 있다: a = a₂a₁, b = a₂b₁ + b₂.
 * 낱말마다 바로 앞 것과 합치고, 다음에는 둘 앞, 넷 앞, 여덟 앞의 것과 합친다. r번 합치면 낱말마다 자기까지 2^r 낱말을 읽은 기억이 된다.
 */
export function merge(plan: readonly Word[]): Float64Array[][] {
	let a = plan.map((w) => w.write.map((g) => 1 - g)), b = plan.map((w) => w.write.map((g, j) => g * w.fresh[j]));
	const out = [b];
	for (let s = 1; s < plan.length; s *= 2) {
		const A = a, B = b;
		b = B.map((v, i) => (i < s ? v : v.map((x, j) => A[i][j] * B[i - s][j] + x)));
		a = A.map((v, i) => (i < s ? v : v.map((x, j) => x * A[i - s][j])));
		out.push(b);
	}
	return out;
}
/** 낱말 n개를 한꺼번에 읽을 때 합치는 횟수: 두 배씩 늘려 n을 덮을 때까지 */
export const rounds = (n: number) => Math.ceil(Math.log2(n));
/** 셀프 어텐션이 낱말마다 자기와 앞의 낱말을 모두 볼 때 견주는 짝의 수 1 + 2 + … + n */
export const pairs = (n: number) => (n * (n + 1)) / 2;

export const LONG = 120;
/** 짧은 이야기에 이어지는 긴 이야기. 뒤에서도 민수는 움직이지 않는다. 있던 곳으로 다시 가지 않고, 같은 풍경이 잇달아 나오지 않는다 */
export function longer(lines: readonly Line[], seed: number, n = LONG): Line[] {
	const r = rng(1000 + seed), out = lines.slice(), at = truth(lines, lines.length - 1);
	let last: Line['words'] | null = null;
	while (out.length < n) {
		if (r.next() < 0.45) { let s = r.pick(SCENES); while (s === last) s = r.pick(SCENES); last = s; out.push({ words: s, who: -1, to: -1 }); continue; }
		const who = 1 + r.int(2); let to = r.int(PLACES.length); while (to === at[who]) to = r.int(PLACES.length);
		at[who] = to; out.push(move(who, to));
	}
	return out;
}
/** 첫 문장이 끝났을 때의 기억이 문장 t 를 읽은 뒤 몇 배로 남았나. 칸 from…to−1 의 평균 */
export function left(plan: readonly Word[], t: number, from: number, to: number): number {
	let s = 0;
	for (let j = from; j < to; j++) { let k = 1; for (let i = 3; i < 3 * (t + 1); i++) k *= 1 - plan[i].write[j]; s += k; }
	return s / (to - from);
}
