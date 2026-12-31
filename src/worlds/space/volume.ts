/*
  신경망에게 자리마다 미리 물어 적어 둔 3차원 표와, 그 표에 빛줄기를 보내 그림을 그리는 일.
  그림 한 장을 신경망에 바로 물어 그리면 수십만 번을 물어야 해서 끌어서 돌리기에는 느리다. 표는 97×97×49칸이고 칸의 간격은 배울 때 쓴 사진의 한 화소보다 조금 좁다.

    const job = bake(net);                         // 조금씩 나누어 적는다
    for (const v of job) …                         // v 는 지금까지 적은 표(거친 것 → 고운 것). 다 적으면 끝난다
    march(volume, orbit(pose), 160, 128, out);     // out 은 화소마다 RGBA 네 칸(0…255)
*/
import { ask, DENSE, tint, type Net } from './net.ts';
import { type Cam, ASPECT } from './camera.ts';
import { BACKDROP, BOUNDS } from './scene.ts';

export interface Volume {
	nx: number; ny: number; nz: number;
	/** 막힌 정도의 날값. 빈 곳은 아주 작은 수 */
	raw: Float32Array;
	/** 칸마다 RGB (0…255) */
	rgb: Uint8Array;
	/** 네 칸씩 묶은 덩어리마다, 뭔가 있는 덩어리까지 몇 덩어리 떨어져 있나 */
	near: Uint8Array;
	/** 칸 사이의 간격 */
	gap: number;
}
const { lo, hi } = BOUNDS, SIZE = hi[0] - lo[0], NONE = -30, FAINT = -8, BLOCK = 4, ROUND = 1.02;
const N = 96, NZ = 48; // 칸 사이의 수. 간격은 가로세로 2.08/96, 높이 1/48
/** 표를 끝까지 곱게 적었는가 */
export const done = (v: Volume) => v.nx === N + 1;

function blank(stride: number): Volume {
	const nx = N / stride + 1, nz = NZ / stride + 1, b = Math.ceil(nx / BLOCK), bz = Math.ceil(nz / BLOCK);
	return { nx, ny: nx, nz, raw: new Float32Array(nx * nx * nz).fill(NONE), rgb: new Uint8Array(nx * nx * nz * 3), near: new Uint8Array(b * b * bz), gap: SIZE / (nx - 1) };
}
/** 비어 있는 덩어리를 건너뛰려고, 가장 가까운 덩어리까지의 거리를 적어 둔다 */
function chart(v: Volume) {
	const { nx, ny, nz, raw, near } = v, b = Math.ceil(nx / BLOCK), bz = Math.ceil(nz / BLOCK), idx: number[] = [];
	near.fill(255);
	for (let z = 0; z < bz; z++) for (let y = 0; y < b; y++) for (let x = 0; x < b; x++) {
		let on = false;
		for (let k = z * BLOCK; k <= Math.min(nz - 1, (z + 1) * BLOCK) && !on; k++) for (let j = y * BLOCK; j <= Math.min(ny - 1, (y + 1) * BLOCK) && !on; j++) for (let i = x * BLOCK; i <= Math.min(nx - 1, (x + 1) * BLOCK); i++) if (raw[(k * ny + j) * nx + i] > FAINT) { on = true; break; }
		if (on) { near[(z * b + y) * b + x] = 0; idx.push(x, y, z); }
	}
	/* 가로, 세로, 높이 가운데 가장 먼 쪽으로 잰 거리. 두 번 훑으면 된다 */
	for (let pass = 0; pass < 2; pass++) for (let q = 0; q < near.length; q++) {
		const p = pass ? near.length - 1 - q : q, x = p % b, y = Math.floor(p / b) % b, z = Math.floor(p / (b * b)), s = pass ? 1 : -1;
		let m = near[p];
		for (let c = -1; c <= 1; c++) for (let a = -1; a <= 1; a++) for (let k = -1; k <= 1; k++) {
			if ((c * 9 + a * 3 + k) * s <= 0) continue;
			const X = x + k, Y = y + a, Z = z + c;
			if (X < 0 || Y < 0 || Z < 0 || X >= b || Y >= b || Z >= bz) continue;
			m = Math.min(m, near[(Z * b + Y) * b + X] + 1);
		}
		near[p] = m;
	}
}

/** 표를 채운다. 네 칸 건너 하나씩 → 두 칸 건너 하나씩 → 모든 칸. 고운 칸은 뭔가 있는 둘레만 묻는다. batch 자리를 물을 때마다 한 번 쉰다 */
export function* bake(net: Net, batch = 512): Generator<Volume | null, Volume> {
	let old: Volume | null = null;
	for (const stride of [4, 2, 1]) {
		const v = blank(stride), { nx, ny, nz, gap } = v, todo: number[] = [];
		for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
			const p = (z * ny + y) * nx + x;
			if (Math.hypot(lo[0] + x * gap, lo[1] + y * gap) > ROUND + 1.8 * gap) continue;
			if (old) {
				if (!(x & 1 || y & 1 || z & 1)) { const q = ((z >> 1) * old.ny + (y >> 1)) * old.nx + (x >> 1); v.raw[p] = old.raw[q]; for (let c = 0; c < 3; c++) v.rgb[3 * p + c] = old.rgb[3 * q + c]; continue; }
				if (stride === 1 && !busy(old, x / 2, y / 2, z / 2)) continue;
			}
			todo.push(p);
		}
		for (let a = 0; a < todo.length; a += batch) {
			const n = Math.min(batch, todo.length - a), q = new Float32Array(3 * n);
			for (let i = 0; i < n; i++) { const p = todo[a + i], x = p % nx, y = Math.floor(p / nx) % ny, z = Math.floor(p / (nx * ny)); q[i] = lo[0] + x * gap; q[n + i] = lo[1] + y * gap; q[2 * n + i] = lo[2] + (z * (hi[2] - lo[2])) / (nz - 1); }
			const r = ask(net, q, n);
			for (let i = 0; i < n; i++) { const p = todo[a + i]; v.raw[p] = r[i]; for (let c = 0; c < 3; c++) v.rgb[3 * p + c] = Math.round(255 * tint(r[(c + 1) * n + i])); }
			yield null;
		}
		chart(v);
		old = v;
		if (stride > 1) yield v;
	}
	return old!;
}
/** 거친 표에서 그 자리의 둘레 한 칸 안에 뭔가 있나 */
function busy(v: Volume, x: number, y: number, z: number): boolean {
	const x0 = Math.max(0, Math.ceil(x - 1.01)), x1 = Math.min(v.nx - 1, Math.floor(x + 1.01)), y0 = Math.max(0, Math.ceil(y - 1.01)), y1 = Math.min(v.ny - 1, Math.floor(y + 1.01)), z0 = Math.max(0, Math.ceil(z - 1.01)), z1 = Math.min(v.nz - 1, Math.floor(z + 1.01));
	for (let k = z0; k <= z1; k++) for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) if (v.raw[(k * v.ny + j) * v.nx + i] > FAINT) return true;
	return false;
}

/* 날값 → 한 걸음에 막히는 비율. 걸음의 길이마다 표를 하나 만들어 둔다 */
const LOW = -12, HIGH = 28, FINE = 32, tables = new Map<number, Float32Array>();
function stops(h: number): Float32Array {
	let t = tables.get(h);
	if (!t) { t = Float32Array.from({ length: (HIGH - LOW) * FINE + 2 }, (_, i) => { const r = LOW + i / FINE; return 1 - Math.exp(-DENSE * h * (r > 20 ? r : Math.log1p(Math.exp(r)))); }); tables.set(h, t); }
	return t;
}

/** 그림을 그린다. pace 는 한 걸음이 몇 칸인지. y0…y1 줄만 그릴 수 있다 */
export function march(v: Volume, cam: Cam, w: number, h: number, out: Uint8ClampedArray, y0 = 0, y1 = h, pace = 0.75) {
	const { nx, ny, nz, raw, rgb, near, gap } = v, { e, r, u, f } = cam, sx = nx * ny, B = Math.ceil(nx / BLOCK), step = gap * pace, tab = stops(step), gz = (hi[2] - lo[2]) / (nz - 1);
	const bg0 = BACKDROP[0] * 255, bg1 = BACKDROP[1] * 255, bg2 = BACKDROP[2] * 255;
	const ex = (e[0] - lo[0]) / gap, ey = (e[1] - lo[1]) / gap, ez = (e[2] - lo[2]) / gz, mx = nx - 1.001, mz = nz - 1.001, C = e[0] * e[0] + e[1] * e[1] - ROUND * ROUND, leap = (0.95 * BLOCK) / pace;
	for (let y = y0; y < y1; y++) for (let x = 0; x < w; x++) {
		const a = ((2 * (x + 0.5)) / w - 1) * ASPECT, b = 1 - (2 * (y + 0.5)) / h, o = (y * w + x) * 4;
		let dx = f[0] + a * r[0] + b * u[0], dy = f[1] + a * r[1] + b * u[1], dz = f[2] + a * r[2] + b * u[2];
		const l = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
		dx *= l; dy *= l; dz *= l;
		let R = 0, G = 0, K = 0, left = 1;
		const A = dx * dx + dy * dy, H = e[0] * dx + e[1] * dy, D = H * H - A * C;
		if (D > 0) {
			const s = Math.sqrt(D), vz = Math.abs(dz) < 1e-9 ? 1e-9 : dz, p = (lo[2] - e[2]) / vz, q = (hi[2] - e[2]) / vz;
			const t0 = Math.max(0, (-H - s) / A, Math.min(p, q)), t1 = Math.min((-H + s) / A, Math.max(p, q)), n = Math.floor((t1 - t0) / step);
			/* 칸을 단위로 걷는다 */
			const X0 = ex + (dx * (t0 + step / 2)) / gap, Y0 = ey + (dy * (t0 + step / 2)) / gap, Z0 = ez + (dz * (t0 + step / 2)) / gz, vx = dx * pace, vy = dy * pace, vw = (dz * step) / gz;
			for (let i = 0; i < n; i++) {
				const X = X0 + i * vx, Y = Y0 + i * vy, Z = Z0 + i * vw;
				if (X < 0 || Y < 0 || Z < 0 || X > mx || Y > mx || Z > mz) continue;
				const ix = X | 0, iy = Y | 0, iz = Z | 0, far = near[((iz >> 2) * B + (iy >> 2)) * B + (ix >> 2)];
				if (far) { if (far > 1) i += ((far - 1) * leap) | 0; continue; }
				const c = (iz * ny + iy) * nx + ix, fx = X - ix, fy = Y - iy, fz = Z - iz, gx = 1 - fx, gy = 1 - fy, g = 1 - fz;
				const val = g * (gy * (gx * raw[c] + fx * raw[c + 1]) + fy * (gx * raw[c + nx] + fx * raw[c + nx + 1])) + fz * (gy * (gx * raw[c + sx] + fx * raw[c + sx + 1]) + fy * (gx * raw[c + sx + nx] + fx * raw[c + sx + nx + 1]));
				if (val <= FAINT) continue;
				const al = tab[((val > 27 ? 27 : val) - LOW) * FINE | 0], m = left * al;
				if (m > 0.0015) {
					/* 색은 가장 가까운 여덟 칸을 섞는다 */
					const w0 = g * gy * gx * m, w1 = g * gy * fx * m, w2 = g * fy * gx * m, w3 = g * fy * fx * m, w4 = fz * gy * gx * m, w5 = fz * gy * fx * m, w6 = fz * fy * gx * m, w7 = fz * fy * fx * m;
					const k = 3 * c, j = 3 * nx, z = 3 * sx;
					R += w0 * rgb[k] + w1 * rgb[k + 3] + w2 * rgb[k + j] + w3 * rgb[k + j + 3] + w4 * rgb[k + z] + w5 * rgb[k + z + 3] + w6 * rgb[k + z + j] + w7 * rgb[k + z + j + 3];
					G += w0 * rgb[k + 1] + w1 * rgb[k + 4] + w2 * rgb[k + j + 1] + w3 * rgb[k + j + 4] + w4 * rgb[k + z + 1] + w5 * rgb[k + z + 4] + w6 * rgb[k + z + j + 1] + w7 * rgb[k + z + j + 4];
					K += w0 * rgb[k + 2] + w1 * rgb[k + 5] + w2 * rgb[k + j + 2] + w3 * rgb[k + j + 5] + w4 * rgb[k + z + 2] + w5 * rgb[k + z + 5] + w6 * rgb[k + z + j + 2] + w7 * rgb[k + z + j + 5];
				}
				left -= m;
				if (left < 0.01) break;
			}
		}
		out[o] = R + left * bg0; out[o + 1] = G + left * bg1; out[o + 2] = K + left * bg2; out[o + 3] = 255;
	}
}
