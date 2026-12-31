import { render } from 'svelte/server';
import { describe, expect, test } from 'vitest';
import SceneArt from '../src/worlds/scene/SceneArt.svelte';
import { averagePrecision, iou, maskBox, maskIou, maskPath, match, nms, nmsSteps, paste, resize, type Det } from '../src/worlds/scene/geom';
import { BONES, JOINTS, MIRROR } from '../src/worlds/scene/people';
import { hull, Plate, type Pt } from '../src/worlds/scene/raster';
import { addItem, buildScene, CLASSES, emptySpec, makeScene, moveItem, removeItem, SIZE, toSVG, type Box } from '../src/worlds/scene/scene';

const crc = (img: Float32Array) => { let h = 2166136261; for (const v of img) h = Math.imul(h ^ Math.round(v * 255), 16777619) >>> 0; return h; };

/* 기계가 붐빌 때를 생각해 넉넉히 기다린다 */
describe('운동장 그림', { timeout: 60_000 }, () => {
	test('시드가 같으면 그림이 같고, 다르면 다르다', () => {
		const a = makeScene(7), b = makeScene(7), c = makeScene(8);
		expect(a.shapes.map((s) => s.d)).toEqual(b.shapes.map((s) => s.d));
		expect(crc(a.img)).toBe(crc(b.img));
		expect(crc(a.img)).not.toBe(crc(c.img));
		/* 모델이 배운 그림체가 바뀌지 않았는지 지키는 지문. 그림 코드를 고쳤다면 모델을 다시 배워야 한다 */
		expect([1, 2, 3].map((s) => crc(makeScene(s).img))).toEqual([1597444322, 486667193, 109511676]);
	});
	test('상자는 보이는 부분에 꼭 맞고, 마스크끼리는 겹치지 않는다', () => {
		for (let seed = 1; seed <= 24; seed++) {
			const s = makeScene(seed), sum = new Int32Array(SIZE * SIZE);
			for (const o of s.objects) {
				const m = o.mask(384), b = maskBox(m, 384)!;
				expect(o.box.map((v) => Math.round(v * 4))).toEqual(b.map((v) => Math.round(v * 4)));
				for (let k = 0; k < 4; k++) { expect(o.box[k]).toBeGreaterThanOrEqual(0); expect(o.box[k]).toBeLessThanOrEqual(96); }
				expect(o.full[0]).toBeLessThanOrEqual(o.box[0]); expect(o.full[3]).toBeGreaterThanOrEqual(o.box[3]);
				expect(o.visible).toBeGreaterThan(0.39); expect(o.visible).toBeLessThanOrEqual(1);
				o.mask().forEach((v, i) => { sum[i] += v; });
			}
			expect(sum.every((v) => v <= 1)).toBe(true);
			/* 종류 지도와 물체 지도는 셋 이상이 한 화소를 나눈 경계에서만 어긋날 수 있다 */
			const seg = s.seg(), inst = s.inst(), odd = seg.filter((c, i) => inst[i] && CLASSES[c - 2] !== s.objects[inst[i] - 1].cls).length;
			expect(odd).toBeLessThan(20);
		}
	});
	test('사람마다 관절 14개가 있고, 대부분 자기 몸 위에 있다', () => {
		let on = 0, all = 0;
		for (let seed = 1; seed <= 40; seed++) for (const o of makeScene(seed).objects) {
			if (o.cls !== 'person') { expect(o.keypoints).toBeUndefined(); continue; }
			expect(o.keypoints!.map((k) => k.name)).toEqual([...JOINTS]);
			const m = o.fullMask();
			for (const k of o.keypoints!) if (k.v > 0) { all++; if (m[Math.floor(k.y) * 96 + Math.floor(k.x)]) on++; }
		}
		expect(on / all).toBeGreaterThan(0.97);
		expect(BONES.length).toBe(13);
		expect(MIRROR.map((k) => MIRROR[k])).toEqual(JOINTS.map((_, i) => i));
	});
	test('SceneArt 는 도형을 뒤에서 앞으로 모두 그린다', () => {
		const s = makeScene(7), { body } = render(SceneArt, { props: { scene: s, label: '운동장' } }), paths = [...body.matchAll(/<path d="([^"]+)" fill="([^"]+)" opacity="([^"]+)"/g)];
		expect(body).toContain('aria-label="운동장"');
		expect(paths.map((m) => [m[1], m[2], +m[3]])).toEqual(s.shapes.map((p) => [p.d, p.fill, p.opacity]));
	});
	test('물체를 옮기고 빼고 관절을 끌 수 있다', () => {
		const s = makeScene(9, { people: 2, bags: 1 }), i = s.objects.findIndex((o) => o.cls === 'person'), o = s.objects[i];
		const t = buildScene(moveItem(s.spec, i, -3, 2)), p = t.objects[i];
		expect(p.full[3] - o.full[3]).toBeCloseTo(Math.min(96, o.full[3] + 2) - o.full[3], 0);
		expect(removeItem(s.spec, i).items.length).toBeLessThan(s.spec.items.length);
		const js = o.keypoints!.map((k): Pt => [k.x, k.y]); js[4] = [js[4][0] - 6, js[4][1] - 12];
		const u = buildScene({ ...s.spec, items: s.spec.items.map((it, k) => (k === i ? { ...it, joints: js } : it)) });
		expect(u.objects[i].keypoints![4].y).toBeCloseTo(js[4][1]);
		const v = buildScene(addItem(addItem(emptySpec(3), { cls: 'person', x: 40, y: 88, poseName: 'kick' }), { cls: 'ball', x: 60, y: 80 }));
		expect(v.objects.map((q) => q.cls)).toEqual(['person', 'ball']);
		expect(v.objects[0].visible).toBeGreaterThan(0.9);
	});
	test('SVG 경로와 칠한 다각형의 넓이가 같다', () => {
		/* 반지름 5와 2인 원을 고무줄로 두른 모양의 넓이를 식으로 구해 견준다 */
		const [R, r, D] = [5, 2, 12], w = Math.acos((R - r) / D), want = Math.sqrt(D * D - (R - r) ** 2) * (R + r) + (Math.PI - w) * R * R + w * r * r;
		const o = hull([30, 40, R], [42, 40, r]), plate = new Plate(960);
		plate.paint({ ...o, fill: '#000000', opacity: 1, obj: 0, part: 0 });
		expect(plate.top.filter((v) => v === 0).length / 100).toBeCloseTo(want, 0);
		expect((o.d.match(/A/g) ?? []).length).toBe(2);
		expect(toSVG(makeScene(3))).toMatch(/^<svg .*<\/svg>$/);
	});
});

describe('상자와 마스크 계산', { timeout: 60_000 }, () => {
	test('IoU', () => {
		expect(iou([0, 0, 10, 10], [0, 0, 10, 10])).toBe(1);
		expect(iou([0, 0, 10, 10], [5, 0, 15, 10])).toBeCloseTo(1 / 3);
		expect(iou([0, 0, 10, 10], [10, 0, 20, 10])).toBe(0);
		expect(iou([0, 0, 4, 4], [1, 1, 3, 3])).toBeCloseTo(0.25);
		expect(maskIou([1, 1, 0, 0], [0, 1, 1, 0])).toBeCloseTo(1 / 3);
		expect(maskIou([0, 0], [0, 0])).toBe(0);
		expect(maskBox([0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0], 4, 4, 0.5, 4)).toEqual([1, 1, 3, 2]);
	});
	test('NMS 는 점수가 높은 것을 남기고 많이 겹치는 것을 지운다', () => {
		const d: Det[] = [{ box: [0, 0, 10, 10], score: 0.6, cls: 0 }, { box: [1, 0, 11, 10], score: 0.9, cls: 0 }, { box: [30, 30, 40, 40], score: 0.5, cls: 0 }, { box: [1, 0, 11, 10], score: 0.4, cls: 1 }];
		expect(nms(d)).toEqual([1, 2, 3]);
		expect(nms(d, 0.5, false)).toEqual([1, 2]);
		expect(nms(d, 0.9)).toEqual([1, 0, 2, 3]);
		const st = nmsSteps(d);
		expect(st[0].keep).toBe(1); expect(st[0].drop.map((x) => x.i)).toEqual([0]); expect(st[0].drop[0].iou).toBeCloseTo(9 / 11);
		/* 남은 상자끼리는 thr 보다 많이 겹치지 않는다 (마구 만든 상자로 확인) */
		let a = 5; const u = () => (a = (a * 16807) % 2147483647) / 2147483647;
		const many: Det[] = Array.from({ length: 120 }, () => { const x = u() * 60, y = u() * 60; return { box: [x, y, x + 5 + u() * 30, y + 5 + u() * 30], score: u(), cls: 0 }; }), keep = nms(many, 0.4);
		for (const i of keep) for (const j of keep) if (i !== j) expect(iou(many[i].box, many[j].box)).toBeLessThanOrEqual(0.4);
		for (let i = 0; i < many.length; i++) if (!keep.includes(i)) expect(keep.some((k) => many[k].score >= many[i].score && iou(many[k].box, many[i].box) > 0.4)).toBe(true);
	});
	test('정답과 짝짓기와 AP', () => {
		const truth = [{ box: [0, 0, 10, 10] as Box, cls: 0 }, { box: [20, 20, 30, 30] as Box, cls: 0 }], d: Det[] = [{ box: [0, 0, 10, 9], score: 0.9, cls: 0 }, { box: [1, 0, 10, 10], score: 0.8, cls: 0 }, { box: [21, 20, 31, 30], score: 0.7, cls: 0 }], m = match(d, truth);
		expect(m.of).toEqual([0, -1, 1]); expect(m.missed).toEqual([]);
		/* 맞음, 틀림, 맞음 → 재현율 0.5 까지 정밀도 1, 1.0 까지 2/3 */
		expect(averagePrecision(m.of.map((k) => k >= 0), d.map((x) => x.score), 2).ap).toBeCloseTo(0.5 + 0.5 * (2 / 3));
		expect(averagePrecision([], [], 3).ap).toBe(0);
	});
	test('늘리기, 되돌려 놓기, 윤곽선', () => {
		expect([...resize([0, 1], 2, 1, 4, 1)]).toEqual([0, 0.25, 0.75, 1]);
		const p = paste(new Float32Array(4).fill(1), 2, [24, 24, 48, 72], 96);
		expect(p.reduce((s, v) => s + v, 0)).toBeCloseTo(24 * 48);
		/* 윤곽선이 두른 넓이 = 마스크의 넓이 */
		const o = makeScene(4).objects.find((q) => q.cls === 'person')!, m = o.mask(96), d = maskPath(m, 96), loops = d.split('Z').filter(Boolean).map((l) => l.slice(1).split('L').map((q) => q.split(' ').map(Number)));
		let A = 0;
		for (const l of loops) for (let i = 0; i < l.length; i++) { const [x0, y0] = l[i], [x1, y1] = l[(i + 1) % l.length]; A += (x0 * y1 - x1 * y0) / 2; }
		const cells = m.reduce((s, v) => s + v, 0);
		expect(Math.abs(Math.abs(A) - cells) / cells).toBeLessThan(0.12);
		expect(maskPath(new Float32Array(16), 4)).toBe('');
		expect(maskPath(new Float32Array(16).fill(1), 4).match(/M/g)!.length).toBe(1);
	});
});
