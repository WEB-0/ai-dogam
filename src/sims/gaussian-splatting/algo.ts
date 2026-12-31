/*
  흐린 덩어리 10, 100, 1,000, 4,000개로 집과 나무 모형을 그린다. 덩어리의 숫자는 미리 학습해 두었고(sets.ts), 화면에서 처음부터 다시 학습할 수도 있다.
    splat.ts  덩어리를 그린다        fit.ts  덩어리를 사진에 맞춘다
  여기에는 둘을 화면에 잇는 일을 모았다: 배울 사진 찍기, 작은 그림 그리기, 걸린 시간 재기, NeRF 로 같은 그림 그리기.
*/
import { unpack, type Packed } from '#kit/nn.ts';
import { ASPECT, orbit, type Cam, type Pose } from '../../worlds/space/camera.ts';
import { trace, type Net } from '../../worlds/space/net.ts';
import { SPOTS } from '../../worlds/space/photos.ts';
import { photograph } from '../../worlds/space/scene.ts';
import type { Photo } from './fit.ts';
import { clear, cover, flat, flatten, MH, MW, NUMS, type Blobs, type Flat } from './splat.ts';

export const COUNTS = [10, 100, 1000, 4000] as const;
export type Count = (typeof COUNTS)[number];
/** 학습에 쓴 사진의 수. 155번 NeRF 가 배운 것과 같은 사진이다 */
export const FILMS = [32, 4] as const;
export type Films = (typeof FILMS)[number];

/** 줄여서 담아 둔 덩어리들을 숫자 14개씩으로 되돌린다 */
export function read(p: Packed): Blobs {
	const t = unpack(p), n = t.o.n, b = new Float64Array(NUMS * n);
	for (let i = 0; i < n; i++) {
		const k = NUMS * i;
		for (let c = 0; c < 3; c++) { b[k + c] = t.p.data[3 * i + c]; b[k + 3 + c] = t.s.data[3 * i + c] - 3; b[k + 10 + c] = Math.min(1, Math.max(0, t.c.data[3 * i + c] + 0.5)); }
		for (let c = 0; c < 4; c++) b[k + 6 + c] = t.q.data[4 * i + c];
		b[k + 13] = t.o.data[i];
	}
	return b;
}

/* ---------- 배울 사진 ---------- */
/* 카메라의 숫자는 32비트로 맞춘다. sin, cos 의 끝자리가 브라우저마다 달라도 같은 사진, 같은 학습이 된다 */
const even = (a: Float64Array) => Float64Array.from(Float32Array.from(a));
class Shot implements Photo {
	readonly w = MW; readonly h = MH; readonly cam: Cam;
	#rgb = new Float32Array(3 * MW * MH); #rows = 0;
	constructor(p: Pose) { const c = orbit(p); this.cam = { e: even(c.e), r: even(c.r), u: even(c.u), f: even(c.f), F: Math.fround(c.F) }; }
	/** 몇 줄을 더 찍는다. 다 찍었으면 false */
	expose(n: number): boolean { if (this.#rows >= MH) return false; photograph(this.cam, MW, MH, 2, [this.#rows, Math.min(MH, this.#rows + n)], this.#rgb); this.#rows += n; return true; }
	get rgb() { this.expose(MH); return this.#rgb; }
}
const ALBUM = SPOTS.map((p) => new Shot(p));
/** 배울 사진들. 처음 볼 때 찍는다 */
export const album = (k: Films): readonly Photo[] => ALBUM.slice(0, k);
/** 미리 조금씩 찍어 둔다. 한 번에 몇 ms 어치. 다 찍었으면 false */
export const develop = (): boolean => ALBUM.some((s) => s.expose(8));

/* ---------- 그리기 ---------- */
export interface Picture { data: Uint8ClampedArray<ArrayBuffer>; w: number; h: number }
const small = flat(COUNTS[COUNTS.length - 1]), canvas = new Map<number, Float32Array>();
const sheet = (n: number) => { let s = canvas.get(n); if (!s) canvas.set(n, (s = new Float32Array(n))); return s; };
function ink(buf: Float32Array, out: Uint8ClampedArray, a: number, b: number) { for (let i = a; i < b; i++) { out[4 * i] = buf[3 * i] * 255; out[4 * i + 1] = buf[3 * i + 1] * 255; out[4 * i + 2] = buf[3 * i + 2] * 255; out[4 * i + 3] = 255; } }
/** 작은 그림 한 장 */
export function shot(b: Blobs, pose: Pose, w = MW, h = MH): Picture {
	const buf = sheet(3 * w * h), data = new Uint8ClampedArray(4 * w * h);
	clear(buf); cover(flatten(b, orbit(pose), w, h, small), buf); ink(buf, data, 0, w * h);
	return { data, w, h };
}
/** 카메라에서 본 그림의 y0…y1 줄을 out(RGBA, 0…255)에 적는 함수. View.svelte 가 부른다 */
export type Paint = (cam: Cam, w: number, h: number, out: Uint8ClampedArray, y0: number, y1: number) => void;
/** 큰 그림(View.svelte)에 넘길 함수를 만드는 이젤. 줄을 나누어 부르면 한 번 눌러 놓은 덩어리를 다시 쓴다 */
export function easel() {
	const f: Flat = flat(COUNTS[COUNTS.length - 1]);
	let buf = new Float32Array(0), seen: Cam | null = null, turn = 0;
	/** 덩어리의 크기를 size 배로 하고, 먼 것부터 upto 개까지만 그린다 */
	return (b: Blobs, size: number, upto: number): Paint => {
		const my = ++turn; seen = null;
		return (cam, w, h, out, y0, y1) => {
			if (cam !== seen || f.w !== w || my !== turn) { flatten(b, cam, w, h, f, size); seen = cam; turn = my; if (buf.length !== 3 * w * h) buf = new Float32Array(3 * w * h); }
			clear(buf, 3 * w * y0, 3 * w * y1); cover(f, buf, upto, y0, y1); ink(buf, out, w * y0, w * y1);
		};
	};
}

/* ---------- 걸린 시간 ---------- */
/* 재는 동안 컴퓨터가 다른 일을 하면 그만큼 느리게 나온다. 짧게 여러 번 재어 가장 빠른 것을 쓰면 끼어든 시간이 빠진다. 시계의 눈금이 1ms 로 굵은 브라우저에서는 짧게 잴 수 없어 8ms 씩 잰다 */
let least = 0;
function enough(): number {
	if (!least) { let tick = Infinity; for (let k = 0; k < 4; k++) { const a = performance.now(); let b = a; while (b === a) b = performance.now(); tick = Math.min(tick, b - a); } least = tick < 0.3 ? 2 : 8; }
	return least;
}
/** 작은 그림 한 장을 그리는 데 걸리는 시간(ms). 방향을 바꾸어 가며 잠깐 그려 평균한다. 재지 못했으면 Infinity */
export function clock(b: Blobs): number {
	const long = enough(), t = performance.now();
	let k = 0, past = 0;
	do { shot(b, { az: 37 * k++, el: 25 }); past = performance.now() - t; } while (past < long && k < 300);
	return past > 0 ? past / k : Infinity;
}
export interface Slow extends Picture { /** 다 그린 줄 수 */ rows: number; /** 한 장을 그리는 데 걸리는 시간(ms). 신경망을 가장 빨리 부른 때의 빠르기로 구한다 */ ms: number; /** 신경망에 물은 횟수 */ asked: number }
/** NeRF 로 그릴 때 한 줄을 나누는 자리. 줄을 통째로 그리면 휴대전화에서는 한 줄마다 화면이 0.1초씩 멈춘다 */
const CUTS = [0, 24, 48, 72, MW];
/** 화면의 가로 a…b(0…1) 만 가득 차게 보는 카메라 */
const slit = (c: Cam, a: number, b: number): Cam => ({ ...c, r: c.r.map((v) => v * (b - a)), f: c.f.map((v, i) => v + c.r[i] * (a + b - 1) * ASPECT) });
/** 같은 그림을 NeRF 로 그린다. 화소마다 빛줄기를 보내 96곳에서 신경망에 묻는다. 줄을 넷으로 나누어 한 조각 그릴 때마다 내놓는다 */
export function* slowly(net: Net, pose: Pose): Generator<Slow> {
	const cam = orbit(pose), data = new Uint8ClampedArray(4 * MW * MH), long = enough();
	const bits = CUTS.slice(1).map((b, i) => ({ x: CUTS[i], w: b - CUTS[i], cam: slit(cam, CUTS[i] / MW, b / MW), out: new Uint8ClampedArray(4 * (b - CUTS[i]) * MH) }));
	let once = Infinity, asked = 0, past = 0, some = 0;
	for (let y = 0; y < MH; y++) for (const { x, w, cam, out } of bits) {
		const t = performance.now(), q = trace(net, cam, w, MH, out, 96, y, y + 1);
		data.set(out.subarray(4 * w * y, 4 * w * (y + 1)), 4 * (MW * y + x));
		asked += q;
		/* 신경망을 부르지 않은 빈 조각은 빼고, 재기에 넉넉한 시간이 모이면 한 번 부르는 데 걸린 시간을 구한다 */
		if (q >= 96 * w) { past += performance.now() - t; some += q; if (past >= long) { once = Math.min(once, past / some); past = some = 0; } }
		yield { data, w: MW, h: MH, rows: x + w === MW ? y + 1 : y, ms: once * asked, asked };
	}
}
