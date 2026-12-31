/*
  완전 탐색. 판이 작아서 끝까지 다 읽을 수 있다. 다른 방법이 고른 수가 맞는지 견줄 ‘정답’으로 쓴다.
  네가맥스에 알파베타 가지치기와 ‘이미 본 판 기억하기’를 더했다.
*/
import { CELLS, four, landing, open, play, W, type Pos } from './four.ts';

export type Verdict = -1 | 0 | 1;
/** 가운데 열이 대개 좋은 수라 먼저 본다. 순서는 답을 바꾸지 않고 시간만 줄인다 */
const ORDER = [2, 1, 3, 0, 4];
const BITS = 18, SIZE = 1 << BITS;
const keys = new Int32Array(SIZE).fill(-1), vals = new Int8Array(SIZE);

function search(me: number, op: number, n: number, lo: number, hi: number): number {
	const all = me | op;
	for (const c of ORDER) if (open(all, c) && four(me | landing(all, c))) return 1; // 바로 이기는 수
	if (n >= CELLS - 1) return 0;
	/* me + all 은 판마다 다르다. 열의 높이가 h 이면 그 열의 값은 2^h − 1 이상 2^(h+1) − 2 이하다 */
	const k = me + all, at = Math.imul(k, 0x9e3779b1) >>> (32 - BITS);
	if (keys[at] === k) {
		const v = vals[at] >> 2, kind = vals[at] & 3; // 0 정확한 값, 1 이 값 이하, 2 이 값 이상
		if (kind === 0) return v;
		if (kind === 1) hi = Math.min(hi, v); else lo = Math.max(lo, v);
		if (lo >= hi) return v;
	}
	let best = -1, a = lo;
	for (const c of ORDER) if (open(all, c)) {
		const v = -search(op, me | landing(all, c), n + 1, -hi, -a);
		if (v > best) best = v;
		if (best > a) a = best;
		if (a >= hi) break;
	}
	keys[at] = k; vals[at] = best * 4 + (best <= lo ? 1 : best >= hi ? 2 : 0);
	return best;
}
/** 둘 다 최선을 다했을 때의 결과. 이제 둘 쪽에서 보아 1 이김, 0 비김, −1 짐 */
export function solve(p: Pos): Verdict {
	if (four(p.op)) return -1;
	return (p.n === CELLS ? 0 : search(p.me, p.op, p.n, -1, 1)) as Verdict;
}
/** 열마다, 거기에 두면 끝에 어떻게 되는가. 둘 수 없는 열은 null */
export function verdicts(p: Pos): (Verdict | null)[] {
	return Array.from({ length: W }, (_, c) => (four(p.op) || !open(p.me | p.op, c) ? null : (-solve(play(p, c)) as Verdict)));
}
/** 정답인 열. 가장 좋은 결과를 지키는 수는 모두 정답이다 */
export function rightMoves(p: Pos): number[] {
	const v = verdicts(p), top = Math.max(...v.map((x) => x ?? -2));
	return v.flatMap((x, c) => (x === top ? [c] : []));
}
