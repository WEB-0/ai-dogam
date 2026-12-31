/*
  흐린 타원 덩어리(3차원 가우시안)로 장면을 그린다. 신경망은 없고, 장면은 덩어리의 숫자를 늘어놓은 목록이 전부다.
  덩어리 하나의 숫자 14개: 자리 x y z, 세 축으로 퍼진 폭(로그), 방향(사원수) w x y z, 색 r g b, 불투명도(로짓)

    const f = flatten(blobs, orbit(pose), 160, 128);   // 덩어리를 화면에 눌러 납작한 타원으로 만들고, 먼 것부터 줄을 세운다
    clear(buf); cover(f, buf);                         // 배경을 칠하고, 줄 선 차례로 하나씩 덮어 그린다
    pile(f, 0.4, 0.5)                                  // 그림의 한 점을 덮은 덩어리들
*/
import { ASPECT, type Cam } from '../../worlds/space/camera.ts';
import { BACKDROP } from '../../worlds/space/scene.ts';

/** 덩어리 하나에 든 숫자의 수 */
export const NUMS = 14;
/** 덩어리들. 하나마다 숫자 14개를 이어 붙였다 */
export type Blobs = Float64Array;

/* 어느 브라우저에서나 마지막 자리까지 같은 값이 나오는 exp. 수백 번 되먹이며 학습하는 셈에 쓰므로 더하기와 곱하기만으로 한다 */
const TWO = new Float64Array(161);
for (let i = 0, v = 1, u = 1; i <= 80; i++, v *= 2, u /= 2) { TWO[80 + i] = v; TWO[80 - i] = u; }
export function exp(x: number): number {
	if (x < -50) return 0;
	const k = Math.round(x * 1.4426950408889634), r = x - k * 0.6931471803691238 - k * 1.9082149292705877e-10;
	return TWO[80 + (k > 80 ? 80 : k)] * (1 + r * (1 + r * (0.5 + r * (0.16666666666666666 + r * (0.041666666666666664 + r * (0.008333333333333333 + r * (0.001388888888888889 + r * (0.0001984126984126984 + r * (0.0000248015873015873 + r * 0.0000027557319223985893)))))))));
}
export const sigmoid = (x: number) => 1 / (1 + exp(-x));

/** 여기까지만 그린다. q 는 덩어리 한가운데에서 잰 거리의 제곱(퍼진 폭을 1로). 한가운데에서 폭의 3.2배 떨어진 곳이고, 거기서는 0.6%만 덮는다 */
export const EDGE = 10.24;
/** exp(−q/2) 의 표와 한 칸의 잘기. 가까운 두 칸을 섞어 읽는다 */
export const FINE = 256;
export const FALL = Float64Array.from({ length: Math.ceil(EDGE * FINE) + 2 }, (_, i) => exp(-i / FINE / 2));

/** 화면에 납작하게 눌린 덩어리들 */
export interface Flat {
	n: number; w: number; h: number;
	/** 카메라에서 본 깊이 */ z: Float64Array;
	/** 화소로 잰 한가운데 */ x: Float64Array; y: Float64Array;
	/** 화소로 잰 퍼진 정도(공분산) [[A, B], [B, D]] */ A: Float64Array; B: Float64Array; D: Float64Array;
	/** 불투명도 0…1 */ o: Float64Array;
	/** 색 */ c: Float64Array;
	/** 먼 것부터 줄 선 번호 */ order: Uint32Array;
}
export const flat = (n: number): Flat => { const f = () => new Float64Array(n); return { n, w: 0, h: 0, z: f(), x: f(), y: f(), A: f(), B: f(), D: f(), o: f(), c: new Float64Array(3 * n), order: new Uint32Array(n) }; };

/** 배울 때 쓴 사진의 크기 */
export const MW = 100, MH = 80;
/** 화소 하나의 번짐. 원래 구현처럼 0.3 을 더한다. 사진보다 크게 그릴 때는 사진의 화소만큼 번지게 해서 배운 모습 그대로 보인다 */
export const blur = (w: number) => { const k = Math.max(1, w / MW); return 0.3 * k * k; };

/** 덩어리를 화면에 누른다. size 를 1보다 작게 하면 덩어리마다 그만큼 작아진다 */
export function flatten(b: Blobs, cam: Cam, w: number, h: number, f = flat(b.length / NUMS), size = 1): Flat {
	const n = b.length / NUMS, { e, r, u, f: d, F } = cam, fx = (F * w) / (2 * ASPECT), fy = (F * h) / 2, cx = w / 2 - 0.5, cy = h / 2 - 0.5, soft = blur(w) * size * size;
	const r0 = r[0], r1 = r[1], r2 = r[2], u0 = -u[0], u1 = -u[1], u2 = -u[2], d0 = d[0] / F, d1 = d[1] / F, d2 = d[2] / F;
	f.n = n; f.w = w; f.h = h;
	for (let i = 0, k = 0; i < n; i++, k += NUMS) {
		const vx = b[k] - e[0], vy = b[k + 1] - e[1], vz = b[k + 2] - e[2], X = vx * r0 + vy * r1 + vz * r2, Y = vx * u0 + vy * u1 + vz * u2, z = vx * d0 + vy * d1 + vz * d2;
		const gx = fx / z, gy = fy / z, hx = (gx * X) / z, hy = (gy * Y) / z;
		/* 공간의 자리가 바뀌면 화면의 자리가 얼마나 바뀌는지(2×3). 여기에 덩어리의 방향과 폭을 곱한다 */
		const t0 = gx * r0 - hx * d0, t1 = gx * r1 - hx * d1, t2 = gx * r2 - hx * d2, s0 = gy * u0 - hy * d0, s1 = gy * u1 - hy * d1, s2 = gy * u2 - hy * d2;
		let qw = b[k + 6], qx = b[k + 7], qy = b[k + 8], qz = b[k + 9];
		const l = 1 / Math.sqrt(qw * qw + qx * qx + qy * qy + qz * qz);
		qw *= l; qx *= l; qy *= l; qz *= l;
		const a = exp(b[k + 3]) * size, c = exp(b[k + 4]) * size, g = exp(b[k + 5]) * size;
		const R0 = 1 - 2 * (qy * qy + qz * qz), R1 = 2 * (qx * qy - qw * qz), R2 = 2 * (qx * qz + qw * qy), R3 = 2 * (qx * qy + qw * qz), R4 = 1 - 2 * (qx * qx + qz * qz), R5 = 2 * (qy * qz - qw * qx), R6 = 2 * (qx * qz - qw * qy), R7 = 2 * (qy * qz + qw * qx), R8 = 1 - 2 * (qx * qx + qy * qy);
		const m0 = (t0 * R0 + t1 * R3 + t2 * R6) * a, m1 = (t0 * R1 + t1 * R4 + t2 * R7) * c, m2 = (t0 * R2 + t1 * R5 + t2 * R8) * g;
		const m3 = (s0 * R0 + s1 * R3 + s2 * R6) * a, m4 = (s0 * R1 + s1 * R4 + s2 * R7) * c, m5 = (s0 * R2 + s1 * R5 + s2 * R8) * g;
		f.z[i] = z; f.x[i] = gx * X + cx; f.y[i] = gy * Y + cy;
		f.A[i] = m0 * m0 + m1 * m1 + m2 * m2 + soft; f.B[i] = m0 * m3 + m1 * m4 + m2 * m5; f.D[i] = m3 * m3 + m4 * m4 + m5 * m5 + soft;
		f.o[i] = sigmoid(b[k + 13]);
		f.c[3 * i] = b[k + 10]; f.c[3 * i + 1] = b[k + 11]; f.c[3 * i + 2] = b[k + 12];
	}
	line(f);
	return f;
}

/* 깊이로 줄 세우기. 깊이를 잘게 나눈 칸마다 몇 개인지 세어 자리를 정한다 */
const BINS = 8192, NEAR = 1.5, DEEP = 6, count = new Uint32Array(BINS + 1);
const bin = (z: number) => { const v = ((DEEP - z) * BINS) / (DEEP - NEAR); return v < 0 ? 0 : v >= BINS ? BINS - 1 : v | 0; };
function line({ n, z, order }: Flat) {
	count.fill(0);
	for (let i = 0; i < n; i++) count[bin(z[i]) + 1]++;
	for (let i = 0; i < BINS; i++) count[i + 1] += count[i];
	for (let i = 0; i < n; i++) order[count[bin(z[i])]++] = i;
}

/** buf 를 배경색으로 채운다. a…b 번째 칸만 채울 수도 있다 */
export function clear(buf: Float32Array | Float64Array, a = 0, b = buf.length) { const [r, g, q] = BACKDROP; for (let i = a; i < b; i += 3) { buf[i] = r; buf[i + 1] = g; buf[i + 2] = q; } }

/** 줄 선 차례로, 앞에서부터 upto 개를 덮어 그린다. buf 는 화소마다 RGB 세 칸(0…1). 그림의 y0…y1 줄만 그릴 수 있다 */
export function cover(f: Flat, buf: Float32Array, upto = f.n, y0 = 0, y1 = f.h) {
	const { w, x, y, A, B, D, o, c, order } = f;
	for (let p = 0; p < upto; p++) {
		const i = order[p], dd = D[i], my = y[i], tall = Math.sqrt(EDGE * dd), top = Math.max(y0, Math.ceil(my - tall)), end = Math.min(y1 - 1, Math.floor(my + tall));
		if (top > end) continue;
		const lean = B[i] / dd, thin = A[i] - lean * B[i], k = FINE / thin, mx = x[i], op = o[i], r = c[3 * i], g = c[3 * i + 1], b = c[3 * i + 2];
		for (let v = top; v <= end; v++) {
			/* 이 줄에서 타원에 드는 화소만 훑는다 */
			const dy = v - my, q0 = (dy * dy) / dd, mid = mx + lean * dy, half = Math.sqrt((EDGE - q0) * thin), l = Math.max(0, Math.ceil(mid - half)), e = Math.min(w - 1, Math.floor(mid + half)), qf = q0 * FINE;
			for (let u = l, at = (v * w + l) * 3; u <= e; u++, at += 3) {
				const t = u - mid, q = qf + t * t * k, j = q | 0, a = op * (FALL[j] + (q - j) * (FALL[j + 1] - FALL[j]));
				buf[at] += a * (r - buf[at]); buf[at + 1] += a * (g - buf[at + 1]); buf[at + 2] += a * (b - buf[at + 2]);
			}
		}
	}
}

/** 그림의 한 점을 덮은 덩어리 하나 */
export interface Layer {
	/** 덩어리의 번호 */ i: number;
	/** 이 점을 덮는 비율 */ a: number;
	/** 한가운데에서 이 점까지의 거리(퍼진 폭을 1로) */ d: number;
	/** 덩어리의 색 */ own: [number, number, number];
	/** 이 덩어리까지 덮은 뒤의 점의 색 */ c: [number, number, number];
	/** 마지막 색에서 이 덩어리가 차지하는 몫 */ part: number;
}
/** 그림의 점 (가로 0…1, 세로 0…1) 을 덮은 덩어리들. 먼 것부터. 줄의 앞에서부터 upto 개만 본다 */
export function pile(f: Flat, sx: number, sy: number, upto = f.n): Layer[] {
	const X = sx * f.w - 0.5, Y = sy * f.h - 0.5, out: Layer[] = [], now: [number, number, number] = [...BACKDROP];
	for (let p = 0; p < upto; p++) {
		const i = f.order[p], dx = X - f.x[i], dy = Y - f.y[i], q = (f.D[i] * dx * dx - 2 * f.B[i] * dx * dy + f.A[i] * dy * dy) / (f.A[i] * f.D[i] - f.B[i] * f.B[i]);
		if (q >= EDGE) continue;
		const a = f.o[i] * exp(-q / 2), own: Layer['own'] = [f.c[3 * i], f.c[3 * i + 1], f.c[3 * i + 2]];
		for (let k = 0; k < 3; k++) now[k] += a * (own[k] - now[k]);
		out.push({ i, a, d: Math.sqrt(q), own, c: [...now], part: 0 });
	}
	let left = 1;
	for (let k = out.length - 1; k >= 0; k--) { out[k].part = left * out[k].a; left *= 1 - out[k].a; }
	return out;
}
