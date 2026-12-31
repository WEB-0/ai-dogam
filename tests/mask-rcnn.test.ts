import { beforeAll, describe, expect, it, vi } from 'vitest';
import { apart, binOf, blobs, cutOf, duoOf, hiddenOf, lead, line, MORE, pairAt, PAIRS, rangeOf, sceneOf, searchPair, setGap, shareOf, spread, touching, wiped, type Pair } from '../src/sims/mask-rcnn/algo.ts';
import { RATES } from '../src/sims/mask-rcnn/rates.ts';
import { judge, KO, percent, truthOf } from '../src/worlds/boxes/judge.ts';
import { iou } from '../src/worlds/scene/geom.ts';
import { loadScene, rcnn, snapBox, type SceneModel } from '../src/worlds/scene/model.ts';
import { buildScene, CLASSES, makeScene, type Box } from '../src/worlds/scene/scene.ts';
import ref from './mask-rcnn.ref.json';

vi.setConfig({ testTimeout: 120_000 });
let m: SceneModel;
beforeAll(async () => { m = await loadScene(['rcnn', 'mask', 'unet']); });
const people = (seg: ArrayLike<number>) => Float32Array.from(seg, (v) => Number(v === 2));
const seen = new Map<string, ReturnType<typeof look>>();
const see = (p: Pair) => { const k = JSON.stringify(p), v = seen.get(k) ?? look(p); seen.set(k, v); return v; };
/** 화면이 하는 셈 */
function look(p: Pair) {
	const s = sceneOf(p), d = duoOf(s)!, f = m.backbone(s.img), t = truthOf(s), all = rcnn(m, f, { conf: 0.5 }), found = line(all.found), inst = s.inst(), j = judge(found, t);
	const cuts = found.map((q) => { const c = cutOf(m, f, q); return { ...c, share: shareOf(c.map, inst, s) }; }), of = (i: number) => j.list.findIndex((v) => v.of === i);
	return { s, d, f, t, all, found, inst, j, cuts, of, back: cuts[of(d.back)], front: cuts[of(d.front)], lumps: blobs(lead(m.unet(f).prob, 2), 48), hid: hiddenOf(s, d), touch: touching(people(s.seg()), inst, s, d) };
}

describe('시험 그림으로 잰 비율 (tools/train/mask_ref.py: PyTorch, NumPy, SciPy)', () => {
	it('겹친 두 사람을 따로 오려 낸 비율과, 상자를 잃은 비율', () => {
		/* 그림 한 장마다의 판정이 서로 다른 것은 문턱에 걸린 몇 장뿐이다 */
		const all = ref.pairs.reduce((a, v) => a + v.n, 0);
		for (const v of ref.differ) expect(v / all).toBeLessThan(0.004);
		RATES.pairs.forEach((v, i) => { const r = ref.pairs[i]; expect(v.n).toBe(r.n); for (const k of ['blob', 'cut', 'lost', 'wiped'] as const) expect([i, k, Math.abs(v[k] - r[k] / r.n) < 0.012]).toEqual([i, k, true]); });
	});
	it('반올림할 때와 하지 않을 때의 겹친 비율', () => {
		const { exact, round, kinds, things } = RATES.align;
		expect(kinds).toEqual(ref.kinds); expect(things).toBe(ref.kinds.reduce((a, b) => a + b, 0));
		expect(Math.abs(exact.all - ref.exactAll)).toBeLessThan(0.002); expect(Math.abs(round.all - ref.roundAll)).toBeLessThan(0.002);
		exact.by.forEach((v, c) => { expect(Math.abs(v - ref.exact[c])).toBeLessThan(0.003); expect(Math.abs(round.by[c] - ref.round[c])).toBeLessThan(0.003); });
	});
	it('글에 적은 말: 닿으면 종류만 칠하기는 거의 나누지 못한다. 많이 가려질수록 Mask R-CNN 도 못 나눈다. 반올림하면 모든 종류가 나빠진다', () => {
		const [free, ...bins] = RATES.pairs;
		for (const b of bins) { expect(b.n).toBeGreaterThan(100); expect(b.blob).toBeLessThan(0.05); expect(b.cut).toBeGreaterThan(b.blob); }
		expect(free.blob).toBeGreaterThan(0.6);
		for (let i = 1; i < bins.length; i++) expect(bins[i].cut).toBeLessThan(bins[i - 1].cut);
		RATES.align.exact.by.forEach((v, c) => expect(RATES.align.round.by[c]).toBeLessThan(v));
	});
});

describe('두 방법', () => {
	it('덩어리는 네 방향으로 이어진 칸이고, 다 모으면 부스러기를 뺀 그 종류의 칸이다', () => {
		const on = new Float32Array(400); for (let y = 2; y < 6; y++) for (let x = 2; x < 6; x++) { on[y * 20 + x] = 1; on[(y + 4) * 20 + x + 4] = 1; } on[399] = 1;
		expect(blobs(on, 20).map((b) => [b.box, b.map.reduce((a, v) => a + v, 0)])).toEqual([[[2, 2, 6, 6].map((v) => v * 4.8), 16], [[6, 6, 10, 10].map((v) => v * 4.8), 16]]);
		on[5 * 20 + 6] = 1; expect(blobs(on, 20).length).toBe(1);
		for (const p of PAIRS) { const { f } = see(p), prob = m.unet(f).prob, label = m.unet(f).label(48); for (let k = 2; k < 8; k++) lead(prob, k).forEach((v, i) => expect(v > 0.5).toBe(label[i] === k)); }
	});
	it('조각은 maskHead 가 낸 답 그대로이고, 반올림한 자리는 8화소 칸에 맞는다', () => {
		const { f, found, cuts } = see(PAIRS[0]);
		found.forEach((q, i) => { expect(cuts[i].map).toEqual(m.maskHead(f, q.box, q.cls).paste()); const r = cutOf(m, f, q, true); expect(r.read.every((v) => v % 8 === 0) && r.read[2] - r.read[0] >= 8 && r.read[3] - r.read[1] >= 8).toBe(true); r.read.forEach((v, k) => { if (q.box[2] - q.box[0] > 12) expect(Math.abs(v - q.box[k])).toBeLessThanOrEqual(4); }); expect(cuts[i].read).toEqual(q.box); });
		expect(snapBox([1, 2, 3, 5])).toEqual([0, 0, 8, 8]);
	});
	it('채점: 정답을 그대로 오리면 1. 한 조각이 두 사람 모두와 절반 넘게 겹치는 일은 없다', () => {
		for (const p of PAIRS) {
			const { s, d, inst, cuts, lumps } = see(p);
			s.objects.forEach((o, i) => { if (o.visible > 0.1) { const q = shareOf(o.mask(), inst, s); expect([q.own, q.mixed]).toEqual([i, 0]); expect(q.iou).toBeGreaterThan(0.9); } });
			for (const map of [...cuts.map((c) => c.map), ...lumps.map(spread), people(s.seg())]) expect([d.back, d.front].filter((w) => shareOf(map, inst, s, w).iou > 0.5).length).toBeLessThan(2);
			expect(apart([s.objects[d.back].mask(), s.objects[d.front].mask()], inst, s, d)).toBe(true); expect(apart([people(s.seg())], inst, s, d)).toBe(false);
		}
	});
	it('두 사람 사이: 가까운 끝에서는 뒷사람이 60% 쯤 가려지고, 먼 끝에서도 앞사람은 그림 안에 있다', () => {
		for (let n = 0; n < 24; n++) {
			const p = pairAt(n), s = sceneOf(p), d = duoOf(s)!, { near, far } = rangeOf(s, d), a = buildScene(setGap(s.spec, d, near)), b = buildScene(setGap(s.spec, d, far)), F = b.objects[d.front].full;
			expect([n, near < p.gap || near === 1 || n < PAIRS.length, p.gap <= far, near <= p.gap]).toEqual([n, true, true, true]);
			expect(hiddenOf(a, d)).toBeLessThan(0.68); expect(F[0]).toBeGreaterThanOrEqual(0); expect(F[2]).toBeLessThanOrEqual(96);
			expect(b.objects[d.front].item.x - b.objects[d.back].item.x).toBeCloseTo(d.side * far);
			if (n >= PAIRS.length) { expect(s.objects.some((o) => o.cls === 'dog') && s.objects.some((o) => o.cls === 'ball')).toBe(true); expect(hiddenOf(s, d)).toBeLessThan(0.25); expect(s.objects.every((o) => o.i === d.back || o.visible > 0.7)).toBe(true); }
		}
	});
	it('적어 둔 그림은 그 자리에서 찾은 것과 같다', () => { for (const n of [PAIRS.length, 9, 20, PAIRS.length + MORE.length - 1]) expect(pairAt(n)).toEqual(searchPair(n)); });
	it('재어 둔 비율의 칸: 0–10%, 10–20% …', () => { expect([binOf(false, 0), binOf(true, 0), binOf(true, 0.1), binOf(true, 0.11), binOf(true, 0.24), binOf(true, 0.6), binOf(true, 0.7)]).toEqual([0, 1, 1, 2, 3, 6, 6]); });
});

describe('화면의 글에 적은 사실', () => {
	const rows = (map: ArrayLike<number>, y0: number, y1: number) => { let n = 0; for (let y = y0; y < y1; y++) for (let x = 0; x < 96; x++) n += Number(map[y * 96 + x] > 0.5); return n; };
	const dogOf = (s: ReturnType<typeof sceneOf>) => s.objects.find((o) => o.cls === 'dog')!;
	it('첫 그림: 두 사람이 닿아 있다. 종류만 칠하면 한 덩어리, 상자마다 칠하면 두 조각이고 놓친 물체가 없다', () => {
		const r = see(PAIRS[0]);
		expect([r.touch, r.lumps.length, r.j.missed.length, r.j.wrong]).toEqual([true, 1, 0, 0]);
		expect(r.hid).toBeGreaterThan(0.15); expect(r.hid).toBeLessThan(0.3);
		for (const who of [r.d.back, r.d.front]) expect(shareOf(spread(r.lumps[0]), r.inst, r.s, who).cover).toBeGreaterThan(0.8);
		expect(r.front.share.iou).toBeGreaterThan(0.75); expect(r.back.share.iou).toBeGreaterThan(0.75); expect(apart(r.cuts.map((c) => c.map), r.inst, r.s, r.d)).toBe(true);
	});
	it('해 보기 1: 상자를 옆 사람에게 옮기면 칠하는 사람이 바뀌고, 두 사람 가운데쯤에 놓으면 거의 칠하지 못한다', () => {
		const { s, d, f, inst, found, of } = see(PAIRS[0]), a = found[of(d.front)].box, own = (b: Box) => { const o = m.roi(f, b); return { o, ...shareOf(cutOf(m, f, { box: b, cls: o.cls }).map, inst, s) }; };
		const from = own(a), to = own([...s.objects[d.back].box] as Box), mid = own(a.map((v, i) => (v + s.objects[d.back].box[i]) / 2) as unknown as Box);
		expect([from.own, from.o.cls, to.own, to.o.cls]).toEqual([d.front, 0, d.back, 0]); expect(to.iou).toBeGreaterThan(0.75); expect(mid.iou).toBeLessThan(0.45);
	});
	it('해 보기 2: 점마다의 정답을 그대로 옮겨도 두 사람은 한 덩어리다', () => { const { s } = see(PAIRS[0]); expect(blobs(people(s.seg()), 96).length).toBe(1); });
	it('해 보기 3: 강아지의 자리를 반올림하면 등이 잘리고 배 아래의 풀밭까지 칠한다', () => {
		const { s, f, inst, found, of } = see(PAIRS[0]), o = dogOf(s), q = found[of(o.i)], half = (o.box[1] + o.box[3]) / 2;
		const [a, b] = [false, true].map((snap) => { const { map } = cutOf(m, f, q, snap), n = { iou: shareOf(map, inst, s, o.i).iou, back: 0, bare: 0, grass: 0 }; for (let i = 0; i < 9216; i++) { const up = Math.floor(i / 96) + 0.5 < half, dog = inst[i] === o.i + 1, on = map[i] > 0.5; if (up && dog) { n.back++; if (!on) n.bare++; } if (!up && !dog && on) n.grass++; } return n; });
		expect(a.iou).toBeGreaterThan(0.8); expect(a.iou - b.iou).toBeGreaterThan(0.2);
		expect(b.bare / b.back).toBeGreaterThan(a.bare / a.back + 0.15); expect(b.grass).toBeGreaterThan(2 * a.grass + 10);
	});
	it('해 보기 4: 절반 넘게 가려진 사람. 상자는 하나뿐이고, 그 한 조각이 두 사람의 몸을 저마다 절반 넘게 담는다', () => {
		const r = see(PAIRS[2]), men = r.cuts.filter((c) => c.cls === 0); expect(r.hid).toBeGreaterThan(0.5); expect([men.length, r.of(r.d.back), r.lumps.length]).toEqual([1, -1, 1]);
		for (const who of [r.d.back, r.d.front]) expect(shareOf(men[0].map, r.inst, r.s, who).cover).toBeGreaterThan(0.5);
	});
	it('지금 화면에서는: 두 사람을 모두 알아보고도 겹친 상자를 지웠다는 말은, 지운 상자가 정말 있을 때만 나온다', () => {
		const r = see({ ...PAIRS[1], gap: 9 }), box = (i: number) => r.s.objects[i].box; expect(r.of(r.d.front)).toBe(-1);
		const saw = wiped(r.all.seen, r.found, box(r.d.front), box(r.d.back))!; expect(saw.cls).toBe(0); expect(iou(saw.box, box(r.d.front))).toBeGreaterThan(0.5); expect(Math.max(...r.found.filter((q) => q.cls === 0).map((q) => iou(q.box, saw.box)))).toBeGreaterThan(0.5);
		const p = see(PAIRS[0]); expect(wiped(p.found.map((q) => p.all.seen[q.from]), p.found.map((_, i) => ({ from: i })), p.s.objects[p.d.back].box, p.s.objects[p.d.front].box)).toBeUndefined();
	});
	it('골라 둔 그림에는 잘 나누는 것과 한 사람을 잃는 것이 섞여 있다', () => { const ok = PAIRS.map((p) => { const r = see(p); return apart(r.cuts.map((c) => c.map), r.inst, r.s, r.d); }); expect(ok.filter(Boolean).length).toBeGreaterThanOrEqual(3); expect(ok.filter((v) => !v).length).toBeGreaterThanOrEqual(2); });
});
