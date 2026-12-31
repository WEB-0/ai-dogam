import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import type { Packed } from '#kit/nn.ts';
import { rng } from '../src/kit/rng';
import { orbit, type Pose } from '../src/worlds/space/camera';
import { differ, psnr } from '../src/worlds/space/compare';
import { open, trace } from '../src/worlds/space/net';
import weights from '../src/worlds/space/nets.json' with { type: 'json' };
import { SPOTS, UNSEEN } from '../src/worlds/space/photos';
import { photo } from '../src/worlds/space/scene';
import { album, COUNTS, easel, shot, slowly, type Films } from '../src/sims/gaussian-splatting/algo';
import { compare, desk, Fit, scatter } from '../src/sims/gaussian-splatting/fit';
import { blobs } from '../src/sims/gaussian-splatting/sets';
import { clear, cover, exp, flatten, MH, MW, NUMS, pile } from '../src/sims/gaussian-splatting/splat';

/* PyTorch 가 64비트 자동 미분으로 낸 기준값. tools/train/space_splat_ref.py 가 만든다 */
const REF = JSON.parse(readFileSync(new URL('./gaussian-splatting.ref.json', import.meta.url), 'utf8')) as { w: number; h: number; az: number; el: number; blobs: number[]; goal: number[]; picture: number[]; loss: number; grad: number[] };
const cam = orbit({ az: REF.az, el: REF.el }), some = Float64Array.from(REF.blobs);

describe('덩어리 그리기', () => {
	test('그림이 PyTorch 로 식 그대로 그린 것과 같다', () => {
		const buf = new Float32Array(3 * REF.w * REF.h);
		clear(buf); cover(flatten(some, cam, REF.w, REF.h), buf);
		buf.forEach((v, i) => expect(Math.abs(v - REF.picture[i])).toBeLessThan(2e-6));
	});
	test('먼 것부터 줄을 선다', () => {
		const f = flatten(blobs(32, 1000), cam, 160, 128);
		for (let p = 1; p < f.n; p++) expect(f.z[f.order[p]]).toBeLessThan(f.z[f.order[p - 1]] + 6e-4);
		expect(new Set(f.order.slice(0, f.n)).size).toBe(1000);
	});
	test('고른 점의 색은 그림의 화소와 같고, 앞에서부터 남은 빛을 곱해 더한 것(NeRF 의 식)과도 같다', () => {
		for (const k of COUNTS) {
			const f = flatten(blobs(32, k), cam, 160, 128), buf = new Float32Array(3 * 160 * 128);
			clear(buf); cover(f, buf);
			for (const [x, y] of [[80, 50], [70, 70], [120, 40], [60, 90]]) {
				const q = pile(f, (x + 0.5) / 160, (y + 0.5) / 128), last = q[q.length - 1].c;
				let left = 1; const sum = [0, 0, 0];
				for (const l of [...q].reverse()) { for (let c = 0; c < 3; c++) sum[c] += left * l.a * l.own[c]; left *= 1 - l.a; }
				[0.925, 0.937, 0.95].forEach((v, c) => { expect(sum[c] + left * v).toBeCloseTo(last[c], 10); expect(buf[3 * (y * 160 + x) + c]).toBeCloseTo(last[c], 4); });
				expect(q.reduce((s, l) => s + l.part, 0) + left).toBeCloseTo(1, 10);
			}
		}
	});
	test('줄을 나누어 그려도, 앞의 몇 개만 그려도 한 번에 그린 것과 같다', () => {
		const b = blobs(32, 1000), out = new Uint8ClampedArray(4 * 100 * 80), paint = easel()(b, 1, 1000);
		for (let y = 0; y < 80; y += 7) paint(cam, 100, 80, out, y, Math.min(80, y + 7));
		expect([...out]).toEqual([...shot(b, { az: REF.az, el: REF.el }).data]);
		const f = flatten(b, cam, 160, 128), buf = new Float32Array(3 * 160 * 128);
		clear(buf); cover(f, buf, 350);
		for (const [x, y] of [[80, 50], [70, 70], [60, 90]]) { const last = pile(f, (x + 0.5) / 160, (y + 0.5) / 128, 350).at(-1)?.c ?? [0.925, 0.937, 0.95]; last.forEach((v, c) => expect(buf[3 * (y * 160 + x) + c]).toBeCloseTo(v, 4)); }
	});
	test('exp 는 Math.exp 와 같다', () => { for (let x = -20; x < 6; x += 0.137) expect(Math.abs(exp(x) / Math.exp(x) - 1)).toBeLessThan(1e-11); });
});

describe('사진에 맞추기', () => {
	test('틀린 정도와 숫자 336개의 기울기가 PyTorch 의 자동 미분과 같다', () => {
		const d = desk(some.length / NUMS, REF.w, REF.h), loss = compare(some, { cam, rgb: Float32Array.from(REF.goal), w: REF.w, h: REF.h }, d, true);
		expect(Math.abs(loss - REF.loss)).toBeLessThan(1e-6);
		REF.grad.forEach((g, i) => expect(Math.abs(d.grad[i] - g), String(i)).toBeLessThan(1e-7));
		expect(Math.max(...REF.grad.map(Math.abs))).toBeGreaterThan(5e-3);
	});
	test('흩어 놓은 덩어리 300개가 씨앗이 달라도 200번 만에 집의 모양으로 모인다', () => {
		const p: Pose = { az: 330, el: 25 }, real = photo(p, MW, MH, 2).data;
		for (const seed of [1, 2, 3]) {
			const r = rng(seed), fit = new Fit(scatter(300, r), album(32), r), at = () => differ(shot(fit.b, p).data, real).share, first = at();
			while (fit.at < 200) fit.step();
			expect(first).toBeGreaterThan(0.6); expect(at(), `씨앗 ${seed}`).toBeLessThan(0.3);
		}
	}, 60_000);
});

const real = UNSEEN.map((p) => photo(p, MW, MH, 4).data), mean = (f: (i: number) => number) => UNSEEN.reduce((s, _, i) => s + f(i), 0) / UNSEEN.length;
const mine = (films: Films, k: (typeof COUNTS)[number]) => { const im = UNSEEN.map((p) => shot(blobs(films, k), p).data); return { db: mean((i) => psnr(im[i], real[i])), bad: mean((i) => differ(im[i], real[i]).share) }; };
/* NeRF 는 오래 걸리므로 두 곳만 그려 견준다 */
const TWO = [0, 12], share = (draw: (p: Pose) => Uint8ClampedArray) => TWO.reduce((s, i) => s + differ(draw(UNSEEN[i]), real[i]).share, 0) / TWO.length;
const nerf = (films: Films) => { const net = open((weights as unknown as Record<string, Packed>)[films]); return share((p) => { const o = new Uint8ClampedArray(4 * MW * MH); trace(net, orbit(p), MW, MH, o, 48); return o; }); };
const heap = (films: Films, k: (typeof COUNTS)[number]) => share((p) => shot(blobs(films, k), p).data);

describe('덩어리 수', () => {
	const got = COUNTS.map((k) => mine(32, k));
	test('찍지 않은 자리 24곳에서, 덩어리가 많을수록 실제와 닮는다', () => {
		for (let i = 1; i < got.length; i++) { expect(got[i].db).toBeGreaterThan(got[i - 1].db + 1); expect(got[i].bad).toBeLessThan(got[i - 1].bad); }
		expect(got[0].bad).toBeGreaterThan(0.35); expect(got[2].bad).toBeLessThan(0.03); expect(got[3].db).toBeGreaterThan(35);
	});
	test('사진이 32장이면 1,000개만 되어도 NeRF 보다 닮고, 4장이면 NeRF 가 낫다', () => {
		expect(heap(32, 1000)).toBeLessThan(nerf(32));
		const few = nerf(4);
		for (const k of COUNTS) expect(heap(4, k), String(k)).toBeGreaterThan(few * 1.4);
	}, 60_000);
	test('사진이 4장이면 덩어리를 1,000개에서 4,000개로 늘려도 나아지지 않는다', () => { expect(mine(4, 4000).bad).toBeGreaterThan(mine(4, 1000).bad); });
	test('사진이 4장이어도 찍은 방향에서는 멀쩡하다', () => { for (const p of SPOTS.slice(0, 4)) expect(differ(shot(blobs(4, 1000), p).data, photo(p, MW, MH, 2).data).share).toBeLessThan(0.05); });
});

test('조각내어 그린 NeRF 는 한 번에 그린 것과 같다', () => {
	const net = open((weights as unknown as Record<string, Packed>)[32]), p = { az: 20, el: 25 }, rows = 36, whole = new Uint8ClampedArray(4 * MW * MH), asked = trace(net, orbit(p), MW, MH, whole, 96, 0, rows);
	let last; for (last of slowly(net, p)) if (last.rows === rows) break;
	expect(last!.asked).toBe(asked); expect(asked).toBeGreaterThan(5e4); expect(last!.ms).toBeGreaterThan(0);
	/* 줄을 나눈 자리마다 카메라를 새로 맞추므로 반올림이 한 단계 다를 수는 있다 */
	whole.forEach((v, i) => expect(Math.abs(v - last!.data[i])).toBeLessThanOrEqual(1));
	expect(whole.filter((v, i) => v !== last!.data[i]).length).toBeLessThan(40);
}, 60_000);
