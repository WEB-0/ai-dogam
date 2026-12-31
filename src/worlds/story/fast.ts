/*
  추론에서 가장 오래 걸리는 '행렬 × 벡터'를 빠르게 하는 작업대. 가중치와 셈하던 값을 한 덩어리 메모리에 올려 두고,
  그 일만 하는 아주 작은 WebAssembly(497바이트, 네 줄 × 네 칸씩 한꺼번에)에 맡긴다. WebAssembly SIMD 가 없는 브라우저에서는 같은 셈을 JavaScript 로 한다.
  WAT 원본은 tools/train/story_kernel.wat
*/
const KERNEL = 'AGFzbQEAAAABCgFgBn9/f39/fwADAgEABQMBAAEHCwIBbQIAA211bAAACsQDAcEDAgZ/BXsgA0ECdCEHAkAgAkUNAANAIAAhCCAIIAdqIQkgCSAHaiEKIAogB2ohCyALIAdqIQD9DAAAAAAAAAAAAAAAAAAAAAAhDf0MAAAAAAAAAAAAAAAAAAAAACEO/QwAAAAAAAAAAAAAAAAAAAAAIQ/9DAAAAAAAAAAAAAAAAAAAAAAhEEEAIQYDQCAEIAZq/QAEACEMIA0gDCAIIAZq/QAEAP3mAf3kASENIA4gDCAJIAZq/QAEAP3mAf3kASEOIA8gDCAKIAZq/QAEAP3mAf3kASEPIBAgDCALIAZq/QAEAP3mAf3kASEQIAZBEGoiBiAHSQ0ACyANIA79DQABAgMQERITBAUGBxQVFhchDCANIA79DQgJCgsYGRobDA0ODxwdHh8hDSAPIBD9DQABAgMQERITBAUGBxQVFhchDiAPIBD9DQgJCgsYGRobDA0ODxwdHh8hDyAMIA395AEhDCAOIA/95AEhDiAFIAH9AAQAIAwgDv0NAAECAwQFBgcQERITFBUWFyAMIA79DQgJCgsMDQ4PGBkaGxwdHh/95AH95AH9CwQAIAVBEGohBSABQRBqIQEgAkEEayICDQALCws=';

export interface Desk {
	/** 가중치가 앞에, 셈하던 값이 뒤에 놓인 메모리 */
	f: Float32Array;
	/** w 칸부터 놓인 [m 줄 × n 칸] 행렬에 x 칸부터의 벡터를 곱하고 b 칸부터의 값을 더해 y 칸부터 적는다. m 과 n 은 4의 배수 */
	mul(w: number, b: number, m: number, n: number, x: number, y: number): void;
}
/** 같은 셈을 JavaScript 로 하는 작업대 */
function plainDesk(size: number): Desk {
	const f = new Float32Array(size);
	return { f, mul(w, b, m, n, x, y) {
		for (let j = 0; j < m; j += 4) {
			const p = w + j * n, q = p + n, r = q + n, s = r + n;
			let a0 = f[b + j], a1 = f[b + j + 1], a2 = f[b + j + 2], a3 = f[b + j + 3];
			for (let i = 0; i < n; i++) { const v = f[x + i]; a0 += v * f[p + i]; a1 += v * f[q + i]; a2 += v * f[r + i]; a3 += v * f[s + i]; }
			f[y + j] = a0; f[y + j + 1] = a1; f[y + j + 2] = a2; f[y + j + 3] = a3;
		}
	} };
}

let core: { mem: WebAssembly.Memory; run: (...a: number[]) => void } | null | undefined;
let desk: Desk | null = null, owner: object | null = null, busy = false, js = false;
/** 검사할 때 JavaScript 쪽 셈을 쓰게 한다 */
export const useJS = (on: boolean) => { js = on; desk = owner = null; };
export const hasSIMD = () => wake() !== null;
function wake() {
	if (core !== undefined) return core;
	try {
		const u = Uint8Array.from(atob(KERNEL), (c) => c.charCodeAt(0)), e = new WebAssembly.Instance(new WebAssembly.Module(u)).exports as unknown as { m: WebAssembly.Memory; mul: (...a: number[]) => void };
		core = { mem: e.m, run: e.mul };
	} catch { core = null; }
	return core;
}
function sharedDesk(size: number): Desk {
	if (desk && desk.f.length >= size) return desk;
	owner = null;
	const c = js ? null : wake();
	try {
		if (c) {
			const lack = size * 4 - c.mem.buffer.byteLength;
			if (lack > 0) c.mem.grow(Math.ceil(lack / 65536));
			return (desk = { f: new Float32Array(c.mem.buffer), mul: (w, b, m, n, x, y) => c.run(w * 4, b * 4, m, n, x * 4, y * 4) });
		}
	} catch { /* 메모리를 더 얻지 못하면 JavaScript 로 */ }
	return (desk = plainDesk(size));
}
/** 작업대를 빌려 work 를 한다. 모델이 바뀌었을 때만 가중치를 새로 올린다. work 안에서 또 부르면 작은 작업대를 따로 마련한다 */
export function borrow<R>(who: { packed: Float32Array; size: number }, work: (d: Desk) => R): R {
	if (busy) { const d = plainDesk(who.size); d.f.set(who.packed); return work(d); }
	busy = true;
	try {
		const d = sharedDesk(who.size);
		if (owner !== who) { d.f.set(who.packed); owner = who; }
		return work(d);
	} finally { busy = false; }
}
