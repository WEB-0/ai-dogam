/*
  글을 조각마다 상자로 늘어놓고, 한 조각에서 다른 조각으로 줄을 긋는 셈. Blank.svelte 가 쓴다. 두 글을 줄로 이을 때(T5)도 쓸 수 있다.

    const l = lay(pieces, 480, { big: 24 });       // l.box[i] = { x, w, mid, row }, l.fs 글자 크기, l.rows 줄 수
    thread(from, to, up)                           // 두 점을 잇는 부드러운 줄. up 은 위로 솟는 높이, 0 이면 위아래로 바로 잇는다
*/
export interface Piece { text: string; /** 앞 조각에 붙는가 */ glue?: boolean; /** 뒤에 붙는 부호. 누를 수 없다 */ after?: string }
export interface Box { x: number; w: number; mid: number; row: number }
export interface Lay { fs: number; rows: number; box: Box[]; /** 줄마다 오른쪽 끝 */ end: number[] }
export interface LayOptions {
	/** 가장 큰 글자와 가장 작은 글자 (px) */
	big: number; least?: number;
	/** 이 줄 수를 넘으면 글자를 줄인다 */
	most?: number;
	/** 이 조각 앞에서 줄을 바꾼다 */
	breaks?: readonly number[];
	/** 빈칸: 자리와 그 안에 적을 말. 줄이 바뀌지 않게 줄마다 빈칸만큼 비워 둔다 */
	blank?: { at: number; text: string };
	/** 조각 상자의 안쪽 여백과 가장 좁은 폭 */
	pad?: number; slim?: number;
}
/** 글자 폭의 어림 (글자 크기의 배수) */
export const em = (s: string) => [...s].reduce((a, c) => a + (/[.,?!]/.test(c) ? 0.3 : /[\x21-\x7e]/.test(c) ? 0.58 : c === ' ' ? 0.26 : 0.88), 0);

export function lay(pieces: readonly Piece[], W: number, { big, least = 13, most = 9, breaks = [], blank, pad = 4, slim = 24 }: LayOptions): Lay {
	const n = pieces.length;
	for (let fs = big; ; fs -= 0.5) {
		const wide = (i: number, text = pieces[i].text) => Math.max(slim, em(text) * fs + 2 * pad) + (pieces[i].after ? 0.3 * fs : 0), gap = fs * 0.34, room = W - (blank ? 1.5 * fs : 0);
		/* 어절마다 폭을 재어 줄을 나눈다 */
		const row: number[] = new Array(n).fill(0);
		let x = 0, r = 0, over = false;
		for (let i = 0; i < n; ) {
			let j = i, w = 0;
			do w += wide(j++); while (j < n && pieces[j].glue);
			if (i && (breaks.includes(i) || x + gap + w > room)) { r++; x = 0; }
			x += (x ? gap : 0) + w;
			if (x > room) over = true;
			row.fill(r, i, j); i = j;
		}
		if ((over || r + 1 > most) && fs > least) continue;
		const box: Box[] = [], end: number[] = [];
		for (let i = 0; i < n; i++) {
			const first = i === 0 || row[i] !== row[i - 1], w = blank && i === blank.at ? Math.max(wide(i), 2 * fs, wide(i, blank.text) + 6) : wide(i), left = first ? 0 : box[i - 1].x + box[i - 1].w + (pieces[i].glue ? 0 : gap);
			box.push({ x: left, w, mid: left + (w - (pieces[i].after ? 0.3 * fs : 0)) / 2, row: row[i] }); end[row[i]] = left + w;
		}
		/* 빈칸이 커져 넘친 줄은 조금 눌러 담는다 */
		end.forEach((e, q) => { if (e > W) { const k = W / e; box.forEach((b) => { if (b.row === q) { b.x *= k; b.w *= k; b.mid *= k; } }); end[q] = W; } });
		return { fs, rows: r + 1, box, end };
	}
}
/** a 에서 b 로 가는 줄 */
export function thread(a: { x: number; y: number }, b: { x: number; y: number }, up = 0): string {
	if (up) { const h = (up * 4) / 3, k = (b.x - a.x) * 0.08; return `M${a.x},${a.y}C${a.x + k},${a.y - h} ${b.x - k},${b.y - h} ${b.x},${b.y}`; }
	const m = (a.y + b.y) / 2;
	return `M${a.x},${a.y}C${a.x},${m} ${b.x},${m} ${b.x},${b.y}`;
}
