import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vitest';
import { rng } from '../src/kit/rng';
import { apart, orbit, rayAt } from '../src/worlds/space/camera';
import { differ, psnr } from '../src/worlds/space/compare';
import { ask, beam, NUMBERS, trace } from '../src/worlds/space/net';
import { FRONT, off, spots, UNSEEN } from '../src/worlds/space/photos';
import { photo, photograph, THINGS, touch } from '../src/worlds/space/scene';
import type { Volume } from '../src/worlds/space/volume';
import { books, draw, KINDS, MH, MW, net, SPIN, STILL, TURN, type Kind } from '../src/sims/nerf/algo';

/* PyTorch 가 (줄인 가중치로) 낸 기준값. tools/train/space_pack.py 가 만든다 */
const REF = JSON.parse(readFileSync(new URL('./nerf.ref.json', import.meta.url), 'utf8')) as { points: number[]; raw: Record<string, number[]>; rays: number[][]; color: Record<string, number[][]>; seen: Record<string, number>; unseen: Record<string, number> };
const books5 = {} as Record<Kind, Volume>;
beforeAll(() => { for (const r of books(() => 2)) if (r) books5[r[0]] = r[1]; }, 120_000);

describe('사진을 찍는 모형', () => {
	/* 물건 안에 있는지만 묻는 함수로 빛줄기를 아주 잘게 걸어 본다. 식으로 푼 답과 따로 짠 방법이다 */
	const inside = (x: number, y: number, z: number) => THINGS.some((g) => {
		const [a, b, c] = [x - g.c[0], y - g.c[1], z - g.c[2]];
		if (g.kind === 'ball') return a * a + b * b + c * c <= g.r * g.r;
		if (g.kind === 'rod') { const [axis, r, h] = g.f; return axis === 2 ? a * a + b * b <= r * r && Math.abs(c) <= h : a * a + c * c <= r * r && Math.abs(b) <= h; }
		for (let k = 0; k < g.f.length; k += 4) if (g.f[k] * x + g.f[k + 1] * y + g.f[k + 2] * z > g.f[k + 3]) return false;
		return true;
	});
	test('빛줄기가 닿는 거리가 0.5 mm씩 걸어 찾은 것과 같다', () => {
		const r = rng(3), step = 0.005;
		let hits = 0;
		for (let i = 0; i < 400; i++) {
			const cam = orbit({ az: r.range(0, 360), el: r.range(5, 70) }), d = rayAt(cam, r.next(), r.next()), t = touch(cam.e, d);
			let found = Infinity;
			for (let s = 2; s < 5; s += step) if (inside(cam.e[0] + s * d[0], cam.e[1] + s * d[1], cam.e[2] + s * d[2])) { found = s; break; }
			/* 한 걸음보다 얇게 스치는 곳은 걷기가 놓칠 수 있다 */
			if (found < Infinity) { hits++; expect(t).not.toBeNull(); expect(t!.t).toBeLessThan(found + 1e-9); expect(t!.name).not.toBe(''); if (found - t!.t > step + 1e-9) expect(inside(cam.e[0] + (t!.t + 1e-4) * d[0], cam.e[1] + (t!.t + 1e-4) * d[1], cam.e[2] + (t!.t + 1e-4) * d[2])).toBe(true); }
		}
		expect(hits).toBeGreaterThan(100);
	});
	/* 화소를 가로세로 4로 나누어 세면 한 장(az 32, el 10)의 화소 네 개에 1/4씩 걸치는 것이 모두다 */
	test('앞쪽에서 찍은 열여섯 장에는 노란 자동차가 보이지 않는다', () => {
		const yellow = (p: Float32Array) => { let n = 0; for (let i = 0; i < p.length; i += 3) if (p[i] > 0.4 && p[i + 1] > 0.28 && p[i + 2] < p[i + 1] * 0.35) n++; return n; };
		for (const p of FRONT) expect(yellow(photograph(orbit(p), 200, 160, 1))).toBe(0);
		expect(yellow(photograph(orbit({ az: 180, el: 25 }), 200, 160, 1))).toBeGreaterThan(300);
	});
});

describe('신경망', () => {
	test('자리마다의 답이 PyTorch 와 같다', () => {
		const n = REF.points.length / 3, xyz = new Float32Array(3 * n);
		for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) xyz[c * n + i] = REF.points[3 * i + c];
		for (const k of KINDS) {
			const o = ask(net(k), xyz, n);
			for (let i = 0; i < n; i++) for (let c = 0; c < 4; c++) expect(Math.abs(o[c * n + i] - REF.raw[k][4 * i + c]), `${k}장 ${i}`).toBeLessThan(0.02);
		}
		expect(net(32).w.reduce((s, w) => s + w.length, 0) + net(32).b.reduce((s, b) => s + b.length, 0)).toBe(NUMBERS);
	});
	test('빛줄기를 따라 더한 색이 PyTorch 와 같다', () => {
		for (const k of KINDS) REF.rays.forEach(([az, el, x, y], i) => { const c = beam(net(k), orbit({ az, el }), x, y).color; c.forEach((v, q) => expect(Math.abs(v - REF.color[k][i][q])).toBeLessThan(0.004)); });
	});
	test('막힌 몫을 모두 더하고 남은 빛을 보태면 1이다', () => {
		const b = beam(net(4), orbit({ az: 33, el: 30 }), 0.5, 0.55);
		expect(b.stops.reduce((s, q) => s + q.left * q.a, 0) + b.rest).toBeCloseTo(1, 9);
	});
});

describe('표에 적어 그린 그림', () => {
	test('신경망에 바로 물어 그린 그림과 거의 같다', () => {
		for (const k of KINDS) { const p = { az: 70, el: 30 }, out = new Uint8ClampedArray(64 * 51 * 4); trace(net(k), orbit(p), 64, 51, out, 128); expect(psnr(draw(books5[k], p, 64, 51).data, out), `${k}`).toBeGreaterThan(35); }
	});
	test('찍지 않은 자리 24곳의 PSNR이 파이썬에서 잰 것과 맞고, 사진이 많을수록 높다', () => {
		const real = UNSEEN.map((p) => photo(p, MW, MH, 4).data), mean = (k: Kind) => { let s = 0; UNSEEN.forEach((p, i) => { s += psnr(draw(books5[k], p, MW, MH).data, real[i]); }); return s / UNSEEN.length; };
		const got = KINDS.map(mean);
		KINDS.forEach((k, i) => expect(Math.abs(got[i] - REF.unseen[k]), `${k}장 ${got[i].toFixed(2)}`).toBeLessThan(0.8));
		expect(got[0]).toBeLessThan(got[1]); expect(got[1]).toBeLessThan(got[2]); expect(got[2]).toBeLessThan(got[3]);
	});
});

describe('방향마다 틀린 곳', () => {
	const share = (k: Kind, az: number, el = 25) => differ(draw(books5[k], { az, el }, MW, MH).data, photo({ az, el }, MW, MH, 2).data).share;
	test('두 장이면 찍은 자리에서만 멀쩡하다', () => {
		for (const az of [0, 180]) expect(share(2, az)).toBeLessThan(0.08);
		for (const az of [90, 270]) expect(share(2, az)).toBeGreaterThan(0.35);
	});
	test('그래프 밑의 글: 두 장이면 절반까지 다르고, 8장과 32장은 7%쯤에 그친다', () => {
		const top = (k: Kind) => Math.max(...TURN.slice(0, -1).map((az) => share(k, az)));
		expect(top(2)).toBeGreaterThan(0.45); expect(top(2)).toBeLessThan(0.55);
		expect(top(8)).toBeLessThan(0.075); expect(top(32)).toBeLessThan(0.075);
	}, 30_000);
	test('도는 동안 줄인 그림으로 잰 비율이 멈춘 뒤와 거의 같다', () => {
		const at = (k: Kind, az: number, [w, h, n]: typeof STILL) => differ(draw(books5[k], { az, el: 25 }, w, h).data, photo({ az, el: 25 }, w, h, n).data).share;
		for (const k of KINDS) for (let az = 0; az < 360; az += 30) expect(Math.abs(at(k, az, SPIN) - at(k, az, STILL)), `${k}장 ${az}°`).toBeLessThan(0.045);
	}, 30_000);
	test('32장이면 어느 방향이든 멀쩡하다', () => { for (let az = 0; az < 360; az += 22.5) expect(share(32, az), String(az)).toBeLessThan(0.12); });
});

test('사진까지의 각도', () => {
	expect(apart({ az: 0, el: 0 }, { az: 90, el: 0 })).toBeCloseTo(90, 6);
	expect(apart({ az: 10, el: 25 }, { az: 10, el: 60 })).toBeCloseTo(35, 6);
	expect(off({ az: 90, el: 25 }, spots(2))).toBeCloseTo(apart({ az: 90, el: 25 }, { az: 0, el: 25 }), 6);
	expect(spots('front')).toHaveLength(16);
});
test('뚜렷이 다른 화소 세기', () => {
	const a = new Uint8ClampedArray([255, 0, 0, 255, 236, 239, 242, 255, 10, 10, 10, 255]), b = new Uint8ClampedArray([255, 0, 0, 255, 236, 239, 242, 255, 200, 10, 10, 255]);
	expect(differ(a, b).share).toBeCloseTo(0.5, 9);
	expect(psnr(a, a)).toBe(Infinity);
});
