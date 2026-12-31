/*
  몬테카를로 트리 탐색(UCT). 모의 대국 한 판은 네 단계로 이루어진다.
    1 고르기            뿌리에서 점수가 가장 높은 가지를 따라 내려간다
    2 가지 뻗기          아직 안 둬 본 수 하나를 골라 마디를 새로 붙인다
    3 끝까지 아무렇게나 두기  거기서부터 판이 끝날 때까지 둘 다 아무 데나 둔다
    4 되돌려 적기        결과를 지나온 마디마다 적는다
  grow() 가 1–3, settle() 이 4 를 한다. 빨리 돌릴 때나 천천히 보여 줄 때나 같은 함수를 쓴다.
*/
import { rng, type Rng } from '../../kit/rng.ts';
import { CELLS, four, landing, open, W, type Pos } from './four.ts';

export class Uct {
	readonly root: Pos;
	/** 덤의 크기 c. 0이면 지금까지 승률이 좋은 쪽만 본다 */
	readonly c: number;
	/** 지금까지 둔 모의 대국의 수 */
	games = 0;
	/** 마디의 수. 0번이 뿌리 */
	size = 1;
	/** 마디 i 에서 열 c 로 간 마디의 번호는 kid[i·W + c]. 없으면 0 */
	kid: Int32Array;
	up: Int32Array;
	/** 이 마디로 올 때 둔 열 */
	col: Int8Array;
	visits: Int32Array;
	/** 뿌리에서 둘 쪽이 얻은 점수의 합. 이기면 1, 비기면 0.5, 지면 0 */
	won: Float64Array;
	me: Int32Array; op: Int32Array; n: Uint8Array;

	/* 방금 둔 모의 대국 */
	/** 고르기가 멈춘 마디 */
	stop = 0;
	/** 새로 붙인 마디. 이미 끝난 판이라 붙이지 못했으면 −1 */
	fresh = -1;
	/** 아무렇게나 둔 열들 */
	loose = new Int8Array(CELLS); looseN = 0;
	result = 0;
	private r: Rng;

	constructor(root: Pos, seed: number, cap: number, c = Math.SQRT2) {
		this.root = root; this.c = c; this.r = rng(seed);
		const m = cap + 2;
		this.kid = new Int32Array(m * W); this.up = new Int32Array(m).fill(-1); this.col = new Int8Array(m).fill(-1);
		this.visits = new Int32Array(m); this.won = new Float64Array(m);
		this.me = new Int32Array(m); this.op = new Int32Array(m); this.n = new Uint8Array(m);
		this.me[0] = root.me; this.op[0] = root.op; this.n[0] = root.n;
	}
	/** 뿌리에서 둘 쪽이 이 마디에서도 둘 차례인가 */
	mine(i: number) { return ((this.n[i] - this.root.n) & 1) === 0; }
	/** 뿌리에서 둘 쪽이 본 승률 */
	rate(i: number) { return this.visits[i] ? this.won[i] / this.visits[i] : 0; }
	/** 부모 마디에서 이 마디를 고를 때 쓰는 두 값: 둘 쪽이 본 승률과, 덜 본 자리에 얹는 덤 */
	score(i: number): { rate: number; extra: number } {
		const p = this.up[i], q = this.rate(i);
		return { rate: this.mine(p) ? q : 1 - q, extra: this.c * Math.sqrt(Math.log(this.visits[p]) / this.visits[i]) };
	}
	/** 이 마디에서 점수가 가장 높은 자식. 자식이 모두 한 번은 가 본 뒤에만 부른다 */
	best(i: number): number {
		const { kid, visits, won, c } = this, mine = this.mine(i), ln = Math.log(visits[i]);
		let b = 0, top = -1;
		for (let k = i * W, e = k + W; k < e; k++) {
			const j = kid[k]; if (!j) continue;
			const v = visits[j], q = won[j] / v, s = (mine ? q : 1 - q) + c * Math.sqrt(ln / v);
			if (s > top) { top = s; b = j; }
		}
		return b;
	}
	/** 1–3단계. 아직 적지는 않는다 */
	grow(): void {
		const { kid, r } = this;
		let i = 0;
		for (;;) {
			const all = this.me[i] | this.op[i];
			this.stop = i; this.fresh = -1; this.looseN = 0;
			if (four(this.op[i])) { this.result = this.mine(i) ? 0 : 1; return; }
			if (this.n[i] === CELLS) { this.result = 0.5; return; }
			let m = 0;
			for (let c = 0; c < W; c++) if (!kid[i * W + c] && open(all, c)) m++;
			if (m) { // 안 둬 본 수가 있다
				let k = Math.floor(r.next() * m), c = 0;
				for (; ; c++) if (!kid[i * W + c] && open(all, c) && k-- === 0) break;
				const j = this.size++;
				kid[i * W + c] = j; this.up[j] = i; this.col[j] = c;
				this.me[j] = this.op[i]; this.op[j] = this.me[i] | landing(all, c); this.n[j] = this.n[i] + 1;
				this.fresh = j;
				this.finish(j);
				return;
			}
			i = this.best(i);
		}
	}
	/** 마디 j 의 판에서 끝까지 아무렇게나 둔다 */
	private finish(j: number) {
		const { r, loose } = this;
		let me = this.me[j], op = this.op[j], n = this.n[j], mine = this.mine(j);
		for (;;) {
			if (four(op)) { this.result = mine ? 0 : 1; return; }
			if (n === CELLS) { this.result = 0.5; return; }
			const all = me | op;
			let m = 0, c = 0;
			for (let k = 0; k < W; k++) if (open(all, k)) m++;
			let k = Math.floor(r.next() * m);
			for (; ; c++) if (open(all, c) && k-- === 0) break;
			loose[this.looseN++] = c;
			const next = me | landing(all, c);
			me = op; op = next; n++; mine = !mine;
		}
	}
	/** 4단계 */
	settle(): void {
		for (let i = this.fresh < 0 ? this.stop : this.fresh; i >= 0; i = this.up[i]) { this.visits[i]++; this.won[i] += this.result; }
		this.games++;
	}
	/** 모의 대국을 모두 n판이 될 때까지 둔다 */
	run(n: number): this { while (this.games < n) { this.grow(); this.settle(); } return this; }
	/** 열마다 [시험한 횟수, 승률] */
	table(): { visits: number; rate: number }[] {
		return Array.from({ length: W }, (_, c) => { const j = this.kid[c]; return j ? { visits: this.visits[j], rate: this.rate(j) } : { visits: 0, rate: 0 }; });
	}
	/** 고른 열. 가장 많이 시험한 자리이고, 같으면 승률이 높은 쪽 */
	pick(): number {
		let b = -1, bv = -1, bq = -1;
		for (let c = 0; c < W; c++) { const j = this.kid[c]; if (!j) continue; const v = this.visits[j], q = this.rate(j); if (v > bv || (v === bv && q > bq)) { b = c; bv = v; bq = q; } }
		return b;
	}
	/** 뿌리에서 마디 i 까지 지나온 마디들 */
	path(i: number): number[] { const out: number[] = []; for (; i >= 0; i = this.up[i]) out.unshift(i); return out; }
}
