/* 여러 그림에서 지도가 맞는지 세는 일. 화면에서는 부르지 않고 tools/train/gradcam_rates.mts 와 시험이 쓴다 */
import { gradCam } from '../../worlds/scene/explain.ts';
import type { SceneModel } from '../../worlds/scene/model.ts';
import { CLASSES, makeScene } from '../../worlds/scene/scene.ts';
import { rng } from '../../kit/rng.ts';
import { CARD, cover, fullest, peak, stretch, W } from './algo.ts';
import type { Rate } from './rates.ts';

export const FROM = 900000, PICTURES = 500, FEW = 6;
export function count(m: SceneModel, from: number, pictures: number): Rate[] {
	const out: Rate[] = CLASSES.map(() => ({ right: 0, on: 0, before: 0, dark: 0, any: 0 })), dice = rng(from), room = W - CARD + 1;
	const ask = (img: Float32Array) => m.present(m.backbone(img)).probs;
	for (let n = 1; n <= pictures; n++) {
		const s = makeScene(from + n), f = m.backbone(s.img), p = m.present(f).probs;
		CLASSES.forEach((cls, k) => {
			const own = s.objects.filter((o) => o.cls === cls), r = out[k];
			if (!own.length || p[k] <= 0.5) return;
			const big = stretch(gradCam(m, f, k).map), q = peak(big), x = q % W, y = Math.floor(q / W);
			r.right++; r.before += p[k];
			if (own.some((o) => x >= o.box[0] - 2 && x <= o.box[2] + 2 && y >= o.box[1] - 2 && y <= o.box[3] + 2)) r.on++;
			r.dark += ask(cover(s.img, fullest(big)))[k];
			r.any += ask(cover(s.img, [dice.int(room), dice.int(room)]))[k];
		});
	}
	for (const r of out) { r.before = Math.round(r.before * 10) / 10; r.dark = Math.round(r.dark * 10) / 10; r.any = Math.round(r.any * 10) / 10; }
	return out;
}
