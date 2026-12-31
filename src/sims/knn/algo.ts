/* K-최근접 이웃. 배우는 단계가 없다. 물어볼 때마다 모든 펭귄까지 거리를 재고 가까운 K마리의 표를 센다. */
export interface Birds { n: number; x: Float64Array; y: Float64Array; kind: Uint8Array }
/** 거리를 재기 전에 가로와 세로에 곱하는 수. 단위를 바꾸면 이것이 달라진다 */
export type Weigh = readonly [number, number];

export function birds(rows: readonly (readonly [x: number, y: number, kind: number])[]): Birds {
	return { n: rows.length, x: Float64Array.from(rows, (r) => r[0]), y: Float64Array.from(rows, (r) => r[1]), kind: Uint8Array.from(rows, (r) => r[2]) };
}
/** (x, y)에서 모든 펭귄까지 거리의 제곱 */
export function measure(b: Birds, w: Weigh, x: number, y: number, out = new Float64Array(b.n)): Float64Array {
	const u = w[0] * w[0], v = w[1] * w[1];
	for (let i = 0; i < b.n; i++) { const p = b.x[i] - x, q = b.y[i] - y; out[i] = u * p * p + v * q * q; }
	return out;
}
/** 가까운 차례로 늘어놓은 번호. 거리가 같으면 번호가 앞선 쪽이 먼저.
    셈의 끝자리 오차 때문에 같은 거리가 다르게 보이지 않도록 거리를 정수로 바꾸고, 뒤에 번호를 붙여 한꺼번에 줄을 세운다 */
export function nearest(b: Birds, w: Weigh, x: number, y: number, K: number, skip = -1): number[] {
	const d = measure(b, w, x, y), key = new Float64Array(b.n);
	let m = 0;
	for (let i = 0; i < b.n; i++) if (i !== skip) key[m++] = Math.round(d[i] * 1e6) * 1024 + i;
	return Array.from(key.subarray(0, m).sort().subarray(0, K), (v) => v % 1024);
}
export interface Vote { count: [number, number, number]; win: 0 | 1 | 2; /** 표가 같아서 더 가까운 쪽을 골랐는가 */ tie: boolean }
/** 표를 센다. order 는 가까운 차례. 표가 같으면 더 가까운 이웃이 있는 종 */
export function vote(b: Birds, order: readonly number[]): Vote {
	const count: [number, number, number] = [0, 0, 0], first = [Infinity, Infinity, Infinity];
	order.forEach((i, at) => { const k = b.kind[i]; count[k]++; if (at < first[k]) first[k] = at; });
	const win = pick(count, first), top = count[win];
	return { count, win, tie: count.filter((c) => c === top).length > 1 };
}
function pick(count: ArrayLike<number>, first: ArrayLike<number>): 0 | 1 | 2 {
	let w = 0;
	for (let k = 1; k < 3; k++) if (count[k] > count[w] || (count[k] === count[w] && first[k] < first[w])) w = k;
	return w as 0 | 1 | 2;
}
/** 한 마리씩 빼고 나머지에게 물었을 때 맞힌 마리 수. hits[K-1] 이 이웃 K마리일 때 */
export function leaveOneOut(b: Birds, w: Weigh): Int32Array {
	const hits = new Int32Array(b.n - 1);
	for (let i = 0; i < b.n; i++) {
		const order = nearest(b, w, b.x[i], b.y[i], b.n, i), count = [0, 0, 0], first = [Infinity, Infinity, Infinity];
		order.forEach((j, at) => { const k = b.kind[j]; count[k]++; if (at < first[k]) first[k] = at; if (pick(count, first) === b.kind[i]) hits[at]++; });
	}
	return hits;
}

/** 평면의 여러 자리에서 K마리에게 물어본 답을 빠르게 구한다. nearest + vote 와 답이 같다 */
export function asker(b: Birds, w: Weigh, K: number): (x: number, y: number) => 0 | 1 | 2 {
	const { n, kind } = b, count = [0, 0, 0], first = [0, 0, 0];
	if (K <= 24) {
		/* 가로 자리로 줄을 세워 두고, 물어볼 자리에서 왼쪽과 오른쪽으로 번져 나가며 가까운 K마리만 챙긴다 */
		const at = Array.from(b.x.keys()).sort((i, j) => b.x[i] - b.x[j]), X = Float64Array.from(at, (i) => b.x[i]), Y = Float64Array.from(at, (i) => b.y[i]), S = Uint8Array.from(at, (i) => kind[i]);
		const u = w[0] * w[0], v = w[1] * w[1], nd = new Float64Array(K), nk = new Uint8Array(K);
		return (x, y) => {
			let lo = 0, hi = n, m = 0;
			while (lo < hi) { const h = (lo + hi) >> 1; if (X[h] < x) lo = h + 1; else hi = h; }
			let i = lo - 1, j = lo;
			while (i >= 0 || j < n) {
				const left = j >= n || (i >= 0 && x - X[i] <= X[j] - x), q = left ? i-- : j++, p = X[q] - x, e = Y[q] - y;
				if (m === K && u * p * p >= nd[K - 1]) break; // 가로로만 재도 이미 더 멀다
				const d = u * p * p + v * e * e;
				if (m === K && d >= nd[K - 1]) continue;
				let k = m < K ? m++ : K - 1;
				while (k > 0 && nd[k - 1] > d) { nd[k] = nd[k - 1]; nk[k] = nk[k - 1]; k--; }
				nd[k] = d; nk[k] = S[q];
			}
			for (let k = 0; k < 3; k++) { count[k] = 0; first[k] = Infinity; }
			for (let k = 0; k < m; k++) { const c = nk[k]; count[c]++; if (k < first[c]) first[c] = k; }
			return pick(count, first);
		};
	}
	const d = new Float64Array(n), t = new Float64Array(n);
	return (x, y) => {
		/* 많을 때는 K번째로 가까운 거리만 찾아 그 안을 센다 */
		measure(b, w, x, y, d); t.set(d);
		const r = kth(t, K - 1);
		for (let k = 0; k < 3; k++) { count[k] = 0; first[k] = Infinity; }
		let left = K;
		for (let i = 0; i < n; i++) if (d[i] < r) { const k = kind[i]; count[k]++; left--; if (d[i] < first[k]) first[k] = d[i]; }
		for (let i = 0; i < n && left > 0; i++) if (d[i] === r) { const k = kind[i]; count[k]++; left--; if (r < first[k]) first[k] = r; }
		return pick(count, first);
	};
}
/** 차례로 놓았을 때 k번째에 올 값 (퀵셀렉트). a 의 차례는 흐트러진다 */
function kth(a: Float64Array, k: number): number {
	let lo = 0, hi = a.length - 1;
	while (lo < hi) {
		const p = a[(lo + hi) >> 1];
		let i = lo, j = hi;
		while (i <= j) { while (a[i] < p) i++; while (a[j] > p) j--; if (i <= j) { const v = a[i]; a[i++] = a[j]; a[j--] = v; } }
		if (k <= j) hi = j; else if (k >= i) lo = i; else break;
	}
	return a[k];
}
