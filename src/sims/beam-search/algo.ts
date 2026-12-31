/*
  빔 서치: 후보 몇 개를 함께 들고 가며 문장을 잇는다. 걸음마다 후보에 다음 조각을 모두 붙여 보고, 점수가 높은 것부터 정한 수만 남긴다.
  모델은 worlds/story 의 이야기 GPT 이다. 여기서는 ‘다음 조각과 그 확률’을 돌려주는 함수 하나로만 쓴다.
*/
/** 지금까지 이은 조각 다음에 올 [조각 번호, 확률]. 확률이 높은 차례로 놓는다 */
export type Next = (ids: readonly number[]) => readonly (readonly [id: number, p: number])[];
/** 이어 붙인 갈래 하나. p 는 조각마다의 확률, all 은 모두 곱한 값 */
export interface Path { ids: number[]; p: number[]; all: number; end: boolean }
/** 한 걸음에서 남긴 후보(점수 차례)와, 버린 것 가운데 점수가 가장 높은 것 */
export interface Step { keep: Path[]; cut: Path | null }

export const START: Path = { ids: [], p: [], all: 1, end: false };
const LONG = 24;
const add = (h: Path, id: number, p: number, end: boolean): Path => ({ ids: [...h.ids, id], p: [...h.p, p], all: h.all * p, end });
/** 조각 하나의 평균 확률(기하평균). 이것으로 견주면 조각이 많은 문장도 밀리지 않는다 */
export const each = (h: Path) => h.all ** (1 / Math.max(1, h.ids.length));

/** width 개씩 들고 간다. width 가 1이면 매번 1등만 고르는 것과 같다. 끝난 문장도 자리 하나를 차지하고 남은 후보와 계속 견준다 */
export function beam(next: Next, stop: (id: number) => boolean, width: number, byEach = false): Step[] {
	const score = byEach ? each : (h: Path) => h.all, steps: Step[] = [];
	let keep = [START];
	while (steps.length < LONG && keep.some((h) => !h.end)) {
		/* 한 후보에서 나온 것은 많아야 width 개가 남으므로, 위에서 하나 더까지만 붙여 보면 된다 */
		const all = keep.flatMap((h) => (h.end ? [h] : next(h.ids).slice(0, width + 1).map(([id, p]) => add(h, id, p, stop(id))))).sort((a, b) => score(b) - score(a));
		keep = all.slice(0, width);
		steps.push({ keep, cut: all[width] ?? null });
	}
	return steps;
}
/** 확률이 가장 높은 문장을 빠짐없이 뒤져 찾는다. 곱은 이을수록 작아지기만 하므로, 이미 찾은 문장보다 작아진 갈래는 더 볼 필요가 없다 */
export function best(next: Next, stop: (id: number) => boolean): Path {
	let top = beam(next, stop, 1).at(-1)!.keep[0], open = [START];
	while (open.length) {
		open.sort((a, b) => a.all - b.all);
		const h = open.pop()!;
		for (const [id, p] of next(h.ids)) {
			if (h.all * p <= top.all) break; // 높은 차례로 놓여 있으므로 뒤는 볼 것도 없다
			const g = add(h, id, p, stop(id));
			if (g.end) top = g; else open.push(g);
		}
		open = open.filter((x) => x.all > top.all);
	}
	return top;
}

export interface Node {
	/** 이은 조각 번호를 늘어놓은 것 */
	key: string; id: number;
	/** 몇 번째 조각인가. 뿌리는 0 */
	depth: number; p: number; all: number; end: boolean;
	up: Node | null; kids: Node[];
	/** 놓일 줄. 1등 갈래는 어미와 같은 줄에 놓여서, 매번 1등만 고른 길이 맨 윗줄이 된다 */
	row: number;
	/** 그리지 않은 갈래들의 곱 */
	rest: number[];
}
/** 앞부분이 같은 갈래를 겹쳐 나무로 만든다. 갈림길마다 확률이 높은 것이 위에 온다 */
export function tree(next: Next, paths: readonly Path[], small = 0.004): { nodes: Node[]; rows: number } {
	const root: Node = { key: '', id: -1, depth: 0, p: 1, all: 1, end: false, up: null, kids: [], row: 0, rest: [] }, nodes: Node[] = [];
	for (const h of paths) {
		let at = root;
		h.ids.forEach((id, i) => {
			const key = h.ids.slice(0, i + 1).join();
			let k = at.kids.find((x) => x.id === id);
			if (!k) at.kids.push((k = { key, id, depth: i + 1, p: h.p[i], all: at.all * h.p[i], end: h.end && i === h.ids.length - 1, up: at, kids: [], row: 0, rest: [] }));
			at = k;
		});
	}
	let rows = 0;
	const visit = (n: Node) => {
		nodes.push(n); n.row = rows;
		n.kids.sort((a, b) => b.p - a.p).forEach((k, i) => { if (i) rows++; visit(k); });
		if (n.kids.length) n.rest = next(n.key ? n.key.split(',').map(Number) : []).filter(([id, p]) => n.all * p > small && !n.kids.some((k) => k.id === id)).map(([, p]) => n.all * p);
	};
	visit(root);
	return { nodes, rows: rows + 1 };
}
/** 갈래가 지나는 마디의 이름들 (뿌리 포함) */
export const route = (h: Path, upto = h.ids.length) => Array.from({ length: Math.min(upto, h.ids.length) + 1 }, (_, i) => h.ids.slice(0, i).join());
