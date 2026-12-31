/* DBSCAN. 한 점에서 시작해, 반지름 안에 이웃이 충분히 많은 점을 따라 무리를 넓혀 간다. */
export type Pt = readonly [number, number];
/** 점의 무리 번호 자리에 쓰는 표시: 아직 안 본 점, 외톨이 */
export const UNSEEN = -2, LONE = -1;

/** 점마다 반지름 안의 이웃 (자기도 센다) */
export function neighbours(pts: readonly Pt[], radius: number): number[][] {
	const out: number[][] = pts.map((_, i) => [i]), r2 = radius * radius + 1e-9;
	for (let i = 0; i < pts.length; i++) for (let j = 0; j < i; j++) { const dx = pts[i][0] - pts[j][0], dy = pts[i][1] - pts[j][1]; if (dx * dx + dy * dy <= r2) { out[i].push(j); out[j].push(i); } }
	return out;
}
export interface Spread {
	/** 점마다 무리 번호(0부터). 외톨이 −1, 아직 안 봤으면 −2 */
	label: number[];
	/** 무리에 들어와 둘러볼 차례를 기다리는 점들 */
	wait: number[];
	/** 지금까지 생긴 무리 수 */
	groups: number;
	/** 누구의 이웃이라서 무리에 들어왔는지. 무리를 시작한 점과 외톨이는 −1 */
	by: number[];
	/** 방금 둘러본 점과 그때 새로 무리에 붙은 점들 */
	now: number; got: number[];
	/** 새 무리를 찾을 때 order 의 몇 번째부터 볼지 */
	at: number;
}
export const begin = (n: number): Spread => ({ label: new Array<number>(n).fill(UNSEEN), wait: [], groups: 0, by: new Array<number>(n).fill(-1), now: -1, got: [], at: 0 });

/** 한 점을 둘러본다. s 를 고쳐 쓴다. 볼 점이 없으면 false */
export function look(s: Spread, near: readonly number[][], need: number, order?: readonly number[]): boolean {
	const { label, wait, by } = s;
	s.got = [];
	const join = (p: number, g: number) => { for (const q of near[p]) if (label[q] < 0) { if (label[q] === UNSEEN && q !== p) wait.push(q); label[q] = g; if (q !== p) { by[q] = p; s.got.push(q); } } };
	if (wait.length) {
		const p = s.now = wait.shift()!;
		if (near[p].length >= need) join(p, label[p]);
		return true;
	}
	while (s.at < label.length && label[order ? order[s.at] : s.at] !== UNSEEN) s.at++;
	if (s.at === label.length) return false;
	const p = s.now = order ? order[s.at] : s.at;
	if (near[p].length < need) label[p] = LONE; else join(p, s.groups++);
	return true;
}
export const copy = (s: Spread): Spread => ({ ...s, label: s.label.slice(), wait: s.wait.slice(), by: s.by.slice() });
/** 더 둘러볼 점이 남았는지 */
export const more = (s: Spread) => s.wait.length > 0 || s.label.includes(UNSEEN);
/** 끝까지 */
export function dbscan(near: readonly number[][], need: number, order?: readonly number[]): Spread {
	const s = begin(near.length);
	while (look(s, near, need, order));
	return s;
}
/** 무리의 색 번호. 빽빽한 점 가운데 번호가 가장 작은 점을 가진 무리부터 0, 1, 2… 어디서 시작하든 같은 무리는 같은 색이 된다 */
export function hues(s: Spread, near: readonly number[][], need: number): number[] {
	const hue = new Array<number>(s.groups).fill(0); let c = 0; const seen = new Set<number>();
	s.label.forEach((g, i) => { if (g >= 0 && near[i].length >= need && !seen.has(g)) { seen.add(g); hue[g] = c++; } });
	return hue;
}
