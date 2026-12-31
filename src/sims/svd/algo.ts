/* 숫자 표 하나를 ‘세로줄 × 가로줄’ 겹으로 나누기 (특잇값 분해). */
export interface Layers {
	/** 표의 한 변 */
	n: number;
	/** 세기. 큰 것부터 */
	s: Float64Array;
	/** j번째 겹의 세로줄은 u[j·n … j·n+n−1], 가로줄은 v[j·n …]. 길이는 1 이다 */
	u: Float64Array;
	v: Float64Array;
}

/**
 * 한쪽 야코비 방법. 표의 세로줄 두 개씩 짝지어 서로 직각이 될 때까지 돌린다. 모두 직각이 되면
 * 세로줄의 길이가 세기이고, 돌린 만큼을 모아 둔 것이 가로줄이다.
 */
export function split(A: ArrayLike<number>, n: number): Layers {
	/* w: 돌리고 있는 세로줄(한 줄이 이어지게 뒤집어 담는다), r: 돌린 만큼, e: 세로줄마다 길이의 제곱 */
	const w = new Float64Array(n * n), r = new Float64Array(n * n), e = new Float64Array(n);
	for (let j = 0; j < n; j++) { r[j * n + j] = 1; for (let i = 0; i < n; i++) w[j * n + i] = A[i * n + j]; }
	const spin = (m: Float64Array, a: number, b: number, c: number, s: number) => { for (let i = 0; i < n; i++) { const x = m[a + i], y = m[b + i]; m[a + i] = c * x - s * y; m[b + i] = s * x + c * y; } };
	for (let sweep = 0; sweep < 40; sweep++) {
		let turned = false;
		for (let j = 0; j < n; j++) { let t = 0; for (let i = 0; i < n; i++) t += w[j * n + i] ** 2; e[j] = t; }
		for (let p = 0; p < n - 1; p++) for (let q = p + 1; q < n; q++) {
			const a = p * n, b = q * n;
			let g = 0;
			for (let i = 0; i < n; i++) g += w[a + i] * w[b + i];
			if (Math.abs(g) <= 1e-12 * Math.sqrt(e[p] * e[q]) || g === 0) continue;
			turned = true;
			const z = (e[q] - e[p]) / (2 * g), t = (z >= 0 ? 1 : -1) / (Math.abs(z) + Math.sqrt(1 + z * z)), c = 1 / Math.sqrt(1 + t * t), s = c * t;
			spin(w, a, b, c, s); spin(r, a, b, c, s);
			e[p] = Math.max(0, e[p] - t * g); e[q] += t * g;
		}
		if (!turned) break;
	}
	const len = Float64Array.from({ length: n }, (_, j) => { let t = 0; for (let i = 0; i < n; i++) t += w[j * n + i] ** 2; return Math.sqrt(t); });
	const at = [...len.keys()].sort((a, b) => len[b] - len[a]);
	const out: Layers = { n, s: new Float64Array(n), u: new Float64Array(n * n), v: new Float64Array(n * n) };
	at.forEach((j, k) => {
		/* 세로줄과 가로줄을 함께 뒤집어도 곱은 같다. 가로줄을 더한 값이 양수가 되게 맞춘다 */
		let t = 0;
		for (let i = 0; i < n; i++) t += r[j * n + i];
		const f = t < 0 ? -1 : 1;
		out.s[k] = len[j];
		for (let i = 0; i < n; i++) { out.u[k * n + i] = len[j] > 1e-300 ? (f * w[j * n + i]) / len[j] : 0; out.v[k * n + i] = f * r[j * n + i]; }
	});
	return out;
}

/** 겹 from 부터 to 앞까지 더한 그림 */
export function stack(L: Layers, from: number, to: number): Float64Array {
	const { n, s, u, v } = L, out = new Float64Array(n * n);
	for (let k = from; k < to; k++) for (let i = 0; i < n; i++) {
		const f = s[k] * u[k * n + i];
		for (let j = 0; j < n; j++) out[i * n + j] += f * v[k * n + j];
	}
	return out;
}
/** 겹 하나만 */
export const layer = (L: Layers, k: number) => stack(L, k, k + 1);
/** 남긴 겹이 from…to 일 때 한 칸의 밝기가 어긋난 정도 (제곱의 평균에 루트). 버린 겹의 세기만으로 정해진다 */
export function off(L: Layers, from: number, to: number): number {
	let t = 0;
	for (let k = 0; k < L.n; k++) if (k < from || k >= to) t += L.s[k] ** 2;
	return Math.sqrt(t) / L.n;
}
/** k겹을 적는 데 드는 숫자: 겹마다 세로줄 n개, 가로줄 n개, 세기 1개 */
export const cost = (n: number, k: number) => k * (2 * n + 1);
/** 어긋난 정도가 most 를 넘지 않는 가장 적은 겹의 수 */
export function need(L: Layers, most: number): number { let k = 0; while (k < L.n && off(L, 0, k) > most) k++; return k; }

/** 비스듬히 찍은 벽돌담을 정면에서 본 것처럼 편다. 왼쪽으로 갈수록 멀어지는 담이라, 가로 자리마다 세로 배율을 다르게 하여 읽는다 */
export function straighten(A: ArrayLike<number>, n: number, eye = 54, far = 0.705): Float64Array {
	const out = new Float64Array(n * n), hold = (x: number) => Math.min(n - 1, Math.max(0, x));
	for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
		const t = j / (n - 1), X = (t * far) / (1 - (1 - far) * t), y = hold(eye + (i - eye) * (far + (1 - far) * X)), x = hold(X * (n - 1));
		const a = Math.min(n - 2, Math.floor(y)), b = Math.min(n - 2, Math.floor(x)), f = y - a, g = x - b;
		out[i * n + j] = (A[a * n + b] * (1 - g) + A[a * n + b + 1] * g) * (1 - f) + (A[(a + 1) * n + b] * (1 - g) + A[(a + 1) * n + b + 1] * g) * f;
	}
	return out;
}
