/*
  신경망이 이끄는 트리 탐색 (알파제로). 몬테카를로 트리 탐색과 두 군데가 다르다.
    어디부터 볼지   덤에 신경망의 첫 느낌을 곱한다
    결과를 어떻게 알지  끝까지 아무렇게나 두는 대신 신경망의 판세 짐작을 쓴다
*/
import { CELLS, four, landing, open, W, type Pos } from './four.ts';
import { look, type Net } from './net.ts';

export const C_PUCT = 1.5;
export class Guided {
	readonly net: Net; readonly root: Pos;
	size = 1; games = 0;
	kid: Int32Array; up: Int32Array; col: Int8Array; visits: Int32Array;
	/** 이 마디로 온 쪽이 얻은 값의 합 (−1…1) */
	sum: Float64Array;
	/** 이 마디로 가고 싶던 첫 느낌 */
	prior: Float32Array;
	me: Int32Array; op: Int32Array; n: Uint8Array;
	/** 뿌리에서 신경망이 말한 첫 느낌과 판세 */
	first: number[]; guess: number;
	private p = new Float32Array(W);

	/** cap 은 많아야 몇 번 탐색할지. shake 는 뿌리의 첫 느낌을 흔드는 함수 (학습할 때만 쓴다) */
	constructor(net: Net, root: Pos, cap: number, shake?: (p: number[]) => number[]) {
		this.net = net; this.root = root;
		const m = (cap + 1) * W + 1;
		this.kid = new Int32Array(m); this.up = new Int32Array(m).fill(-1); this.col = new Int8Array(m).fill(-1);
		this.visits = new Int32Array(m); this.sum = new Float64Array(m); this.prior = new Float32Array(m);
		this.me = new Int32Array(m); this.op = new Int32Array(m); this.n = new Uint8Array(m);
		this.me[0] = root.me; this.op[0] = root.op; this.n[0] = root.n;
		this.guess = this.expand(0);
		this.first = Array.from(this.p);
		if (shake && this.kid[0]) { const q = shake(this.first); for (let j = 1; j < this.size; j++) this.prior[j] = q[this.col[j]]; }
	}
	/** 자식을 모두 붙이고 첫 느낌을 적는다. 이제 둘 쪽에서 본 판세를 돌려준다 */
	private expand(i: number): number {
		const me = this.me[i], op = this.op[i], n = this.n[i];
		if (four(op)) return -1;
		if (n === CELLS) return 0;
		const v = look(this.net, { me, op, n }, this.p), all = me | op;
		this.kid[i] = this.size;
		for (let c = 0; c < W; c++) if (open(all, c)) {
			const j = this.size++;
			this.up[j] = i; this.col[j] = c; this.prior[j] = this.p[c];
			this.me[j] = op; this.op[j] = me | landing(all, c); this.n[j] = n + 1;
		}
		return v;
	}
	run(n: number): this {
		const { kid, up, visits, sum, prior } = this;
		for (; this.games < n; this.games++) {
			let i = 0;
			while (kid[i]) {
				const root = Math.sqrt(visits[i] + 1);
				let b = 0, top = -Infinity;
				for (let j = kid[i]; up[j] === i; j++) { const v = visits[j], s = (v ? sum[j] / v : 0) + (C_PUCT * prior[j] * root) / (1 + v); if (s > top) { top = s; b = j; } }
				i = b;
			}
			let v = -this.expand(i); // 이 마디로 온 쪽에서 본 값
			for (; i >= 0; i = up[i]) { visits[i]++; sum[i] += v; v = -v; }
		}
		return this;
	}
	/** 열마다 시험한 비율. 탐색이 고친 답 */
	share(): number[] {
		const out = new Array<number>(W).fill(0); let s = 0;
		for (let j = this.kid[0]; j && this.up[j] === 0; j++) { out[this.col[j]] = this.visits[j]; s += this.visits[j]; }
		return s ? out.map((v) => v / s) : this.first.slice();
	}
	/** 탐색을 거친 뒤의 판세 (이제 둘 쪽에서 본 값) */
	value(): number { return this.visits[0] ? -this.sum[0] / this.visits[0] : this.guess; }
	pick(): number { const s = this.share(); let b = 0; for (let c = 1; c < W; c++) if (s[c] > s[b]) b = c; return b; }
}
