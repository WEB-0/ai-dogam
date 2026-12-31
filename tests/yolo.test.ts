import { beforeAll, describe, expect, it } from 'vitest';
import { cellAt, fateOf, frame, homeOf, lost, sift } from '../src/sims/yolo/algo.ts';
import { RATES } from '../src/sims/yolo/rates.ts';
import { judge, KO, marksOf, nameOf, tagOf, truthOf, type Truth } from '../src/worlds/boxes/judge.ts';
import { seats } from '../src/worlds/boxes/marks.ts';
import { carry, CROWD, FIRST, open, PAIR, pictureAt, PICTURES } from '../src/worlds/boxes/pictures.ts';
import { centerOf, iou } from '../src/worlds/scene/geom.ts';
import { detect, loadScene, type Cell, type SceneModel } from '../src/worlds/scene/model.ts';
import { buildScene, type Box, type Scene } from '../src/worlds/scene/scene.ts';
import ref from './yolo.ref.json';

let m: SceneModel;
beforeAll(async () => { m = await loadScene(['yolo']); });
const look = (s: Scene) => m.yolo(m.backbone(s.img));
const answer = (s: Scene, conf: number, cells: Cell[] = look(s)) => judge(sift(cells, conf).kept.map((i) => cells[i]), truthOf(s));

describe('시험 그림 600장으로 잰 비율 (tools/train/yolo_ref.py: PyTorch, NumPy, scikit-learn)', () => {
	it('문턱마다 찾은 비율과 맞은 비율', () => {
		expect(RATES.things).toBe(ref.things);
		for (let c = 0; c <= 95; c++) { expect(Math.abs(RATES.found[c] - ref.found[c])).toBeLessThan(0.002); expect(Math.abs(RATES.right[c] - ref.right[c])).toBeLessThan(0.004); }
	});
	it('점수 구간마다 맞은 비율(calibration_curve)과 정답과 겹친 정도', () => {
		RATES.bins.forEach((b, i) => { expect(Math.abs(b.n - ref.n[i])).toBeLessThanOrEqual(4); expect(Math.abs(b.hit - ref.hit[i])).toBeLessThan(0.02); expect(Math.abs(b.iou - ref.iou[i])).toBeLessThan(0.02); });
	});
	it('글에 적은 말: 점수 30~95% 에서는 점수가 겹친 정도의 평균과 5%포인트 안에서 같고, 맞은 비율과는 다르다', () => {
		RATES.bins.forEach((b, i) => { if (i >= 6 && i < 19) expect(Math.abs(b.iou - (i + 0.5) / 20)).toBeLessThan(0.05); });
		expect(RATES.bins[9].hit).toBeLessThan(0.4); expect(RATES.bins[10].hit).toBeLessThan(0.4);
		for (let i = 14; i < 20; i++) expect(RATES.bins[i].hit).toBeGreaterThan(0.95);
		expect((RATES.seat[0] + RATES.seat[1]) / (RATES.seat[0] + RATES.seat[1] + RATES.seat[2])).toBeGreaterThan(0.98);
		expect(1 - RATES.pair.both / RATES.pair.n).toBeGreaterThan(0.8);
	});
});

describe('뒤처리', () => {
	it('sift 는 detect 와 같은 상자를 남기고, 재생의 장면마다 상자가 빠지거나 겹치지 않는다', () => {
		for (const c of PICTURES.map((p) => look(open(p)))) for (const conf of [0, 0.15, 0.5]) {
			const s = sift(c, conf);
			expect(s.kept.map((i) => c[i])).toEqual(detect(c, { conf, iou: 0.5 }));
			let gone = 0;
			for (let k = 1; k <= s.rounds.length + 1; k++) {
				const f = frame(s, k); gone += f.gone.length;
				expect(f.kept.length + gone + f.wait.length).toBe(s.over.length);
				if (f.round) { expect(f.wait.length).toBe(f.round.left); for (const i of f.wait) expect(c[i].score).toBeLessThanOrEqual(c[f.round.keep].score); }
			}
			expect(frame(s, s.rounds.length + 1).wait).toEqual([]);
			for (let i = 0; i < 144; i++) {
				const f = fateOf(s, i);
				expect(f.how === 'low').toBe(!s.over.includes(i));
				if (f.how === 'gone') { expect(c[f.by].cls).toBe(c[i].cls); expect(c[f.by].score).toBeGreaterThanOrEqual(c[i].score); expect(iou(c[f.by].box, c[i].box)).toBeCloseTo(f.iou, 12); expect(f.iou).toBeGreaterThan(0.5); }
			}
		}
	});
	it('판정: 맞음, 두 번 침, 이름 틀림, 어긋남, 없는 곳', () => {
		const t: Truth[] = [{ i: 0, cls: 0, box: [10, 10, 30, 50] }, { i: 1, cls: 1, box: [60, 60, 70, 70] }], d = (cls: number, box: Box, score: number) => ({ cls, box, score });
		const j = judge([d(0, [10, 10, 30, 50], 0.9), d(0, [11, 10, 31, 50], 0.8), d(2, [60, 60, 70, 70], 0.7), d(1, [65, 60, 75, 70], 0.6), d(1, [0, 80, 9, 90], 0.5)], t);
		expect(j.list.map((v) => v.why)).toEqual([null, 'twice', 'name', 'shift', 'none']);
		expect([j.right, j.wrong, j.total, j.missed.map((q) => q.i)]).toEqual([1, 4, 2, [1]]);
	});
	it('이름표는 서로 겹치지 않고 그림 안에 있으며, 문턱 50% 에서는 빠짐없이 보인다', () => {
		for (const { p, s, c } of PICTURES.map((p) => { const s = open(p); return { p, s, c: look(s) }; })) for (const W of [326, 358, 402]) for (const conf of [0, 0.05, 0.15, 0.5, 0.8]) {
			const marks = marksOf(answer(s, conf, c)), size = W < 380 ? 13 : 14, at = seats(marks.map((q) => ({ box: q.box.map((v) => (v * W) / 96) as unknown as Box, text: q.text! })), W, W, { size });
			const ok = at.filter((q) => q !== null);
			for (const a of ok) { expect(a.x >= 0 && a.y >= 0 && a.x + a.w <= W && a.y + a.h <= W).toBe(true); for (const b of ok) if (a !== b) expect(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).toBe(false); }
			if (conf >= 0.5) expect([p.seed, W, ok.length]).toEqual([p.seed, W, marks.length]);
		}
	});
});

describe('화면의 글에 적은 사실', () => {
	it('처음 그림: 50% 에서 하늘의 공만 놓치고, 어떤 문턱도 완벽하지 않다', () => {
		const s = open(FIRST), c = look(s), t = truthOf(s);
		const mid = answer(s, 0.5, c);
		expect([mid.right, mid.wrong, mid.missed.map((q) => nameOf(q, t))]).toEqual([5, 0, ['왼쪽 위의 공']]);
		for (let v = 0; v <= 95; v++) { const j = answer(s, v / 100, c); expect(j.wrong + j.missed.length).toBeGreaterThan(0); }
		const low = answer(s, 0.15, c);
		expect([low.right, low.list.filter((x) => !x.ok).map((x) => tagOf(x.d))]).toEqual([6, ['공 32%']]);
		const w = lost(c, sift(c, 0.5), mid.missed[0], t);
		expect([w.how, tagOf(c[w.i])]).toEqual(['low', '공 18%']);
	});
	it('한 칸에 물체 둘: 공을 놓치고, 공을 옆으로 떼면 둘 다 찾는다', () => {
		const s = open(PAIR), t = truthOf(s), ball = t.find((x) => x.cls === 1)!, mate = t.find((x) => x.i !== ball.i && homeOf(x) === homeOf(ball))!, c = look(s), j = answer(s, 0.5, c);
		expect([nameOf(ball, t), nameOf(mate, t), homeOf(ball)]).toEqual(['공', '왼쪽의 사람', 5 * 12 + 2]);
		expect([j.wrong, j.missed.map((x) => x.i), lost(c, sift(c, 0.5), ball, t).how]).toEqual([0, [ball.i], 'none']);
		for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) expect(answer(buildScene(carry(s, ball.i, dx, dy)), 0.5).missed.map((x) => x.i)).toContain(ball.i);
		for (const [dx, dy] of [[-20, 0], [20, 0], [16, 12], [0, 20]]) expect(answer(buildScene(carry(s, ball.i, dx, dy)), 0.5).missed).toEqual([]);
	});
	it('문턱 0%: 144개가 모두 넘고 101개가 남아 여섯을 다 찾지만 95개는 틀리다', () => {
		const s = open(FIRST), c = look(s), j = answer(s, 0, c);
		expect([sift(c, 0).over.length, j.list.length, j.right, j.wrong]).toEqual([144, 101, 6, 95]);
	});
	it('겹쳐 선 두 사람: 한 사람의 상자가 지워진다', () => {
		const s = open(CROWD), c = look(s), t = truthOf(s), q = sift(c, 0.5), j = judge(q.kept.map((i) => c[i]), t);
		expect(j.missed.length).toBe(1);
		const w = lost(c, q, j.missed[0], t), f = fateOf(q, w.i);
		expect([nameOf(j.missed[0], t), tagOf(c[w.i]), f.how === 'gone' && tagOf(c[f.by]), f.how === 'gone' && Math.round(100 * f.iou)]).toEqual(['오른쪽의 사람', '사람 77%', '사람 91%', 56]);
	});
	it('옮긴 물체가 맨 앞에 오고, 한가운데는 그림 밖으로 나가지 않는다', () => {
		const s = open(FIRST), q = carry(s, 5, -500, -500), top = Math.max(...q.items.map((it) => it.z)), [x, y] = centerOf(buildScene(q).objects[5].box);
		expect(q.items[5].z).toBe(top); expect(x).toBeGreaterThan(0); expect(y).toBeGreaterThan(0);
		for (let n = 0; n < 24; n++) expect(open(pictureAt(n)).objects.length).toBeGreaterThan(2);
		expect(cellAt(95.9, 95.9)).toBe(143); expect(KO.length).toBe(6);
	});
});
