/* LOF (Local Outlier Factor). 내 둘레가 얼마나 듬성한지를 이웃들의 둘레와 견준다.
   간격 r(p) 는 가까운 이웃 k 개까지의 평균 거리다. 다만 이웃 o 가 아주 가까우면, 실제 거리 대신 o 에서 o 의 k 번째 이웃까지의 거리를 넣는다.
   점수는 이웃마다 r(p) / r(o) 를 구해 평균한 값이다. 논문의 밀도(lrd)는 1/r 이므로 논문의 식과 값이 같다. */
export interface Crowd {
	n: number; x: Float64Array; y: Float64Array;
	/** 미리 찾아 둔 이웃의 수. 이보다 많은 k 는 쓰지 못한다 */
	most: number;
	/** 점마다 가까운 차례로 most 개. near[i * most + j] */
	near: Int32Array; dist: Float64Array;
	/** 가로값의 차례로 세운 점의 번호와 그 자리. 아무 자리에서나 가까운 점을 빨리 찾는 데 쓴다 */
	line: Int32Array; lx: Float64Array; ly: Float64Array;
}
/** 점마다 가까운 이웃을 most 개까지 찾아 둔다 */
export function gather(x: ArrayLike<number>, y: ArrayLike<number>, most: number): Crowd {
	const n = x.length, near = new Int32Array(n * most), dist = new Float64Array(n * most);
	for (let i = 0; i < n; i++) {
		const d = Array.from({ length: n }, (_, j) => [Math.hypot(x[j] - x[i], y[j] - y[i]), j]).filter((q) => q[1] !== i).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
		for (let j = 0; j < most; j++) { dist[i * most + j] = d[j][0]; near[i * most + j] = d[j][1]; }
	}
	const line = Int32Array.from({ length: n }, (_, i) => i).sort((a, b) => x[a] - x[b] || a - b);
	return { n, x: Float64Array.from(x), y: Float64Array.from(y), most, near, dist, line, lx: Float64Array.from(line, (i) => x[i]), ly: Float64Array.from(line, (i) => y[i]) };
}
export interface Level {
	k: number;
	/** 점마다 k 번째 이웃까지의 거리 */
	last: Float64Array;
	/** 점마다의 간격 r */
	r: Float64Array;
	/** 점마다의 LOF */
	score: Float64Array;
}
/** 이웃을 k 개로 볼 때 모든 점의 간격과 점수 */
export function measure(c: Crowd, k: number): Level {
	const { n, most, near, dist } = c, last = new Float64Array(n), r = new Float64Array(n), score = new Float64Array(n);
	for (let i = 0; i < n; i++) last[i] = dist[i * most + k - 1];
	for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < k; j++) s += Math.max(last[near[i * most + j]], dist[i * most + j]); r[i] = s / k; }
	for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < k; j++) s += r[i] / r[near[i * most + j]]; score[i] = s / k; }
	return { k, last, r, score };
}

export interface Look { /** 가까운 차례로 이웃 k 개 */ near: number[]; /** 내 간격 */ r: number; score: number }
/** 이미 있는 점 i. 자기 자신은 이웃에 넣지 않는다 */
export const own = (c: Crowd, v: Level, i: number): Look => ({ near: [...c.near.subarray(i * c.most, i * c.most + v.k)], r: v.r[i], score: v.score[i] });

/* 가까운 k 개를 골라 담는 자리. 바탕을 칠할 때 수만 번 부르므로 새로 만들지 않는다 */
const who = new Int32Array(128), sq = new Float64Array(128);
function pick(c: Crowd, k: number, px: number, py: number) {
	const { n, line, lx, ly } = c; let m = 0, lo = 0, hi = n;
	while (lo < hi) { const q = (lo + hi) >> 1; if (lx[q] < px) lo = q + 1; else hi = q; }
	/* 가로로 가까운 점부터 양쪽으로 넓혀 가다가, 가로 거리만으로도 k 번째보다 멀면 그친다 */
	for (lo = hi - 1; lo >= 0 || hi < n; ) {
		const l = lo >= 0 ? px - lx[lo] : Infinity, r = hi < n ? lx[hi] - px : Infinity, a = l < r ? l : r;
		if (m === k && a * a >= sq[k - 1]) break;
		const t = l < r ? lo-- : hi++, b = ly[t] - py, d = a * a + b * b;
		if (m === k && d >= sq[k - 1]) continue;
		let j = m < k ? m++ : k - 1;
		while (j > 0 && sq[j - 1] > d) { sq[j] = sq[j - 1]; who[j] = who[j - 1]; j--; }
		sq[j] = d; who[j] = line[t];
	}
}
/** 아무 자리나 시험한다. 이 점은 다른 점의 이웃에 끼지 않는다 */
export function probe(c: Crowd, v: Level, px: number, py: number): Look {
	pick(c, v.k, px, py); let s = 0, q = 0;
	for (let j = 0; j < v.k; j++) { s += Math.max(v.last[who[j]], Math.sqrt(sq[j])); q += 1 / v.r[who[j]]; }
	return { near: [...who.subarray(0, v.k)], r: s / v.k, score: ((s / v.k) * q) / v.k };
}
/** 바둑판 칸마다의 간격(r)과 점수(score). x(i), y(j) 는 칸 가운데의 값 */
export function field(c: Crowd, v: Level, nx: number, ny: number, x: (i: number) => number, y: (j: number) => number): { r: Float32Array; score: Float32Array } {
	const r = new Float32Array(nx * ny), score = new Float32Array(nx * ny);
	for (let j = 0, m = 0; j < ny; j++) for (let i = 0; i < nx; i++, m++) {
		pick(c, v.k, x(i), y(j)); let s = 0, q = 0;
		for (let t = 0; t < v.k; t++) { s += Math.max(v.last[who[t]], Math.sqrt(sq[t])); q += 1 / v.r[who[t]]; }
		r[m] = s / v.k; score[m] = (r[m] * q) / v.k;
	}
	return { r, score };
}
/** 큰 차례로 세운 번호 */
export const rank = (v: ArrayLike<number>): number[] => Array.from({ length: v.length }, (_, i) => i).sort((a, b) => v[b] - v[a]);
