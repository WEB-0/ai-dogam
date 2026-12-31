/* 에이다부스트. 세로나 가로로 그은 선 하나짜리 모델을 차례로 더한다.
   정답은 +1(턱끈)과 −1(나머지). 틀린 점의 무게를 키워 다음 선이 그 점을 더 신경 쓰게 한다. */
import type { Data } from '../../worlds/trees/tree.ts';

export interface Line {
	f: number; t: number;
	/** 기준값보다 큰 쪽의 답. +1 턱끈, −1 나머지 */
	s: 1 | -1;
	/** 무게로 잰 틀린 비율 ε */
	err: number;
	/** 발언권 α = ½ ln((1−ε)/ε) */
	a: number;
}
export interface Step {
	lines: readonly Line[];
	/** 점마다의 무게. 합은 1 */
	w: Float64Array;
}
export const sayLine = (l: Line, x: ArrayLike<number>) => (x[l.f] > l.t ? l.s : -l.s);
/** 지금까지의 선들이 발언권만큼 무게를 실어 낸 합. 0보다 크면 턱끈 */
export const total = (lines: readonly Line[], x: ArrayLike<number>) => { let s = 0; for (const l of lines) s += l.a * sayLine(l, x); return s; };

/** 특징마다 값 차례로 줄 세운 번호. 한 번만 해 두면 된다 */
export const presort = (d: Data, rows: readonly number[]) => d.x.map((x) => Int32Array.from(rows).sort((a, b) => x[a] - x[b]));

/** 무게로 잰 틀린 비율이 가장 작은 선. 모든 자리와 두 방향을 다 본다 */
export function pick(d: Data, y: Int8Array, w: Float64Array, line: readonly Int32Array[]): Line {
	let b = { f: 0, t: -Infinity, s: 1 as 1 | -1, err: Infinity };
	for (let f = 0; f < d.x.length; f++) {
		const o = line[f], x = d.x[f], n = o.length;
		let e = 0; for (let k = 0; k < n; k++) if (y[o[k]] < 0) e += w[o[k]]; // 모두 턱끈이라고 답할 때 틀리는 무게
		for (let k = 0; k < n - 1; k++) {
			const i = o[k]; e += y[i] > 0 ? w[i] : -w[i]; // i 를 나머지 쪽으로 옮긴다
			if (x[o[k + 1]] === x[i]) continue;
			const t = (x[i] + x[o[k + 1]]) / 2;
			if (e < b.err - 1e-12) b = { f, t, s: 1, err: e };
			if (1 - e < b.err - 1e-12) b = { f, t, s: -1, err: 1 - e };
		}
	}
	const err = Math.max(b.err, 1e-10);
	return { ...b, err, a: 0.5 * Math.log((1 - err) / err) };
}
export const start = (n: number, rows: readonly number[]): Step => { const w = new Float64Array(n); for (const i of rows) w[i] = 1 / rows.length; return { lines: [], w }; };
/** 선 하나를 더하고, 틀린 점의 무게를 키운다 */
export function add(d: Data, y: Int8Array, rows: readonly number[], line: readonly Int32Array[], p: Step): Step {
	const l = pick(d, y, p.w, line), w = p.w.slice(), up = Math.exp(l.a), down = Math.exp(-l.a);
	let z = 0;
	for (const i of rows) { w[i] *= (d.x[l.f][i] > l.t ? l.s : -l.s) === y[i] ? down : up; z += w[i]; }
	for (const i of rows) w[i] /= z;
	return { lines: [...p.lines, l], w };
}
export const signs = (y: Uint8Array) => Int8Array.from(y, (v) => (v ? 1 : -1));
/** 선을 1, 2, … 개 더했을 때 맞힌 비율. 0번째는 선이 하나도 없을 때(모두 나머지라고 답할 때) */
export function record(lines: readonly Line[], d: Data, y: Int8Array, rows: readonly number[]): number[] {
	const s = new Float64Array(rows.length), hit = () => rows.reduce((n, i, k) => n + ((s[k] > 0 ? 1 : -1) === y[i] ? 1 : 0), 0) / rows.length, out = [hit()];
	for (const l of lines) { rows.forEach((i, k) => { s[k] += l.a * (d.x[l.f][i] > l.t ? l.s : -l.s); }); out.push(hit()); }
	return out;
}
