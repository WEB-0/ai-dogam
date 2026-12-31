/*
  네 칸 잇기. 가로 5, 세로 4의 작은 판에서 돌은 고른 열의 맨 아래 빈칸으로 떨어진다.
  가로·세로·대각선으로 넷을 먼저 이으면 이기고, 판이 다 차면 비긴다.

  판은 정수 둘에 담는다. 열마다 5비트를 쓰고 맨 위 비트는 늘 비워 두어 옆 열과 섞이지 않는다.
      4  9 14 19 24   ← 늘 0
      3  8 13 18 23
      2  7 12 17 22
      1  6 11 16 21
      0  5 10 15 20   ← 맨 아래 줄
*/
export const W = 5, H = 4, CELLS = W * H, S = H + 1;

export interface Pos {
	/** 이제 둘 쪽의 돌 */
	me: number;
	/** 방금 둔 쪽의 돌 */
	op: number;
	/** 놓인 돌의 수 */
	n: number;
}
export const EMPTY: Pos = { me: 0, op: 0, n: 0 };

const FLOOR = (c: number) => 1 << (c * S);
const COL = (c: number) => ((1 << H) - 1) << (c * S);
/** 그 열에 아직 자리가 있는가 */
export const open = (all: number, c: number) => (all & (1 << (c * S + H - 1))) === 0;
/** 그 열에 두면 채워지는 칸 */
export const landing = (all: number, c: number) => (all + FLOOR(c)) & COL(c);
/** 넷이 이어졌는가 */
export function four(b: number): boolean {
	let m = b & (b >> S); if (m & (m >> (2 * S))) return true; // 가로
	m = b & (b >> 1); if (m & (m >> 2)) return true; // 세로
	m = b & (b >> (S + 1)); if (m & (m >> (2 * S + 2))) return true; // 오른쪽 위로
	m = b & (b >> (S - 1)); return (m & (m >> (2 * S - 2))) !== 0; // 오른쪽 아래로
}
export function play(p: Pos, c: number): Pos {
	return { me: p.op, op: p.me | landing(p.me | p.op, c), n: p.n + 1 };
}
/** 끝난 판이면 이제 둘 쪽에서 본 결과: −1 졌다, 0 비겼다. 아직이면 null. (둘 차례에 이미 이겨 있을 수는 없다) */
export function ended(p: Pos): -1 | 0 | null {
	return four(p.op) ? -1 : p.n === CELLS ? 0 : null;
}
/** 둘 수 있는 열 */
export function moves(p: Pos): number[] {
	const out: number[] = [];
	if (ended(p) === null) for (let c = 0; c < W; c++) if (open(p.me | p.op, c)) out.push(c);
	return out;
}
/** 열 번호를 차례로 둔 판. 예: after('2213') */
export function after(line: string | readonly number[], from: Pos = EMPTY): Pos {
	let p = from;
	for (const c of line) p = play(p, Number(c));
	return p;
}

/* ---- 그림을 위한 것. 칸은 (맨 위가 0인 행, 열) ---- */
export const bit = (r: number, c: number) => 1 << (c * S + H - 1 - r);
export type Cell = readonly [r: number, c: number];
export const cellsOf = (b: number): Cell[] => {
	const out: Cell[] = [];
	for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) if (b & bit(r, c)) out.push([r, c]);
	return out;
};
/** 그 열에 두면 돌이 멈추는 행. 꽉 찼으면 −1 */
export const rest = (all: number, c: number) => { for (let r = H - 1; r >= 0; r--) if (!(all & bit(r, c))) return r; return -1; };
/** 이어진 네 칸 (없으면 빈 목록) */
export function fourCells(b: number): Cell[] {
	for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]])
		for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
			const line = [0, 1, 2, 3].map((k) => [r + dr * k, c + dc * k] as const);
			if (line.every(([y, x]) => y < H && x >= 0 && x < W && b & bit(y, x))) return line;
		}
	return [];
}
