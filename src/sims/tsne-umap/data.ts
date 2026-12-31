/* 지도에 놓을 자료 세 가지. 손글씨 400장은 PCA 편과 같은 것이다. 나머지 둘은 처음부터 평면에 있는 점이라, 지도가 무엇을 바꾸었는지 원래 자리와 바로 견줄 수 있다. */
import { rng, type Rng } from '../../kit/rng.ts';
import { DIM, first } from '../../worlds/dimension/digits.ts';
import { pca, project } from '../../worlds/dimension/pca.ts';
import { kept, nearest, pairs } from './algo.ts';

export type Key = 'digits' | 'even' | 'three';
export interface Field {
	n: number;
	/** 손글씨는 어떤 숫자인지, 세 무리는 몇째 무리인지 */
	y: readonly number[];
	/** 서로 사이의 거리 제곱 */
	D: Float64Array;
	/** 견주어 볼 지도이자 출발하는 자리. 손글씨는 PCA 지도, 나머지는 원래 자리 */
	start: Float64Array;
	/** 점마다 본디 가장 가까운 열 점과, 그 가운데 견주어 볼 지도에서도 가장 가까운 열 점에 드는 것의 수 */
	near: Int32Array; base: number[];
}
export const TEN = 10;
export const SHEETS = first(400);

/** 반지름이 1인 원 안에 고르게 흩뿌린다. 새 점마다 후보 넷 가운데 이미 놓인 점들에서 가장 먼 것을 쓴다 */
function scatter(n: number, r: Rng): number[] {
	const o: number[] = [];
	const one = () => { for (;;) { const x = r.range(-1, 1), y = r.range(-1, 1); if (x * x + y * y < 1) return [x, y]; } };
	while (o.length < 2 * n) {
		let best = [0, 0], far = -1;
		for (let k = 0; k < 4; k++) { const c = one(); let d = Infinity; for (let i = 0; i < o.length; i += 2) d = Math.min(d, (o[i] - c[0]) ** 2 + (o[i + 1] - c[1]) ** 2); if (d > far) { far = d; best = c; } }
		o.push(...best);
	}
	return o;
}
/** 한 덩어리: 점 300개 */
export const even = (seed = 1): Float64Array => Float64Array.from(scatter(300, rng(seed)));
/** 세 무리에 100개씩. 둘째 무리는 폭이 세 배이고, 셋째 무리는 다섯 배 멀리 있다. 한가운데와 폭이 꼭 맞게 고친다 */
export function three(seed = 1): Float64Array {
	const r = rng(seed), out: number[] = [], C = 25 / Math.SQRT2;
	for (const [x, y, size] of [[0, 0, 0.7], [5, 0, 2.1], [C, C, 0.7]]) {
		const o = scatter(100, r);
		let mx = 0, my = 0, v = 0;
		for (let i = 0; i < 200; i += 2) { mx += o[i] / 100; my += o[i + 1] / 100; }
		for (let i = 0; i < 200; i += 2) v += ((o[i] - mx) ** 2 + (o[i + 1] - my) ** 2) / 100;
		const s = (size * Math.SQRT1_2) / Math.sqrt(v);
		for (let i = 0; i < 200; i += 2) out.push(x + (o[i] - mx) * s, y + (o[i + 1] - my) * s);
	}
	return Float64Array.from(out);
}

const made = new Map<Key, Field>();
/** 처음 쓸 때 한 번만 셈한다 */
export function field(key: Key): Field {
	let f = made.get(key);
	if (!f) {
		const n = key === 'digits' ? SHEETS.n : 300, flat = key === 'even' ? even() : three(), p = key === 'digits' ? pca(SHEETS.X, n, DIM) : null;
		const start = p ? project(SHEETS.X, n, p.mean, p.axes[0], p.axes[1]) : flat, D = p ? pairs(SHEETS.X, n, DIM) : pairs(flat, n, 2), near = nearest(D, n, TEN);
		f = { n, D, start, near, base: kept(near, start, TEN), y: key === 'digits' ? SHEETS.y : Array.from({ length: n }, (_, i) => (key === 'even' ? 0 : Math.floor(i / 100))) };
		made.set(key, f);
	}
	return f;
}
