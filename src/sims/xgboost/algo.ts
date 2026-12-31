/* XGBoost·LightGBM. 부스팅을 빠르게 하는 두 가지를 따로 계산한다.
   1) 나무를 가를 자리를 모두 살펴보기 · 칸(히스토그램)으로 묶어 경계만 살펴보기
   2) 잎의 수가 같을 때 층별로 키우기 · 이득이 큰 잎부터 키우기
   G 는 남은 오차의 합, H 는 줄의 수다. 틀린 정도를 제곱으로 재면 두 번 미분한 값이 줄마다 1 이라 H 가 곧 줄의 수가 된다. */
import { rng } from '../../kit/rng.ts';
import { worth } from '../../worlds/trees/regress.ts';

/** 잎의 답을 0 쪽으로 당기는 세기 λ. XGBoost 의 기본값과 같은 1 */
export const LAM = 1;
/** 두 쪽으로 가를 때 줄어드는 제곱 오차 */
export const gainOf = (a: number, h: number, G: number, H: number, lam = LAM) => worth(a, h, lam) + worth(G - a, H - h, lam) - worth(G, H, lam);

/* ── 1. 대여소마다 적은 큰 자료 ─────────────────────────────── */
export interface Rows { x: Float32Array; r: Float32Array; /** 평균. 여기에 r 을 더하면 원래 대여 수 */ mean: number }
export interface Day { readonly temp: number; readonly count: number }
export const STATIONS = 1000;

/** 하루 기록을 대여소 1,000곳의 기록으로 나눈다. 앞의 352줄이 첫째 대여소, 다음 352줄이 둘째 대여소다.
    대여소마다 붐비는 정도와 기온이 조금씩 다르고, 날마다 우연히 흔들린다. 실제 기록이 아니라 만든 값이다. */
export function spreadOut(days: readonly Day[], stations = STATIONS, seed = 11): { x: Float32Array; y: Float32Array } {
	const r = rng(seed), bell = Float32Array.from({ length: 4096 }, () => r.normal(0, 1)), n = days.length * stations;
	const x = new Float32Array(n), y = new Float32Array(n);
	/* 70만 번을 뽑으므로 정규분포에서 미리 뽑아 둔 4,096개를 빠른 난수로 골라 쓴다 */
	let u = seed >>> 0, k = 0;
	const nudge = () => { u = (Math.imul(u, 1664525) + 1013904223) >>> 0; return bell[u >>> 20]; };
	for (let s = 0; s < stations; s++) {
		const share = (s ? Math.exp(0.45 * nudge() - 0.1) : 1) / STATIONS, lean = 0.4 * nudge();
		for (const d of days) { const mu = d.count * share; x[k] = d.temp + lean + 0.5 * nudge(); y[k++] = Math.max(0, Math.round(mu + Math.sqrt(2 * mu) * nudge())); }
	}
	return { x, y };
}
/** 앞의 n 줄만 쓴다. r 은 평균을 답으로 냈을 때 남은 오차 */
export function residue(all: { x: Float32Array; y: Float32Array }, n: number): Rows {
	let s = 0; for (let i = 0; i < n; i++) s += all.y[i];
	const mean = s / n, r = new Float32Array(n);
	for (let i = 0; i < n; i++) r[i] = all.y[i] - mean;
	return { x: all.x.subarray(0, n), r, mean };
}

/** 값 차례로 정렬한 줄 번호. 값과 번호를 수 하나에 묶어 브라우저의 기본 정렬에 맡긴다. 비교 함수를 주는 것보다 네 배쯤 빠르다 */
export function lineUp({ x }: Rows): Int32Array {
	const n = x.length, key = new Float64Array(n), who = new Int32Array(n), bits = new Int32Array(1), f = new Float32Array(bits.buffer);
	/* 실수를 크기 차례가 같은 정수로 바꾼다 */
	for (let i = 0; i < n; i++) { f[0] = x[i]; const b = bits[0]; key[i] = (b < 0 ? -(b & 0x7fffffff) : b) * 1048576 + i; }
	key.sort();
	for (let i = 0; i < n; i++) { const m = key[i] % 1048576; who[i] = m < 0 ? m + 1048576 : m; }
	return who;
}
export interface Pick {
	/** 이 값보다 작으면 왼쪽 */
	at: number; gain: number;
	/** 왼쪽에 남은 오차의 합과 줄의 수 */
	GL: number; HL: number; G: number; H: number;
	/** 살펴본 자리의 수 */
	seen: number;
}
/** 정렬한 차례를 따라가며 값이 다른 두 줄 사이를 모두 살펴본다 */
export function lookAll({ x, r }: Rows, who: Int32Array): Pick {
	const H = x.length; let G = 0; for (let i = 0; i < H; i++) G += r[i];
	const whole = worth(G, H, LAM); let a = 0, last = x[who[0]], seen = 0, gain = 0, GL = 0, HL = 0, at = NaN;
	for (let i = 1; i < H; i++) {
		a += r[who[i - 1]]; const v = x[who[i]];
		if (v === last) continue;
		const b = G - a, s = (a * a) / (i + LAM) + (b * b) / (H - i + LAM) - whole; seen++;
		if (s > gain) { gain = s; GL = a; HL = i; at = (last + v) / 2; }
		last = v;
	}
	return { at, gain, GL, HL, G, H, seen };
}
/** 줄의 수가 고르게 들도록 B 칸으로 나누는 경계 B−1 개. edge[k] 보다 작으면 k 번 칸까지 */
export function cuts({ x }: Rows, who: Int32Array, B: number): Float32Array {
	const n = who.length, out: number[] = [];
	for (let k = 1; k < B; k++) { let c = Math.round((n * k) / B); while (c > 0 && x[who[c]] === x[who[c - 1]]) c--; if (c > 0) { const v = Math.fround((x[who[c - 1]] + x[who[c]]) / 2); if (!out.length || v > out[out.length - 1]) out.push(v); } }
	return Float32Array.from(out);
}
/** 줄마다 몇 번 칸에 드는지 적어 둔다. 처음 한 번만 하면 된다 */
export function number({ x }: Rows, edge: Float32Array): Uint8Array {
	const n = x.length, bin = new Uint8Array(n);
	for (let i = 0; i < n; i++) { const v = x[i]; let lo = 0, hi = edge.length; while (lo < hi) { const m = (lo + hi) >> 1; if (v < edge[m]) hi = m; else lo = m + 1; } bin[i] = lo; }
	return bin;
}
export interface Bins { G: Float64Array; H: Float64Array }
/** 줄을 한 번 훑으며 칸마다 남은 오차의 합과 줄의 수를 더한다 */
export function pour({ r }: Rows, bin: Uint8Array, B: number): Bins {
	const G = new Float64Array(B), H = new Float64Array(B);
	for (let i = 0; i < bin.length; i++) { const k = bin[i]; G[k] += r[i]; H[k]++; }
	return { G, H };
}
/** 칸의 경계마다 이득을 잰다 */
export function gains({ G, H }: Bins): { gain: Float64Array; GL: Float64Array; HL: Float64Array; G: number; H: number } {
	const m = G.length - 1, gain = new Float64Array(m), GL = new Float64Array(m), HL = new Float64Array(m);
	let g = 0, h = 0; for (let k = 0; k <= m; k++) { g += G[k]; h += H[k]; }
	let a = 0, b = 0;
	for (let k = 0; k < m; k++) { GL[k] = a += G[k]; HL[k] = b += H[k]; gain[k] = gainOf(a, b, g, h); }
	return { gain, GL, HL, G: g, H: h };
}
export function lookEdges(bins: Bins, edge: Float32Array): Pick {
	const e = gains(bins); let k = 0; for (let i = 1; i < e.gain.length; i++) if (e.gain[i] > e.gain[k]) k = i;
	return { at: edge[k], gain: e.gain[k], GL: e.GL[k], HL: e.HL[k], G: e.G, H: e.H, seen: edge.length };
}

/** f 를 한 번 하는 데 걸리는 시간(ms). 시계가 거친 브라우저도 있어 least ms 를 넘을 때까지 되풀이해 나눈다.
    그렇게 여러 번 재어 다른 일에 가장 덜 방해받은, 곧 가장 짧은 값을 쓴다. 화면이 멈추지 않게 사이마다 쉰다 */
export async function clock(f: () => unknown, { least = 6, now = () => performance.now(), rest = () => new Promise<unknown>((r) => setTimeout(r)) } = {}): Promise<number> {
	const run = (k: number) => { const t = now(); for (let i = 0; i < k; i++) f(); return now() - t; };
	let k = 1, t = run(1);
	while (t < least && k < 1e6) { k = Math.min(1e6, Math.max(k + 1, Math.ceil((k * least * 1.2) / Math.max(t, 0.05)))); t = run(k); }
	for (let i = t > 25 ? 2 : 5; i > 0; i--) { await rest(); t = Math.min(t, run(k)); }
	return t / k;
}

/* ── 2. 나무를 키우는 차례 ──────────────────────────────────── */
export interface Limb {
	/** 뿌리 1, 왼쪽 아이 2k, 오른쪽 아이 2k+1 */
	id: number; depth: number; rows: Int32Array;
	G: number; H: number;
	/** 가장 좋은 자리에서 갈랐을 때의 이득. 더 가를 수 없으면 0 */
	gain: number; f: number; t: number;
	L: Limb | null; R: Limb | null;
}
export interface Field { x: readonly Float64Array[]; r: Float64Array }
function limb({ x, r }: Field, id: number, depth: number, rows: Int32Array): Limb {
	const H = rows.length; let G = 0; for (const i of rows) G += r[i];
	const me: Limb = { id, depth, rows, G, H, gain: 0, f: -1, t: NaN, L: null, R: null };
	x.forEach((v, f) => {
		const o = rows.slice().sort((i, j) => v[i] - v[j] || i - j); let a = 0;
		for (let k = 1; k < H; k++) { a += r[o[k - 1]]; if (v[o[k]] === v[o[k - 1]]) continue; const s = gainOf(a, k, G, H); if (s > me.gain + 1e-6) { me.gain = s; me.f = f; me.t = (v[o[k]] + v[o[k - 1]]) / 2; } }
	});
	return me;
}
/** 잎 하나를 가장 좋은 자리에서 가른다. 원래 나무는 그대로 두고 새 나무를 돌려준다 */
export function part(d: Field, root: Limb, id: number): Limb {
	if (root.id === id) {
		if (root.f < 0) return root;
		const v = d.x[root.f];
		return { ...root, L: limb(d, 2 * id, root.depth + 1, root.rows.filter((i) => v[i] < root.t)), R: limb(d, 2 * id + 1, root.depth + 1, root.rows.filter((i) => v[i] >= root.t)) };
	}
	if (!root.L) return root;
	/* id 를 이 마디의 층까지 거슬러 올라가면 왼쪽 자손인지 오른쪽 자손인지 알 수 있다 */
	let k = id; while (k > 2 * root.id + 1) k = Math.floor(k / 2);
	return k === 2 * root.id ? { ...root, L: part(d, root.L, id) } : { ...root, R: part(d, root.R!, id) };
}
export const plant = (d: Field) => limb(d, 1, 0, Int32Array.from(d.r, (_, i) => i));
export const limbs = (a: Limb): Limb[] => (a.L ? [a, ...limbs(a.L), ...limbs(a.R!)] : [a]);
/** 왼쪽부터 차례로 선 잎 */
export const leaves = (a: Limb): Limb[] => (a.L ? [...leaves(a.L), ...leaves(a.R!)] : [a]);
/** 다음에 가를 잎. leaf 이득이 가장 큰 잎, level 위층부터 왼쪽부터 */
export function upNext(root: Limb, order: 'leaf' | 'level'): Limb | null {
	return leaves(root).filter((a) => a.f >= 0).reduce<Limb | null>((b, a) => (!b || (order === 'leaf' ? a.gain > b.gain : a.depth < b.depth) ? a : b), null);
}
export function raise(d: Field, root: Limb, order: 'leaf' | 'level', upto: number): Limb {
	let t = root; for (let n = leaves(t).length; n < upto; n++) { const a = upNext(t, order); if (!a) break; t = part(d, t, a.id); }
	return t;
}
/** 배운 자료에서 틀린 정도. 잎의 답은 G/(H+λ) */
export function off(d: Field, root: Limb): number {
	let s = 0; for (const a of leaves(root)) { const v = a.G / (a.H + LAM); for (const i of a.rows) s += (d.r[i] - v) ** 2; }
	return Math.sqrt(s / d.r.length);
}

/** 산의 모양을 그릴 점들. 기온을 가는 눈금으로 나누고 눈금마다 가장 큰 이득만 남긴다 */
export function ridge({ x, r }: Rows, who: Int32Array, wide: number): [number, number][] {
	const H = x.length, out: [number, number][] = []; let G = 0; for (let i = 0; i < H; i++) G += r[i];
	let a = 0, last = x[who[0]], slot = NaN;
	for (let i = 1; i < H; i++) {
		a += r[who[i - 1]]; const v = x[who[i]];
		if (v === last) continue;
		const at = (last + v) / 2, s = gainOf(a, i, G, H), k = Math.floor(at / wide), top = out[out.length - 1];
		if (k !== slot) { out.push([at, s]); slot = k; } else if (s > top[1]) { top[0] = at; top[1] = s; }
		last = v;
	}
	return out;
}
