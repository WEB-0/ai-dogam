/* 작은 신경망 하나와 그것을 고치는 법. 층 사이는 relu 나 tanh 나 soft(x/(1+|x|). tanh 처럼 휘지만 셈이 훨씬 빠르다), 마지막 층은 그대로 내보낸다.
   한 번에 상태 하나씩 넣어 셈하고, 기울기는 여러 번 더해 두었다가 한꺼번에 고친다(Adam). 어느 브라우저에서나 같은 값이 나온다(exact.ts). */
import type { Rng } from '../../kit/rng.ts';
import { exp, normal } from './exact.ts';

export type Act = 'relu' | 'tanh' | 'soft';
const tanh = (s: number) => { if (s > 18) return 1; if (s < -18) return -1; const e = exp(2 * s); return (e - 1) / (e + 1); };

export class Net {
	readonly size: readonly number[];
	readonly act: Act;
	/** 가중치와 치우침을 층 차례로 이어 붙인 것: 층마다 나가는 칸 하나에 (들어오는 칸 수 + 1)개 */
	readonly p: Float64Array;
	readonly g: Float64Array;
	readonly m: Float64Array; readonly v: Float64Array;
	readonly at: number[] = [];
	/** 층마다 방금 나온 값. a[0] 이 들어간 값, 마지막이 나온 값 */
	readonly a: Float64Array[];
	readonly d: Float64Array[];
	t = 0;
	/** 0.9와 0.999를 t 번 곱한 것 */
	private b1 = 1; private b2 = 1;

	constructor(size: readonly number[], act: Act = 'tanh', r?: Rng, last = 1) {
		this.size = size; this.act = act;
		let n = 0;
		for (let l = 1; l < size.length; l++) { this.at.push(n); n += size[l] * (size[l - 1] + 1); }
		this.p = new Float64Array(n); this.g = new Float64Array(n); this.m = new Float64Array(n); this.v = new Float64Array(n);
		this.a = size.map((k) => new Float64Array(k)); this.d = size.map((k) => new Float64Array(k));
		if (r) for (let l = 1; l < size.length; l++) {
			const I = size[l - 1], sd = Math.sqrt((act === 'relu' ? 2 : 1) / I) * (l === size.length - 1 ? last : 1);
			for (let j = 0, k = this.at[l - 1]; j < size[l]; j++, k++) for (let i = 0; i < I; i++, k++) this.p[k] = sd * normal(r);
		}
	}
	/** x 를 넣었을 때 나오는 값. 돌려준 배열은 다음에 부르면 덮어쓴다 */
	run(x: ArrayLike<number>, from = 0): Float64Array {
		const a = this.a, p = this.p, size = this.size, L = size.length - 1, relu = this.act === 'relu', soft = this.act === 'soft', a0 = a[0];
		for (let i = 0, I = size[0]; i < I; i++) a0[i] = x[from + i];
		for (let l = 1; l <= L; l++) {
			const u = a[l - 1], o = a[l], I = size[l - 1], J = size[l], last = l === L;
			let k = this.at[l - 1];
			for (let j = 0; j < J; j++) {
				let s = 0;
				for (let i = 0; i < I; i++) s += p[k + i] * u[i];
				s += p[k + I]; k += I + 1;
				o[j] = last ? s : relu ? (s > 0 ? s : 0) : soft ? s / (1 + (s < 0 ? -s : s)) : tanh(s);
			}
		}
		return a[L];
	}
	/** 방금 run 한 것에 대해, 나온 값마다의 기울기 d 를 거꾸로 흘려 g 에 더한다. 들어간 값마다의 기울기를 돌려준다 */
	back(d: ArrayLike<number>): Float64Array {
		const a = this.a, p = this.p, g = this.g, size = this.size, D = this.d, L = size.length - 1, relu = this.act === 'relu', soft = this.act === 'soft', dl = D[L];
		for (let j = 0; j < size[L]; j++) dl[j] = d[j];
		for (let l = L; l >= 1; l--) {
			const u = a[l - 1], o = a[l], e = D[l], f = D[l - 1], I = size[l - 1], J = size[l], last = l === L;
			let k = this.at[l - 1];
			f.fill(0);
			for (let j = 0; j < J; j++, k += I + 1) {
				const y = o[j], z = 1 - (y < 0 ? -y : y), q = last ? e[j] : relu ? (y > 0 ? e[j] : 0) : soft ? e[j] * z * z : e[j] * (1 - y * y);
				if (q === 0) continue;
				for (let i = 0; i < I; i++) { g[k + i] += q * u[i]; f[i] += q * p[k + i]; }
				g[k + I] += q;
			}
		}
		return D[0];
	}
	/** 모아 둔 기울기로 한 번 고치고 비운다(Adam). 기울기 전체의 길이가 most 를 넘으면 그만큼으로 줄여서 쓴다 */
	adam(lr: number, most = Infinity) {
		const p = this.p, g = this.g, m = this.m, v = this.v, c1 = 1 - (this.b1 *= 0.9), c2 = 1 - (this.b2 *= 0.999);
		this.t++;
		let k = 1;
		if (most < Infinity) { let s = 0; for (let i = 0; i < g.length; i++) s += g[i] * g[i]; s = Math.sqrt(s); if (s > most) k = most / s; }
		for (let i = 0; i < p.length; i++) {
			const q = g[i] * k;
			m[i] = 0.9 * m[i] + 0.1 * q; v[i] = 0.999 * v[i] + 0.001 * q * q;
			p[i] -= (lr * (m[i] / c1)) / (Math.sqrt(v[i] / c2) + 1e-8);
			g[i] = 0;
		}
	}
	/** 다른 신경망의 값을 그대로 베낀다. mix < 1 이면 그만큼만 다가간다 */
	copy(o: Net, mix = 1) { const p = this.p, q = o.p; for (let i = 0; i < p.length; i++) p[i] += mix * (q[i] - p[i]); }
}
