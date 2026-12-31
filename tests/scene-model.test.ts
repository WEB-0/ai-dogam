import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, test } from 'vitest';
import * as nn from '../src/kit/nn';
import { rng } from '../src/kit/rng';
import { conv, grid, hasSIMD, useJS, type Layer } from '../src/worlds/scene/fast';
import { gradCam, occlude, saliency } from '../src/worlds/scene/explain';
import { averagePrecision, iou, maskIou, match } from '../src/worlds/scene/geom';
import { confident, detect, loadScene, propose, rcnn, type Cell, type SceneModel } from '../src/worlds/scene/model';
import { CLASSES, makeScene, SEG, type Box } from '../src/worlds/scene/scene';

/* PyTorch 가 (줄인 가중치로) 낸 기준 출력. tools/train/scene_export.py 가 만든다 */
interface Ask { kind: 'point' | 'box' | 'both'; add: [number, number]; cut: [number, number]; prob: string; score: string }
interface Ref { seed: number; crc: number; yolo: string; rpn: string; boxes: Box[]; roi: string; present: string; unet: string; noskip: string; maskCls: number; mask: string; man: Box; heat: string; joints: string; asks: Ask[] }
const REF: Ref[] = JSON.parse(readFileSync(new URL('./fixtures/scene-model.json', import.meta.url), 'utf8'));
const floats = (s: string) => new Float32Array(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer);
const crc = (img: Float32Array) => { let h = 2166136261; for (const v of img) h = Math.imul(h ^ Math.round(v * 255), 16777619) >>> 0; return h; };
/** 듬성듬성 뽑은 기준값과의 가장 큰 차이 */
function gap(mine: ArrayLike<number>, ref: string, step = 1): number { const r = floats(ref); let d = 0; expect(r.length).toBe(Math.ceil(mine.length / step)); for (let i = 0; i < r.length; i++) d = Math.max(d, Math.abs(mine[i * step] - r[i])); return d; }

let m: SceneModel;
beforeAll(async () => { m = await loadScene(); }, 60_000);

describe('빠른 합성곱', () => {
	test('WebAssembly, JavaScript, kit/nn.ts 의 값이 같다', () => {
		const r = rng(4), some = (n: number) => Float32Array.from({ length: n }, () => r.normal());
		expect(hasSIMD()).toBe(true);
		for (const [ci, co, h, w, k, stride, dil] of [[3, 16, 20, 20, 3, 2, 1], [16, 24, 13, 13, 3, 2, 1], [8, 12, 12, 9, 3, 1, 1], [5, 7, 11, 14, 3, 1, 2], [45, 6, 9, 9, 1, 1, 1], [30, 8, 1, 1, 1, 1, 1]] as const) {
			const x = grid(some(ci * h * w), ci, h, w), L: Layer = { w: some(co * ci * k * k), b: some(co), k, stride, dil, relu: false };
			useJS(false); const a = conv(x, L); useJS(true); const b = conv(x, L); useJS(false);
			for (let i = 0; i < a.data.length; i++) expect(Math.abs(a.data[i] - b.data[i])).toBeLessThan(1e-4);
			if (dil > 1) continue;
			const t = nn.conv2d(nn.tensor(x.data, [1, ci, h, w]), nn.tensor(L.w, [co, ci, k, k]), nn.tensor(L.b, [co]), { stride, pad: k >> 1 });
			expect([a.c, a.h, a.w]).toEqual(t.shape.slice(1));
			for (let i = 0; i < a.data.length; i++) expect(Math.abs(a.data[i] - t.data[i])).toBeLessThan(1e-4);
		}
	});
});

describe('PyTorch 와 같은 값', { timeout: 60_000 }, () => {
	test('그림이 학습 자료와 같다', () => { expect(REF.length).toBeGreaterThanOrEqual(5); for (const r of REF) expect(crc(makeScene(r.seed).img)).toBe(r.crc); });
	test('여섯 그림에서 모든 머리의 출력이 같다', () => {
		const worst: Record<string, number> = {}, note = (k: string, v: number) => { worst[k] = Math.max(worst[k] ?? 0, v); };
		for (const r of REF) {
			const f = m.backbone(makeScene(r.seed).img);
			note('yolo', gap(m.yolo(f).flatMap((c) => [c.obj, ...c.box, ...c.probs]), r.yolo, 3));
			note('rpn', gap(m.rpn(f).flatMap((p) => [p.score, ...p.box]), r.rpn, 7));
			note('roi', gap(r.boxes.flatMap((b) => { const o = m.roi(f, b); return [...o.probs, ...o.box]; }), r.roi));
			note('present', gap(m.present(f).probs, r.present));
			note('unet', gap(m.unet(f).prob.data, r.unet, 37));
			note('noskip', gap(m.unet(f, { skip: false }).prob.data, r.noskip, 37));
			note('mask', gap(m.maskHead(f, r.boxes[0], r.maskCls).prob, r.mask, 5));
			const p = m.pose(f, r.man);
			note('pose heat', gap(p.heat.data, r.heat, 53));
			note('pose joints', gap(p.joints.flatMap((j) => [j.x, j.y, j.score]), r.joints));
			for (const a of r.asks) {
				const add = { x: a.add[0], y: a.add[1] }, o = m.promptMask(f, a.kind === 'box' ? { box: r.man } : a.kind === 'point' ? add : { add: [add], cut: [{ x: a.cut[0], y: a.cut[1] }] }), all = new Float32Array(3 * 48 * 48);
				o.masks.forEach((k, i) => all.set(k.prob, i * 48 * 48));
				note('prompt ' + a.kind, gap(all, a.prob, 29)); note('prompt score', gap(o.masks.map((k) => k.score), a.score));
			}
		}
		console.log('PyTorch 와의 가장 큰 차이', Object.fromEntries(Object.entries(worst).map(([k, v]) => [k, v.toExponential(1)])));
		/* 상자와 관절은 0…96 단위, 나머지는 확률 */
		for (const [k, v] of Object.entries(worst)) expect(v, k).toBeLessThan(k === 'yolo' || k === 'rpn' || k === 'roi' || k === 'pose joints' ? 5e-3 : 1e-3);
	});
});

/** 정답이 되는 물체의 상자와 종류 */
const truthOf = (s: ReturnType<typeof makeScene>) => s.objects.map((o) => ({ box: o.box, cls: CLASSES.indexOf(o.cls) }));
describe('브라우저 코드로 잰 성능 (처음 보는 그림 60장)', { timeout: 180_000 }, () => {
	test('탐지, 분할, 자세, 물어보기', () => {
		const N = 60, hit = CLASSES.map(() => [[] as boolean[], [] as number[]] as const), hitR = CLASSES.map(() => [[] as boolean[], [] as number[]] as const), total = CLASSES.map(() => 0), I = new Float64Array(8), U = new Float64Array(8);
		let pck = 0, joints = 0, mi = 0, mn = 0, pi = 0, rec = 0, tot = 0, right = 0;
		for (let n = 0; n < N; n++) {
			const s = makeScene(50_001 + n), f = m.backbone(s.img), truth = truthOf(s);
			truth.forEach((t) => total[t.cls]++);
			const put = (ds: { box: Box; score: number; cls: number }[], to: typeof hit) => { const g = match(ds, truth); ds.forEach((d, i) => { to[d.cls][0].push(g.of[i] >= 0); to[d.cls][1].push(d.score); }); };
			put(detect(m.yolo(f), { conf: 0.05 }), hit);
			const R = rcnn(m, f, { conf: 0.05 });
			put(R.found, hitR);
			for (const t of truth) { tot++; if (R.props.some((p) => iou(p.box, t.box) >= 0.5)) rec++; }
			const seg = m.unet(f).label(96), want = s.seg();
			for (let i = 0; i < seg.length; i++) { if (seg[i] === want[i]) { I[want[i]]++; U[want[i]]++; } else { U[seg[i]]++; U[want[i]]++; } }
			m.present(f).probs.forEach((p, k) => { if (p > 0.5 === truth.some((t) => t.cls === k)) right++; });
			for (const o of s.objects) {
				mi += maskIou(m.maskHead(f, o.box, CLASSES.indexOf(o.cls)).paste(), o.mask()); mn++;
				pi += maskIou(m.promptMask(f, { box: o.box }).masks[1].prob, o.mask(48));
				if (!o.keypoints) continue;
				const p = m.pose(f, o.box), size = Math.max(o.box[2] - o.box[0], o.box[3] - o.box[1]);
				o.keypoints.forEach((k, i) => { if (k.v) { joints++; if (Math.hypot(k.x - p.joints[i].x, k.y - p.joints[i].y) <= 0.1 * size) pck++; } });
			}
		}
		const map = (h: typeof hit) => h.reduce((a, [x, y], k) => a + averagePrecision(x, y, total[k]).ap, 0) / h.length, miou = I.reduce((a, v, k) => a + v / U[k], 0) / SEG.length;
		const res = { 'YOLO mAP@0.5': map(hit), 'R-CNN mAP@0.5': map(hitR), 'RPN 재현율': rec / tot, 'U-Net 평균 IoU': miou, '마스크 IoU': mi / mn, '상자로 물은 마스크 IoU': pi / mn, 'PCK@0.1': pck / joints, '있다·없다 정확도': right / N / 6 };
		console.log(Object.fromEntries(Object.entries(res).map(([k, v]) => [k, +v.toFixed(3)])));
		expect(res['YOLO mAP@0.5']).toBeGreaterThan(0.8); expect(res['U-Net 평균 IoU']).toBeGreaterThan(0.75); expect(res['PCK@0.1']).toBeGreaterThan(0.8);
	});
	test('걸리는 시간', () => {
		const imgs = Array.from({ length: 12 }, (_, i) => makeScene(60_001 + i)), t: Record<string, number> = {}, cpu = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; }, clock = <T,>(k: string, fn: () => T): T => { const a = cpu(), r = fn(); t[k] = (t[k] ?? 0) + (cpu() - a); return r; };
		for (let round = 0; round < 3; round++) {
			for (const k in t) t[k] = 0;
			for (const s of imgs) {
				const f = clock('등뼈', () => m.backbone(s.img)), d = clock('YOLO', () => detect(m.yolo(f)));
				clock('R-CNN', () => rcnn(m, f)); clock('U-Net', () => m.unet(f)); clock('마스크 전부', () => d.forEach((c) => m.maskHead(f, c.box, c.cls)));
				clock('자세 전부', () => d.filter((c) => c.cls === 0).forEach((c) => m.pose(f, c.box)));
				clock('물어보기 첫 번째', () => m.promptMask(f, { x: 48, y: 60 })); clock('물어보기 다음부터', () => m.promptMask(f, { x: 40, y: 60 }));
			}
		}
		const each = Object.fromEntries(Object.entries(t).map(([k, v]) => [k, +(v / imgs.length).toFixed(1)])), all = Object.values(each).reduce((a, b) => a + b, 0);
		/* 다른 일이 CPU 를 나눠 쓰고 있어도 흔들리지 않게, 이 프로세스가 쓴 CPU 시간으로 잰다 */
		console.log('그림 한 장에 쓴 CPU 시간(ms)', each, '모두', all.toFixed(0));
		expect(all).toBeLessThan(1500);
	});
});
test('걸러 내는 단계들이 서로 맞는다', () => {
	const f = m.backbone(makeScene(5).img), cells: Cell[] = m.yolo(f);
	expect(cells.length).toBe(144); expect(m.rpn(f).length).toBe(432);
	for (const c of cells) expect(c.probs.reduce((a, b) => a + b, 0)).toBeCloseTo(1);
	expect(confident(cells, 0).length).toBe(144);
	const d = detect(cells);
	expect(d.length).toBeLessThanOrEqual(confident(cells).length);
	for (let i = 1; i < d.length; i++) expect(d[i].score).toBeLessThanOrEqual(d[i - 1].score);
	expect(propose(m.rpn(f), { post: 10 }).length).toBeLessThanOrEqual(10);
	/* CAM 의 평균 + 편향 = 점수 */
	const p = m.present(f);
	p.logits.forEach((z, k) => { const c = p.cam(k); expect(c.reduce((a, b) => a + b, 0) / c.length + m.weights.g2.b[k]).toBeCloseTo(z, 4); });
});

describe('설명하기', { timeout: 60_000 }, () => {
	test('기울기 지도는 화소를 실제로 바꿔 본 결과와 맞는다', () => {
		const s = makeScene(12), logit = (img: Float32Array, k: number) => m.present(m.backbone(img)).logits[k];
		for (const k of [0, 4]) {
			const a = saliency(m, s.img, k), len = Math.hypot(...a.grad), h = 0.05;
			expect(a.score).toBeCloseTo(logit(s.img, k), 3);
			const go = (q: number) => logit(s.img.map((v, i) => v + (q * h * a.grad[i]) / len), k);
			expect((go(1) - go(-1)) / (2 * h) / len).toBeGreaterThan(0.9); expect((go(1) - go(-1)) / (2 * h) / len).toBeLessThan(1.1);
		}
	});
	test('Grad-CAM 과 가려 보기', () => {
		const s = makeScene(12), f = m.backbone(s.img), g = gradCam(m, f, 0), o = occlude(m, s.img, 0, { size: 24, step: 12 });
		expect(g.score).toBeCloseTo(m.present(f).logits[0], 3); expect(g.map.length).toBe(144); expect(Math.min(...g.map)).toBeGreaterThanOrEqual(0);
		expect(o.n).toBe(7); expect(o.drop.length).toBe(49); expect(o.base).toBeCloseTo(m.present(f).probs[0]);
	});
});
