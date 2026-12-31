/* 메시지 패싱 신경망(MPNN). 원자마다 숫자 WIDTH 개(h)를 지니고, 결합으로 이어진 원자끼리 쪽지를 주고받으며 고친다.
     쪽지    w 가 v 에게 보내는 것 = A[결합] h_w        A 는 결합의 종류(단일, 이중, 삼중)마다 하나씩 배운 표
     고치기  h_v ← ReLU(W h_v + 받은 쪽지의 합 + b)     모든 원자가 한꺼번에. 같은 규칙을 정해진 횟수만큼 되풀이한다
     모으기  S = Σ r·h_v,  끓는점 = 100 √S (절대온도)   r 도 h 도 0 이상이라 원자마다 내는 점수는 0 이상이다
   처음 숫자 h 는 원소마다 하나씩 배운다(EMB). 그래서 쪽지를 주고받기 전에는 어느 원소인지만 안다.
   Gilmer 와 동료들(2017)의 모델도 쪽지는 A(결합의 특징) h_w 이다. 여기서는 A 를 결합의 종류마다 표 하나로 두고, 고치기(논문은 GRU)와 모으기(논문은 set2set)는 더하기로 줄였다.
   제곱근으로 바꾸는 까닭: 사슬 모양 알케인의 끓는점을 절대온도로 재어 제곱하면 탄소 하나마다 거의 같은 만큼 늘어, 더하기로 맞히기 좋다.
   가중치(weights.ts)는 tools/train/mpnn.mts 가 쪽지 횟수마다 따로 학습해 적는다. 여기서는 곱하고 더하기만 해서 어느 브라우저에서나 결과가 같다. */
import { WEIGHTS } from './weights.ts';

/** 원자마다 지니는 숫자의 수, 쪽지를 주고받는 횟수의 끝 */
export const WIDTH = 8, MOST = 3;
/** 원소의 번호 */
export const C = 0, H = 1, O = 2;
/** 분자. el 은 원자마다의 원소, near 는 원자마다 [결합의 종류(0 단일, 1 이중, 2 삼중), 이웃 원자] */
export interface Mol { el: number[]; near: [kind: number, to: number][][] }
/** 배운 수: 처음 숫자(3 × D), 자기 숫자에 곱하는 W(D × D), 결합마다의 표 A(3 × D × D), 더하는 b(D), 점수로 바꾸는 r(D). 줄 벡터에 오른쪽에서 곱한다 */
export interface Net { emb: ArrayLike<number>; W: ArrayLike<number>; A: ArrayLike<number>; b: ArrayLike<number>; r: ArrayLike<number> }

/** 고리가 없는 C 와 O 의 SMILES 를 읽고, 남는 자리를 수소로 채운다 */
export function parse(smiles: string): Mol {
	const el: number[] = [], near: Mol['near'] = [], open: number[] = [];
	const add = (e: number) => { el.push(e); near.push([]); return el.length - 1; }, tie = (a: number, b: number, k: number) => { near[a].push([k, b]); near[b].push([k, a]); };
	let last = -1, kind = 0;
	for (const c of smiles) {
		if (c === '(') open.push(last); else if (c === ')') last = open.pop()!; else if (c === '=') kind = 1; else if (c === '#') kind = 2;
		else { const i = add(c === 'O' ? O : C); if (last >= 0) tie(last, i, kind); last = i; kind = 0; }
	}
	for (let i = 0, n = el.length; i < n; i++) for (let free = (el[i] === O ? 2 : 4) - near[i].reduce((s, [k]) => s + k + 1, 0); free > 0; free--) tie(i, add(H), 0);
	return { el, near };
}
/** 줄 벡터 x 에 표를 곱해 out 에 더한다. at 은 표가 시작하는 자리 */
function times(out: number[], x: readonly number[], m: ArrayLike<number>, at = 0) { const D = out.length; for (let p = 0; p < D; p++) { const v = x[p]; if (v) for (let q = 0; q < D; q++) out[q] += v * m[at + p * D + q]; } }
/** w 가 종류 kind 의 결합을 따라 보내는 쪽지 */
export function note(net: Net, h: readonly number[], kind: number): number[] { const out = h.map(() => 0); times(out, h, net.A, kind * h.length * h.length); return out; }
/** 고치기 전에 자기 숫자에서 나오는 몫 W h + b */
export function own(net: Net, h: readonly number[]): number[] { const out = Array.from(net.b); times(out, h, net.W); return out; }

export interface Read { /** h[t][v]: 쪽지를 t번 주고받은 뒤 원자 v 의 숫자들 */ h: number[][][]; /** 원자마다의 점수, 그 합, 끓는점(°C) */ score: number[]; sum: number; temp: number }
/** 점수의 합을 끓는점으로 바꾸고, 되돌린다 */
export const toTemp = (sum: number): number => 100 * Math.sqrt(sum) - 273.15, toSum = (temp: number): number => ((temp + 273.15) / 100) * ((temp + 273.15) / 100);
/** 분자 하나를 쪽지 T 번으로 읽는다 */
export function read(net: Net, mol: Mol, T: number): Read {
	const D = net.b.length, h = [mol.el.map((e) => Array.from({ length: D }, (_, q) => net.emb[e * D + q]))];
	for (let t = 1; t <= T; t++) h.push(mol.near.map((nb, v) => { const x = own(net, h[t - 1][v]); for (const [k, w] of nb) times(x, h[t - 1][w], net.A, k * D * D); return x.map((q) => (q > 0 ? q : 0)); }));
	const score = h[T].map((x) => x.reduce((s, v, q) => s + v * net.r[q], 0)), sum = score.reduce((a, b) => a + b, 0);
	return { h, score, sum, temp: toTemp(sum) };
}
/** 쪽지 횟수마다 따로 배운 신경망 */
export const NETS: readonly Net[] = WEIGHTS;
export const answer = (mol: Mol, T: number): Read => read(NETS[T], mol, T);
/** 미리 재어 둔 것(tools/train/mpnn.mts). 시작 가중치를 바꾸어 seeds 번씩 학습했을 때 쪽지 0번, 1번, … 에서 틀린 만큼의 평균(°C)과, 물의 끓는점이라고 답한 값의 끝과 끝. few 는 분자 known 개로만 쪽지 두 번짜리를 runs 번 학습한 평균 */
export const RUNS = { seeds: 10, taught: [23.8, 11.0, 5.2, 4.4], unseen: [32.5, 12.7, 6.1, 6.0], water: [[-73, -73], [72, 97], [42, 164], [-34, 190]], few: { known: 40, runs: 20, taught: 1.5, unseen: 15.6 } };

/** 많은 분자의 끓는점만 한꺼번에(그래프의 점). 원자를 모두 한 줄로 이어 붙이고 read 와 같은 차례로 곱하고 더한다. link 는 원자마다 [결합의 종류, 이웃]이 이어진 것이고 from 은 그 시작 자리 */
export interface Batch { el: number[]; from: number[]; link: number[]; ends: number[] }
export function batch(mols: readonly Mol[]): Batch {
	const b: Batch = { el: [], from: [], link: [], ends: [] };
	for (const m of mols) { const at = b.el.length; m.el.forEach((e, v) => { b.el.push(e); b.from.push(b.link.length); for (const [k, w] of m.near[v]) b.link.push(k, at + w); }); b.ends.push(b.el.length); }
	b.from.push(b.link.length); return b;
}
export function temps(net: Net, { el, from, link, ends }: Batch, T: number): number[] {
	const D = net.b.length, n = el.length, W = Float64Array.from(net.W), A = Float64Array.from(net.A); let h = new Float64Array(n * D), x = new Float64Array(n * D);
	const add = (o: number, i: number, m: Float64Array, z: number) => { for (let p = 0; p < D; p++) { const v = h[i + p]; if (v) for (let q = 0; q < D; q++) x[o + q] += v * m[z + p * D + q]; } };
	for (let v = 0; v < n; v++) for (let q = 0; q < D; q++) h[v * D + q] = net.emb[el[v] * D + q];
	for (let t = 0; t < T; t++) {
		for (let v = 0, o = 0; v < n; v++, o += D) { for (let q = 0; q < D; q++) x[o + q] = net.b[q]; add(o, o, W, 0); for (let e = from[v]; e < from[v + 1]; e += 2) add(o, link[e + 1] * D, A, link[e] * D * D); for (let q = 0; q < D; q++) if (x[o + q] < 0) x[o + q] = 0; }
		[h, x] = [x, h];
	}
	let v = 0; return ends.map((end) => { let sum = 0; for (; v < end; v++) { let s = 0; for (let q = 0; q < D; q++) s += h[v * D + q] * net.r[q]; sum += s; } return toTemp(sum); });
}

/** 원자 from 에서 결합을 몇 개 지나야 닿는가 */
export function steps(mol: Mol, from: number): number[] {
	const d = mol.el.map(() => -1), go = [from]; d[from] = 0;
	for (const v of go) for (const [, w] of mol.near[v]) if (d[w] < 0) { d[w] = d[v] + 1; go.push(w); }
	return d;
}
/** 이어진 방식이 같으면 같은 글자가 나오는 이름. 고리가 없으니 뿌리(첫 산소, 없으면 가운데에서 가장 작은 것)를 정해 가지를 차례로 적으면 된다 */
export function same(mol: Mol): string {
	const write = (v: number, from: number): string => 'CHO'[mol.el[v]] + mol.near[v].filter(([, w]) => w !== from).map(([k, w]) => `(${k}${write(w, v)})`).sort().join('');
	const roots = mol.el.flatMap((e, v) => (e === O ? [v] : [])); return (roots.length ? roots : mol.el.map((_, v) => v)).map((v) => write(v, -1)).sort()[0];
}
