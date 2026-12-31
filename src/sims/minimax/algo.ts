/*
  세 칸 잇기의 미니맥스와 알파베타 가지치기.
  X 가 ‘나’, O 가 ‘상대’. 값은 언제나 내 쪽에서 본다: +1 내가 이김, 0 비김, −1 내가 짐.
  칸 번호는 왼쪽 위부터 0…8. X 와 O 의 말은 9비트 수 하나씩에 담는다.
*/
export type Value = -1 | 0 | 1;
export interface Board { x: number; o: number; /** 내(X) 차례인가 */ mine: boolean }
export const LINES = [0b111, 0b111000, 0b111000000, 0b1001001, 0b10010010, 0b100100100, 0b100010001, 0b1010100] as const;
export const FULL = 0b111111111;
const CELLS = [0, 1, 2, 3, 4, 5, 6, 7, 8] as const;
const WIN = Uint8Array.from({ length: 512 }, (_, b) => (LINES.some((l) => (b & l) === l) ? 1 : 0));

/** 끝난 판의 값. 아직이면 null */
export const ended = (x: number, o: number): Value | null => (WIN[x] ? 1 : WIN[o] ? -1 : (x | o) === FULL ? 0 : null);
export const blanks = (b: Board): number[] => CELLS.filter((i) => !((b.x | b.o) & (1 << i)));
export const put = (b: Board, i: number): Board => (b.mine ? { x: b.x | (1 << i), o: b.o, mine: false } : { x: b.x, o: b.o | (1 << i), mine: true });
/** 이어진 세 칸 */
export const row = (b: Board): number[] => { const m = WIN[b.x] ? b.x : WIN[b.o] ? b.o : 0, l = LINES.find((q) => (m & q) === q); return l && m ? CELLS.filter((i) => l & (1 << i)) : []; };
/** 'XO.' 아홉 글자로 판을 적는다. 빈칸과 빗금은 건너뛴다 */
export const parse = (s: string, mine = true): Board => { let x = 0, o = 0; [...s.replace(/[\s/]/g, '')].forEach((c, i) => { if (c === 'X') x |= 1 << i; else if (c === 'O') o |= 1 << i; }); return { x, o, mine }; };

/** 빈칸을 보는 차례. 값은 바꾸지 않고, 가지치기가 얼마나 잘 되는지만 바꾼다 */
export type Order = 'plain' | 'good' | 'bad';

/* ---------- 판 하나의 값: 한 번 따진 판은 적어 둔다 ---------- */
interface Judged { value: Value; /** 이 판과 여기서 나올 수 있는 모든 판의 수 */ size: number; /** 둘 다 최선일 때 끝날 때까지 남은 수 */ left: number }
const book = new Map<number, Judged>();
export function judge(b: Board): Judged {
	const key = b.x | (b.o << 9) | (b.mine ? 1 << 18 : 0), old = book.get(key);
	if (old) return old;
	const end = ended(b.x, b.o);
	let r: Judged;
	if (end !== null) r = { value: end, size: 1, left: 0 };
	else {
		const kids = blanks(b).map((i) => judge(put(b, i))), k = kids.reduce((p, q) => (better(b.mine, q, p) ? q : p));
		r = { value: k.value, size: 1 + kids.reduce((s, q) => s + q.size, 0), left: 1 + k.left };
	}
	book.set(key, r);
	return r;
}
/** 둘 차례인 쪽에서 q 가 p 보다 나은가. 값이 같으면 이길 때는 빨리, 질 때는 늦게 끝나는 쪽 */
function better(mine: boolean, q: Judged, p: Judged): boolean {
	const s = mine ? 1 : -1;
	if (q.value !== p.value) return s * q.value > s * p.value;
	return q.value === 0 ? false : s * q.value > 0 ? q.left < p.left : q.left > p.left;
}
/** 기계가 둘 칸 */
export function reply(b: Board): number { return blanks(b).reduce((p, i) => (better(b.mine, judge(put(b, i)), judge(put(b, p))) ? i : p)); }

/** 보는 차례대로 늘어놓은 빈칸 */
function line(b: Board, order: Order): number[] {
	const all = blanks(b);
	if (order === 'plain') return all;
	const s = (b.mine ? 1 : -1) * (order === 'good' ? -1 : 1);
	return all.map((i) => ({ i, v: judge(put(b, i)).value })).sort((p, q) => s * (p.v - q.v) || p.i - q.i).map((q) => q.i);
}

/* ---------- 큰 판: 가지를 다 그릴 수 없으니 첫 수마다 값과 살펴본 판의 수만 센다 ---------- */
/** 하나하나 들어가 보며 센다. lo·hi 는 나와 상대가 이미 확보한 값 */
export function walk(b: Board, prune: boolean, order: Order = 'plain', lo = -1, hi = 1): { value: Value; seen: number } {
	let seen = 0;
	function go(x: number, o: number, mine: boolean, lo: number, hi: number): number {
		seen++;
		if (WIN[x]) return 1;
		if (WIN[o]) return -1;
		const all = x | o;
		if (all === FULL) return 0;
		let best = mine ? -2 : 2;
		for (const i of order === 'plain' ? CELLS : line({ x, o, mine }, order)) {
			const m = 1 << i;
			if (all & m) continue;
			const v = mine ? go(x | m, o, false, lo, hi) : go(x, o | m, true, lo, hi);
			if (mine) { if (v > best) best = v; if (best > lo) lo = best; } else { if (v < best) best = v; if (best < hi) hi = best; }
			if (prune && lo >= hi) break;
		}
		return best;
	}
	const value = go(b.x, b.o, b.mine, lo, hi) as Value;
	return { value, seen };
}
/** 첫 수 하나. 안 본 수는 known 이 −1…1 이다 */
export interface First { at: number; board: Board; known: Known; seen: number; size: number; truth: Value }
export interface Skim { kids: First[]; seen: number; size: number; value: Value; pick: number }
export function skim(b: Board, prune: boolean, order: Order = 'plain'): Skim {
	let best = -2, pick = -1, seen = 1;
	const kids = line(b, order).map((at): First => {
		const board = put(b, at), j = judge(board), base = { at, board, size: j.size, truth: j.value };
		if (prune && best >= 1) return { ...base, known: { lo: -1, hi: 1 }, seen: 0 };
		const r = prune ? walk(board, true, order, Math.max(-1, best), 1) : { value: j.value, seen: j.size };
		seen += r.seen;
		const known = prune && best > -1 && r.value <= best ? { lo: -1, hi: r.value } : { lo: r.value, hi: r.value };
		if (r.value > best) { best = r.value; pick = at; }
		return { ...base, known, seen: r.seen };
	});
	return { kids, seen, size: judge(b).size, value: best as Value, pick };
}

/* ---------- 작은 판: 가지를 모두 그려 두고 한 걸음씩 값을 올린다 ---------- */
export interface Node {
	id: number; up: number; depth: number; board: Board;
	/** 이 판이 되게 한 칸 */
	at: number;
	kids: number[];
	end: Value | null;
	/** 끝까지 다 따졌을 때의 값 */
	truth: Value;
}
/** 가지를 모두 펼친다. 번호는 살펴보는 차례(깊이 먼저)대로 매긴다 */
export function grow(root: Board, order: Order = 'plain'): Node[] {
	const all: Node[] = [];
	const add = (board: Board, up: number, at: number, depth: number): number => {
		const id = all.length, n: Node = { id, up, at, depth, board, kids: [], end: ended(board.x, board.o), truth: judge(board).value };
		all.push(n);
		if (n.end === null) n.kids = line(board, order).map((i) => add(put(board, i), id, i, depth + 1));
		return id;
	};
	add(root, -1, -1, 0);
	return all;
}
/** 값에 대해 확실히 아는 범위. lo = hi 이면 정확히 안다 */
export interface Known { lo: number; hi: number }
export interface Step {
	/** 값이 정해진 마디. 이 값이 up 으로 올라간다 */
	id: number; up: number; value: Value;
	/** 위 마디가 지금까지 고른 값과 그것을 준 자식 */
	best: Value; from: number;
	/** 위 마디에서 내가 이미 확보한 값 α 와 상대가 이미 확보한 값 β */
	lo: number; hi: number;
	/** 볼 필요가 없어 자른 형제들 */
	cut: number[];
}
export interface Thought { steps: Step[]; seen: Set<number>; cut: Set<number>; value: Value; /** 고른 자식 마디 */ pick: number }
/** 미니맥스. prune 이면 α ≥ β 가 되는 순간 나머지를 보지 않는다 */
export function think(tree: readonly Node[], prune: boolean): Thought {
	const steps: Step[] = [], seen = new Set<number>(), cut = new Set<number>();
	let pick = -1;
	const drop = (i: number) => { cut.add(i); tree[i].kids.forEach(drop); };
	function visit(i: number, lo: number, hi: number): Value {
		const n = tree[i];
		seen.add(i);
		if (n.end !== null) return n.end;
		const mine = n.board.mine;
		let best = mine ? -2 : 2, from = -1;
		for (let k = 0; k < n.kids.length; k++) {
			const id = n.kids[k], value = visit(id, lo, hi);
			if (mine ? value > best : value < best) { best = value; from = id; }
			if (mine) lo = Math.max(lo, best); else hi = Math.min(hi, best);
			const stop = prune && lo >= hi, rest = stop ? n.kids.slice(k + 1) : [];
			rest.forEach(drop);
			steps.push({ id, up: i, value, best: best as Value, from, lo, hi, cut: rest });
			if (stop) break;
		}
		if (i === 0) pick = from;
		return best as Value;
	}
	const value = visit(0, -1, 1);
	return { steps, seen, cut, value, pick };
}
/** 화면에서 한 단계로 묶을 자리. 빈칸이 하나뿐인 판은 고를 것이 없으니 다음 걸음과 함께 넘긴다 */
export const beats = (tree: readonly Node[], t: Thought): number[] => t.steps.flatMap((s, i) => (tree[s.up].kids.length === 1 && i < t.steps.length - 1 ? [] : [i]));
/** 걸음 n 개를 마쳤을 때 들여다본 마디와 자른 마디 */
export function upto(tree: readonly Node[], t: Thought, n: number): { seen: Set<number>; cut: Set<number> } {
	const seen = new Set<number>([0]), cut = new Set<number>();
	const drop = (i: number) => { cut.add(i); tree[i].kids.forEach(drop); };
	for (const s of t.steps.slice(0, n)) { for (let i = s.id; i > 0; i = tree[i].up) seen.add(i); s.cut.forEach(drop); }
	return { seen, cut };
}
/** 살펴본 마디만 가지고 확실히 말할 수 있는 값의 범위. 안 본 마디는 −1…1 가운데 무엇이든 될 수 있다 */
export function known(tree: readonly Node[], seen: ReadonlySet<number>): Known[] {
	const out = tree.map((): Known => ({ lo: -1, hi: 1 }));
	for (let i = tree.length - 1; i >= 0; i--) {
		const n = tree[i];
		if (!seen.has(i)) continue;
		if (n.end !== null) { out[i] = { lo: n.end, hi: n.end }; continue; }
		const q = n.kids.map((k) => out[k]), f = n.board.mine ? Math.max : Math.min;
		out[i] = { lo: f(...q.map((v) => v.lo)), hi: f(...q.map((v) => v.hi)) };
	}
	return out;
}
/** 둘 다 최선을 다하면 지나갈 길: 뿌리부터 고른 가지만 따라간다 */
export function best(tree: readonly Node[], t: Thought): Set<number> {
	const way = new Set<number>(), from = new Map<number, number>();
	for (const s of t.steps) from.set(s.up, s.from);
	for (let i: number | undefined = 0; i !== undefined; i = from.get(i)) way.add(i);
	return way;
}

/* ---------- 빈칸 수에 따라 얼마나 보게 되는가 ---------- */
/** 내가 먼저 시작해 나올 수 있는, 아직 끝나지 않은 모든 판에서 센 평균. 빈칸 1…9 */
export function survey(order: Order = 'plain'): { left: number; boards: number; full: number; pruned: number }[] {
	const out = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((left) => ({ left, boards: 0, full: 0, pruned: 0 })), met = new Set<number>();
	const go = (b: Board) => {
		const key = b.x | (b.o << 9);
		if (met.has(key) || ended(b.x, b.o) !== null) return;
		met.add(key);
		const free = blanks(b), r = out[free.length - 1];
		r.boards++; r.full += judge(b).size; r.pruned += walk(b, true, order).seen;
		for (const i of free) go(put(b, i));
	};
	go({ x: 0, o: 0, mine: true });
	return out.map((r) => ({ ...r, full: r.full / r.boards, pruned: r.pruned / r.boards }));
}
