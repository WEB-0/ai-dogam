/* 탄소가 한 줄로 이어진 사슬에 산소 하나를 끼운 분자. 화면에서 손으로 바꾸는 분자이고, 구조식 자리까지 정한다.
   산소는 결합 하나(탄소와 수소 사이, 탄소와 탄소 사이)에 끼워 넣는다. 결합을 두 겹, 세 겹으로 바꾸면 양쪽에서 수소가 하나씩 떨어진다.
   탄소가 0개이면 수소와 수소 사이에 산소를 끼운 물이다. */
import { C, H, O, same, type Mol } from './algo.ts';

/** 산소가 놓인 곳. gap 이면 탄소 at 과 at + 1 사이, 아니면 탄소 at 의 way 쪽(0 위, 1 오른쪽, 2 아래, 3 왼쪽). twin 이면 탄소와 이중 결합 */
export interface Seat { at: number; way: number; gap?: boolean; twin?: boolean }
/** n: 탄소의 수. ties[i]: 탄소 i 와 i + 1 사이의 결합이 몇 겹인가. o 가 null 이면 산소를 집어 든 동안의 탄화수소 */
export interface Plan { n: number; ties: readonly number[]; o: Seat | null }
/** 그림에 놓은 원자. id 는 분자가 바뀌어도 같은 원자를 가리킨다: 탄소 c0…c4, 산소 o, 수소 h<탄소><쪽> */
export interface Atom { id: string; el: number; x: number; y: number }
export interface Bond { a: number; b: number; kind: number; /** 누르면 겹이 바뀌는 결합: 몇째 탄소 사이인지, 또는 산소와의 결합 */ tap: number | 'o' | null }
export interface Drawn { mol: Mol; atoms: Atom[]; bonds: Bond[] }

export const start = (n: number): Plan => ({ n, ties: Array.from({ length: Math.max(0, n - 1) }, () => 1), o: { at: n - 1, way: 1 } });
/** 탄소 c 에서 사슬이 아닌 쪽으로 남은 손의 수 */
const hands = (p: Plan, c: number): number => 4 - (c ? p.ties[c - 1] : 0) - (c < p.n - 1 ? p.ties[c] : 0);
/** 탄소 c 에 바로 붙은 수소의 수 */
export const hydrogens = (p: Plan, c: number): number => hands(p, c) - (p.o && !p.o.gap && p.o.at === c ? (p.o.twin ? 2 : 1) : 0);
/** 탄소 c 에 붙는 것이 많을 때 차지하는 쪽 */
const ways = (p: Plan, c: number): number[] => (p.n === 1 ? [1, 0, 2, 3] : c === 0 ? [3, 0, 2] : c === p.n - 1 ? [1, 0, 2] : [0, 2]);
const DEG = Math.PI / 180;

/** 분자와 구조식 자리. 결합 하나의 길이가 1이고, 분자의 한가운데가 (0, 0)이다 */
export function draw(p: Plan): Drawn {
	const atoms: Atom[] = [], bonds: Bond[] = [], near: Mol['near'] = [];
	const add = (id: string, el: number, x: number, y: number) => { atoms.push({ id, el, x, y }); near.push([]); return atoms.length - 1; };
	const tie = (a: number, b: number, kind: number, tap: Bond['tap'] = null) => { bonds.push({ a, b, kind, tap }); near[a].push([kind, b]); near[b].push([kind, a]); };
	const { n, o } = p, gap = o?.gap ? o.at : Infinity;
	if (!n) { const w = add('o', O, 0, 0); tie(w, add('h03', H, -1, 0), 0); tie(w, add('h01', H, 1, 0), 0); }
	const cs = Array.from({ length: n }, (_, c) => add(`c${c}`, C, c + (c > gap ? 1 : 0), 0));
	for (let c = 0; c < n - 1; c++) if (c === gap) { const x = add('o', O, c + 1, 0); tie(cs[c], x, 0); tie(x, cs[c + 1], 0); } else tie(cs[c], cs[c + 1], p.ties[c] - 1, c);
	for (let c = 0; c < n; c++) {
		const mine = o && !o.gap && o.at === c ? o : null, k = hands(p, c) - (mine?.twin ? 1 : 0), all = ways(p, c), end = n > 1 && all.length === 3;
		/* 붙는 것이 줄면 남는 쪽: 끝 탄소는 둘이면 위아래(바깥으로 60도), 하나면 바깥. 가운데 탄소는 하나면 위 */
		const keep = k === all.length ? all : end ? (k === 2 ? [0, 2] : k ? [all[0]] : []) : n === 1 ? all.slice(0, k) : k ? [0] : [], out = c ? 0 : 180;
		const angle = (w: number) => (n === 1 && k === 3 ? [0, 120, 0, 240][keep.indexOf(w) === 0 ? 0 : keep.indexOf(w) === 1 ? 1 : 3] : end && k === 2 ? (c ? (w ? -60 : 60) : w ? 240 : 120) : w === 1 ? 0 : w === 0 ? 90 : w === 2 ? -90 : end ? out : 180) * DEG;
		const seat = mine && (keep.includes(mine.way) ? mine.way : keep[0]);
		for (const w of keep) {
			const x = atoms[cs[c]].x + Math.cos(angle(w)), y = Math.sin(angle(w));
			if (w !== seat) { tie(cs[c], add(`h${c}${w}`, H, x, y), 0); continue; }
			const v = add('o', O, x, y), up = n > 1 && !end ? angle(w) / 2 : Math.abs(Math.cos(angle(w))) < 1e-9 ? angle(w) / 2 : angle(w); // 위나 아래로 붙은 산소의 수소는 오른쪽으로 45도 꺾어 그림이 높아지지 않게 한다
			tie(cs[c], v, mine!.twin ? 1 : 0, 'o'); if (!mine!.twin) tie(v, add(`h${c}${mine!.way}`, H, x + Math.cos(up), y + Math.sin(up)), 0);
		}
	}
	const xs = atoms.map((a) => a.x), ys = atoms.map((a) => a.y), mx = (Math.min(...xs) + Math.max(...xs)) / 2, my = (Math.min(...ys) + Math.max(...ys)) / 2;
	for (const a of atoms) { a.x -= mx; a.y -= my; }
	return { mol: { el: atoms.map((a) => a.el), near }, atoms, bonds };
}

/** 산소를 끼울 수 있는 자리 모두. 왼쪽부터 */
export function seats(p: Plan): Seat[] {
	return Array.from({ length: p.n }, (_, c) => {
		const all = ways(p, c), k = hands(p, c), keep = k === all.length ? all : all.length === 3 ? (k === 2 ? [0, 2] : k ? [all[0]] : []) : k ? [0] : [];
		return [...[3, 0, 2, 1].filter((w) => keep.includes(w)).map((way): Seat => ({ at: c, way })), ...(c < p.n - 1 && p.ties[c] === 1 ? [{ at: c, way: 0, gap: true }] : [])];
	}).flat().sort((a, b) => a.at + (a.gap ? 0.5 : a.way === 1 ? 0.2 : a.way === 3 ? -0.2 : 0) - b.at - (b.gap ? 0.5 : b.way === 1 ? 0.2 : b.way === 3 ? -0.2 : 0));
}
/** 결합을 한 겹 더한다. 양쪽에 떼어 낼 수소가 없거나 세 겹이면 한 겹으로 되돌린다. tap 은 Bond 의 것 */
export function raise(p: Plan, tap: number | 'o'): Plan {
	const o = p.o;
	if (tap === 'o') return !o || o.gap ? p : o.twin ? { ...p, o: { at: o.at, way: o.way } } : hydrogens(p, o.at) ? { ...p, o: { ...o, twin: true } } : p;
	const k = p.ties[tap], more = k < 3 && hydrogens(p, tap) > 0 && hydrogens(p, tap + 1) > 0;
	return { ...p, ties: p.ties.map((v, i) => (i === tap ? (more ? k + 1 : 1) : v)) };
}
/** 원자가 똑같고 산소의 자리만 다른 분자들. 산소가 오른쪽에 오는 것부터, 이어진 방식이 같은 것은 한 번만 */
export function isomers(p: Plan): Plan[] {
	const o = p.o; if (!p.n || !o) return [p];
	const right = (s: Seat) => s.at * 10 + (s.way === 1 ? 2 : s.way ? 0 : 1), all = seats({ ...p, o: null });
	const list = o.twin ? Array.from({ length: p.n }, (_, c) => p.n - 1 - c).filter((c) => hands(p, c) >= 2).map((at): Seat => ({ at, way: at === p.n - 1 ? 1 : 0, twin: true })) : [...all.filter((s) => !s.gap).sort((a, b) => right(b) - right(a)), ...all.filter((s) => s.gap).sort((a, b) => b.at - a.at)];
	const seen = new Set<string>(); return list.map((s) => ({ ...p, o: s })).filter((q) => { const k = same(draw(q).mol); return seen.has(k) ? false : (seen.add(k), true); });
}

const SUB = (k: number) => (k > 1 ? [...String(k)].map((d) => String.fromCharCode(8320 + +d)).join('') : '');
/** 원자의 수로 적은 식. C₂H₆O */
export const atomsOf = (mol: Mol): string => [C, H, O].map((e) => { const k = mol.el.filter((v) => v === e).length; return k ? 'CHO'[e] + SUB(k) : ''; }).join('');
/** 이어진 차례가 보이게 적은 식. CH₃CH₂OH */
export function written(p: Plan): string {
	if (!p.n) return 'H₂O';
	return Array.from({ length: p.n }, (_, c) => {
		const h = hydrogens(p, c), o = p.o && !p.o.gap && p.o.at === c ? p.o : null, ch = 'C' + (h ? 'H' + SUB(h) : ''), last = c === p.n - 1;
		const me = !o ? ch : o.twin ? (last && p.n > 1 ? (h ? 'CHO' : 'C=O') : p.n === 1 ? 'HCHO' : c ? 'CO' : h ? 'OHC' : 'O=C') : last ? ch + 'OH' : c ? ch + '(OH)' : 'HO' + ch;
		return me + (last ? '' : p.o?.gap && p.o.at === c ? 'O' : ['', '=', '≡'][p.ties[c] - 1]);
	}).join('');
}
