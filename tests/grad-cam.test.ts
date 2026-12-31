import { describe, expect, it } from 'vitest';
import { gradCam } from '../src/worlds/scene/explain.ts';
import { loadScene } from '../src/worlds/scene/model.ts';
import { buildScene, CLASSES, removeItem } from '../src/worlds/scene/scene.ts';
import { blend, CARD, cover, fullest, peak, SHEETS, stretch, under, W, type At } from '../src/sims/grad-cam/algo.ts';
import { count, FEW, FROM, PICTURES as MANY } from '../src/sims/grad-cam/count.ts';
import { PICTURES, scene, spec, type Pic } from '../src/sims/grad-cam/pictures.ts';
import { FIRST, RATES } from '../src/sims/grad-cam/rates.ts';
import ref from './grad-cam.ref.json';

const [MAN, BALL, DOG, BAG, TREE, GOAL] = [0, 1, 2, 3, 4, 5], ALL = Array.from({ length: SHEETS }, (_, i) => i);
const off = (a: ArrayLike<number>, b: ArrayLike<number>) => { expect(a.length).toBe(b.length); let d = 0; for (let i = 0; i < a.length; i++) d = Math.max(d, Math.abs(a[i] - b[i])); return d; };

describe('Grad-CAM 의 계산', async () => {
	const m = await loadScene(['present']);
	it('점수와 무게는 PyTorch 의 자동 미분과, 지도는 Captum 의 LayerGradCam 과 같다', () => {
		for (const p of PICTURES) {
			const f = m.backbone(scene(p.key).img);
			ref[p.key].forEach((want, k) => {
				const g = gradCam(m, f, k);
				expect(Math.abs(g.score - want.score)).toBeLessThan(2e-4);
				expect(off(g.weight, want.weight)).toBeLessThan(1e-5);
				expect(off(g.map, want.map)).toBeLessThan(1e-4);
				expect(off(stretch(g.map).filter((_, i) => i % 97 === 0), want.big)).toBeLessThan(1e-4);
			});
		}
	});
	it('특징 지도를 한 장씩 더한 끝이 그 지도이고, 칸은 그림의 8j 번째 화소를 가운데로 놓인다', () => {
		const f = m.backbone(scene('basket').img), g = gradCam(m, f, DOG), all = blend(f, g.weight, ALL), cells = stretch(g.map, false), soft = stretch(g.map);
		expect(off(all.map((v) => Math.max(0, v)), g.map)).toBeLessThan(1e-5);
		for (let i = 0; i < 144; i++) { const q = Math.floor(i / 12) * 8 * W + (i % 12) * 8; expect(cells[q]).toBe(g.map[i]); expect(soft[q]).toBe(g.map[i]); }
	});
	it('지도를 가장 많이 덮는 자리는 모든 자리를 하나하나 더해 본 것과 같다', () => {
		const big = stretch(gradCam(m, m.backbone(scene('basket').img), GOAL).map), f = under(big);
		let best = -1, at: At = [0, 0];
		for (let y = 0; y + CARD <= W; y += 1) for (let x = 0; x + CARD <= W; x += 1) { let s = 0; for (let b = y; b < y + CARD; b++) for (let a = x; a < x + CARD; a++) s += big[b * W + a]; if ((x + y) % 9 === 0) expect(Math.abs(f([x, y]) - s)).toBeLessThan(1e-3); if (s > best + 1e-6) { best = s; at = [x, y]; } }
		expect(fullest(big)).toEqual(at);
	});
});

/* 화면의 글에 적은 사실이 정말 그런지 */
describe('화면에 적은 말', async () => {
	const m = await loadScene(['present']), ask = (x: Float32Array) => m.present(m.backbone(x)).probs, pct = (v: number) => Math.round(100 * v);
	const map = (p: Pic, k: number) => stretch(gradCam(m, m.backbone(scene(p).img), k).map);
	const on = (p: Pic, k: number, cls: string) => { const q = peak(map(p, k)), x = q % W, y = Math.floor(q / W); return scene(p).objects.some((o) => o.cls === cls && x >= o.box[0] - 3 && x <= o.box[2] + 3 && y >= o.box[1] - 3 && y <= o.box[3] + 3); };
	it('첫 그림: 여섯 가지가 있다고 답하고 가방만 틀리며, 물음마다 제 물건이 빛난다', () => {
		const p = ask(scene('basket').img);
		expect(p.every((v) => v > 0.5)).toBe(true); expect(scene('basket').objects.some((o) => o.cls === 'bag')).toBe(false);
		expect([p[MAN], p[BALL], p[BAG]].map(pct)).toEqual([96, 92, 86]); expect(p[DOG]).toBeCloseTo(0.998, 3);
		CLASSES.forEach((c, k) => expect(on('basket', k, k === BAG ? 'ball' : c)).toBe(true));
	});
	it('짙은 자리를 가리면 물어본 답이 무너지고, 가방과 공은 함께 무너진다', () => {
		const img = scene('basket').img, p = ask(img);
		for (let k = 0; k < 6; k++) { const x = ask(cover(img, fullest(map('basket', k)))); expect(x[k]).toBeLessThan(0.35); x.forEach((v, j) => { if (j !== k && !([BALL, BAG].includes(j) && [BALL, BAG].includes(k))) expect(p[j] - v).toBeLessThan(0.15); }); }
		const dog = ask(cover(img, fullest(map('basket', DOG)))), bag = ask(cover(img, fullest(map('basket', BAG))));
		expect(pct(dog[DOG])).toBe(4); expect([bag[BAG], bag[BALL]].map(pct)).toEqual([13, 27]);
		/* 하늘이나 빈 땅에 놓으면 강아지의 답은 그대로다 */
		for (const at of [[6, 6], [30, 0], [36, 68], [0, 68]] as At[]) expect(ask(cover(img, at))[DOG]).toBeGreaterThan(0.95);
	});
	it('축구공으로 바꾸면 가방은 없다가 되지만 지도는 여전히 공 위다', () => {
		const p = ask(scene('soccer').img), top = (x: Pic) => Math.max(...gradCam(m, m.backbone(scene(x).img), BAG).map);
		expect(pct(p[BAG])).toBe(22); expect(on('soccer', BAG, 'ball')).toBe(true); expect(on('soccer', BALL, 'ball')).toBe(true);
		expect(top('basket')).toBeCloseTo(0.52, 2); expect(top('soccer')).toBeLessThan(0.4);
	});
	it('지도가 빗나간 그림: 공을 가리거나 빼도 가방은 그대로이고, 가방을 가리거나 빼면 무너진다', () => {
		const s = scene('bag'), at = (cls: string) => spec('bag').items.findIndex((q) => q.cls === cls), b = s.objects.find((o) => o.cls === 'bag')!.box;
		expect(on('bag', BAG, 'ball')).toBe(true); expect(on('bag', BAG, 'bag')).toBe(false);
		expect(pct(ask(s.img)[BAG])).toBe(94); expect(pct(ask(cover(s.img, [21, W - CARD]))[BAG])).toBe(98); expect(pct(ask(cover(s.img, [21, W - CARD]))[BALL])).toBe(35);
		expect(pct(ask(cover(s.img, [Math.round((b[0] + b[2] - CARD) / 2), Math.round((b[1] + b[3] - CARD) / 2)]))[BAG])).toBe(13);
		expect(ask(buildScene(removeItem(spec('bag'), at('ball'))).img)[BAG]).toBeGreaterThan(0.88); expect(ask(buildScene(removeItem(spec('bag'), at('bag'))).img)[BAG]).toBeLessThan(0.12);
	});
	it('500장에서 센 비율: 앞의 몇 장을 다시 세면 같고, 짙은 자리를 가린 것이 아무 데나 가린 것보다 훨씬 많이 떨어진다', () => {
		expect(count(m, FROM, FEW)).toEqual(FIRST); expect(MANY).toBe(500);
		for (const r of RATES) { expect(r.right).toBeGreaterThan(100); expect(r.before - r.dark).toBeGreaterThan(2 * (r.before - r.any)); }
	}, 60000);
});
