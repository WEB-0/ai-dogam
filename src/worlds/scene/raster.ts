/*
  도형을 만들고 칠하는 부품. 같은 도형에서 (a) 화면용 SVG 경로와 (b) 칠하기용 다각형을 함께 만든다.
  캔버스에 기대지 않으므로 Node 와 브라우저의 결과가 같다. 좌표는 언제나 0…96 (y 는 아래로).
*/
export const SIZE = 96;
/** 한 칸을 가로세로 SS 번 나누어 칠한 뒤 평균 낸다 (부드러운 가장자리) */
export const SS = 4;

export type Pt = readonly [x: number, y: number];
export type Circle = readonly [x: number, y: number, r: number];

/** 좌표를 0.01 단위로 맞춘다. 브라우저마다 sin 의 끝자리가 달라도 그림은 같다 */
const q = (v: number) => Math.round(v * 100) / 100 + 0;
const TAU = Math.PI * 2;
const RAD = Math.PI / 180;

export interface Outline {
	/** SVG 의 <path d> */
	d: string;
	/** 칠하기용: 곡선을 잘게 나눈 닫힌 다각형들 [x0, y0, x1, y1, …] */
	poly: number[][];
}

/** 선을 이어 가며 SVG 경로와 다각형을 함께 적는 펜 */
export class Pen {
	private s = '';
	private polys: number[][] = [];
	private cur: number[] = [];
	private x = 0;
	private y = 0;
	private put(x: number, y: number) { this.cur.push(Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000); this.x = x; this.y = y; }
	M(x: number, y: number) { x = q(x); y = q(y); if (this.cur.length) this.polys.push(this.cur); this.cur = []; this.put(x, y); this.s += `M${x} ${y}`; return this; }
	L(x: number, y: number) { x = q(x); y = q(y); if (Math.abs(x - this.x) + Math.abs(y - this.y) > 1e-9) { this.put(x, y); this.s += `L${x} ${y}`; } return this; }
	C(a: number, b: number, c: number, d: number, x: number, y: number) {
		[a, b, c, d, x, y] = [q(a), q(b), q(c), q(d), q(x), q(y)];
		const x0 = this.x, y0 = this.y, n = Math.max(3, Math.min(40, Math.ceil(Math.sqrt(Math.hypot(a - x0, b - y0) + Math.hypot(c - a, d - b) + Math.hypot(x - c, y - d)) * 3)));
		for (let i = 1; i <= n; i++) { const t = i / n, u = 1 - t; this.put(u * u * u * x0 + 3 * u * u * t * a + 3 * u * t * t * c + t * t * t * x, u * u * u * y0 + 3 * u * u * t * b + 3 * u * t * t * d + t * t * t * y); }
		this.s += `C${a} ${b} ${c} ${d} ${x} ${y}`;
		return this;
	}
	/** 타원의 호. a0 에서 a1 까지 (라디안, 늘어나는 쪽이 시계 방향). rot 은 타원이 기운 각도(도) */
	arc(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, rot = 0) {
		cx = q(cx); cy = q(cy); rx = q(rx); ry = q(ry);
		const c = Math.cos(rot * RAD), s = Math.sin(rot * RAD), at = (a: number): Pt => [cx + rx * Math.cos(a) * c - ry * Math.sin(a) * s, cy + rx * Math.cos(a) * s + ry * Math.sin(a) * c];
		const p0 = at(a0), p1 = at(a1), span = Math.abs(a1 - a0);
		if (this.cur.length) this.L(p0[0], p0[1]); else this.M(p0[0], p0[1]);
		if (Math.max(rx, ry) < 0.02 || span < 1e-4) return this;
		const n = Math.max(2, Math.ceil(span / (2 * Math.acos(1 - Math.min(0.5, 0.015 / Math.max(rx, ry))))));
		for (let i = 1; i <= n; i++) { const p = at(a0 + ((a1 - a0) * i) / n); this.put(p[0], p[1]); }
		this.s += `A${rx} ${ry} ${q(rot)} ${span > Math.PI ? 1 : 0} ${a1 > a0 ? 1 : 0} ${q(p1[0])} ${q(p1[1])}`;
		return this;
	}
	Z() { this.s += 'Z'; if (this.cur.length) this.polys.push(this.cur); this.cur = []; return this; }
	done(): Outline { if (this.cur.length) this.Z(); return { d: this.s, poly: this.polys }; }
}

/* ---------- 자주 쓰는 도형 ---------- */
export const ellipse = (cx: number, cy: number, rx: number, ry = rx, rot = 0): Outline => new Pen().arc(cx, cy, rx, ry, 0, Math.PI, rot).arc(cx, cy, rx, ry, Math.PI, TAU, rot).Z().done();
export function polygon(...pts: Pt[]): Outline { const p = new Pen().M(pts[0][0], pts[0][1]); for (const v of pts.slice(1)) p.L(v[0], v[1]); return p.Z().done(); }
export const rect = (x: number, y: number, w: number, h: number): Outline => polygon([x, y], [x + w, y], [x + w, y + h], [x, y + h]);

/** 원 여러 개를 고무줄로 한꺼번에 두른 모양. 팔다리(원 2개), 몸통(원 4개), 모서리가 둥근 상자 등 */
export function hull(...cs: Circle[]): Outline {
	const N = 240, best = (a: number) => { let k = 0, v = -Infinity; const c = Math.cos(a), s = Math.sin(a); for (let i = 0; i < cs.length; i++) { const h = cs[i][0] * c + cs[i][1] * s + cs[i][2]; if (h > v + 1e-9) { v = h; k = i; } } return k; };
	const who = Array.from({ length: N }, (_, i) => best((i / N) * TAU));
	if (who.every((k) => k === who[0])) { const [x, y, r] = cs[who[0]]; return ellipse(x, y, r); }
	/* 두 원에 함께 닿는 직선의 방향을 정확히 구한다 */
	const turn = (i: number, j: number, near: number) => {
		const dx = cs[j][0] - cs[i][0], dy = cs[j][1] - cs[i][1], D = Math.hypot(dx, dy) || 1e-9, psi = Math.atan2(dy, dx), w = Math.acos(Math.max(-1, Math.min(1, (cs[i][2] - cs[j][2]) / D)));
		let a = near, gap = Infinity;
		for (const c of [psi + w, psi - w]) { const d = ((((c - near) % TAU) + TAU + Math.PI) % TAU) - Math.PI; if (Math.abs(d) < gap) { gap = Math.abs(d); a = near + d; } }
		return a;
	};
	let st = 0;
	while (who[st] === who[(st + N - 1) % N]) st++;
	const runs: { k: number; from: number; to: number }[] = [];
	for (let n = 0; n < N; ) {
		const i = (st + n) % N, k = who[i];
		let m = n;
		while (m < N && who[(st + m) % N] === k) m++;
		runs.push({ k, from: ((st + n - 0.5) / N) * TAU, to: ((st + m - 0.5) / N) * TAU });
		n = m;
	}
	runs.forEach((r, i) => { const nx = runs[(i + 1) % runs.length], a = turn(r.k, nx.k, r.to), wrap = i === runs.length - 1 ? TAU : 0; r.to = a; nx.from = a - wrap; });
	const p = new Pen();
	for (const r of runs) { const [x, y, rad] = cs[r.k]; if (r.to > r.from) p.arc(x, y, rad, rad, r.from, r.to); }
	return p.Z().done();
}
/** 두께가 변하는 막대 (팔다리, 줄기, 줄) */
export const limb = (a: Pt, b: Pt, ra: number, rb = ra): Outline => hull([a[0], a[1], ra], [b[0], b[1], rb]);
/** 모서리가 둥근 상자. rot 은 기운 각도(도) */
export function roundRect(cx: number, cy: number, w: number, h: number, r: number, rot = 0): Outline {
	r = Math.min(r, w / 2 - 0.01, h / 2 - 0.01);
	const c = Math.cos(rot * RAD), s = Math.sin(rot * RAD), a = w / 2 - r, b = h / 2 - r;
	return hull(...([[-a, -b], [a, -b], [a, b], [-a, b]] as const).map(([x, y]) => [cx + x * c - y * s, cy + x * s + y * c, r] as const));
}
/** 점들을 지나는 매끄러운 곡선. closed 이면 닫힌 덩어리 */
export function smooth(pts: readonly Pt[], pen = new Pen(), closed = true): Pen {
	const n = pts.length, at = (i: number) => (closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
	pen.M(pts[0][0], pts[0][1]);
	for (let i = 0; i < (closed ? n : n - 1); i++) {
		const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
		pen.C(b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6, c[0], c[1]);
	}
	return pen;
}
export const blob = (pts: readonly Pt[]): Outline => smooth(pts).Z().done();
/** 꺾인 선을 두께 w 의 띠로 바꾼다 (운동장에 그은 선) */
export function ribbon(pts: readonly Pt[], w: number | ((t: number) => number)): Outline {
	const n = pts.length, L: Pt[] = [], R: Pt[] = [];
	for (let i = 0; i < n; i++) {
		const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1, h = (typeof w === 'number' ? w : w(i / (n - 1))) / 2;
		L.push([pts[i][0] - (dy / len) * h, pts[i][1] + (dx / len) * h]);
		R.push([pts[i][0] + (dy / len) * h, pts[i][1] - (dx / len) * h]);
	}
	return polygon(...L, ...R.reverse());
}

/* ---------- 색 ---------- */
export type RGB = readonly [number, number, number];
export const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
/** 두 색을 섞는다. t=0 이면 a */
export const blend = (a: string, b: string, t: number): string => { const p = hex(a), r = hex(b); return '#' + p.map((v, i) => Math.round(v + (r[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
export const darker = (c: string, t: number) => blend(c, '#1f2a36', t);
export const lighter = (c: string, t: number) => blend(c, '#ffffff', t);

/* ---------- 칠하기 ---------- */
export interface Shape extends Outline {
	fill: string;
	/** 1 이면 불투명 */
	opacity: number;
	/** 물체 번호. -1 은 배경 */
	obj: number;
	/** 물체 안의 부분 번호 (0 부터) */
	part: number;
	/** 그림자처럼 색만 입히고 물체로 치지 않는다 */
	ghost?: boolean;
}

/** n×n 점의 판. 점마다 색, 맨 위에 있는 물체와 부분, 그리고 그 점을 덮은 적이 있는 물체들(비트)을 적는다 */
export class Plate {
	/** 한 변의 점 수 */
	readonly n: number;
	/** 단위 길이에 든 점 수 */
	readonly k: number;
	readonly rgb: Float32Array;
	readonly top: Int16Array;
	readonly part: Uint8Array;
	readonly touch: Uint32Array;
	/* 가로줄마다 경계와 만나는 자리를 모아 두는 곳 */
	private readonly xs: Float64Array;
	private readonly ws: Int8Array;
	private readonly cnt: Uint8Array;
	constructor(n = SIZE * SS) {
		this.n = n; this.k = n / SIZE;
		this.rgb = new Float32Array(n * n * 3); this.top = new Int16Array(n * n).fill(-1); this.part = new Uint8Array(n * n); this.touch = new Uint32Array(n * n);
		this.xs = new Float64Array(n * MEET); this.ws = new Int8Array(n * MEET); this.cnt = new Uint8Array(n);
	}
	/** 다각형 안쪽을 칠한다. 감긴 횟수가 0이 아니면 안쪽 (SVG 의 기본 규칙과 같다) */
	paint(s: Shape) {
		const [r, g, b] = hex(s.fill), a = s.opacity, { rgb, top, part, touch, n, k, xs, ws, cnt } = this, mark = !s.ghost, bit = s.obj >= 0 ? 1 << s.obj : 0, { obj } = s;
		let lo = n, hi = -1;
		for (const p of s.poly) for (let i = 0, m = p.length, j = m - 2; i < m; j = i, i += 2) {
			let x0 = p[j], y0 = p[j + 1], x1 = p[i], y1 = p[i + 1], w = 1;
			if (y0 === y1) continue;
			if (y0 > y1) { [x0, y0, x1, y1] = [x1, y1, x0, y0]; w = -1; }
			const r0 = Math.max(0, Math.ceil(y0 * k - 0.5)), r1 = Math.min(n - 1, Math.ceil(y1 * k - 0.5) - 1), dx = (x1 - x0) / (y1 - y0);
			if (r1 < r0) continue;
			if (r0 < lo) lo = r0;
			if (r1 > hi) hi = r1;
			for (let row = r0; row <= r1; row++) {
				const x = x0 + ((row + 0.5) / k - y0) * dx, o = row * MEET;
				let t = o + cnt[row]++;
				if (cnt[row] > MEET) throw new Error('도형이 너무 복잡합니다');
				while (t > o && xs[t - 1] > x) { xs[t] = xs[t - 1]; ws[t] = ws[t - 1]; t--; }
				xs[t] = x; ws[t] = w;
			}
		}
		for (let row = lo; row <= hi; row++) {
			const o = row * MEET, e = o + cnt[row] - 1;
			let w = 0;
			for (let t = o; t < e; t++) {
				w += ws[t];
				if (w === 0) continue;
				const x0 = Math.max(0, Math.ceil(xs[t] * k - 0.5)), x1 = Math.min(n, Math.ceil(xs[t + 1] * k - 0.5)), end = row * n + x1;
				if (a >= 1) for (let i = row * n + x0, q = i * 3; i < end; i++, q += 3) { rgb[q] = r; rgb[q + 1] = g; rgb[q + 2] = b; }
				else for (let i = row * n + x0, q = i * 3; i < end; i++, q += 3) { rgb[q] += (r - rgb[q]) * a; rgb[q + 1] += (g - rgb[q + 1]) * a; rgb[q + 2] += (b - rgb[q + 2]) * a; }
				if (mark && obj >= 0) for (let i = row * n + x0; i < end; i++) { top[i] = obj; part[i] = s.part; touch[i] |= bit; }
			}
			cnt[row] = 0;
		}
	}
}
/** 가로줄 하나가 도형의 경계와 만날 수 있는 가장 많은 횟수 */
const MEET = 40;
