import { beforeAll, describe, expect, it, vi } from 'vitest';
import { along, answerOf, at, badOf, cellOf, climb, DEEP, edgeOf, gradeOf, knownOf, mapOf, mixOf, NEAR, nearestOf, POINTS, readPaths, roomOf, shadesOf, showAt, spotOf, TOGETHER, WAYS, wayOf, hasMid, hasTop, type Way, type Weights } from '../src/sims/unet/algo.ts';
import paths from '../src/sims/unet/paths.json';
import { RATES } from '../src/sims/unet/rates.ts';
import type { Packed } from '../src/kit/nn.ts';
import { blobs, lead } from '../src/sims/mask-rcnn/algo.ts';
import { open, PAIR, type Picture } from '../src/worlds/boxes/pictures.ts';
import { loadScene, type SceneModel } from '../src/worlds/scene/model.ts';
import { makeScene, SEG } from '../src/worlds/scene/scene.ts';
import ref from './unet.ref.json';

vi.setConfig({ testTimeout: 120_000 });
let m: SceneModel, W: Weights;
beforeAll(async () => { m = await loadScene(['unet']); W = { ...m.weights, ...readPaths(paths as Packed) }; });
const seen = new Map<string, ReturnType<typeof look>>();
const see = (p: Picture) => { const k = JSON.stringify(p), v = seen.get(k) ?? look(p); seen.set(k, v); return v; };
function look(p: Picture) {
	const s = open(p), f = m.backbone(s.img), t = s.seg(96), e = edgeOf(t), by = Object.fromEntries(WAYS.map((w) => { const c = climb(W, f, w), a = answerOf(c.prob); return [w, { c, a, g: gradeOf(a.label, t, e) }]; })) as Record<Way, { c: ReturnType<typeof climb>; a: ReturnType<typeof answerOf>; g: ReturnType<typeof gradeOf> }>;
	return { s, f, t, e, by };
}
const TEN = Array.from({ length: 10 }, (_, n) => showAt(n));

describe('PyTorch, SciPy, scikit-learn 과 견주기 (tools/train/scene_unet.py --export)', () => {
	it('시험 그림 세 장의 아홉 점에서 여덟 종류의 확률이 같다', () => {
		for (let n = 0; n < 3; n++) {
			const f = m.backbone(makeScene(300001 + n).img);
			for (const k of [...WAYS, 'raw'] as const) {
				const a = answerOf(climb(W, f, k === 'raw' ? 'none' : k, k === 'raw').prob);
				let j = 0;
				for (const y of [20, 50, 80]) for (const x of [20, 50, 80]) { const want = ref.models[k].first[n][j++]; SEG.forEach((_, c) => expect([n, k, x, y, c, Math.abs(a.prob[c * POINTS + y * 96 + x] - want[c]) < 0.02]).toEqual([n, k, x, y, c, true])); }
			}
		}
	});
	it('시험 그림 600장의 겹친 비율, 틀린 비율, 거리마다의 틀린 비율, 알아본 물체의 비율', () => {
		expect(RATES.pictures).toBe(ref.pictures); expect(RATES.things).toBe(ref.models.both.things);
		for (const k of [...WAYS, 'raw'] as const) {
			const a = RATES[k], b = ref.models[k];
			expect(Math.abs(a.all - b.miou)).toBeLessThan(0.002); expect(Math.abs(1 - a.wrong - b.accuracy)).toBeLessThan(0.001); expect(Math.abs(a.known - b.known)).toBeLessThan(0.004);
			a.by.forEach((v, c) => expect([k, c, Math.abs(v - b.iou[c]) < 0.004]).toEqual([k, c, true])); a.edge.forEach((v, d) => expect([k, d, Math.abs(v - b.edge[d]) < 0.003]).toEqual([k, d, true]));
		}
		expect([RATES.wide.all, RATES.wide.weights, RATES.top.weights, RATES.mid.weights]).toEqual([ref.models.wide.miou, ref.models.wide.weights, ref.models.top.weights, ref.models.mid.weights]);
	});
	it('네 모델을 견주는 것이 공평하다: 같은 방법으로 다시 배워도 이미 있던 두 모델과 성적이 같다', () => {
		expect(Math.abs(ref.models.both2.miou - ref.models.both.miou)).toBeLessThan(0.015); expect(Math.abs(ref.models.none2.miou - ref.models.none.miou)).toBeLessThan(0.015); expect(RATES.again).toEqual({ none: ref.models.none2.miou, both: ref.models.both2.miou });
	});
});

describe('글에 적은 말', () => {
	it('길 하나만 이어도 크게 낫고, 올라오는 길을 키우는 것은 소용이 적다', () => {
		const { none, mid, top, both, wide, raw } = RATES;
		for (const v of [mid, top]) { expect(v.all - none.all).toBeGreaterThan(0.08); expect(v.all).toBeLessThan(both.all); }
		expect(wide.weights).toBeGreaterThan(both.weights); expect(wide.all - none.all).toBeLessThan(0.02);
		expect(raw.by[2]).toBeLessThan(0.05); expect(1 - raw.wrong).toBeGreaterThan(0.8);
		expect(both.worse).toBeLessThan(6);
	});
	it('내려가는 길까지 똑같이 더 가르치면 차이가 줄지만, 모두 이은 모델이 여전히 앞서고 키우는 것은 소용이 적다', () => {
		const { none, both, whole } = RATES, w = ref.whole;
		expect(whole).toEqual({ none: w.none.miou, wide: w.wide.miou, both: w.both.miou });
		expect(whole.none).toBeGreaterThan(none.all + 0.05); expect(whole.both - whole.none).toBeLessThan(both.all - none.all); expect(whole.both - whole.none).toBeGreaterThan(0.03); expect(Math.abs(whole.wide - whole.none)).toBeLessThan(0.01);
	});
	it('틀린 점은 테두리에 몰려 있고, 멀어질수록 줄어든다', () => {
		for (const k of WAYS) { const v = RATES[k]; expect(v.near).toBeGreaterThan(0.9); expect(v.deep).toBeLessThan(0.001); v.edge.forEach((q, d) => { if (d) expect(q).toBeLessThan(v.edge[d - 1]); }); }
		RATES.none.edge.forEach((v, d) => expect(v).toBeGreaterThan(RATES.both.edge[d]));
		expect(RATES.none.known).toBeGreaterThan(0.9); expect(RATES.both.known - RATES.none.known).toBeLessThan(0.06);
	});
	it('골라 둔 그림 열 장: 길을 하나라도 이으면 덜 틀린다. 주황 점은 끊으면 틀리고 이으면 맞는 자리에 있다', () => {
		for (const p of TEN) {
			const { t, by } = see(p), s = spotOf(by.none.a, by.both.a, t), i = at(s);
			for (const w of ['mid', 'top', 'both'] as const) expect([p.seed, w, by[w].g.wrong < by.none.g.wrong]).toEqual([p.seed, w, true]);
			expect([p.seed, by.none.a.label[i] !== t[i], by.both.a.label[i] === t[i]]).toEqual([p.seed, true, true]);
		}
		expect(spotOf(see(TEN[0]).by.none.a, see(TEN[0]).by.both.a, see(TEN[0]).t)).toEqual([34, 47]);
	});
	it('해 보기: 첫 그림, 붙어 선 두 사람, 사람 앞의 공', () => {
		const a = see(TEN[0]).by; expect(a.none.g.wrong).toBeGreaterThan(2 * a.both.g.wrong); expect(a.none.g.deepWrong).toBeLessThan(5);
		const two = see(TOGETHER); expect(two.s.objects.filter((o) => o.cls === 'person').length).toBe(2); expect(blobs(lead(two.by.both.c.prob, 2), 48).length).toBe(1);
		const { t, by } = see(PAIR), ball = [...t.keys()].filter((i) => t[i] === 3); expect(ball.length).toBeGreaterThan(40);
		for (const w of WAYS) expect(ball.filter((i) => by[w].a.label[i] === 2).length / ball.length).toBeGreaterThan(0.7);
	});
});

describe('계산', () => {
	it('모두 이은 것과 모두 끊은 것은 함께 쓰는 모델의 답과 같다', () => {
		for (const p of TEN.slice(0, 3)) { const { f, by } = see(p); expect(by.both.c.prob.data).toEqual(m.unet(f).prob.data); expect(by.none.c.prob.data).toEqual(m.unet(f, { skip: false }).prob.data); expect(by.both.a.label).toEqual(m.unet(f).label(96)); }
		for (const w of WAYS) expect(wayOf(hasTop(w), hasMid(w))).toBe(w);
	});
	it('테두리까지의 거리는 다른 종류의 점을 모두 뒤져 찾은 것과 같다', () => {
		const { t, e } = see(TEN[0]);
		for (let i = 7; i < POINTS; i += 97) { let near = 255; for (let j = 0; j < POINTS; j++) if (t[j] !== t[i]) near = Math.min(near, Math.max(Math.abs((i % 96) - (j % 96)), Math.abs(Math.floor(i / 96) - Math.floor(j / 96)))); expect([i, e[i]]).toEqual([i, near]); }
		expect(edgeOf(new Uint8Array(POINTS))[0]).toBe(255);
	});
	it('채점: 정답을 그대로 넣으면 틀린 점이 없고, 틀린 점의 그림은 틀린 점의 수만큼 넓다', () => {
		const { s, t, e, by } = see(TEN[0]), g = gradeOf(t, t, e), wide = (d: string) => [...d.matchAll(/h([\d.]+)v([\d.]+)/g)].reduce((a, v) => a + Number(v[1]) * Number(v[2]), 0);
		expect([g.wrong, g.near, g.deepWrong]).toEqual([0, 0, 0]); expect(g.hit).toEqual(g.all); expect(knownOf(t, t, s.inst(), s.objects.length).every(Boolean)).toBe(true);
		for (const w of WAYS) { const { a, g } = by[w], miss = a.label.filter((v, i) => v !== t[i]).length; expect(g.wrong).toBe(miss); expect(wide(badOf(a.label, t))).toBe(miss); expect(g.near).toBe(a.label.filter((v, i) => v !== t[i] && e[i] <= NEAR).length); expect(g.deep).toBe(e.filter((v) => v > DEEP).length); expect(g.all.reduce((x, y) => x + y, 0)).toBe(POINTS + miss); }
		const v = Float32Array.from({ length: 144 }, (_, i) => (i % 7) / 6), all = shadesOf(v, 12); expect(all.reduce((x, d) => x + wide(d), 0)).toBe(64 * v.filter((q) => q > 0).length);
	});
	it('층의 작은 그림은 정답의 땅과 상관이 가장 높은 장이다', () => {
		const { f, t } = see(TEN[0]);
		for (const g of [f.f48, f.f24, f.f12]) {
			const n = g.h, size = 96 / n, share = Array.from({ length: n * n }, (_, i) => { let q = 0; for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) q += Number(t[(Math.floor(i / n) * size + y) * 96 + (i % n) * size + x] === 1); return q; });
			const mean = (a: ArrayLike<number>) => Array.from(a).reduce((x, y) => x + y, 0) / a.length, like = (a: ArrayLike<number>) => { const p = mean(a), q = mean(share), cov = mean(Array.from(a, (v, i) => (v - p) * (share[i] - q))); return cov / Math.sqrt(mean(Array.from(a, (v) => (v - p) ** 2)) * mean(share.map((v) => (v - q) ** 2)) + 1e-30); };
			const all = Array.from({ length: g.c }, (_, c) => g.data.slice(c * n * n, (c + 1) * n * n)), best = all.map(like), c = best.indexOf(Math.max(...best)), pick = mapOf(g, t), top = Math.max(...pick); expect(top).toBeCloseTo(1, 5);
			const high = Float32Array.from(all[c]).sort()[Math.floor(n * n * 0.98)]; pick.forEach((v, i) => expect(v).toBeCloseTo(Math.min(1, all[c][i] / high), 5));
		}
	});
	it('주황 점: 든 칸, 섞인 종류, 가까운 물체, 이름을 적을 자리', () => {
		expect(cellOf([34, 47], 12)).toEqual({ x: 32, y: 40, size: 8 }); expect(cellOf([95, 95], 48)).toEqual({ x: 94, y: 94, size: 2 });
		const { t, by } = see(TEN[0]); expect(mixOf(t, [34, 47], 12)).toEqual([{ k: 1, n: 47 }, { k: 2, n: 17 }]); expect(nearestOf(t, [34, 47])).toBe(2);
		for (const p of TEN) { const v = see(p); for (const k of [0, 1]) { const r = roomOf(v.t, k); if (r) expect(v.t[at(r)]).toBe(k); } }
		const line = along(by.both.a, 2, 47); expect(line.length).toBe(96); expect(line[34][1]).toBeCloseTo(100 * by.both.a.prob[2 * POINTS + at([34, 47])], 5);
	});
});
