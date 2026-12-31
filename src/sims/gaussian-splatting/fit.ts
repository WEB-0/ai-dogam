/*
  사진과 비슷해지도록 덩어리의 숫자를 하나하나 고친다. 신경망의 가중치가 있을 자리에 덩어리의 숫자가 있을 뿐, 고치는 방법은 신경망을 학습시킬 때와 같다.
    그린다 → 사진과 견준다 → 화소마다 다른 만큼을 거꾸로 거슬러 덩어리의 자리, 크기, 방향, 색, 불투명도를 고친다
  브라우저에서 학습할 때와, 미리 학습해 둘 때(tools/train/space_splat.mjs) 모두 이 코드를 쓴다.
  어느 브라우저에서나 같은 결과가 나오도록 Math.exp, Math.log 의 값을 되먹이지 않는다.
*/
import type { Rng } from '../../kit/rng.ts';
import { ASPECT, type Cam } from '../../worlds/space/camera.ts';
import { clear, EDGE, exp, FALL, FINE, flat, flatten, NUMS, sigmoid, type Blobs, type Flat } from './splat.ts';

/** 배울 사진 한 장. rgb 는 화소마다 세 칸(0…1) */
export interface Photo { readonly cam: Cam; readonly rgb: Float32Array; readonly w: number; readonly h: number }

/** 한 번 그리고 거꾸로 거슬러 가는 데 쓰는 자리 */
export interface Desk {
	f: Flat; buf: Float64Array;
	/** 화소마다 사진과 다른 만큼 */ diff: Float64Array;
	/** 화소마다, 앞의 덩어리들을 지나고 남은 빛 */ left: Float64Array;
	/** 덩어리가 화소를 덮은 비율을 차례로 적은 긴 띠와, 덩어리마다 시작한 자리 */ tape: Float64Array; from: Uint32Array;
	/** 숫자마다의 기울기 */ grad: Float64Array;
	/** 덩어리마다, 화면에서 자리를 옮기라고 밀리는 세기 */ push: Float64Array;
}
export const desk = (n: number, w: number, h: number): Desk => ({ f: flat(n), buf: new Float64Array(3 * w * h), diff: new Float64Array(3 * w * h), left: new Float64Array(w * h), tape: new Float64Array(1 << 16), from: new Uint32Array(n), grad: new Float64Array(NUMS * n), push: new Float64Array(n) });

/** 사진 한 장과 견주어 틀린 정도(색 차이의 평균)를 돌려주고, 숫자마다 조금 늘리면 틀린 정도가 얼마나 바뀌는지(기울기)를 d.grad 에 적는다. square 면 차이의 제곱을 평균한다 */
export function compare(b: Blobs, ph: Photo, d: Desk, square = false): number {
	const { cam, rgb, w, h } = ph, n = b.length / NUMS, f = flatten(b, cam, w, h, d.f), { x, y, A, B, D, o, c, order } = f, { buf, diff, left, from, grad } = d;
	let tape = d.tape, m = 0;
	clear(buf);
	/* 1. 먼 것부터 덮어 그린다. splat.ts 의 cover 와 같은 셈이고, 화소를 덮은 비율을 띠에 적어 둔다 */
	for (let p = 0; p < n; p++) {
		const i = order[p], dd = D[i], my = y[i], tall = Math.sqrt(EDGE * dd), top = Math.max(0, Math.ceil(my - tall)), end = Math.min(h - 1, Math.floor(my + tall));
		from[i] = m;
		if (top > end) continue;
		const lean = B[i] / dd, thin = A[i] - lean * B[i], k = FINE / thin, mx = x[i], op = o[i], r = c[3 * i], g = c[3 * i + 1], q3 = c[3 * i + 2];
		if (m + (end - top + 1) * w > tape.length) { const t = new Float64Array(tape.length * 2 + (end - top + 1) * w); t.set(tape); tape = d.tape = t; }
		for (let v = top; v <= end; v++) {
			const dy = v - my, q0 = (dy * dy) / dd, mid = mx + lean * dy, half = Math.sqrt((EDGE - q0) * thin), l = Math.max(0, Math.ceil(mid - half)), e = Math.min(w - 1, Math.floor(mid + half)), qf = q0 * FINE;
			for (let u = l, at = (v * w + l) * 3; u <= e; u++, at += 3) {
				const t = u - mid, q = qf + t * t * k, j = q | 0, a = op * (FALL[j] + (q - j) * (FALL[j + 1] - FALL[j]));
				tape[m++] = a;
				buf[at] += a * (r - buf[at]); buf[at + 1] += a * (g - buf[at + 1]); buf[at + 2] += a * (q3 - buf[at + 2]);
			}
		}
	}
	/* 2. 사진과 견준다 */
	const N = 1 / buf.length;
	let loss = 0;
	for (let i = 0; i < buf.length; i++) { const v = buf[i] - rgb[i]; if (square) { loss += v * v; diff[i] = 2 * v * N; } else { loss += Math.abs(v); diff[i] = v > 0 ? N : v < 0 ? -N : 0; } }
	/* 3. 가까운 것부터 거슬러 간다. 덮은 것을 하나씩 벗기며, 이 덩어리가 조금 더 덮으면 색이 어떻게 바뀌는지 모은다 */
	left.fill(1);
	const { e, r, u, f: fw, F } = cam, fx = (F * w) / (2 * ASPECT), fy = (F * h) / 2;
	const r0 = r[0], r1 = r[1], r2 = r[2], u0 = -u[0], u1 = -u[1], u2 = -u[2], d0 = fw[0] / F, d1 = fw[1] / F, d2 = fw[2] / F;
	for (let p = n - 1; p >= 0; p--) {
		const i = order[p], K = NUMS * i, dd = D[i], my = y[i], tall = Math.sqrt(EDGE * dd), top = Math.max(0, Math.ceil(my - tall)), end = Math.min(h - 1, Math.floor(my + tall));
		d.push[i] = 0;
		if (top > end) { grad.fill(0, K, K + NUMS); continue; }
		const lean = B[i] / dd, thin = A[i] - lean * B[i], mx = x[i], cr = c[3 * i], cg = c[3 * i + 1], cb = c[3 * i + 2];
		let m = from[i], S = 0, Sx = 0, Sy = 0, Sxx = 0, Sxy = 0, Syy = 0, Gr = 0, Gg = 0, Gb = 0;
		for (let v = top; v <= end; v++) {
			const dy = v - my, q0 = (dy * dy) / dd, mid = mx + lean * dy, half = Math.sqrt((EDGE - q0) * thin), l = Math.max(0, Math.ceil(mid - half)), last = Math.min(w - 1, Math.floor(mid + half));
			for (let q = l, at = v * w + l; q <= last; q++, at++) {
				/* br, bg, bb 는 이 덩어리 뒤에 보이던 색, T 는 여기까지 온 빛에 덮은 비율을 곱한 것 */
				const a = tape[m++], j = 3 * at, z = 1 / (1 - a), br = (buf[j] - a * cr) * z, bg = (buf[j + 1] - a * cg) * z, bb = (buf[j + 2] - a * cb) * z, T = left[at] * a, gr = diff[j], gg = diff[j + 1], gb = diff[j + 2];
				const s = T * (gr * (cr - br) + gg * (cg - bg) + gb * (cb - bb)), dx = q - mx;
				Gr += T * gr; Gg += T * gg; Gb += T * gb;
				S += s; Sx += s * dx; Sy += s * dy; Sxx += s * dx * dx; Sxy += s * dx * dy; Syy += s * dy * dy;
				buf[j] = br; buf[j + 1] = bg; buf[j + 2] = bb; left[at] -= T;
			}
		}
		grad[K + 10] = Gr; grad[K + 11] = Gg; grad[K + 12] = Gb; grad[K + 13] = S * (1 - o[i]);
		/* 화면에서의 자리(gx, gy)와 퍼진 정도(Ga, Gc, Gd)에 대한 기울기 */
		const det = 1 / (A[i] * dd - B[i] * B[i]), P0 = dd * det, P1 = -B[i] * det, P2 = A[i] * det, gx = P0 * Sx + P1 * Sy, gy = P1 * Sx + P2 * Sy;
		d.push[i] = Math.sqrt(gx * gx + gy * gy);
		const a0 = P0 * Sxx + P1 * Sxy, a1 = P0 * Sxy + P1 * Syy, a2 = P1 * Sxx + P2 * Sxy, a3 = P1 * Sxy + P2 * Syy, Ga = a0 * P0 + a1 * P1, Gc = a0 * P1 + a1 * P2, Gd = a2 * P1 + a3 * P2;
		/* 거기서 공간의 자리, 폭, 방향으로 넘긴다. t, s, R, m 은 splat.ts 의 flatten 과 같다 */
		const vx = b[K] - e[0], vy = b[K + 1] - e[1], vz = b[K + 2] - e[2], X = vx * r0 + vy * r1 + vz * r2, Y = vx * u0 + vy * u1 + vz * u2, z = 1 / (vx * d0 + vy * d1 + vz * d2);
		const kx = fx * z, ky = fy * z, hx = kx * X * z, hy = ky * Y * z, t0 = kx * r0 - hx * d0, t1 = kx * r1 - hx * d1, t2 = kx * r2 - hx * d2, s0 = ky * u0 - hy * d0, s1 = ky * u1 - hy * d1, s2 = ky * u2 - hy * d2;
		let qw = b[K + 6], qx = b[K + 7], qy = b[K + 8], qz = b[K + 9];
		const ln = 1 / Math.sqrt(qw * qw + qx * qx + qy * qy + qz * qz);
		qw *= ln; qx *= ln; qy *= ln; qz *= ln;
		const l0 = exp(b[K + 3]), l1 = exp(b[K + 4]), l2 = exp(b[K + 5]);
		const R0 = 1 - 2 * (qy * qy + qz * qz), R1 = 2 * (qx * qy - qw * qz), R2 = 2 * (qx * qz + qw * qy), R3 = 2 * (qx * qy + qw * qz), R4 = 1 - 2 * (qx * qx + qz * qz), R5 = 2 * (qy * qz - qw * qx), R6 = 2 * (qx * qz - qw * qy), R7 = 2 * (qy * qz + qw * qx), R8 = 1 - 2 * (qx * qx + qy * qy);
		const m0 = (t0 * R0 + t1 * R3 + t2 * R6) * l0, m1 = (t0 * R1 + t1 * R4 + t2 * R7) * l1, m2 = (t0 * R2 + t1 * R5 + t2 * R8) * l2, m3 = (s0 * R0 + s1 * R3 + s2 * R6) * l0, m4 = (s0 * R1 + s1 * R4 + s2 * R7) * l1, m5 = (s0 * R2 + s1 * R5 + s2 * R8) * l2;
		const g0 = Ga * m0 + Gc * m3, g1 = Ga * m1 + Gc * m4, g2 = Ga * m2 + Gc * m5, g3 = Gc * m0 + Gd * m3, g4 = Gc * m1 + Gd * m4, g5 = Gc * m2 + Gd * m5;
		grad[K + 3] = g0 * m0 + g3 * m3; grad[K + 4] = g1 * m1 + g4 * m4; grad[K + 5] = g2 * m2 + g5 * m5;
		const w0 = g0 * l0, w1 = g1 * l1, w2 = g2 * l2, w3 = g3 * l0, w4 = g4 * l1, w5 = g5 * l2;
		const H0 = t0 * w0 + s0 * w3, H1 = t0 * w1 + s0 * w4, H2 = t0 * w2 + s0 * w5, H3 = t1 * w0 + s1 * w3, H4 = t1 * w1 + s1 * w4, H5 = t1 * w2 + s1 * w5, H6 = t2 * w0 + s2 * w3, H7 = t2 * w1 + s2 * w4, H8 = t2 * w2 + s2 * w5;
		const yw = 2 * (-H1 * qz + H2 * qy + H3 * qz - H5 * qx - H6 * qy + H7 * qx);
		const yx = 2 * (H1 * qy + H2 * qz + H3 * qy - 2 * H4 * qx - H5 * qw + H6 * qz + H7 * qw - 2 * H8 * qx);
		const yy = 2 * (-2 * H0 * qy + H1 * qx + H2 * qw + H3 * qx + H5 * qz - H6 * qw + H7 * qz - 2 * H8 * qy);
		const yz = 2 * (-2 * H0 * qz - H1 * qw + H2 * qx + H3 * qw - 2 * H4 * qz + H5 * qy + H6 * qx + H7 * qy);
		const along = yw * qw + yx * qx + yy * qy + yz * qz;
		grad[K + 6] = (yw - along * qw) * ln; grad[K + 7] = (yx - along * qx) * ln; grad[K + 8] = (yy - along * qy) * ln; grad[K + 9] = (yz - along * qz) * ln;
		/* 자리를 옮기면 화면의 한가운데도 바뀌고, 보이는 크기와 기운 모양도 바뀐다 */
		const n0 = w0 * R0 + w1 * R1 + w2 * R2, n1 = w0 * R3 + w1 * R4 + w2 * R5, n2 = w0 * R6 + w1 * R7 + w2 * R8, n3 = w3 * R0 + w4 * R1 + w5 * R2, n4 = w3 * R3 + w4 * R4 + w5 * R5, n5 = w3 * R6 + w4 * R7 + w5 * R8;
		const nd = n0 * d0 + n1 * d1 + n2 * d2, od = n3 * d0 + n4 * d1 + n5 * d2, nr = n0 * r0 + n1 * r1 + n2 * r2, ou = n3 * u0 + n4 * u1 + n5 * u2;
		const jx = kx * (gx - z * nd), jy = ky * (gy - z * od), jz = -hx * gx - hy * gy + z * (2 * (hx * nd + hy * od) - kx * nr - ky * ou);
		grad[K] = jx * r0 + jy * u0 + jz * d0; grad[K + 1] = jx * r1 + jy * u1 + jz * d1; grad[K + 2] = jx * r2 + jy * u2 + jz * d2;
	}
	return loss * N;
}

export interface Plan {
	/** 모두 몇 번 고칠지 */ steps: number;
	/** 한 번에 고치는 폭: 자리, 크기, 방향, 색, 불투명도 */ rate: readonly [number, number, number, number, number];
	/** 끝날 때 자리와 크기를 고치는 폭은 처음의 몇 배인지 (로그) */ end: number;
	/** 투명해진 덩어리를 몇 번마다 옮길지, 언제까지 할지(전체의 몇 배), 불투명도가 얼마보다 낮으면 옮길지 */ move: number; until: number; dead: number;
}
/** end 는 ln 0.05 */
export const PLAN: Plan = { steps: 1000, rate: [0.01, 0.05, 0.05, 0.02, 0.06], end: -2.995732273553991, move: 100, until: 0.7, dead: 0.06 };

/** 덩어리 n 개를 모형이 놓인 둥근 기둥 안에 아무렇게나 흩어 놓는다. 색과 방향도 아무렇게나 */
export function scatter(n: number, r: Rng): Blobs {
	const b = new Float64Array(NUMS * n), s = Math.fround(Math.log(0.61 * Math.cbrt(1 / n)));
	for (let i = 0, k = 0; i < n; i++, k += NUMS) {
		let x = 0, y = 0;
		do { x = r.range(-1, 1); y = r.range(-1, 1); } while (x * x + y * y > 1);
		b[k] = x; b[k + 1] = y; b[k + 2] = r.range(-0.1, 0.8);
		b[k + 3] = b[k + 4] = b[k + 5] = s;
		for (let c = 6; c < 10; c++) b[k + c] = r.next() - 0.5;
		for (let c = 10; c < 13; c++) b[k + c] = 0.3 + 0.5 * r.next();
		b[k + 13] = -1;
	}
	return b;
}

const PART = [0, 0, 0, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 4], KEEP = 0.9, KEEP2 = 0.99;
/** 덩어리들을 사진에 맞춘다. step() 을 부를 때마다 사진 한 장과 견주어 모든 덩어리를 한 번씩 고친다 (Adam) */
export class Fit {
	readonly b: Blobs; readonly photos: readonly Photo[]; readonly plan: Plan;
	/** 지금까지 고친 횟수, 방금 견준 사진의 번호와 틀린 정도, 지금까지 옮긴 덩어리의 수 */
	at = 0; which = 0; loss = 0; moved = 0;
	private r: Rng; private d: Desk; private m: Float64Array; private v: Float64Array; private sum: Float64Array;
	private bag: number[] = []; private p1 = 1; private p2 = 1;
	constructor(b: Blobs, photos: readonly Photo[], r: Rng, plan: Plan = PLAN) {
		const n = b.length / NUMS;
		this.b = b; this.photos = photos; this.r = r; this.plan = plan;
		this.m = new Float64Array(b.length); this.v = new Float64Array(b.length); this.sum = new Float64Array(n);
		this.d = desk(n, photos[0].w, photos[0].h);
	}
	step() {
		const { b, m, v, d, plan, sum } = this, { grad, push } = d;
		if (!this.bag.length) this.bag = this.r.shuffle(this.photos.map((_, i) => i));
		this.which = this.bag.pop()!;
		this.loss = compare(b, this.photos[this.which], d);
		this.at++;
		this.p1 *= KEEP; this.p2 *= KEEP2;
		const slow = exp((plan.end * this.at) / plan.steps), half = Math.sqrt(slow), k1 = 1 / (1 - this.p1), k2 = 1 / (1 - this.p2);
		const rate = plan.rate.map((q, i) => q * k1 * (i < 2 ? slow : half));
		for (let i = 0; i < b.length; i++) {
			const g = grad[i] * 1e3;
			m[i] += (1 - KEEP) * (g - m[i]); v[i] += (1 - KEEP2) * (g * g - v[i]);
			b[i] -= (rate[PART[i % NUMS]] * m[i]) / (Math.sqrt(v[i] * k2) + 1e-6);
		}
		const hold = (k: number, lo: number, hi: number) => { if (b[k] < lo) b[k] = lo; else if (b[k] > hi) b[k] = hi; };
		for (let i = 0, k = 0; k < b.length; i++, k += NUMS) { sum[i] += push[i]; for (let c = 3; c < 6; c++) hold(k + c, -5.5, -0.7); for (let c = 10; c < 13; c++) hold(k + c, 0, 1); hold(k + 13, -6, 5); }
		if (this.at % plan.move === 0 && this.at <= plan.until * plan.steps) this.reuse();
	}
	/** 거의 투명해진 덩어리를, 가장 세게 밀리는 덩어리의 곁으로 옮긴다. 그 덩어리를 긴 쪽으로 둘로 쪼개는 셈이다 */
	private reuse() {
		const { b, m, v, sum, plan } = this, n = sum.length;
		for (let i = 0; i < n; i++) {
			if (sigmoid(b[NUMS * i + 13]) > plan.dead) continue;
			let j = 0;
			for (let q = 1; q < n; q++) if (sum[q] > sum[j]) j = q;
			if (j === i || !(sum[j] > 0)) break;
			const I = NUMS * i, J = NUMS * j;
			b.copyWithin(I, J, J + NUMS);
			let a = 0; for (let c = 1; c < 3; c++) if (b[J + 3 + c] > b[J + 3 + a]) a = c;
			const [w, x, y, z] = b.subarray(J + 6, J + 10), l = 2 / (w * w + x * x + y * y + z * z), s = exp(b[J + 3 + a]) * 0.7;
			const axis = [[1 - (y * y + z * z) * l, (x * y + w * z) * l, (x * z - w * y) * l], [(x * y - w * z) * l, 1 - (x * x + z * z) * l, (y * z + w * x) * l], [(x * z + w * y) * l, (y * z - w * x) * l, 1 - (x * x + y * y) * l]][a];
			for (let c = 0; c < 3; c++) { b[I + c] += s * axis[c]; b[J + c] -= s * axis[c]; }
			b[I + 3 + a] -= 0.55; b[J + 3 + a] -= 0.55;
			m.fill(0, I, I + NUMS); m.fill(0, J, J + NUMS); v.copyWithin(I, J, J + NUMS);
			sum[j] = sum[i] = sum[j] / 2.5;
			this.moved++;
		}
		sum.fill(0);
	}
}
