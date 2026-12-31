/* 칸으로 된 동네 지도와 길 찾기. BFS·DFS, 다익스트라, A* 가 같은 지도를 쓴다. */
export const ROAD = 0, MUD = 1, WALL = 2;
/** 한 칸 들어가는 데 드는 시간 */
export const COST = [1, 5, Infinity] as const;

export interface Town { rows: number; cols: number; cell: readonly number[]; start: number; goal: number }

const MAP = [
	'........................',
	'.....##........#........',
	'.....##........#....~...',
	'...S.##..~~~~..#....~...',
	'.....##..~~~~..#........',
	'.....##..~~~~..####.....',
	'.....##..~~~~...........',
	'.........~~~~......G....',
	'.........~~~~..#........',
	'..####...~~~~..#........',
	'.........~~~~..#........',
	'...............#........'
];
export function parse(map: readonly string[]): Town {
	const rows = map.length, cols = map[0].length, all = map.join('');
	return { rows, cols, cell: [...all].map((c) => (c === '#' ? WALL : c === '~' ? MUD : ROAD)), start: all.indexOf('S'), goal: all.indexOf('G') };
}
export const HOME_TOWN = parse(MAP);

export type Way = 'bfs' | 'dfs' | 'best';
export interface Snapshot {
	/** 0 아직 모름, 1 다음에 볼 칸, 2 펼쳐 본 칸 */
	mark: Uint8Array;
	/** 출발점에서 여기까지 든 시간 (지금까지 아는 가장 짧은 것) */
	g: Float64Array;
	/** 여기 오기 바로 전 칸 */
	from: Int32Array;
	/** 몇 번째로 펼쳤는지 */
	turn: Int32Array;
	opened: number;
	now: number;
	/** 도착: 길, 막힘: null, 진행 중: undefined */
	path?: number[] | null;
}

export const far = (t: Town, i: number) => Math.abs(Math.floor(i / t.cols) - Math.floor(t.goal / t.cols)) + Math.abs((i % t.cols) - (t.goal % t.cols));
export function neighbors(t: Town, i: number): number[] {
	const r = Math.floor(i / t.cols), c = i % t.cols, out: number[] = [];
	if (r > 0) out.push(i - t.cols);
	if (c < t.cols - 1) out.push(i + 1);
	if (r < t.rows - 1) out.push(i + t.cols);
	if (c > 0) out.push(i - 1);
	return out.filter((j) => t.cell[j] !== WALL);
}
/** 길을 따라가는 데 드는 시간 */
export const cost = (t: Town, path: readonly number[]) => path.slice(1).reduce((s, i) => s + COST[t.cell[i]], 0);

export function begin(t: Town): Snapshot {
	const n = t.rows * t.cols, s: Snapshot = { mark: new Uint8Array(n), g: new Float64Array(n).fill(Infinity), from: new Int32Array(n).fill(-1), turn: new Int32Array(n), opened: 0, now: -1 };
	s.g[t.start] = 0; s.mark[t.start] = 1;
	return s;
}
/**
 * 한 칸을 펼친다. wait 는 '다음에 볼 칸' 을 넣은 차례대로 담고 있다.
 *  bfs  먼저 넣은 칸부터 꺼낸다    dfs  나중에 넣은 칸부터 꺼낸다
 *  best g + w·h 가 가장 작은 칸부터 꺼낸다 (w=0 다익스트라, w=1 A*)
 */
export function expand(t: Town, s0: Snapshot, wait: number[], way: Way, w = 0): Snapshot {
	const s: Snapshot = { ...s0, mark: s0.mark.slice(), g: s0.g.slice(), from: s0.from.slice(), turn: s0.turn.slice() };
	if (!wait.length) return { ...s, now: -1, path: null };
	let at = 0;
	if (way === 'dfs') at = wait.length - 1;
	else if (way === 'best') {
		const f = (i: number) => s.g[i] + w * far(t, i);
		for (let k = 1; k < wait.length; k++) {
			const d = f(wait[k]) - f(wait[at]);
			if (d < -1e-9 || (Math.abs(d) <= 1e-9 && far(t, wait[k]) < far(t, wait[at]) && w > 0)) at = k;
		}
	}
	const i = wait.splice(at, 1)[0];
	s.mark[i] = 2; s.turn[i] = ++s.opened; s.now = i;
	if (i === t.goal) { const p = [i]; while (s.from[p[0]] >= 0) p.unshift(s.from[p[0]]); s.path = p; return s; }
	const near = neighbors(t, i);
	/* DFS 는 뒤에서 꺼내므로 거꾸로 넣어야 위쪽부터 가 본다 */
	for (const j of way === 'dfs' ? near.reverse() : near) {
		const g = s.g[i] + COST[t.cell[j]];
		if (way === 'best') { if (g < s.g[j] && s.mark[j] !== 2) { s.g[j] = g; s.from[j] = i; if (s.mark[j] !== 1) wait.push(j); s.mark[j] = 1; } }
		else if (s.mark[j] === 0) { s.g[j] = g; s.from[j] = i; s.mark[j] = 1; wait.push(j); }
		else if (way === 'dfs' && s.mark[j] === 1) { s.g[j] = g; s.from[j] = i; wait.splice(wait.indexOf(j), 1); wait.push(j); }
	}
	return s;
}
/** 끝까지 돌린 결과 */
export function solve(t: Town, way: Way, w = 0): Snapshot {
	let s = begin(t); const wait = [t.start];
	while (s.path === undefined) s = expand(t, s, wait, way, w);
	return s;
}
