/* 이름표 놓기. 점마다 이름을 적을 수 있는 자리를 견주어 다른 점과 다른 이름을 가장 덜 가리는 곳을 고른다 */
/** 점에서 본 방향(30도마다, 아래부터)과 더 떨어진 거리 */
const SEATS = [0, 12, 24, 38, 54].flatMap((far) => [3, 9, 0, 6, 1, 5, 7, 11, 2, 4, 8, 10].map((k) => [Math.cos((k * Math.PI) / 6), Math.sin((k * Math.PI) / 6), far] as const));
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const width = (t: string, size: number) => [...t].reduce((w, c) => w + (c >= '가' ? 0.94 : 0.62) * size, 2);

/** 점의 자리와, 이름이 피해야 할 반지름 */
export interface Pin { x: number; y: number; r: number }
export interface Tag { text: string; x: number; y: number; /** 점에서 떨어진 이름을 점과 잇는 줄 */ line: readonly [number, number, number, number] | null }
/** who 의 이름을 적을 곳(글자 가운데). seat 을 넘기면 앞에 고른 자리를 되도록 지켜, 점이 움직여도 이름이 오락가락하지 않는다 */
export function tags(pins: readonly Pin[], who: readonly number[], name: (i: number) => string, o: { w: number; h: number; size: number; seat?: Map<number, number> }): Tag[] {
	const put: (readonly [number, number, number, number])[] = [], half = o.size / 2 + 0.5;
	return who.map((i) => {
		const { x, y, r } = pins[i], t = name(i), w = width(t, o.size) / 2;
		let best = { bad: Infinity, n: 0, cx: 0, cy: 0, box: [0, 0, 0, 0] as readonly [number, number, number, number] };
		SEATS.forEach(([u, v, far], n) => {
			const cx = x + u * (r + 3 + far) + clamp(2 * u, -1, 1) * w, cy = y + v * (r + 3 + far) + clamp(2 * v, -1, 1) * half, box = [cx - w, cx + w, cy - half, cy + half] as const;
			let bad = far * 0.05 + n * 0.005 - (o.seat?.get(i) === n ? 0.8 : 0) + (box[0] < 3 || box[1] > o.w - 3 || box[2] < 2 || box[3] > o.h - 2 ? 60 : 0);
			pins.forEach((p, j) => { if (j !== i && Math.abs(p.x - cx) < w + p.r && Math.abs(p.y - cy) < half + p.r) bad += 2; });
			for (const q of put) if (box[0] < q[1] && box[1] > q[0] && box[2] < q[3] && box[3] > q[2]) bad += 40;
			if (bad < best.bad) best = { bad, n, cx, cy, box };
		});
		o.seat?.set(i, best.n); put.push(best.box);
		return { text: t, x: best.cx, y: best.cy, line: SEATS[best.n][2] ? [x, y, clamp(x, best.box[0], best.box[1]), clamp(y, best.box[2], best.box[3])] : null };
	});
}
