/* 스펙트럼 군집. 가까운 사람끼리 줄로 잇고, 모두가 줄로 이어진 사람들의 평균 자리로 옮기기를 되풀이한다.
   키워서 보아 모양이 더 바뀌지 않게 된 자리가 줄로 만든 행렬의 고유벡터이고, 거기서 K-평균으로 나눈다. */
import { rng } from '../../kit/rng.ts';
import { paths } from '../../worlds/clusters/park.ts';
export type Pt = readonly [number, number];
/** 사람마다 줄로 이어진 상대의 번호 */
export type Lines = readonly (readonly number[])[];

/** 저마다 가장 가까운 k명에게 줄을 잇는다. 한쪽에서만 이어도 줄 하나다 */
export function link(pts: readonly Pt[], k: number): number[][] {
	const n = pts.length, near = pts.map(() => new Set<number>()), d = new Float64Array(k), who = new Int32Array(k);
	for (let i = 0; i < n; i++) {
		let c = 0;
		for (let j = 0; j < n; j++) {
			if (j === i) continue;
			const v = (pts[i][0] - pts[j][0]) ** 2 + (pts[i][1] - pts[j][1]) ** 2;
			if (c === k && v >= d[k - 1]) continue;
			let a = c < k ? c++ : k - 1;
			while (a > 0 && d[a - 1] > v) { d[a] = d[a - 1]; who[a] = who[a - 1]; a--; }
			d[a] = v; who[a] = j;
		}
		for (let a = 0; a < c; a++) { near[i].add(who[a]); near[who[a]].add(i); }
	}
	return near.map((s) => [...s].sort((a, b) => a - b));
}
/** 줄을 따라 오갈 수 있는 사람끼리 같은 번호 */
export function pieces(near: Lines): { of: number[]; count: number } {
	const of = new Array<number>(near.length).fill(-1); let count = 0;
	near.forEach((_, i) => { if (of[i] >= 0) return; const go = [i]; of[i] = count; while (go.length) for (const j of near[go.pop()!]) if (of[j] < 0) { of[j] = count; go.push(j); } count++; });
	return { of, count };
}

/** 모두가 한꺼번에, 줄로 이어진 사람들의 평균 자리로 옮긴다. times 번 되풀이한다 */
export function gather(near: Lines, seats: readonly Pt[], times = 1): Pt[] {
	const n = near.length; let x = Float64Array.from(seats, (p) => p[0]), y = Float64Array.from(seats, (p) => p[1]), a = new Float64Array(n), b = new Float64Array(n);
	for (let t = 0; t < times; t++) {
		for (let i = 0; i < n; i++) { const l = near[i]; let u = 0, v = 0; for (let j = 0; j < l.length; j++) { u += x[l[j]]; v += y[l[j]]; } a[i] = u / l.length; b[i] = v / l.length; }
		[x, a] = [a, x]; [y, b] = [b, y];
	}
	return Array.from(x, (v, i) => [v, y[i]]);
}
/** 줄 수로 무게를 단 한가운데와 퍼진 정도. 한가운데는 옮겨도 그대로 있고, 퍼진 정도는 조금씩 준다 */
export function frame(near: Lines, seats: readonly Pt[]): { at: Pt; size: number } {
	let w = 0, x = 0, y = 0, s = 0;
	near.forEach((l, i) => { w += l.length; x += l.length * seats[i][0]; y += l.length * seats[i][1]; }); x /= w; y /= w;
	near.forEach((l, i) => (s += l.length * ((seats[i][0] - x) ** 2 + (seats[i][1] - y) ** 2)));
	return { at: [x, y], size: Math.sqrt(s / w) };
}
/** 모이는 과정의 한 장면. seats 는 처음 크기로 되돌려 둔 자리이고, times 는 그러느라 지금까지 몇 배로 키웠는지 */
export interface Walk { seats: readonly Pt[]; turns: number; times: number }
/** 모두 합해 turns 번이 될 때까지 더 옮긴다. 옮길수록 그림이 줄어, 그대로 두면 수천 번 뒤에는 자리의 차이가 셈의 자릿수 아래로 사라진다. 그래서 장면마다 처음 크기로 되돌려 둔다 */
export function onward(near: Lines, start: readonly Pt[], w: Walk, turns: number): Walk {
	const seats = gather(near, w.seats, turns - w.turns), a = frame(near, start), b = frame(near, seats), k = a.size / b.size;
	return { seats: seats.map((p): Pt => [a.at[0] + k * (p[0] - b.at[0]), a.at[1] + k * (p[1] - b.at[1])]), turns, times: w.times * k };
}
/** 줄어든 그림을 처음 크기로 키운다. 다만 저마다 box(왼쪽 아래, 오른쪽 위)의 가장자리에서 rim 만큼은 떨어지게 한다. t 가 0이면 처음 자리들이 있던 데까지는 나가도 된다. times 는 몇 배로 키웠는지 */
export function enlarge(near: Lines, start: readonly Pt[], seats: readonly Pt[], box: readonly [Pt, Pt], rim: (i: number) => number, t = 1): { seats: Pt[]; times: number } {
	const a = frame(near, start), b = frame(near, seats); let times = a.size / b.size;
	for (const k of [0, 1]) {
		const all = start.map((p) => p[k]), least = Math.min(...all), most = Math.max(...all);
		seats.forEach((p, i) => {
			const d = p[k] - b.at[k], low = box[0][k] + rim(i), high = box[1][k] - rim(i);
			const room = d > 0 ? high + (1 - t) * Math.max(0, most - high) - a.at[k] : a.at[k] - low + (1 - t) * Math.max(0, low - least);
			if (times * Math.abs(d) > room) times = room / Math.abs(d);
		});
	}
	return { seats: seats.map((p) => [a.at[0] + times * (p[0] - b.at[0]), a.at[1] + times * (p[1] - b.at[1])]), times };
}

/** 옮겨도 모양은 그대로이고 크기만 줄어드는 배치(고유벡터)를 가장 덜 줄어드는 것부터 m개. 모두가 같은 자리에 선 첫째는 뺀다. value 는 한 번 옮길 때 몇 배가 되는지 */
export function steady(near: Lines, m = 6, turns = 14): { value: number[]; vector: Float64Array[] } {
	/* 대칭 행렬 S = D^-½ W D^-½ 로 바꾸어 거꾸로 거듭제곱을 한다. (1+ε)I − S 를 촐레스키로 나누어 두면 한 번에 n² 번만 셈하면 된다 */
	const n = near.length, r = near.map((l) => 1 / Math.sqrt(l.length)), L = new Float64Array(n * n), eps = 1e-5;
	for (let i = 0; i < n; i++) { L[i * n + i] = 1 + eps; for (const j of near[i]) L[i * n + j] = -r[i] * r[j]; }
	for (let j = 0; j < n; j++) {
		let d = L[j * n + j]; const b = j * n; for (let k = 0; k < j; k++) d -= L[b + k] ** 2;
		const p = Math.sqrt(d); L[b + j] = p;
		for (let i = j + 1; i < n; i++) { const a = i * n; let v = L[a + j]; for (let k = 0; k < j; k++) v -= L[a + k] * L[b + k]; L[a + j] = v / p; }
	}
	const g = rng(7), all = near.reduce((s, l) => s + l.length, 0), flat = Float64Array.from(near, (l) => Math.sqrt(l.length / all));
	const X = Array.from({ length: m }, () => Float64Array.from(near, () => g.normal()));
	const dot = (a: Float64Array, b: Float64Array) => { let s = 0; for (let i = 0; i < n; i++) s += a[i] * b[i]; return s; };
	const tidy = () => X.forEach((v, k) => { for (let pass = 0; pass < 2; pass++) for (const u of [flat, ...X.slice(0, k)]) { const c = dot(u, v); for (let i = 0; i < n; i++) v[i] -= c * u[i]; } const c = 1 / Math.sqrt(dot(v, v)); for (let i = 0; i < n; i++) v[i] *= c; });
	tidy();
	for (let t = 0; t < turns; t++) {
		for (const v of X) {
			for (let i = 0; i < n; i++) { const a = i * n; let s = v[i]; for (let k = 0; k < i; k++) s -= L[a + k] * v[k]; v[i] = s / L[a + i]; }
			for (let i = n - 1; i >= 0; i--) { const a = i * n, s = v[i] / L[a + i]; v[i] = s; for (let k = 0; k < i; k++) v[k] -= L[a + k] * s; }
		}
		tidy();
	}
	/* 남은 섞임은 m×m 행렬에서 푼다 (야코비 회전) */
	const S = X.map((v) => { const o = new Float64Array(n); for (let i = 0; i < n; i++) for (const j of near[i]) o[i] += r[i] * r[j] * v[j]; return o; }), H = X.map((v) => S.map((o) => dot(v, o)));
	for (let sweep = 0; sweep < 12; sweep++) for (let p = 0; p < m; p++) for (let q = p + 1; q < m; q++) {
		if (Math.abs(H[p][q]) < 1e-15) continue;
		const th = 0.5 * Math.atan2(2 * H[p][q], H[p][p] - H[q][q]), c = Math.cos(th), s = Math.sin(th);
		for (let k = 0; k < m; k++) { const a = H[p][k], b = H[q][k]; H[p][k] = c * a + s * b; H[q][k] = c * b - s * a; }
		for (let k = 0; k < m; k++) { const a = H[k][p], b = H[k][q]; H[k][p] = c * a + s * b; H[k][q] = c * b - s * a; }
		for (let i = 0; i < n; i++) { const a = X[p][i], b = X[q][i]; X[p][i] = c * a + s * b; X[q][i] = c * b - s * a; }
	}
	const order = X.map((_, k) => k).sort((a, b) => H[b][b] - H[a][a]);
	/* 줄 수로 무게를 단 퍼진 정도가 1이 되게 되돌린다 */
	return { value: order.map((k) => H[k][k]), vector: order.map((k) => Float64Array.from(X[k], (v, i) => v * r[i] * Math.sqrt(all))) };
}
/** 모이기를 끝없이 되풀이했을 때 남는 모양. 토막이 나 있으면 토막마다 한 점, 모두 이어져 있으면 둘째 고유벡터를 따라 한 줄로 선다. 크기는 enlarge 로 맞춘다 */
export function settle(near: Lines, start: readonly Pt[], part = pieces(near), slow = part.count > 1 ? null : steady(near)): Pt[] {
	if (!slow) {
		const w = new Float64Array(part.count), x = w.slice(), y = w.slice();
		start.forEach((p, i) => { const d = near[i].length, k = part.of[i]; w[k] += d; x[k] += d * p[0]; y[k] += d * p[1]; });
		return part.of.map((k) => [x[k] / w[k], y[k] / w[k]]);
	}
	const u = slow.vector[0]; let a = 0, b = 0;
	near.forEach((l, i) => { a += l.length * u[i] * start[i][0]; b += l.length * u[i] * start[i][1]; });
	return Array.from(u, (v) => [a * v, b * v]);
}
/** 서로 다른 무리를 잇는 줄. 나누려면 끊어야 한다 */
export function cuts(near: Lines, group: readonly number[]): [number, number][] {
	const out: [number, number][] = [];
	near.forEach((l, i) => { for (const j of l) if (j > i && group[i] !== group[j]) out.push([i, j]); });
	return out;
}
/** 무리마다 (끊은 줄 ÷ 그 무리 사람들에게 달린 줄 끝의 수)를 구해 더한 값. 작을수록 약한 곳을 끊은 것이다 */
export function ncut(near: Lines, group: readonly number[], K: number): { cut: number; ends: number[]; value: number } {
	const ends = new Array<number>(K).fill(0), out = ends.slice();
	near.forEach((l, i) => { ends[group[i]] += l.length; for (const j of l) if (group[j] !== group[i]) out[group[i]]++; });
	return { cut: out.reduce((s, v) => s + v, 0) / 2, ends, value: out.reduce((s, v, k) => s + v / Math.max(1, ends[k]), 0) };
}
/** 겹쳐 선 사람을 옆으로 비켜 세운다. first 를 맨 먼저 제자리에 놓고, 나머지는 앞사람과 gap(first 와는 room)보다 가까우면 해바라기 씨처럼 돌며 가장 가까운 빈자리를 찾는다. edge(왼쪽, 오른쪽, 위, 아래)를 주면 그 안에서만 찾는다 */
export function apart(seats: readonly Pt[], gap: number, first = 0, room = gap, edge = [-Infinity, Infinity, -Infinity, Infinity]): Pt[] {
	const out: Pt[] = new Array(seats.length), X: number[] = [], Y: number[] = [], g2 = gap * gap, r2 = room * room;
	for (const i of [first, ...seats.map((_, j) => j).filter((j) => j !== first)]) {
		const [x, y] = seats[i]; let px = x, py = y;
		for (let t = 1; t < 2500; t++) { let ok = px >= edge[0] && px <= edge[1] && py >= edge[2] && py <= edge[3]; for (let j = 0; ok && j < X.length; j++) if ((X[j] - px) ** 2 + (Y[j] - py) ** 2 < (j ? g2 : r2)) ok = false; if (ok) break; const d = gap * 0.5 * Math.sqrt(t), a = 2.399963 * t; px = x + d * Math.cos(a); py = y + d * Math.sin(a); }
		X.push(px); Y.push(py); out[i] = [px, py];
	}
	return out;
}

/* 화면과 시험이 함께 쓰는 사람들. DBSCAN 편의 산책로와 같고, 외따로 있는 사람들은 따로 둔다. from 은 어느 산책로에 있는지 */
const park = paths(59);
/** DBSCAN 편에서 두 무리를 하나로 붙여 버린 사람의 자리. 여기서는 주황 사람이 선다 */
export const HOME: Pt = [74.8, 71.9];
export const WALK: readonly Pt[] = park.pts.filter((_, i) => park.from[i] >= 0);
export const FROM: readonly number[] = park.from.filter((f) => f >= 0);
export const LONE: readonly Pt[] = park.pts.filter((p, i) => park.from[i] < 0 && Math.hypot(p[0] - HOME[0], p[1] - HOME[1]) > 1);
/** 무리의 번호를 원래 산책로와 더 많이 겹치는 쪽으로 맞춘다. 맞은편과 묶인 사람은 절반을 넘지 않는다 */
export const swap = (group: readonly number[], from = FROM): 0 | 1 => (from.filter((f, i) => group[i] !== f).length * 2 > from.length ? 1 : 0);
/** 주황 사람이 HOME 에 있을 때 [이을 이웃 수, 맞은편과 묶인 사람 수] */
export const MISS = [43, 11, 13, 9, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 3, 2, 4, 6, 8, 10, 10, 10, 11, 12, 14, 13, 13, 14].map((v, i) => [i + 2, v] as const);
