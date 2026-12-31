import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { CELL, Flow, LOST, TURNS, WARP, apart, area, cellOf, inside, learning, paper, rim, round, share, strays, type Goal } from '../src/sims/flow/algo.ts';
import { EDGE, SHAPES, away, draw, energy, noise } from '../src/worlds/dots/shapes.ts';
import { rng } from '../src/kit/rng.ts';

type Pts = number[][];
const ref = JSON.parse(readFileSync(new URL('./flow.ref.json', import.meta.url), 'utf8')) as Record<Goal, { z: Pts; three: Pts; x: Pts; shrink: number[] }>;
const KEYS: Goal[] = ['moon', 'moons'], flows = { moon: new Flow('moon'), moons: new Flow('moons') };

describe.each(KEYS)('정규화 흐름: %s', (key) => {
	const flow = flows[key], shape = SHAPES[key], many = noise(20000, 7), end = flow.move(many, 0, TURNS);
	it('점을 옮긴 자리와 넓이가 변한 만큼이 PyTorch 와 같다', () => {
		const r = ref[key], z = r.z.flat(), grown = new Float64Array(r.z.length), x = flow.move(z, 0, TURNS, grown);
		expect(apart(flow.move(z, 0, 3), Float64Array.from(r.three.flat()))).toBeLessThan(2e-3);
		expect(apart(x, Float64Array.from(r.x.flat()))).toBeLessThan(5e-3);
		r.shrink.forEach((v, i) => expect(grown[i]).toBeCloseTo(-v, 2));
	});
	it('되감으면 점마다 제자리로 돌아온다. 도중에서 되감아도 같다', () => {
		expect(apart(flow.move(end, TURNS, 0), many)).toBeLessThan(1e-9);
		for (const m of [0.3, 2.5, 5, 7.99]) expect(apart(flow.move(flow.move(many, 0, m), m, 0), many)).toBeLessThan(1e-9);
		expect(apart(flow.move(flow.move(many, 0, 2.4), 2.4, TURNS), end)).toBeLessThan(1e-9);
		expect(apart(flow.move(end, TURNS, 3.7), flow.move(many, 0, 3.7))).toBeLessThan(1e-9);
	});
	it('넓이가 변한 배수가 수치 미분과 같다', () => {
		const h = 1e-6; let bad = 0;
		for (let i = 0; i < 300; i++) {
			const x = many[2 * i], y = many[2 * i + 1], g = new Float64Array(1), p = flow.move([x + h, y, x - h, y, x, y + h, x, y - h], 0, TURNS); flow.move([x, y], 0, TURNS, g);
			const det = ((p[0] - p[2]) * (p[5] - p[7]) - (p[1] - p[3]) * (p[4] - p[6])) / (4 * h * h);
			expect(det).toBeGreaterThan(0); if (Math.abs(det / Math.exp(g[0]) - 1) > 1e-3) bad++;
		}
		expect(bad).toBeLessThanOrEqual(3);      // 표의 이음매에 걸린 점만 조금 어긋난다
	});
	it('변환을 몇 번 하든 확률을 모두 더하면 1 이다', () => {
		for (const m of [0, 2.5, 5, TURNS]) {
			const s = 0.02, xy: number[] = []; for (let y = -8; y < 8; y += s) for (let x = -8; x < 8; x += s) xy.push(x + s / 2, y + s / 2);
			const d = flow.density(xy, m); let sum = 0; for (const v of d) sum += v * s * s; expect(sum).toBeCloseTo(1, 2);
		}
	});
	it('진짜 점에 매긴 확률이 정답에 가깝고, 정답을 넘지는 않는다', () => {
		const p = draw(shape, 20000, rng(21)), d = flow.density(p, TURNS); let model = 0, best = 0;
		for (let i = 0; i < d.length; i++) {
			let t = 0; for (let k = 0; k < shape.x.length; k++) t += (shape.w[k] / shape.s[k] ** 2) * round((p[2 * i] - shape.x[k]) / shape.s[k], (p[2 * i + 1] - shape.y[k]) / shape.s[k]);
			model -= Math.log(d[i]) / d.length; best -= Math.log(t) / d.length;
		}
		expect(model).toBeGreaterThan(best); expect(model - best).toBeLessThan(0.04); expect(model).toBeCloseTo(WARP[key].real.nll, 1);
	});
	it('칸에 든 점의 수는 옮겨도 그대로이고, 센 비율이 식과 맞는다', () => {
		const within = (q: Float64Array, x: number, y: number) => { let c = false; for (let i = 0, j = q.length - 2; i < q.length; j = i, i += 2) if (q[i + 1] > y !== q[j + 1] > y && x < ((q[j] - q[i]) * (y - q[i + 1])) / (q[j + 1] - q[i + 1]) + q[i]) c = !c; return c; };
		for (const [x, y] of [[0.75, 0.35], [-0.9, 0.2], [0.1, -1.3]]) {
			const c = cellOf(x, y), n = inside(many, ...c), bent = flow.move(rim(...c, 400), 0, TURNS); let m = 0;
			for (let i = 0; i < end.length; i += 2) if (within(bent, end[i], end[i + 1])) m++;
			expect(Math.abs(m - n)).toBeLessThanOrEqual(2); expect(n / 20000).toBeCloseTo(share(...c), 2);
		}
		expect(area(rim(0, 0))).toBeCloseTo(CELL * CELL, 10); expect(paper().every((l) => l.length === 482)).toBe(true);
	});
	it('만든 점이 진짜 점과 닮았다', () => {
		const a = flow.move(noise(1000, 3), 0, TURNS), e = energy(a, draw(shape, 1000, rng(5))), same = energy(draw(shape, 1000, rng(6)), draw(shape, 1000, rng(5)));
		let on = 0; for (let i = 0; i < end.length; i += 2) if (away(shape, end[i], end[i + 1]) <= EDGE) on++;
		console.log(key, `에너지 거리 ${e.toFixed(4)}, 진짜끼리 ${same.toFixed(4)}, 시작 점구름 ${energy(noise(1000, 3), draw(shape, 1000, rng(5))).toFixed(3)}, 모양 위 ${(on / 200).toFixed(1)}%, 앉지 못한 점 ${(strays(key, end).length / 200).toFixed(2)}%`);
		expect(e).toBeLessThan(0.02); expect(on / 20000).toBeGreaterThan(0.985);
	});
});

it('떨어진 초승달 둘 사이에는 어느 씨앗에서나 실이 남고, 하나일 때는 거의 없다', () => {
	const count = (key: Goal) => Array.from({ length: 6 }, (_, s) => strays(key, flows[key].move(noise(20000, s + 1), 0, TURNS)).length);
	const one = count('moon'), two = count('moons'); console.log('2만 개 가운데 앉지 못한 점: 하나', one.join(' '), '둘', two.join(' '));
	expect(Math.min(...two)).toBeGreaterThan(Math.max(...one));
	/* 진짜 점은 이만큼 떨어지는 일이 거의 없다 */
	for (const key of KEYS) expect(strays(key, draw(SHAPES[key], 20000, rng(3))).length / 20000).toBeLessThan(0.0005);
	expect(learning('moons').at(-1)![1]).toBeGreaterThan(5 * learning('moon').at(-1)![1]); expect(LOST).toBe(4);
});
