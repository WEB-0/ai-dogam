/* ARIMA(1, d, 1). 앞 값을 d번 빼고(I), 어제 값의 φ배(AR)와 어제 어긋남의 θ배(MA)를 던 뒤 남은 것을 본다. */

/** 바로 앞 값을 빼는 일을 d번 되풀이한다. 한 번에 값이 하나씩 줄어든다 */
export function minus(x: readonly number[], d: number): number[] {
	let w = [...x];
	for (let k = 0; k < d; k++) w = w.slice(1).map((v, i) => v - w[i]);
	return w;
}

export interface Parts {
	d: number; phi: number; theta: number;
	/** 한 번도 빼지 않았을 때 덜어 낸 평균. 한 번이라도 뺐으면 0 */ c: number;
	/** 앞 값을 뺀 값 */ z: number[];
	/** 거기서 어제 값의 φ배를 던 것. 첫 값은 어제가 없어 0 */ rest: number[];
	/** 어제 어긋남의 θ배까지 던 것. 곧 하루 앞을 말했을 때 어긋난 만큼 */ e: number[];
}
export function split(x: readonly number[], d: number, phi: number, theta: number): Parts {
	const w = minus(x, d), c = d ? 0 : w.reduce((s, v) => s + v, 0) / w.length, z = w.map((v) => v - c);
	const rest = z.map((v, t) => (t ? v - phi * z[t - 1] : 0)), e = [0];
	for (let t = 1; t < z.length; t++) e[t] = rest[t] - theta * e[t - 1];
	return { d, phi, theta, c, z, rest, e };
}

/** 출렁임의 크기. 첫 값은 견줄 어제가 없어 뺀다 */
export const size = (v: readonly number[]) => Math.sqrt(v.slice(1).reduce((s, q) => s + q * q, 0) / Math.max(1, v.length - 1));

/* 계수는 −0.95부터 0.95까지 0.05 간격으로 모두 넣어 보고 어긋남의 제곱을 더한 값이 가장 작은 것을 고른다 */
export const GRID = Array.from({ length: 39 }, (_, i) => Math.round((i - 19) * 5) / 100);
const best = (f: (v: number) => number) => { let at = 0, lo = Infinity; for (const g of GRID) { const v = f(g); if (v < lo - 1e-9) { lo = v; at = g; } } return at; };
/** φ를 먼저 맞추고, 남은 것으로 θ를 맞춘다 */
export function fit(x: readonly number[], d: number): { phi: number; theta: number } {
	const phi = best((v) => size(split(x, d, v, 0).rest));
	return { phi, theta: best((v) => size(split(x, d, phi, v).e)) };
}

/** 앞으로 H번의 예측과, 그 예측이 흔들리는 폭(표준편차) */
export function ahead(x: readonly number[], p: Parts, H: number): { y: number[]; sd: number[] } {
	const n = p.z.length, z: number[] = [];
	for (let h = 0; h < H; h++) z.push(h ? p.phi * z[h - 1] : p.phi * p.z[n - 1] + p.theta * p.e[n - 1]);
	/* 오늘 새로 생긴 어긋남 하나가 h일 뒤까지 남는 몫 */
	let echo = z.map((_, h) => (h ? p.phi ** (h - 1) * (p.phi + p.theta) : 1));
	let y = z.map((v) => v + p.c);
	/* 뺀 횟수만큼 다시 더해 원래 높이로 돌아온다 */
	for (let k = p.d - 1; k >= 0; k--) {
		let s = minus(x, k).at(-1)!, r = 0;
		y = y.map((v) => (s += v));
		echo = echo.map((v) => (r += v));
	}
	const sigma = size(p.e); let q = 0;
	return { y, sd: echo.map((v) => sigma * Math.sqrt((q += v * v))) };
}

/** lag번 앞의 값과 얼마나 닮았나. 1이면 똑같이 움직이고, 0이면 상관이 없고, 음수면 거꾸로 움직인다 */
export function alike(v: readonly number[], lag: number): number {
	const m = v.reduce((s, q) => s + q, 0) / v.length;
	let a = 0, b = 0;
	v.forEach((q, t) => { b += (q - m) ** 2; if (t >= lag) a += (q - m) * (v[t - lag] - m); });
	return b ? a / b : 0;
}
