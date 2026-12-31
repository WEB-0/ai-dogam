/*
  확산 모델(diffusion)과 플로 매칭(flow-matching)의 계산.
  신경망과 점을 옮기는 셈은 PyTorch 로 얻은 값(tests/dots-fields.ref.json, tools/train/dots_fields.py pack)과, 모델이 맞혀야 할 답은 정확한 식(가우시안을 섞은 분포의 조건부 평균)과 견준다.
*/
import { describe, expect, it, vi } from 'vitest';
import { rng } from '../src/kit/rng';
import { SHAPES, draw, energy, noise, onShape, origin, perGroup, type Dots } from '../src/worlds/dots/shapes';
import { clearing, ddpm, field, guess, walking, when, type FieldKey } from '../src/worlds/dots/field';
import { LEVELS, SPLITS, asked, breadth, cloudAt, mixed, mixing, placeOf } from '../src/sims/diffusion/algo';
import { ON, detour, lines, turn } from '../src/sims/flow-matching/algo';
import ref from './dots-fields.ref.json' with { type: 'json' };

const near = (a: ArrayLike<number>, b: ArrayLike<number>, tol: number) => { expect(a.length).toBe(b.length); for (let i = 0; i < a.length; i++) expect(Math.abs(a[i] - b[i]), `${i}번째: ${a[i]} ≠ ${b[i]}`).toBeLessThan(tol); };
const start = Float64Array.from(ref.start);
const seeds = [1, 2, 3, 4, 5, 6, 7, 8];

/* 여러 사람이 나누어 쓰는 컴퓨터에서도 넉넉하게 */
vi.setConfig({ testTimeout: 60000 });

describe('배워 둔 신경망', () => {
	for (const [name, r] of Object.entries(ref.nets)) {
		it(`${name}: 화살표와 도착한 자리가 PyTorch 와 같다`, () => {
			for (const [t, v] of Object.entries(r.raw)) near(field(name as FieldKey, start, Number(t)), v, 2e-4);
			const move = name.startsWith('denoise') ? clearing : walking;
			for (const [n, v] of Object.entries(r.ends)) near(move(name as FieldKey, start, Number(n)).get(Number(n)), v, 2e-3);
		});
	}
	it('확산 모델의 짐작이 정확한 식으로 구한 평균과 거의 같다', () => {
		for (const [key, shape] of [['denoise-heart', SHAPES.heart], ['denoise-ring', SHAPES.ring]] as const) for (const u of [1, 0.6, 0.4, 0.25, 0.12]) {
			const [a, s] = ddpm(u), r = rng(5), real = draw(shape, 1500, r), xy = real.map((v) => a * v + s * r.normal()), g = guess(key, xy, a, s).from;
			let e = 0; for (let i = 0; i < xy.length; i += 2) { const o = origin(shape, xy[i], xy[i + 1], a, s); e += (g[i] - o[0]) ** 2 + (g[i + 1] - o[1]) ** 2; }
			expect(Math.sqrt(e / 1500), `${key} u=${u}`).toBeLessThan(0.1);
		}
	});
});

describe('섞고 걷기 (diffusion)', () => {
	it('잡음 차례가 DDPM 의 β 를 1,000번 곱한 값과 같다', () => {
		let log = 0;
		for (let i = 1; i <= 1000; i++) { log += 0.5 * Math.log(1 - (1e-4 + ((0.02 - 1e-4) * (i - 1)) / 999)); if (i % 100 === 0) expect(ddpm(i / 1000)[0]).toBeCloseTo(Math.exp(log), 2); }
		for (const u of [0.02, 0.3, 0.7]) expect(when(ddpm(u)[1])).toBeCloseTo(u, 6);
	});
	it('조금씩 섞은 점이, 한 번에 a × 자리 + s × 잡음 으로 섞은 것과 같은 분포다', () => {
		const real = Float64Array.from({ length: 40000 }, (_, i) => (i % 2 ? -0.7 : 1.5)), list = mixing(real, rng(2));
		for (const m of [6, 24, 40, LEVELS]) {
			const s = m / LEVELS, a = Math.sqrt(1 - s * s), x = list[m].filter((_, i) => i % 2 === 0), mean = x.reduce((p, v) => p + v, 0) / x.length, sd = Math.sqrt(x.reduce((p, v) => p + (v - mean) ** 2, 0) / x.length);
			expect(mean).toBeCloseTo(a * 1.5, 1); expect(sd).toBeCloseTo(s, 1);
		}
		near(mixed(list, 0.5), list[LEVELS / 2], 1e-9);
	});
	it('시간 손잡이의 자리: 걷기의 경계에서 끊기지 않고 처음과 끝이 맞는다', () => {
		const z = noise(50, 3);
		for (const n of [1, 2, 5]) {
			const t = clearing('denoise-heart', z, n);
			near(cloudAt(t, 1), z, 1e-9); near(cloudAt(t, 0), t.get(n), 1e-9);
			for (let k = 1; k < n; k++) { const s = ddpm(1 - k / n)[1]; near(cloudAt(t, s + 1e-7), t.get(k), 1e-3); near(cloudAt(t, s - 1e-7), t.get(k), 1e-3); }
			let was = -1; for (let s = 1; s >= 0; s -= 0.01) { const p = placeOf(n, Math.max(0, s)), v = p.k + p.part; expect(v).toBeGreaterThanOrEqual(was - 1e-9); was = v; }
		}
	});
	it('앞뒤 자리에서 되찾은 짐작이 신경망에 다시 물은 것과 같다', () => {
		const t = clearing('denoise-heart', noise(60, 4), 20);
		for (const k of [2, 9, 15, 19]) { const [a, s] = ddpm(1 - k / 20); near(asked(t, k), guess('denoise-heart', t.get(k), a, s).from, 1e-6); }
	});
	it('한 번에 걷으면 가운데로 뭉치고, 나눌수록 하트 위에 앉는 점이 늘어난다 (씨앗 여덟 개 모두)', () => {
		const real = draw(SHAPES.heart, 400, rng(99), true);
		for (const seed of seeds) {
			const ends = SPLITS.map((n) => clearing('denoise-heart', noise(400, seed), n).get(n)), on = ends.map((e) => onShape(SHAPES.heart, e)), far = ends.map((e) => energy(e, real));
			expect(on[0]).toBeLessThanOrEqual(2); expect(breadth(ends[0])).toBeLessThan(0.12 * breadth(real));
			expect(on[1]).toBeLessThan(60); expect(on[2]).toBeGreaterThan(180); expect(on[2]).toBeLessThan(300);
			expect(on[3]).toBeGreaterThan(384); expect(on[4]).toBeGreaterThan(390);
			for (let i = 1; i < 4; i++) expect(far[i]).toBeLessThan(far[i - 1]);
			expect(far[4]).toBeLessThan(0.02);
		}
	});
	it('잡음이 짙을 때의 짐작은 가운데에 모이고, 옅어질수록 퍼진다', () => {
		const t = clearing('denoise-heart', noise(400, 3), 20), wide = Array.from({ length: 20 }, (_, k) => breadth(asked(t, k)) / breadth(draw(SHAPES.heart, 400, rng(1), true)));
		expect(wide[0]).toBeLessThan(0.12); expect(wide[19]).toBeGreaterThan(0.95);
		for (let k = 3; k < 20; k++) expect(wide[k]).toBeGreaterThan(wide[k - 1] - 0.01);
	});
	it('시작이 다르면 고른 점이 앉는 자리도 다르고, 여덟 무리는 빠짐없이 찬다', () => {
		let moved = 0; const a = clearing('denoise-heart', noise(400, 3), 20).get(20), b = clearing('denoise-heart', noise(400, 4), 20).get(20);
		for (let i = 0; i < 800; i += 2) if (Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1]) > 0.5) moved++;
		expect(moved).toBeGreaterThan(320); expect(Math.hypot(a[252] - b[252], a[253] - b[253])).toBeGreaterThan(1.5);
		for (const seed of seeds) { const g = perGroup(clearing('denoise-ring', noise(400, seed), 20).get(20)); expect(Math.min(...g)).toBeGreaterThan(20); expect(g.reduce((p, v) => p + v, 0)).toBeGreaterThan(370); }
	});
});

describe('화살표를 따라가기 (flow-matching)', () => {
	const spread = (n: number, seed: number) => ({ flow: walking('match-heart', noise(400, seed), n), noisy: clearing('denoise-heart', noise(400, seed), n) });
	it('여기를 지나는 선: 짝을 100만 개 만들어 놓고 이 자리를 지나는 것만 고른 결과와 같다', () => {
		const n = 1000000, r = rng(21), real = draw(SHAPES.heart, n, r), z = Float64Array.from({ length: 2 * n }, () => r.normal());
		for (const [x, y, t] of [[1, -0.4, 0.2], [0.2, 0.5, 0.45], [-1, 0.6, 0.7]]) {
			let c = 0, ax = 0, ay = 0, vx = 0;
			for (let i = 0; i < n; i++) if (Math.hypot((1 - t) * z[2 * i] + t * real[2 * i] - x, (1 - t) * z[2 * i + 1] + t * real[2 * i + 1] - y) < 0.1) { c++; ax += real[2 * i]; ay += real[2 * i + 1]; vx += real[2 * i] ** 2; }
			const many = lines(SHAPES.heart, x, y, t, 4000), mx = many.reduce((p, l) => p + l.to[0], 0) / 4000, my = many.reduce((p, l) => p + l.to[1], 0) / 4000, sx = many.reduce((p, l) => p + l.to[0] ** 2, 0) / 4000;
			expect(c).toBeGreaterThan(1500);
			expect(Math.abs(mx - ax / c)).toBeLessThan(0.07); expect(Math.abs(my - ay / c)).toBeLessThan(0.07); expect(Math.abs(sx - vx / c)).toBeLessThan(0.12);
			for (const l of many.slice(0, 50)) { expect((1 - t) * l.from[0] + t * l.to[0]).toBeCloseTo(x, 9); expect((1 - t) * l.from[1] + t * l.to[1]).toBeCloseTo(y, 9); }
			/* 배운 화살표는 그 선들의 평균 방향이다 */
			const v = field('match-heart', Float64Array.of(x, y), t), dx = many.reduce((p, l) => p + l.to[0] - l.from[0], 0) / 4000, dy = many.reduce((p, l) => p + l.to[1] - l.from[1], 0) / 4000;
			expect(Math.hypot(v[0] - dx, v[1] - dy)).toBeLessThan(0.2);
		}
	});
	it('한 걸음이면 두 방법 모두 뭉치고, 2–5걸음에서는 플로 매칭이 앞서고, 20걸음이면 같아진다 (씨앗 여덟 개 모두)', () => {
		for (const seed of seeds) {
			const on = (n: number) => { const t = spread(n, seed); return [onShape(SHAPES.heart, t.flow.get(n)), onShape(SHAPES.heart, t.noisy.get(n))]; };
			for (const v of on(1)) expect(v).toBeLessThanOrEqual(2);
			for (const n of [2, 3, 5]) { const [f, d] = on(n); expect(f, `${n}걸음`).toBeGreaterThan(d + 40); }
			for (const v of on(20)) expect(v).toBeGreaterThan(384);
		}
	});
	it('출발할 때의 화살표는 모두 하트의 평균 자리를 가리킨다', () => {
		const h = SHAPES.heart, cx = h.x.reduce((p, v, i) => p + v * h.w[i], 0), cy = h.y.reduce((p, v, i) => p + v * h.w[i], 0), z = noise(400, 3), v = field('match-heart', z, 0);
		let far = 0; for (let i = 0; i < 800; i += 2) if (Math.hypot(z[i] + v[i] - cx, z[i + 1] + v[i + 1] - cy) > 0.25) far++;
		expect(far).toBeLessThan(12);
	});
	it('20걸음이면 같은 점은 두 방법에서 거의 같은 자리에 닿고, 길은 플로 매칭이 더 휜다', () => {
		const mid = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1];
		for (const seed of seeds) {
			const { flow, noisy } = spread(20, seed), a = flow.get(20), b = noisy.get(20), z = flow.start, way = (t: typeof flow, i: number) => t.at.map((p) => [p[i], p[i + 1]] as const);
			const gaps: number[] = [], f: number[] = [], d: number[] = [];
			for (let i = 0; i < 800; i += 2) { gaps.push(Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1])); if (Math.hypot(a[i] - z[i], a[i + 1] - z[i + 1]) > 0.6) { f.push(detour(way(flow, i))); d.push(detour(way(noisy, i))); } }
			expect(mid(gaps)).toBeLessThan(0.06); expect(mid(f)).toBeGreaterThan(1.2); expect(mid(d)).toBeLessThan(1.15); expect(mid(f)).toBeGreaterThan(mid(d) + 0.1);
		}
	});
	it('확산 모델도 잡음을 고르게 나누어 걷으면 플로 매칭과 차이가 거의 없다', () => {
		const share = (t: number): [number, number] => { const h = Math.hypot(t, 1 - t); return [t / h, (1 - t) / h]; };
		for (const seed of seeds) for (const n of [2, 3, 5]) {
			let x: Dots = noise(400, seed);
			for (let k = 0; k < n; k++) { const [a, s] = share(k / n), [b, u] = share((k + 1) / n), g = guess('denoise-heart', x, a, s); x = x.map((_, i) => b * g.from[i] + u * g.eps[i]); }
			expect(Math.abs(onShape(SHAPES.heart, x) - onShape(SHAPES.heart, spread(n, seed).flow.get(n))), `씨앗 ${seed}, ${n}걸음`).toBeLessThan(40);
		}
	});
	it('화면에 싣는 걸음 수별 비율이 파이썬에서 잰 값과 같다', () => {
		for (const [mine, name] of [[ON.flow, 'match-heart'], [ON.noise, 'denoise-heart']] as const) mine.forEach((v, i) => expect(v).toBe(Math.round(100 * (ref.nets[name].on as Record<string, number>)[i + 1])));
	});
	it('다섯 걸음 가운데 세 걸음을 간 확산 모델에는 잡음의 세기가 0.90 남아 있다', () => expect(ddpm(1 - 3 / 5)[1].toFixed(2)).toBe('0.90'));
	it('처음 놓인 출발 자리: 20걸음이면 두 방법의 도착이 거의 같고, 플로 매칭의 길이 더 휜다', () => {
		const z = Float64Array.of(2.4, -0.4), f = walking('match-heart', z, 20), d = clearing('denoise-heart', z, 20), a = f.get(20), b = d.get(20), way = (t: typeof f) => t.at.map((p) => [p[0], p[1]] as const);
		expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(0.1); expect(detour(way(f))).toBeGreaterThan(detour(way(d)) + 0.2);
	});
	it('길의 배수와 꺾인 각', () => { expect(detour([[0, 0], [1, 0], [1, 1]])).toBeCloseTo(Math.SQRT2, 9); expect(turn([1, 0], [0, 2])).toBeCloseTo(90, 9); expect(turn([1, 0], [-3, 0])).toBeCloseTo(180, 6); });
});
