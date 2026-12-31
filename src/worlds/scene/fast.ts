/*
  추론 전용 빠른 합성곱. kit/nn.ts 의 conv2d 와 같은 값을 내지만 기울기는 구하지 않는다.
  합성곱을 '입력의 가로줄 여러 개에 무게를 곱해 더하기' 로 바꾸고, 그 일만 하는 아주 작은 WebAssembly(425바이트, 한 번에 12칸씩)에 맡긴다.
  WebAssembly SIMD 가 없는 브라우저에서는 같은 셈을 JavaScript 로 한다. (WAT 원본은 tools/train/scene_kernel.wat)
*/
/** 특징 지도. [채널][세로][가로] 차례로 담는다 */
export interface Grid { data: Float32Array; c: number; h: number; w: number }
export const grid = (data: Float32Array, c: number, h: number, w = h): Grid => ({ data, c, h, w });
export interface Layer {
	/** [나가는 채널, 들어오는 채널, k, k] */
	w: Float32Array;
	b: Float32Array;
	k: 1 | 3;
	stride: 1 | 2;
	/** 커널 칸 사이의 간격 */
	dil: 1 | 2;
	relu: boolean;
}

const KERNEL = 'AGFzbQEAAAABDgFgCn9/f39/f39/f30AAwIBAAUDAQAIBwsCAW0CAANydW4AAAr4AgH1AgIFfwl7IABBAnQhACAJ/RMhEANAQQAhCgNAQQAhCwNAIAogCGwgC0ECdGohDiAF/QkCACERIBEhEiARIRMgFyEUIBchFSAXIRZBACEMA0AgBCAMav0JAgAhDyAGIAxqKAIAIA5qIQ0gESAPIA39AAIA/eYB/eQBIREgEiAPIA39AAIQ/eYB/eQBIRIgEyAPIA39AAIg/eYB/eQBIRMgBCAMav0JAgQhDyAGIAxqKAIEIA5qIQ0gFCAPIA39AAIA/eYB/eQBIRQgFSAPIA39AAIQ/eYB/eQBIRUgFiAPIA39AAIg/eYB/eQBIRYgDEEIaiIMIABJDQALIAcgC0ECdGohDSANIBAgESAU/eQB/ekB/QsCACANIBAgEiAV/eQB/ekB/QsCECANIBAgEyAW/eQB/ekB/QsCICALQQxqIgsgA0kNAAsgByADQQJ0aiEHIApBAWoiCiACSQ0ACyAEIABqIQQgBUEEaiEFIAFBAWsiAQ0ACws=';
interface Core { mem: WebAssembly.Memory; run: (...a: number[]) => void; f: Float32Array; i: Int32Array }
let core: Core | null | undefined;
let plain = false;
/** 검사할 때 JavaScript 쪽 셈을 쓰게 한다 */
export const useJS = (on: boolean) => { plain = on; };
export const hasSIMD = () => wake() !== null;
function wake(): Core | null {
	if (core !== undefined) return core;
	try {
		const s = atob(KERNEL), u = Uint8Array.from(s, (c) => c.charCodeAt(0)), e = new WebAssembly.Instance(new WebAssembly.Module(u)).exports as unknown as { m: WebAssembly.Memory; run: Core['run'] };
		core = { mem: e.m, run: e.run, f: new Float32Array(e.m.buffer), i: new Int32Array(e.m.buffer) };
	} catch { core = null; }
	return core;
}

export function conv(x: Grid, L: Layer): Grid {
	const { k, stride, dil } = L, co = L.b.length, ci = x.c, p = dil * (k >> 1), H = x.h, W = x.w, ho = Math.floor((H + 2 * p - dil * (k - 1) - 1) / stride) + 1, wo = Math.floor((W + 2 * p - dil * (k - 1) - 1) / stride) + 1;
	if (L.w.length !== co * ci * k * k) throw new Error(`합성곱의 크기가 맞지 않습니다: 가중치 ${L.w.length}, 채널 ${ci}→${co}`);
	const c = plain ? null : wake();
	return grid(c ? simd(c, x, L, ho, wo, p) : loops(x, L, ho, wo, p), co, ho, wo);
}

function simd(c: Core, x: Grid, L: Layer, ho: number, wo: number, p: number): Float32Array {
	const { k, stride, dil } = L, co = L.b.length, ci = x.c, H = x.h, W = x.w, n = ci * k * k, m = n + (n & 1), PH = H + 2 * p, PW = W + 2 * p;
	/* 보폭이 2면 줄마다 짝수 칸과 홀수 칸을 따로 모아 두어, 이웃한 칸만 읽으면 되게 한다 */
	const E = (PW + 1) >> 1, RS = stride === 2 ? 2 * E : PW, tab = 0, wp = m, bp = wp + m * co, xp = (bp + co + 3) & ~3, op = xp + ci * PH * RS + 16, need = (op + co * ho * wo + 16) * 4;
	if (need > c.mem.buffer.byteLength) { c.mem.grow(Math.ceil((need - c.mem.buffer.byteLength) / 65536)); c.f = new Float32Array(c.mem.buffer); c.i = new Int32Array(c.mem.buffer); }
	const { f, i } = c;
	if (m === n) f.set(L.w, wp); else for (let o = 0; o < co; o++) { f.set(L.w.subarray(o * n, (o + 1) * n), wp + o * m); f[wp + o * m + n] = 0; }
	f.set(L.b, bp);
	if (stride === 1 && p === 0) f.set(x.data.subarray(0, ci * H * W), xp);
	else {
		f.fill(0, xp, xp + ci * PH * RS);
		for (let q = 0; q < ci; q++) for (let y = 0; y < H; y++) {
			const s = (q * H + y) * W, d = xp + (q * PH + y + p) * RS;
			if (stride === 1) f.set(x.data.subarray(s, s + W), d + p);
			else for (let a = 0; a < W; a++) { const t = a + p; f[d + (t >> 1) + (t & 1 ? E : 0)] = x.data[s + a]; }
		}
	}
	for (let q = 0, t = tab; q < ci; q++) for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) i[t++] = (xp + (q * PH + a * dil) * RS + (stride === 2 ? (b >> 1) + (b & 1 ? E : 0) : b * dil)) * 4;
	if (m > n) i[tab + n] = xp * 4;
	c.run(m, co, ho, wo, wp * 4, bp * 4, tab * 4, op * 4, stride * RS * 4, L.relu ? 0 : -Infinity);
	return f.slice(op, op + co * ho * wo);
}

function loops(x: Grid, L: Layer, ho: number, wo: number, p: number): Float32Array {
	const { w, b, k, stride: s, dil } = L, co = b.length, ci = x.c, H = x.h, W = x.w, PH = H + 2 * p, PW = W + 2 * p, out = new Float32Array(co * ho * wo), hw = ho * wo;
	let px = x.data;
	if (p) { px = new Float32Array(ci * PH * PW); for (let q = 0; q < ci; q++) for (let y = 0; y < H; y++) px.set(x.data.subarray((q * H + y) * W, (q * H + y + 1) * W), (q * PH + y + p) * PW + p); }
	for (let o = 0; o < co; o++) {
		out.fill(b[o], o * hw, (o + 1) * hw);
		for (let q = 0; q < ci; q++) {
			if (k === 1) { const v = w[o * ci + q], i0 = q * hw, o0 = o * hw; for (let i = 0; i < hw; i++) out[o0 + i] += v * px[i0 + i]; continue; }
			const t = (o * ci + q) * 9, w0 = w[t], w1 = w[t + 1], w2 = w[t + 2], w3 = w[t + 3], w4 = w[t + 4], w5 = w[t + 5], w6 = w[t + 6], w7 = w[t + 7], w8 = w[t + 8], d = dil, e = 2 * dil;
			for (let y = 0; y < ho; y++) {
				let a = (q * PH + y * s) * PW, r = (o * ho + y) * wo;
				const end = r + wo, D = PW * dil;
				for (; r < end; r++, a += s) { const g = a + D, h = g + D; out[r] += w0 * px[a] + w1 * px[a + d] + w2 * px[a + e] + w3 * px[g] + w4 * px[g + d] + w5 * px[g + e] + w6 * px[h] + w7 * px[h + d] + w8 * px[h + e]; }
			}
		}
	}
	if (L.relu) for (let i = 0; i < out.length; i++) if (out[i] < 0) out[i] = 0;
	return out;
}

/* ---------- 그 밖의 부품 ---------- */
/** 칸을 2배로 늘린다 (같은 값 되풀이) */
export function up2(x: Grid): Grid {
	const { c, h, w, data } = x, o = new Float32Array(c * h * w * 4), W = w * 2;
	for (let q = 0; q < c; q++) for (let y = 0; y < h; y++) {
		const s = (q * h + y) * w, d = (q * h * 2 + y * 2) * W;
		for (let i = 0; i < w; i++) o[d + 2 * i] = o[d + 2 * i + 1] = data[s + i];
		o.copyWithin(d + W, d, d + W);
	}
	return grid(o, c, h * 2, W);
}
/** 채널을 이어 붙인다 */
export function stack(...xs: Grid[]): Grid {
	const { h, w } = xs[0], c = xs.reduce((s, x) => s + x.c, 0), o = new Float32Array(c * h * w);
	let at = 0;
	for (const x of xs) { o.set(x.data, at); at += x.data.length; }
	return grid(o, c, h, w);
}
/** 채널 하나를 꺼내 본다 (복사하지 않는다) */
export const channel = (x: Grid, k: number): Float32Array => x.data.subarray(k * x.h * x.w, (k + 1) * x.h * x.w);
/** 같은 자리의 채널끼리 소프트맥스 */
export function softmaxChannels(x: Grid): Grid {
	const n = x.h * x.w, o = new Float32Array(x.data.length);
	for (let i = 0; i < n; i++) {
		let m = -Infinity, s = 0;
		for (let k = 0; k < x.c; k++) m = Math.max(m, x.data[k * n + i]);
		for (let k = 0; k < x.c; k++) s += o[k * n + i] = Math.exp(x.data[k * n + i] - m);
		for (let k = 0; k < x.c; k++) o[k * n + i] /= s;
	}
	return grid(o, x.c, x.h, x.w);
}
