/*
  정규화 흐름. 되돌릴 수 있는 변환 여덟 번으로 둥근 점구름을 초승달로 휜다.
  변환 하나는 한 축의 자리를 그대로 두고, 그 자리만 보고 다른 축을 늘이고(e^s 배) 민다(t 만큼).
  그대로 둔 자리를 알고 있으니 같은 s 와 t 를 다시 셈해 거꾸로 되돌릴 수 있고, 넓이가 몇 배가 되었는지도 e^s 를 차례로 곱하면 나온다.
  얼마나 늘이고 밀지는 작은 신경망이 정한다. tools/train/dots_flow.py 에서 진짜 점이 나올 확률을 키우도록 배웠다.
  신경망에 들어가는 것이 숫자 하나뿐이라, 여러 자리를 미리 물어 표를 만들고 그 사이는 곧게 이어 쓴다. 앞으로 갈 때와 되감을 때 같은 표를 보므로 되돌리기와 넓이 셈은 표 때문에 어긋나지 않는다.
*/
import { normCdf } from '../../kit/math.ts';
import { unpack, type Packed } from '../../kit/nn.ts';
import { SHAPES, away, type Dots } from '../../worlds/dots/shapes.ts';
import saved from './warp.json' with { type: 'json' };

export type Goal = 'moon' | 'moons';
/** 변환 횟수. 1, 3, 5, 7번째는 세로를, 2, 4, 6, 8번째는 가로를 옮긴다 */
export const TURNS = 8;
/** 모눈 한 칸의 길이 */
export const CELL = 0.6;
/** 모양에서 이보다 멀면 어디에도 앉지 못한 점으로 본다. 점무리의 퍼진 정도로 나눈 거리이고, 진짜 점은 1만 개에 두세 개만 이 밖에 있다 */
export const LOST = 4;
const WIDE = 24, SPAN = 8, MANY = 16384, STEP = (2 * SPAN) / MANY;

interface Saved { net: Packed; /** 배운 횟수와 모양에서 3, 4, 5, 6σ 넘게 떨어진 점의 비율(%) */ notes: number[][]; /** 진짜 점에서 잰 음의 로그 확률과 정답, 진짜 점 가운데 멀리 떨어진 것의 비율(%) */ real: { nll: number; best: number; off: number[] } }
export const WARP = saved as unknown as Record<Goal, Saved>;
/** 배운 횟수에 따라, 어디에도 앉지 못한 점의 비율(%). 갓 배우기 시작한 때는 너무 커서 뺀다 */
export const learning = (key: Goal) => WARP[key].notes.filter((r) => r[0] >= 1600).map((r) => [r[0], r[LOST - 2]] as const);

const weights: Partial<Record<Goal, ReturnType<typeof unpack>>> = {};
/** i 번째 변환을 정하는 신경망. 그대로 둔 자리 u 를 받아 늘이는 몫 s 와 미는 만큼 t 를 낸다. 숨은 층은 둘이고 24칸씩이다 */
export function brain(key: Goal, i: number): (u: number) => [s: number, t: number] {
	const w = (weights[key] ??= unpack(WARP[key].net)), n = WIDE, cut = (k: string, size: number) => Float64Array.from(w[k].data.subarray(i * size, (i + 1) * size));
	const a = cut('a.0', n), a1 = cut('a.1', n), b = cut('b.0', n * n), b1 = cut('b.1', n), c = cut('c.0', 2 * n), c1 = cut('c.1', 2), g = new Float64Array(n);
	return (u) => {
		for (let j = 0; j < n; j++) g[j] = Math.tanh(u * a[j] + a1[j]);
		let s = c1[0], t = c1[1];
		for (let j = 0; j < n; j++) { let z = b1[j]; for (let k = 0, r = j * n; k < n; k++) z += b[r + k] * g[k]; z = Math.tanh(z); s += c[j] * z; t += c[n + j] * z; }
		return [1.5 * Math.tanh(s / 1.5), t];
	};
}

export class Flow {
	/** 변환마다, 그대로 둔 자리에 따라 늘이는 몫 s 와 미는 만큼 t */
	#s: Float32Array[] = []; #t: Float32Array[] = [];
	constructor(readonly key: Goal) {
		for (let i = 0; i < TURNS; i++) {
			const net = brain(key, i), s = new Float32Array(MANY + 1), t = new Float32Array(MANY + 1), put = (q: number) => { [s[q], t[q]] = net(q * STEP - SPAN); };
			/* 두 자리 사이가 거의 곧으면 이어 버리고, 굽었으면 반으로 나누어 다시 묻는다. 갑자기 꺾이는 곳만 촘촘히 묻게 된다 */
			const fill = (a: number, b: number) => {
				const m = (a + b) >> 1; if (m === a) return;
				put(m); const bend = Math.max(Math.abs(2 * s[m] - s[a] - s[b]), Math.abs(2 * t[m] - t[a] - t[b]));
				if (bend > 1e-4 || (b - a > 32 && Math.abs(s[b] - s[a]) + Math.abs(t[b] - t[a]) > 0.1)) { fill(a, m); fill(m, b); return; }
				for (const v of [s, t]) { for (let q = a + 1; q < m; q++) v[q] = v[a] + ((v[m] - v[a]) * (q - a)) / (m - a); for (let q = m + 1; q < b; q++) v[q] = v[m] + ((v[b] - v[m]) * (q - m)) / (b - m); }
			};
			for (let q = 0; q <= MANY; q += 128) { put(q); if (q) fill(q - 128, q); }
			this.#s.push(s); this.#t.push(t);
		}
	}
	/** i 번째 변환에서, 그대로 둔 자리가 u 일 때 신경망이 정한 [s, t] */
	ask(i: number, u: number): [number, number] {
		const q = Math.min(MANY, Math.max(0, (u + SPAN) / STEP)), k = Math.min(MANY - 1, Math.floor(q)), f = q - k, S = this.#s[i], T = this.#t[i];
		return [S[k] + f * (S[k + 1] - S[k]), T[k] + f * (T[k + 1] - T[k])];
	}
	/** i 번째 변환을 a 만큼 마친 자리에서 b 만큼 마친 자리로. a, b 는 0…1 이고 a 가 더 크면 되감는다 */
	#turn(p: Dots, i: number, a: number, b: number, grown?: Float64Array) {
		if (a === b) return;
		const S = this.#s[i], T = this.#t[i], keep = i % 2, go = 1 - keep;
		for (let j = 0; j < p.length; j += 2) {
			let q = (p[j + keep] + SPAN) / STEP; if (!(q > 0)) q = 0; else if (q > MANY) q = MANY;
			const k = q >= MANY ? MANY - 1 : q | 0, f = q - k, s = S[k] + f * (S[k + 1] - S[k]), t = T[k] + f * (T[k + 1] - T[k]);
			let v = p[j + go];
			if (a) v = (v - a * t) * Math.exp(-a * s);
			if (b) v = v * Math.exp(b * s) + b * t;
			p[j + go] = v;
			if (grown) grown[j >> 1] += (b - a) * s;
		}
	}
	/** 변환을 from 번 마친 점들을 to 번 마친 자리로 옮긴다. 소수는 변환하는 도중이고, from 이 더 크면 되감는다. grown 에는 둘레의 넓이가 몇 배가 되었는지를 로그로 더한다 */
	move(p: ArrayLike<number>, from: number, to: number, grown?: Float64Array): Dots {
		const out = Float64Array.from(p);
		if (from <= to) for (let i = Math.floor(from); i < to; i++) this.#turn(out, i, Math.max(0, from - i), Math.min(1, to - i), grown);
		else for (let i = Math.ceil(from) - 1; i >= Math.floor(to); i--) this.#turn(out, i, Math.min(1, from - i), Math.max(0, to - i), grown);
		return out;
	}
	/** 변환을 m 번 마쳤을 때 자리마다 점이 얼마나 빽빽한가(확률 밀도). 처음 자리로 되감아 그 자리의 빽빽함을 읽고, 넓이가 변한 만큼 나눈다 */
	density(p: ArrayLike<number>, m: number): Float64Array {
		const g = new Float64Array(p.length / 2), z = this.move(p, m, 0, g);
		for (let i = 0; i < g.length; i++) g[i] = round(z[2 * i], z[2 * i + 1]) * Math.exp(g[i]);
		return g;
	}
}
/** 처음 점구름(표준정규분포)이 (x, y) 에서 빽빽한 정도 */
export const round = (x: number, y: number) => Math.exp(-(x * x + y * y) / 2) / (2 * Math.PI);

/** (x, y) 가 든 모눈 칸의 왼쪽 아래 모서리 */
export const cellOf = (x: number, y: number) => [Math.floor(x / CELL) * CELL, Math.floor(y / CELL) * CELL] as const;
/** 처음 점구름의 점이 그 칸에 들 확률 */
export const share = (x: number, y: number) => (normCdf(x + CELL) - normCdf(x)) * (normCdf(y + CELL) - normCdf(y));
/** 그 칸에 든 점의 수. 처음 자리로 센다 */
export function inside(start: Dots, x: number, y: number): number { let n = 0; for (let i = 0; i < start.length; i += 2) if (start[i] >= x && start[i] < x + CELL && start[i + 1] >= y && start[i + 1] < y + CELL) n++; return n; }
/** 칸의 테두리를 잘게 나눈 점들. 휘어도 모양이 살도록 한 변에 n 개씩 */
export function rim(x: number, y: number, n = 80): Dots {
	const out = new Float64Array(8 * n);
	for (let e = 0; e < 4; e++) for (let i = 0; i < n; i++) { const f = (i / n) * CELL, k = 2 * (e * n + i); out[k] = x + (e === 0 ? f : e === 1 ? CELL : e === 2 ? CELL - f : 0); out[k + 1] = y + (e === 0 ? 0 : e === 1 ? f : e === 2 ? CELL : CELL - f); }
	return out;
}
/** 다각형의 넓이 */
export function area(p: Dots): number { let s = 0; for (let i = 0, n = p.length; i < n; i += 2) { const j = (i + 2) % n; s += p[i] * p[j + 1] - p[j] * p[i + 1]; } return Math.abs(s) / 2; }

/** 모눈종이의 줄. 줄마다 잘게 나눈 점들 */
export function paper(x = 3, y = 3, n = 240): Dots[] {
	const out: Dots[] = [], line = (f: (t: number) => readonly [number, number]) => { const p = new Float64Array(2 * n + 2); for (let i = 0; i <= n; i++) { const q = f((2 * i) / n - 1); p[2 * i] = q[0]; p[2 * i + 1] = q[1]; } out.push(p); };
	for (let k = -Math.round(x / CELL); k <= Math.round(x / CELL); k++) line((t) => [k * CELL, t * y]);
	for (let k = -Math.round(y / CELL); k <= Math.round(y / CELL); k++) line((t) => [t * x, k * CELL]);
	return out;
}
/** 다 옮긴 뒤 모양의 어디에도 앉지 못한 점의 번호 */
export function strays(key: Goal, end: Dots): number[] { const out: number[] = []; for (let i = 0; i < end.length; i += 2) if (away(SHAPES[key], end[i], end[i + 1]) > LOST) out.push(i / 2); return out; }
/** 두 점 묶음에서 가장 많이 어긋난 점의 거리 */
export function apart(a: Dots, b: Dots): number { let m = 0; for (let i = 0; i < a.length; i += 2) m = Math.max(m, Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1])); return m; }
