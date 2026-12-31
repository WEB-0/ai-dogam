/*
  자란 나무를 그릴 자리. 마디마다 가로 자리(가지가 차지하는 폭의 한가운데)와 굵기를 정한다.
  폭은 시험한 횟수가 많을수록 넓게 나누되 비례보다는 덜 벌어지게 하고, 굵기는 횟수에 그대로 비례한다.
*/
import { W } from '../../worlds/boardgame/four.ts';
import type { Uct } from '../../worlds/boardgame/uct.ts';

export interface Place {
	/** 마디의 가로 자리 0…1 */
	x: Float32Array;
	/** 부모 쪽 끝에서 이 가지가 시작하는 자리. 부모 굵기의 왼쪽 끝에서 잰 횟수 */
	from: Float32Array;
	depth: Uint8Array;
	/** 뿌리의 어느 열에서 갈라진 가지인가 */
	head: Int8Array;
	/** 열마다 가장 깊은 곳 */
	deep: number[];
}
/** 뿌리에서 갈라진 다섯 가지가 적어도 이만큼은 벌어진다. 이름표가 겹치지 않는 폭 */
const LEAST = 0.13;
export function place(u: Uct): Place {
	const m = u.size, x = new Float32Array(m), a = new Float32Array(m), b = new Float32Array(m), from = new Float32Array(m), depth = new Uint8Array(m), head = new Int8Array(m).fill(-1), deep = new Array<number>(W).fill(0);
	b[0] = 1; x[0] = 0.5;
	// 마디는 태어난 차례로 번호가 붙어 부모가 늘 자식보다 앞에 있다. 한 번 훑으면 된다
	for (let i = 0; i < m; i++) {
		let sum = 0, cum = 0, at = a[i];
		const w = (j: number) => (u.visits[j] || 0.5) ** 0.7;
		for (let c = 0; c < W; c++) { const j = u.kid[i * W + c]; if (j) sum += w(j); }
		if (!sum) continue;
		let slim = 0, rest = sum; // 뿌리에서는 좁은 가지에 LEAST 를 주고 나머지를 다른 가지가 나눈다
		if (i === 0) for (let c = 0; c < W; c++) { const j = u.kid[c]; if (j && w(j) < LEAST * sum) { slim++; rest -= w(j); } }
		for (let c = 0; c < W; c++) {
			const j = u.kid[i * W + c]; if (!j) continue;
			const wide = i === 0 ? (w(j) < LEAST * sum ? LEAST : (w(j) / rest) * (1 - slim * LEAST)) : (w(j) / sum) * (b[i] - a[i]);
			a[j] = at; at += wide; b[j] = at; x[j] = (a[j] + b[j]) / 2;
			from[j] = cum; cum += u.visits[j];
			depth[j] = depth[i] + 1; head[j] = i ? head[i] : c;
			if (depth[j] > deep[head[j]]) deep[head[j]] = depth[j];
		}
	}
	return { x, from, depth, head, deep };
}
/** 뿌리에서 head 열로 간 다음, 가장 많이 시험한 가지만 따라간 길 */
export function trunk(u: Uct, head: number, least = 2): number[] {
	const out: number[] = [], first = head < 0 ? 0 : u.kid[head];
	if (!first) return out;
	out.push(first);
	for (let i = first; ;) {
		let b = 0;
		for (let c = 0; c < W; c++) { const j = u.kid[i * W + c]; if (j && (!b || u.visits[j] > u.visits[b])) b = j; }
		if (!b || u.visits[b] < least) return out;
		out.push(b); i = b;
	}
}
