import { beforeAll, describe, expect, it, vi } from 'vitest';
import { choose, grade, lost, MOST, needs, settle, STEPS, topOf, TOUCH, type Look } from '../src/sims/faster-rcnn/algo.ts';
import { RATES } from '../src/sims/faster-rcnn/rates.ts';
import { judge, nameOf, percent, tagOf, truthOf } from '../src/worlds/boxes/judge.ts';
import { CROWD, FIRST, open, pictureAt, PICTURES, type Picture } from '../src/worlds/boxes/pictures.ts';
import { area, iou } from '../src/worlds/scene/geom.ts';
import { detect, loadScene, propose, rcnn, type SceneModel } from '../src/worlds/scene/model.ts';
import type { Box } from '../src/worlds/scene/scene.ts';
import ref from './faster-rcnn.ref.json';

vi.setConfig({ testTimeout: 60_000 });
let m: SceneModel;
beforeAll(async () => { m = await loadScene(['yolo', 'rcnn']); });
const seen = new Map<string, ReturnType<typeof see>>();
const look = (p: Picture) => { const key = JSON.stringify(p), was = seen.get(key) ?? see(p); seen.set(key, was); return was; };
function see(p: Picture) {
	const s = open(p), f = m.backbone(s.img), t = truthOf(s), ranked = choose(m.rpn(f)).map((q, rank): Look => ({ rank, box: q.box, out: m.roi(f, q.box) }));
	return { t, f, ranked, all: m.rpn(f), hand: (box: Box): Look => ({ rank: -1, box, out: m.roi(f, box) }), yolo: judge(detect(m.yolo(f), { conf: 0.5 }), t) };
}

describe('시험 그림으로 잰 비율 (tools/train/faster_ref.py: PyTorch, NumPy)', () => {
	it('자리의 수마다 짚은 비율, 찾은 비율, 틀린 상자의 수', () => {
		expect([RATES.things, RATES.even.things]).toEqual([ref.things, ref.more]);
		for (let k = 0; k < MOST; k++) { expect(Math.abs(RATES.reach[k] - ref.reach[k])).toBeLessThan(0.002); expect(Math.abs(RATES.found[k] - ref.found[k])).toBeLessThan(0.002); expect(Math.abs(RATES.wrong[k] - ref.wrong[k])).toBeLessThan(0.015); }
	});
	it('문턱을 맞추고 견준 비율', () => {
		for (const who of ['yolo', 'faster'] as const) { expect(Math.abs(RATES.even[who].all - ref.even[who].all)).toBeLessThan(0.003); RATES.even[who].by.forEach((v, c) => expect(Math.abs(v - ref.even[who].by[c])).toBeLessThan(0.008)); }
	});
	it('글에 적은 말: 짚지 못한 물체는 하나도 찾지 못했다. 스무 곳 뒤로는 거의 오르지 않는다. 작은 물체에서 차이가 크다', () => {
		expect([RATES.saved, ref.saved]).toEqual([0, 0]);
		for (let k = 0; k < MOST; k++) expect(RATES.found[k]).toBeLessThan(RATES.reach[k]);
		expect(RATES.reach[99] - RATES.reach[19]).toBeLessThan(0.015); expect(RATES.found[99] - RATES.found[19]).toBeLessThan(0.015);
		/* 표의 차례: 공, 가방, 강아지, 사람, 골대, 나무 */
		const gap = [1, 3, 2, 0, 5, 4].map((c) => RATES.even.faster.by[c] - RATES.even.yolo.by[c]), size = [1, 3, 2, 0, 5, 4].map((c) => { const all = Array.from({ length: 150 }, (_, i) => truthOf(open({ seed: 300001 + i }))).flat().filter((t) => t.cls === c); return all.reduce((v, t) => v + area(t.box), 0) / all.length; });
		expect(size).toEqual([...size].sort((x, y) => x - y));
		expect(Math.min(gap[0], gap[1])).toBeGreaterThan(0.08); expect(gap[2]).toBeLessThan(0.04); for (const g of gap.slice(3)) expect(Math.abs(g)).toBeLessThan(0.015);
		expect(RATES.even.duel.yolo + RATES.even.duel.faster + RATES.even.duel.same).toBe(RATES.even.pictures);
	});
	it('곱셈의 수는 가중치의 크기와 지도의 크기에서 나온다. 화면의 두 식은 반올림해도 어긋나지 않는다', () => {
		const at = { eye: { c1: 48, c2: 24, c3: 24, c4: 12, c5: 12, c6: 12 }, yolo: { y0: 12, y1: 12, y2: 12 }, rpn: { r0: 12, r1: 12, r2: 12 }, roi: { b0: 5, b1: 1, b2: 1 } };
		for (const key of Object.keys(at) as (keyof typeof at)[]) expect(RATES.cost[key]).toBe(Object.entries(at[key]).reduce((a, [name, side]) => a + m.weights[name].w.length * side * side, 0));
		expect([Math.round(RATES.cost.eye / 1e4), Math.round(RATES.cost.rpn / 1e4), Math.round(RATES.cost.roi / 1e3) / 10]).toEqual([2356, 807, 10.6]);
		for (const k of STEPS) { const a = RATES.reach[k - 1], c = RATES.found[k - 1]; expect([k, (a * Number((c / a).toFixed(3))).toFixed(3)]).toEqual([k, c.toFixed(3)]); }
	});
});

describe('두 단계', () => {
	it('choose 는 propose 와 같은 자리를 고르고, 모은 답은 rcnn 과 같다', () => {
		for (const p of PICTURES) {
			const { all, ranked, f } = look(p);
			expect(ranked.map((l) => l.box)).toEqual(propose(all, { pre: 432, post: MOST }).map((q) => q.box));
			for (const post of [5, 24]) { const part = ranked.slice(0, post), s = settle(part); expect(s.kept.map((i) => part[i].out.box)).toEqual(rcnn(m, f, { conf: 0.5, post }).found.map((d) => d.box)); }
		}
	});
	it('어느 그림에서나 자리가 백 곳 넘게 남아 슬라이더의 끝까지 채운다', () => {
		for (let i = 1; i <= 80; i++) { const p = pictureAt(i), f = m.backbone(open(p).img); expect([p, choose(m.rpn(f)).length]).toEqual([p, MOST]); }
	});
	it('본 자리마다 끝이 하나씩 있고, 지워진 것은 더 확신하는 같은 종류와 절반 넘게 겹친다', () => {
		for (const p of PICTURES) for (const k of [1, 6, 24, 100]) {
			const part = look(p).ranked.slice(0, k), s = settle(part);
			part.forEach((l, i) => { const e = s.fate[i]; expect(e.how === 'low').toBe(l.out.score <= 0.5); expect(e.how === 'kept').toBe(s.kept.includes(i)); if (e.how === 'gone') { expect(s.fate[e.by].how).toBe('kept'); expect(part[e.by].out.score).toBeGreaterThanOrEqual(l.out.score); expect(iou(part[e.by].out.box, l.out.box)).toBeCloseTo(e.iou, 12); expect(e.iou).toBeGreaterThan(0.5); } });
		}
	});
});

describe('화면의 글에 적은 사실', () => {
	it('처음 그림: 5곳에서 사람과 오른쪽 아래의 공을 놓치고, 8곳이면 여섯을 다 찾는다', () => {
		const { ranked, t, yolo } = look(FIRST), five = ranked.slice(0, 5), j = grade(five, t);
		expect([j.right, j.wrong, j.missed.map((q) => nameOf(q, t))]).toEqual([4, 0, ['사람', '오른쪽 아래의 공']]);
		expect(j.missed.map((q) => [lost(five, settle(five), q, t).how, needs(ranked, q, t)])).toEqual([['never', 8], ['never', 7]]);
		for (const k of [8, 24, 100]) { const g = grade(ranked.slice(0, k), t); expect([k, g.right, g.wrong]).toEqual([k, 6, 0]); }
		expect(ranked.filter((l) => l.out.score <= 0.5).length).toBe(80);
		expect([yolo.right, yolo.missed.map((q) => nameOf(q, t))]).toEqual([5, ['왼쪽 위의 공']]);
	});
	it('주황 상자: 빈 곳에서는 배경, 사람 위에서는 사람. 조금 어긋나도 알아본다', () => {
		const { ranked, t, hand } = look(FIRST), five = ranked.slice(0, 5), spare = hand([38, 22, 50, 46]);
		expect([topOf(spare.out), percent(spare.out.probs[0])]).toEqual([0, '100%']);
		const on = hand([21, 22, 34, 48]); expect(tagOf(on.out)).toBe('사람 98%');
		expect(grade([...five, on], t).missed.map((q) => nameOf(q, t))).toEqual(['오른쪽 아래의 공']);
		for (const x of [19, 21, 23, 24]) for (const y of [20, 23, 26]) { const g = grade([...five, hand([x, y, x + 12, y + 24])], t); expect([x, y, g.right, g.wrong]).toEqual([x, y, 5, 0]); }
	});
	it('학교 창문: YOLO 는 공이라 하고 둘째 단계는 배경이라 한다', () => {
		const { ranked, f } = look(FIRST), fake = m.yolo(f).filter((c) => c.cls === 1 && Math.round(100 * c.score) === 32), w = ranked[10];
		expect(fake.length).toBe(1); expect(iou(fake[0].box, w.box)).toBeGreaterThan(0.5);
		expect([topOf(w.out), percent(w.out.probs[0])]).toEqual([0, '78%']);
	});
	it('YOLO 가 이기는 그림: 오른쪽 사람을 알아보고도 겹쳐서 지운다', () => {
		const { ranked, t, yolo } = look({ seed: 3541 }), part = ranked.slice(0, 24), s = settle(part), j = grade(part, t, s), w = lost(part, s, j.missed[0], t);
		expect([yolo.right, yolo.wrong, j.right, j.wrong, t.length]).toEqual([4, 0, 3, 0, 4]);
		expect([nameOf(j.missed[0], t), w.how === 'gone' && [w.i, tagOf(part[w.i].out), tagOf(part[w.by].out), percent(w.iou)]]).toEqual(['오른쪽의 사람', [8, '사람 96%', '사람 100%', '68%']]);
	});
	it('놓친 까닭은 언제나 말이 된다', () => {
		for (const p of [...PICTURES, CROWD, { seed: 3016 }, { seed: 4424 }, { seed: 6029 }]) for (const k of STEPS) {
			const { ranked, t } = look(p), part = ranked.slice(0, k), s = settle(part);
			for (const q of grade(part, t, s).missed) { const w = lost(part, s, q, t); if (w.how === 'never') expect(part.every((l) => iou(l.box, q.box) < TOUCH)).toBe(true); else if (w.how === 'low') expect(part[w.i].out.score).toBeLessThanOrEqual(0.5); else if (w.how === 'gone') expect(w.iou).toBeGreaterThan(0.5); }
		}
	});
});
