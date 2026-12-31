/*
  사진을 찍을 작은 모형. 집, 나무, 연못이 있고 집 뒤에는 노란 자동차가 숨어 있다. 출처: 직접 만듦, CC0
  눈에서 나간 빛줄기가 어디에 닿는지 식으로 풀어서 그린다. 여기서 그린 그림이 ‘실제 모습’이고,
  NeRF(155)와 가우시안 스플래팅(156)은 이 모형을 찍은 사진만 보고 배운다.
  좌표: x 오른쪽, y 뒤쪽, z 위쪽. 집 앞면은 −y 쪽을 본다. 모형은 반지름 1인 둥근 땅 위에 있다. 화면의 글에서는 1을 10 cm로 읽는다(지름 20 cm 모형).

    photo(pose, 160, 128)            그 자리에서 찍은 사진. 화소마다 RGBA 네 칸(0…255). Picture.svelte 로 그대로 보인다
    photograph(orbit(pose), w, h)    같은 것을 RGB 세 칸(0…1)으로. 파이썬으로 내보내거나 수치를 잴 때
    touch(cam.e, rayAt(cam, x, y))   그림의 한 점에서 나간 빛줄기가 실제로 닿는 곳: 거리와 이름(지붕, 나뭇잎…)
  160×128 한 장에 10–25 ms 걸린다. 움직이는 동안에는 작게(64×51, fine 1), 멈추면 크게(fine 2) 그린다.

  이 폴더의 다른 파일
    camera.ts     둘레를 도는 카메라 (Pose = 방향 az, 높이 el)
    photos.ts     사진을 찍은 자리들 (2, 4, 8, 16, 32장과 앞쪽에서만 찍은 16장)
    View.svelte   끌거나 화살표로 돌려 보는 큰 그림. 그리는 함수만 넘기면 어느 방법이든 쓴다
    Spots.svelte  위에서 내려다본 지도. 사진을 찍은 자리와 지금 보는 자리
    Picture.svelte 화소를 그대로 보이는 작은 그림
    compare.ts    두 그림이 얼마나 다른지 (색이 뚜렷이 다른 화소, PSNR)
    net.ts, volume.ts, nets.json   NeRF 의 신경망, 미리 물어 적어 둔 표, 가중치
  배울 사진을 파이썬으로 내보내기: node tools/train/space_photos.mjs <폴더>
*/
import { ASPECT, orbit, type Cam, type Pose } from './camera.ts';

export const SPACE_SOURCE = '집과 나무 모형 (직접 만듦, CC0)';
/** 모형의 길이 1이 몇 cm 인가 */
export const CM = 10;

type V3 = readonly [number, number, number];
/** 그 자리의 물감 색. 면의 방향 n 으로 앞면과 옆면을 가린다 */
type Paint = V3 | ((x: number, y: number, z: number, nx: number, ny: number, nz: number) => V3);
interface Thing {
	kind: 'hull' | 'ball' | 'rod';
	/** 볼록한 덩어리의 면들. (nx, ny, nz, d) 넷씩, 안쪽이 n·p ≤ d */
	f: Float64Array;
	/** 둘레를 감싸는 공. 빛줄기가 여기에 닿지 않으면 건너뛴다 */
	c: V3; r: number;
	paint: Paint;
}

const unit = (a: V3): V3 => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
function hull(faces: readonly (readonly [number, number, number, number])[], c: V3, r: number, paint: Paint): Thing {
	const f = new Float64Array(faces.length * 4);
	faces.forEach(([a, b, q, d], i) => { const l = Math.hypot(a, b, q); f.set([a / l, b / l, q / l, d / l], i * 4); });
	return { kind: 'hull', f, c, r, paint };
}
function box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, paint: Paint): Thing {
	return hull([[1, 0, 0, x1], [-1, 0, 0, -x0], [0, 1, 0, y1], [0, -1, 0, -y0], [0, 0, 1, z1], [0, 0, -1, -z0]], [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2, paint);
}
const ball = (x: number, y: number, z: number, r: number, paint: Paint): Thing => ({ kind: 'ball', f: new Float64Array(0), c: [x, y, z], r, paint });
/** 한 축을 따라 선 원기둥. axis 1 = y, 2 = z. f = [축, 반지름, 길이의 절반] */
const rod = (axis: 1 | 2, x: number, y: number, z: number, r: number, h: number, paint: Paint): Thing => ({ kind: 'rod', f: Float64Array.of(axis, r, h), c: [x, y, z], r: Math.hypot(r, h), paint });

/* 색 */
const WALL: V3 = [0.95, 0.88, 0.74], ROOF: V3 = [0.76, 0.27, 0.21], FRAME: V3 = [0.99, 0.98, 0.95], GLASS: V3 = [0.36, 0.58, 0.72], DOOR: V3 = [0.2, 0.36, 0.42], BRICK: V3 = [0.55, 0.38, 0.33];
const GRASS: V3 = [0.6, 0.76, 0.42], SOIL: V3 = [0.62, 0.47, 0.35], PATH: V3 = [0.9, 0.82, 0.66], POND: V3 = [0.36, 0.66, 0.82], BANK: V3 = [0.8, 0.77, 0.7];
const LEAF: V3 = [0.3, 0.6, 0.32], TRUNK: V3 = [0.48, 0.33, 0.22], CAR: V3 = [0.97, 0.76, 0.14], TYRE: V3 = [0.2, 0.2, 0.22];

/* 집: 벽은 다섯모꼴 기둥, 지붕은 비스듬한 널 두 장 */
const X0 = -0.46, X1 = 0.26, Y = 0.27, EAVE = 0.42, TAN = 0.86, RIDGE = EAVE + Y * TAN;
const within = (v: number, a: number, b: number) => v > a && v < b;
const pane = (u: number, v: number, u0: number, u1: number, v0: number, v1: number): V3 | null => {
	if (!within(u, u0, u1) || !within(v, v0, v1)) return null;
	const e = 0.022, m = (u0 + u1) / 2;
	return u < u0 + e || u > u1 - e || v < v0 + e || v > v1 - e || Math.abs(u - m) < e / 2 ? FRAME : GLASS;
};
const wall: Paint = (x, y, z, nx, ny) => {
	if (ny < -0.9) { // 앞: 문과 창 두 개
		if (within(x, -0.2, -0.02) && z < 0.3) return x < -0.182 || x > -0.038 || z > 0.282 ? FRAME : DOOR;
		return pane(x, z, -0.42, -0.26, 0.13, 0.31) ?? pane(x, z, 0.04, 0.2, 0.13, 0.31) ?? WALL;
	}
	if (ny > 0.9) return pane(x, z, -0.2, 0.0, 0.16, 0.33) ?? WALL; // 뒤: 창 하나
	const d = Math.hypot(y, z - 0.44); // 옆: 둥근 창
	if (nx < -0.9) return d < 0.1 ? (d > 0.078 ? FRAME : GLASS) : WALL;
	return WALL;
};
const ground: Paint = (x, y, z, _nx, _ny, nz) => {
	if (nz < 0.5) return z > -0.025 ? GRASS : SOIL;
	const p = Math.hypot((x - 0.5) / 0.3, (y + 0.52) / 0.2);
	if (p < 1) return POND;
	if (p < 1.16) return BANK;
	return y < -0.27 && Math.abs(x + 0.11 + 0.1 * Math.sin((y + 0.27) * 4)) < 0.08 ? PATH : GRASS;
};
const slab = (s: 1 | -1): Thing => hull([[1, 0, 0, X1 + 0.06], [-1, 0, 0, -X0 + 0.06], [0, s * TAN, 1, RIDGE + 0.055], [0, -s * TAN, -1, -RIDGE], [0, s, 0, Y + 0.08], [0, -s, 0, 0]], [(X0 + X1) / 2, s * 0.17, 0.52], 0.48, ROOF);

const CX = -0.1, CY = 0.485; // 자동차
const cab: Paint = (x, _y, z, nx, _ny, nz) => (nz > 0.9 || z < 0.162 || z > 0.232 || (Math.abs(nx) < 0.5 && Math.abs(x - CX + 0.025) < 0.012) ? CAR : TYRE);
export const THINGS: readonly Thing[] = [
	rod(2, 0, 0, -0.06, 1, 0.06, ground),
	hull([[1, 0, 0, X1], [-1, 0, 0, -X0], [0, 1, 0, Y], [0, -1, 0, Y], [0, 0, -1, 0], [0, TAN, 1, RIDGE], [0, -TAN, 1, RIDGE]], [(X0 + X1) / 2, 0, 0.32], 0.56, wall),
	slab(-1), slab(1),
	box(-0.36, -0.23, 0.05, 0.18, 0.45, 0.8, (_x, _y, z) => (z > 0.755 ? FRAME : BRICK)),
	rod(2, 0.66, 0.1, 0.15, 0.045, 0.15, TRUNK),
	ball(0.66, 0.1, 0.46, 0.21, LEAF), ball(0.57, -0.02, 0.4, 0.13, LEAF), ball(0.75, 0.2, 0.42, 0.13, LEAF), ball(0.64, 0.13, 0.64, 0.14, LEAF),
	ball(-0.62, -0.4, 0.07, 0.12, LEAF), ball(-0.72, -0.26, 0.05, 0.09, LEAF),
	hull([[1, 0, 0, CX + 0.215], [-1, 0, 0, -CX + 0.215], [0, 1, 0, CY + 0.092], [0, -1, 0, -CY + 0.092], [0, 0, 1, 0.155], [0, 0, -1, -0.045]], [CX, CY, 0.1], 0.25, CAR),
	hull([[1, 0, 0.7, CX + 0.1 + 0.7 * 0.155], [-1, 0, 0.7, -CX + 0.15 + 0.7 * 0.155], [0, 1, 0.2, CY + 0.087 + 0.2 * 0.155], [0, -1, 0.2, -CY + 0.087 + 0.2 * 0.155], [0, 0, 1, 0.25], [0, 0, -1, -0.155]], [CX - 0.02, CY, 0.2], 0.19, cab),
	rod(1, CX - 0.13, CY, 0.053, 0.055, 0.1, TYRE), rod(1, CX + 0.13, CY, 0.053, 0.055, 0.1, TYRE)
];

/** 가까운 것부터 그리는 상자의 크기. 두 모델도 이 안만 본다 */
export const BOUNDS = { lo: [-1.04, -1.04, -0.14], hi: [1.04, 1.04, 0.86] } as const;
/** 모형 뒤의 빈 벽 */
export const BACKDROP: V3 = [0.925, 0.937, 0.95];
const SUN = unit([-0.62, -0.24, 0.8]);

/* ---------- 빛줄기 ---------- */
/** 마지막으로 닿은 자리: 거리, 면의 방향, 물건 번호(−1 이면 닿지 않음) */
export const hit = { t: 0, nx: 0, ny: 0, nz: 0, id: -1 };
export function cast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, any: boolean): boolean {
	let best = Infinity;
	hit.id = -1;
	for (let i = 0; i < THINGS.length; i++) {
		const g = THINGS[i], cx = g.c[0] - ox, cy = g.c[1] - oy, cz = g.c[2] - oz, b = cx * dx + cy * dy + cz * dz, q = cx * cx + cy * cy + cz * cz - b * b;
		if (q > g.r * g.r) continue;
		const half = Math.sqrt(g.r * g.r - q);
		if (b + half < 1e-4 || b - half > best) continue;
		if (g.kind === 'ball') {
			const t = b - half;
			if (t < 1e-4) continue;
			best = t; hit.id = i;
			if (any) return true;
			hit.nx = (ox + t * dx - g.c[0]) / g.r; hit.ny = (oy + t * dy - g.c[1]) / g.r; hit.nz = (oz + t * dz - g.c[2]) / g.r;
			continue;
		}
		let t0 = -Infinity, t1 = Infinity, face = -1;
		if (g.kind === 'hull') {
			const f = g.f;
			for (let k = 0; k < f.length; k += 4) {
				const v = f[k] * dx + f[k + 1] * dy + f[k + 2] * dz, u = f[k + 3] - f[k] * ox - f[k + 1] * oy - f[k + 2] * oz;
				if (Math.abs(v) < 1e-12) { if (u < 0) { t0 = Infinity; break; } continue; }
				const t = u / v;
				if (v < 0) { if (t > t0) { t0 = t; face = k; } } else if (t < t1) t1 = t;
			}
			if (t0 >= t1 || t0 < 1e-4 || t0 >= best) continue;
			best = t0; hit.id = i;
			if (any) return true;
			hit.nx = f[face]; hit.ny = f[face + 1]; hit.nz = f[face + 2];
			continue;
		}
		/* 원기둥: 옆면(둥근 면)과 두 바닥 */
		const up = g.f[0] === 2, r = g.f[1], h = g.f[2], ax = -cx, ay = up ? -cy : -cz, az = up ? -cz : -cy, vx = dx, vy = up ? dy : dz, vz = up ? dz : dy;
		const A = vx * vx + vy * vy, B = ax * vx + ay * vy, C = ax * ax + ay * ay - r * r, D = B * B - A * C;
		if (D <= 0) continue;
		if (A > 1e-12) { const e = Math.sqrt(D); t0 = (-B - e) / A; t1 = (-B + e) / A; face = 0; } else if (C > 0) continue;
		if (Math.abs(vz) > 1e-12) { const e = (-h - az) / vz, w = (h - az) / vz, lo = Math.min(e, w), hi = Math.max(e, w); if (lo > t0) { t0 = lo; face = 1; } if (hi < t1) t1 = hi; } else if (Math.abs(az) > h) continue;
		if (t0 >= t1 || t0 < 1e-4 || t0 >= best) continue;
		best = t0; hit.id = i;
		if (any) return true;
		const px = face ? 0 : (ax + t0 * vx) / r, py = face ? 0 : (ay + t0 * vy) / r, pz = face ? -Math.sign(vz) : 0;
		hit.nx = px; hit.ny = up ? py : pz; hit.nz = up ? pz : py;
	}
	hit.t = best;
	return hit.id >= 0;
}

/** 빛줄기가 실제 모형에서 처음 닿는 곳 */
export interface Touch { /** 카메라에서의 거리 */ t: number; x: number; y: number; z: number; name: string }
const NAMES = new Map<V3, string>([[GRASS, '잔디'], [SOIL, '땅 옆면'], [PATH, '길'], [POND, '연못'], [BANK, '연못가'], [WALL, '벽'], [GLASS, '창'], [DOOR, '문'], [ROOF, '지붕'], [TRUNK, '나무줄기']]);
/** e 에서 d(길이 1) 쪽으로 나간 빛줄기가 닿는 곳. 아무것에도 닿지 않으면 null */
export function touch(e: ArrayLike<number>, d: ArrayLike<number>): Touch | null {
	if (!cast(e[0], e[1], e[2], d[0], d[1], d[2], false)) return null;
	const { t, nx, ny, nz, id } = hit, x = e[0] + t * d[0], y = e[1] + t * d[1], z = e[2] + t * d[2], p = THINGS[id].paint, c = typeof p === 'function' ? p(x, y, z, nx, ny, nz) : p;
	const name = id === 4 ? '굴뚝' : id > 11 ? '자동차' : c === LEAF ? (id > 9 ? '덤불' : '나뭇잎') : c === FRAME ? (ny < -0.9 && within(x, -0.2, -0.02) && z < 0.3 ? '문틀' : '창틀') : (NAMES.get(c) ?? '');
	return { t, x, y, z, name };
}

/** 빛줄기 하나의 색을 out 에 더한다. 햇빛이 가려진 자리에는 그림자가 진다 */
function see(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, out: Float32Array, o: number, k: number) {
	if (!cast(ox, oy, oz, dx, dy, dz, false)) { for (let c = 0; c < 3; c++) out[o + c] += BACKDROP[c] * k; return; }
	const { t, nx, ny, nz, id } = hit, x = ox + t * dx, y = oy + t * dy, z = oz + t * dz, p = THINGS[id].paint, a = typeof p === 'function' ? p(x, y, z, nx, ny, nz) : p;
	let s = nx * SUN[0] + ny * SUN[1] + nz * SUN[2];
	if (s > 0 && cast(x + nx * 2e-3, y + ny * 2e-3, z + nz * 2e-3, SUN[0], SUN[1], SUN[2], true)) s = 0;
	const light = 0.66 + 0.08 * nz + 0.42 * Math.max(0, s);
	for (let c = 0; c < 3; c++) out[o + c] += Math.min(1, a[c] * light) * k;
}

/** 실제 모습. w×h 화소, 0…1 의 RGB. fine 은 한 화소를 가로세로 몇으로 나누어 고르게 할지. rows 로 일부 줄만 그릴 수 있다 */
export function photograph(cam: Cam, w: number, h: number, fine = 2, rows: readonly [number, number] = [0, h], out = new Float32Array(w * h * 3)): Float32Array {
	const { e, r, u, f } = cam, k = 1 / (fine * fine);
	for (let y = rows[0]; y < rows[1]; y++) for (let x = 0; x < w; x++) {
		const o = (y * w + x) * 3;
		out[o] = out[o + 1] = out[o + 2] = 0;
		for (let j = 0; j < fine; j++) for (let i = 0; i < fine; i++) {
			const a = ((2 * (x + (i + 0.5) / fine)) / w - 1) * ASPECT, b = 1 - (2 * (y + (j + 0.5) / fine)) / h;
			const dx = f[0] + a * r[0] + b * u[0], dy = f[1] + a * r[1] + b * u[1], dz = f[2] + a * r[2] + b * u[2], l = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
			see(e[0], e[1], e[2], dx * l, dy * l, dz * l, out, o, k);
		}
	}
	return out;
}

/** 그 자리에서 찍은 사진. 화소마다 RGBA 네 칸(0…255) */
export function photo(pose: Pose, w: number, h: number, fine = 1): { data: Uint8ClampedArray<ArrayBuffer>; w: number; h: number } {
	const a = photograph(orbit(pose), w, h, fine), data = new Uint8ClampedArray(w * h * 4);
	for (let i = 0; i < w * h; i++) { data[4 * i] = a[3 * i] * 255; data[4 * i + 1] = a[3 * i + 1] * 255; data[4 * i + 2] = a[3 * i + 2] * 255; data[4 * i + 3] = 255; }
	return { data, w, h };
}
