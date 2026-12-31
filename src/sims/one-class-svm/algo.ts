/* 원클래스 SVM (RBF 커널).
   배운 점마다 폭 σ 인 둥근 언덕 exp(−거리² / 2σ²) 을 α 만큼씩 쌓고, 모두 더한 높이가 ρ 이상인 땅을 울타리 안으로 정한다.
   α 는 이중 문제  ½ Σ α_i α_j K_ij 를 가장 작게,  0 ≤ α_i ≤ 1/(νn),  Σ α_i = 1  을 SMO(두 개씩 골라 고치기)로 푼다. */
export interface Fence {
	x: Float64Array; y: Float64Array; sigma: number; nu: number;
	/** 점마다의 몫 α. 모두 더하면 1 */
	a: Float64Array;
	/** 한 점이 맡을 수 있는 가장 큰 몫 1/(νn) */
	cap: number;
	/** 울타리의 높이 */
	rho: number;
	/** 몫이 0보다 큰 점(서포트 벡터)의 번호 */
	sv: number[];
	/** 두 개씩 고친 횟수 */
	turns: number;
}
export function solve(px: ArrayLike<number>, py: ArrayLike<number>, nu: number, sigma: number, tol = 1e-8): Fence {
	const n = px.length, x = Float64Array.from(px), y = Float64Array.from(py), cap = 1 / (nu * n), g2 = 1 / (2 * sigma * sigma);
	const K = new Float64Array(n * n), a = new Float64Array(n), G = new Float64Array(n);
	for (let i = 0; i < n; i++) { K[i * n + i] = 1; for (let j = 0; j < i; j++) K[i * n + j] = K[j * n + i] = Math.exp(-g2 * ((x[i] - x[j]) ** 2 + (y[i] - y[j]) ** 2)); }
	/* 앞에서부터 몫을 가득 채워 시작한다 */
	for (let i = 0, left = 1; left > 1e-15; i++) { a[i] = Math.min(cap, left); left -= a[i]; for (let j = 0; j < n; j++) G[j] += a[i] * K[i * n + j]; }
	let turns = 0;
	for (; turns < 200000; turns++) {
		/* 높이가 가장 낮은데 더 받을 수 있는 점 i, 그 점과 바꿀 때 가장 많이 줄어드는 점 j */
		let i = -1, j = -1, top = -Infinity, best = 0;
		for (let t = 0; t < n; t++) if (a[t] < cap - 1e-15 && (i < 0 || G[t] < G[i])) i = t;
		if (i < 0) break;
		for (let t = 0; t < n; t++) if (a[t] > 1e-15) { const d = G[t] - G[i]; if (d > top) top = d; if (d > 0) { const v = (d * d) / Math.max(1e-12, 2 - 2 * K[i * n + t]); if (v > best) { best = v; j = t; } } }
		if (top < tol || j < 0) break;
		const d = Math.min((G[j] - G[i]) / Math.max(1e-12, 2 - 2 * K[i * n + j]), cap - a[i], a[j]);
		a[i] += d; a[j] -= d; if (a[j] < 1e-15) a[j] = 0; if (a[i] > cap - 1e-15) a[i] = cap;
		for (let t = 0; t < n; t++) G[t] += d * (K[i * n + t] - K[j * n + t]);
	}
	/* 몫이 0과 끝값 사이에 있는 점은 꼭 울타리 위에 놓인다 */
	let s = 0, m = 0, lo = -Infinity, hi = Infinity;
	for (let t = 0; t < n; t++) if (a[t] > 0 && a[t] < cap) { s += G[t]; m++; } else if (a[t] > 0) lo = Math.max(lo, G[t]); else hi = Math.min(hi, G[t]);
	return { x, y, sigma, nu, a, cap, rho: m ? s / m : (lo + hi) / 2, sv: [...a.keys()].filter((t) => a[t] > 0), turns };
}
/** 그 자리에 쌓인 언덕의 높이. 울타리의 높이를 1로 잰 것이라 1보다 낮으면 밖이다 */
export function height(f: Fence, px: number, py: number): number {
	const g2 = 1 / (2 * f.sigma * f.sigma); let s = 0;
	for (const i of f.sv) { const d = (f.x[i] - px) ** 2 + (f.y[i] - py) ** 2; s += f.a[i] * Math.exp(-g2 * d); }
	return s / f.rho;
}
/** 울타리 위에 꼭 놓인 점이 반올림 때문에 밖으로 세어지지 않게 한다 */
export const outside = (h: number) => h < 1 - 1e-5;
/** 바둑판 칸마다의 높이. exp 를 가로와 세로로 나누어 곱한다 */
export function surface(f: Fence, nx: number, ny: number, x: (i: number) => number, y: (j: number) => number): Float32Array {
	const g2 = 1 / (2 * f.sigma * f.sigma), out = new Float32Array(nx * ny), ex = new Float64Array(nx), ey = new Float64Array(ny);
	for (const s of f.sv) {
		for (let i = 0; i < nx; i++) ex[i] = Math.exp(-g2 * (x(i) - f.x[s]) ** 2);
		for (let j = 0; j < ny; j++) ey[j] = (f.a[s] / f.rho) * Math.exp(-g2 * (y(j) - f.y[s]) ** 2);
		for (let j = 0, k = 0; j < ny; j++) { const q = ey[j]; if (q < 1e-9) { k += nx; continue; } for (let i = 0; i < nx; i++, k++) out[k] += q * ex[i]; }
	}
	return out;
}
/** 안쪽의 한 점 (x, from) 에서 아래로 내려가다가 울타리와 처음 만나는 세로값 */
export function edge(f: Fence, x: number, from: number, low: number): number {
	let y = from;
	while (y > low && height(f, x, y) >= 1) y -= 0.4;
	let a = y, b = Math.min(from, y + 0.4);
	for (let k = 0; k < 24; k++) { const m = (a + b) / 2; if (height(f, x, m) >= 1) b = m; else a = m; }
	return b;
}
