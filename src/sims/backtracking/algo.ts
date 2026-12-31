/* 여왕 말 놓기. 한 줄에 하나씩 위에서 아래로 놓는다. q[r] 은 r번째 줄의 말이 선 칸 */
export type Queens = readonly number[];
/** 규칙을 확인하는 때: each 놓을 때마다, end 다 놓고 나서 */
export type When = 'each' | 'end';
export type Spot = readonly [row: number, col: number];

/** 두 말이 서로 공격하는가: 같은 가로줄, 같은 세로줄, 같은 대각선 */
export const clash = (a: Spot, b: Spot) => a[0] === b[0] || a[1] === b[1] || Math.abs(a[0] - b[0]) === Math.abs(a[1] - b[1]);
/** 서로 공격하는 짝 모두 */
export function pairs(at: readonly Spot[]): [Spot, Spot][] {
	const out: [Spot, Spot][] = [];
	for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) if (clash(at[i], at[j])) out.push([at[i], at[j]]);
	return out;
}
export const spots = (q: Queens): Spot[] => q.map((c, r) => [r, c]);

/** r번째 줄의 말이 윗줄의 말과 부딪히지 않는가 */
function fine(q: Queens, r: number): boolean {
	for (let i = 0; i < r; i++) if (q[i] === q[r] || Math.abs(q[i] - q[r]) === r - i) return false;
	return true;
}
function allFine(q: Queens, n: number): boolean {
	for (let r = 1; r < n; r++) if (!fine(q, r)) return false;
	return true;
}

export interface Search {
	q: Queens;
	/** 말을 판에 올려 본 횟수 */
	tries: number;
	/** 방금 몇 줄을 되돌아왔는지 */
	back: number;
	/** found 답을 찾음, none 답이 없음 */
	end?: 'found' | 'none';
}
export const BLANK: Search = { q: [], tries: 0, back: 0 };

/** 말을 k번 더 놓아 본다. 답을 찾거나 더 놓아 볼 곳이 없으면 거기서 멈춘다 */
export function advance(n: number, s: Search, when: When, k = 1): Search {
	if (s.end) return s;
	const q = s.q.slice();
	let m = q.length, { tries, back } = s;
	while (k-- > 0) {
		back = 0;
		// 방금 놓은 말이 괜찮거나 아직 확인하지 않았으면 다음 줄로 내려간다
		if (m < n && (when === 'end' || m === 0 || fine(q, m - 1))) q[m++] = 0;
		else {
			// 그 자리는 버리고 옆 칸으로. 줄의 끝이면 윗줄로 되돌아간다
			while (m && q[m - 1] === n - 1) { m--; back++; }
			if (!m) return { q: [], tries, back, end: 'none' };
			q[m - 1]++;
		}
		tries++;
		if (m === n && (when === 'each' ? fine(q, n - 1) : allFine(q, n))) return { q: q.slice(0, n), tries, back, end: 'found' };
	}
	return { q: q.slice(0, m), tries, back };
}

const memo = new Map<string, Search>();
/** 끝까지 찾은 결과 */
export function finish(n: number, when: When): Search {
	const key = n + when;
	let r = memo.get(key);
	if (!r) memo.set(key, (r = advance(n, BLANK, when, Infinity)));
	return r;
}
/** 놓을 때마다 확인하며 놓아 본 말을 차례대로. bad 는 위의 말과 부딪힌 것 */
export function trace(n: number): { q: Queens; bad: boolean }[] {
	const out: { q: Queens; bad: boolean }[] = [];
	for (let s = advance(n, BLANK, 'each'); ; s = advance(n, s, 'each')) {
		if (s.end !== 'none') out.push({ q: s.q, bad: !fine(s.q, s.q.length - 1) });
		if (s.end) return out;
	}
}

/** 놓아 본 횟수만 빠르게 센다 (그래프용). 막힌 칸은 하나씩 놓아 보지 않고 몇 칸인지만 더한다 */
export function countEach(n: number): number {
	const all = 2 ** n - 1, col = [0], down = [0], up = [0], free = [all], from = [0];
	for (let d = 0, tries = 0; ; ) {
		if (!free[d]) { tries += n - from[d]; if (--d < 0) return tries; continue; }
		const bit = free[d] & -free[d], c = 31 - Math.clz32(bit);
		tries += c - from[d] + 1; from[d] = c + 1; free[d] ^= bit;
		if (d === n - 1) return tries;
		col[d + 1] = col[d] | bit; down[d + 1] = (down[d] | bit) << 1; up[d + 1] = (up[d] | bit) >> 1;
		d++; from[d] = 0; free[d] = all & ~(col[d] | down[d] | up[d]);
	}
}
/** 다 놓고 나서 확인하면 첫 답까지의 모든 갈래를 빠짐없이 놓아 본다. 그 갈래 수를 층마다 더한 값 */
export function countEnd(n: number): number {
	let k = 0, sum = 0;
	for (const c of finish(n, 'each').q) { k = k * n + c; sum += k + 1; }
	return sum;
}
