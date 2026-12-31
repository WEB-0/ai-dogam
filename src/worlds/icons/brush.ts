/*
  작은 그림을 그리는 붓. 캔버스에 기대지 않아 Node 와 브라우저의 결과가 같다.
  좌표는 몇 칸으로 그리든 언제나 0…64 (y 는 아래로). 도형을 색칠하면서 테두리 선만 따로 모아 ‘밑그림’도 함께 만든다.
*/
export type Pt = readonly [x: number, y: number];
/** 0…1 */
export type RGB = readonly [r: number, g: number, b: number];
export const SIDE = 64;

/* ---------- 모양 만들기: 점 목록을 돌려준다 ---------- */
export function ellipse(cx: number, cy: number, rx: number, ry = rx, rot = 0, n = 40): Pt[] {
	const c = Math.cos(rot), s = Math.sin(rot);
	return Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, x = rx * Math.cos(a), y = ry * Math.sin(a); return [cx + x * c - y * s, cy + x * s + y * c] as const; });
}
/** 점들을 지나는 매끄러운 곡선. closed 이면 닫힌 덩어리 */
export function smooth(p: readonly Pt[], closed = true, m = 7): Pt[] {
	const n = p.length, at = (i: number) => (closed ? p[(i + n) % n] : p[Math.max(0, Math.min(n - 1, i))]), out: Pt[] = [];
	for (let i = 0; i < (closed ? n : n - 1); i++) {
		const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
		for (let j = 0; j < m; j++) { const t = j / m, u = t * t, v = u * t; out.push([0, 1].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * v)) as unknown as Pt); }
	}
	if (!closed) out.push(p[n - 1]);
	return out;
}
/** 모서리를 반지름 r 만큼 둥글린 다각형 */
export function rounded(p: readonly Pt[], r: number, m = 5): Pt[] {
	const n = p.length, out: Pt[] = [];
	for (let i = 0; i < n; i++) {
		const a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n], la = Math.hypot(a[0] - b[0], a[1] - b[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]), q = Math.min(r, la / 2, lc / 2);
		const s: Pt = [b[0] + ((a[0] - b[0]) / la) * q, b[1] + ((a[1] - b[1]) / la) * q], e: Pt = [b[0] + ((c[0] - b[0]) / lc) * q, b[1] + ((c[1] - b[1]) / lc) * q];
		for (let j = 0; j <= m; j++) { const t = j / m, u = 1 - t; out.push([u * u * s[0] + 2 * u * t * b[0] + t * t * e[0], u * u * s[1] + 2 * u * t * b[1] + t * t * e[1]]); }
	}
	return out;
}
export const box = (x: number, y: number, w: number, h: number, r = 0): Pt[] => { const p: Pt[] = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]; return r ? rounded(p, r) : p; };
/** 옮기고 늘리고 기울인다. flip 이면 좌우를 뒤집는다 */
export const place = (x: number, y: number, s = 1, rot = 0, flip = false) => (p: readonly Pt[]): Pt[] => { const c = Math.cos(rot) * s, q = Math.sin(rot) * s; return p.map(([a, b]) => { const u = flip ? -a : a; return [x + u * c - b * q, y + u * q + b * c] as const; }); };

export const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const rgb255 = (r: number, g: number, b: number): RGB => [r / 255, g / 255, b / 255];

/* ---------- 칠하기 ---------- */
export class Sheet {
	/** 색칠한 그림. 0…1, [세로][가로][RGB] */
	readonly rgb: Float32Array;
	/** 선만 모은 밑그림. 1 이 선 */
	readonly line: Float32Array;
	/** 마지막에 색칠한 덩어리가 덮은 정도. tint 는 이 안에만 칠한다 */
	private last: Float32Array;
	private dist: Float32Array;
	private readonly k: number;
	private readonly pen: RGB;
	/** 한 변의 칸 수 */
	readonly n: number;
	constructor(n: number, bg: RGB = [1, 1, 1], pen: RGB = [0, 0, 0]) {
		const m = n * n;
		this.n = n; this.pen = pen; this.k = n / SIDE; this.rgb = new Float32Array(m * 3); this.line = new Float32Array(m); this.last = new Float32Array(m); this.dist = new Float32Array(m);
		for (let i = 0; i < m * 3; i++) this.rgb[i] = bg[i % 3];
	}
	/** 도형이 칸마다 덮은 정도를 pad 칸만큼 넓혀 구해 put 에 넘긴다. 닫힌 모양이면 안쪽까지, 열린 선이면 선에서 pad 안쪽만 */
	private cover(p: readonly Pt[], pad: number, closed: boolean, put: (i: number, c: number) => void) {
		const { n, k, dist } = this, m = p.length, X = new Float64Array(m), Y = new Float64Array(m), reach = Math.max(0, pad) + 1.5;
		let lx = Infinity, hx = -Infinity, ly = Infinity, hy = -Infinity;
		for (let i = 0; i < m; i++) { const x = (X[i] = p[i][0] * k), y = (Y[i] = p[i][1] * k); if (x < lx) lx = x; if (x > hx) hx = x; if (y < ly) ly = y; if (y > hy) hy = y; }
		const x0 = Math.max(0, Math.floor(lx - reach)), x1 = Math.min(n - 1, Math.ceil(hx + reach)), y0 = Math.max(0, Math.floor(ly - reach)), y1 = Math.min(n - 1, Math.ceil(hy + reach));
		for (let y = y0; y <= y1; y++) dist.fill(1e6, y * n + x0, y * n + x1 + 1);
		/* 테두리 가까이에 있는 칸만 거리(의 제곱)를 잰다 */
		for (let i = 0; i < (closed ? m : m - 1); i++) {
			const j = i + 1 === m ? 0 : i + 1, ax = X[i], ay = Y[i], bx = X[j], by = Y[j], dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy || 1e-9;
			const u0 = Math.max(x0, Math.floor((ax < bx ? ax : bx) - reach)), u1 = Math.min(x1, Math.ceil((ax > bx ? ax : bx) + reach)), v0 = Math.max(y0, Math.floor((ay < by ? ay : by) - reach)), v1 = Math.min(y1, Math.ceil((ay > by ? ay : by) + reach));
			for (let y = v0; y <= v1; y++) for (let x = u0, o = y * n + u0; x <= u1; x++, o++) {
				const qx = x + 0.5 - ax, qy = y + 0.5 - ay;
				let t = (qx * dx + qy * dy) / L; t = t < 0 ? 0 : t > 1 ? 1 : t;
				const ex = qx - t * dx, ey = qy - t * dy, d = ex * ex + ey * ey;
				if (d < dist[o]) dist[o] = d;
			}
		}
		const cut: number[] = [];
		for (let y = y0; y <= y1; y++) {
			const h = y + 0.5;
			cut.length = 0;
			if (closed) { for (let i = 0; i < m; i++) { const j = i + 1 === m ? 0 : i + 1, a = Y[i], b = Y[j]; if (a <= h !== b <= h) cut.push(X[i] + ((h - a) / (b - a)) * (X[j] - X[i])); } if (cut.length > 1) cut.sort((a, b) => a - b); }
			for (let x = x0, c = 0, o = y * n + x0; x <= x1; x++, o++) {
				while (c < cut.length && cut[c] < x + 0.5) c++;
				const e = dist[o];
				if (e >= 1e6) { if (c & 1) put(o, 1); continue; }
				const d = Math.sqrt(e), v = pad + 0.5 + (c & 1 ? d : -d);
				if (v > 0) put(o, v < 1 ? v : 1);
			}
		}
	}
	private lay(i: number, c: RGB, a: number) { const o = i * 3, f = this.rgb; f[o] += (c[0] - f[o]) * a; f[o + 1] += (c[1] - f[o + 1]) * a; f[o + 2] += (c[2] - f[o + 2]) * a; }

	/** 덩어리 하나를 칠한다. 여러 모양을 주면 하나로 이어진 덩어리가 되고, 둘레에만 굵기 line 의 선이 생긴다 */
	fill(shapes: readonly (readonly Pt[])[], color: RGB, line = 1.5) {
		const { last, line: ink } = this, w = line * this.k;
		if (line) for (const s of shapes) this.cover(s, w, true, (i, c) => { this.lay(i, this.pen, c); ink[i] = Math.max(ink[i], c); });
		last.fill(0);
		for (const s of shapes) this.cover(s, 0, true, (i, c) => { last[i] = Math.max(last[i], c); this.lay(i, color, c); ink[i] *= 1 - c; });
		return this;
	}
	/** 방금 칠한 덩어리 안에만 다른 색을 얹는다. line 을 주면 경계에 선도 긋는다 */
	tint(s: readonly Pt[], color: RGB, a = 1, line = 0) {
		const { last, line: ink } = this;
		if (line) this.cover(s, line * this.k, true, (i, c) => { this.lay(i, this.pen, c * last[i]); ink[i] = Math.max(ink[i], c * last[i]); });
		this.cover(s, 0, true, (i, c) => { this.lay(i, color, c * last[i] * a); if (line) ink[i] *= 1 - c * last[i]; });
		return this;
	}
	/** 선 하나. inside 이면 방금 칠한 덩어리 안에만. drawn 이 false 면 밑그림에는 넣지 않는다 */
	stroke(p: readonly Pt[], w: number, color: RGB = this.pen, { inside = false, drawn = true, a = 1 } = {}) {
		this.cover(p, (w * this.k) / 2, false, (i, c) => { const v = inside ? c * this.last[i] : c; this.lay(i, color, v * a); if (drawn) this.line[i] = Math.max(this.line[i], v); });
		return this;
	}
	/** 테두리도 밑그림도 없이 색만 얹는다 (하늘, 구름, 별, 그림자) */
	wash(s: readonly Pt[], color: RGB, a = 1) { this.cover(s, 0, true, (i, c) => this.lay(i, color, c * a)); return this; }
	/** 굵은 막대 (우산대, 줄기): 테두리 선까지 */
	rod(p: readonly Pt[], w: number, color: RGB, line = 1.5) {
		this.cover(p, (w / 2 + line) * this.k, false, (i, c) => { this.lay(i, this.pen, c); this.line[i] = Math.max(this.line[i], c); });
		this.cover(p, (w / 2) * this.k, false, (i, c) => { this.lay(i, color, c); this.line[i] *= 1 - c; });
		return this;
	}
}
