/*
  Mask R-CNN 쪽(src/sims/mask-rcnn)에 싣는 숫자를 잰다. 화면에서 도는 것과 같은 코드를 배우지 않은 그림에 돌려 src/sims/mask-rcnn/rates.ts 를 만든다.
    겹친 두 사람   사람이 바짝 모여 선 그림 400장에서 앞사람을 옆으로 옮겨 가며, 뒷사람이 가려진 비율 10% 마다 한 장씩 본다. 두 방법이 두 사람을 따로 오려 냈는지 센다
    반올림         운동장 그림 600장에서 정답 상자를 주고, 자리를 반올림할 때와 하지 않을 때 조각이 정답과 겹친 비율을 잰다
  tools/train/mask_ref.py 가 같은 것을 PyTorch 와 SciPy 로 따로 재고, tests/mask-rcnn.test.ts 가 둘을 견준다.

    node --experimental-transform-types tools/train/mask_rates.mts <그림을 담아 둘 폴더> [400] [600]     mask_ref.py 가 읽을 그림과 정답을 이 폴더에 남긴다 (120MB 쯤)
*/
import { register } from 'node:module';
import fs from 'node:fs';
import type { Scene } from '../../src/worlds/scene/scene.ts';
register('data:text/javascript,' + encodeURIComponent(`export async function load(u, c, next) { if (!u.endsWith('.json')) return next(u, c); const { readFileSync } = await import('node:fs'), { fileURLToPath } = await import('node:url'); return { format: 'module', shortCircuit: true, source: 'export default ' + readFileSync(fileURLToPath(u), 'utf8') }; }`));
const { loadScene, rcnn } = await import('../../src/worlds/scene/model.ts');
const { buildScene, CLASSES, makeScene } = await import('../../src/worlds/scene/scene.ts');
const { match } = await import('../../src/worlds/scene/geom.ts');
const { apart, binOf, blobs, cutOf, duoOf, hiddenOf, lead, rangeOf, setGap, shareOf, spread, touching, wiped } = await import('../../src/sims/mask-rcnn/algo.ts');
const folder = process.argv[2], FROM = 600000, TRY = Number(process.argv[3] ?? 400), PLAIN = 300000, N = Number(process.argv[4] ?? 600), BINS = 6, TALL = 34;
fs.mkdirSync(folder, { recursive: true });
const m = await loadScene(['rcnn', 'mask', 'unet']);
const imgs: Buffer[] = [], insts: Buffer[] = [], meta: { bin: number; back: number; front: number; box: number[][]; blob: boolean; cut: boolean; lost: boolean; wiped: boolean }[] = [];
for (let n = 1; n <= TRY; n++) {
	const s0 = makeScene(FROM + n, { crowd: true, people: 2 }), d = duoOf(s0);
	if (!d || [d.back, d.front].some((i) => s0.objects[i].full[3] - s0.objects[i].full[1] < TALL)) continue;
	/* 칸마다 한 장: 가려진 비율이 그 칸의 가운데(5%, 15%, …)에 가장 가까운 것. 닿지 않는 칸(0)에서는 사이가 가운데쯤인 것 */
	const { near, far } = rangeOf(s0, d), best = new Map<number, { s: Scene; off: number }>(), free: Scene[] = [];
	for (let gap = far; gap >= near; gap--) {
		const s = buildScene(setGap(s0.spec, d, gap)), hid = hiddenOf(s, d), bin = binOf(touching(s.seg().map((v) => Number(v === 2)), s.inst(), s, d), hid), off = Math.abs(hid - (bin - 0.5) / 10);
		if (!bin) free.push(s);
		else if (off < (best.get(bin)?.off ?? 9)) best.set(bin, { s, off });
	}
	if (free.length) best.set(0, { s: free[free.length >> 1], off: 0 });
	for (const [bin, { s }] of best) {
		const f = m.backbone(s.img), inst = s.inst(), blob = apart(blobs(lead(m.unet(f).prob, 2), 48).map(spread), inst, s, d), all = rcnn(m, f, { conf: 0.5 }), men = all.found.filter((q) => q.cls === 0), cut = apart(men.map((q) => cutOf(m, f, q).map), inst, s, d);
		const pair = [d.back, d.front].map((i) => ({ box: s.objects[i].box, cls: 0 })), miss = match(men, pair).missed, lost = miss.length > 0;
		meta.push({ bin, back: d.back, front: d.front, box: pair.map((q) => [...q.box]), blob, cut, lost, wiped: miss.some((k) => !!wiped(all.seen, all.found, pair[k].box, pair[1 - k].box)) });
		imgs.push(Buffer.from(Uint8Array.from(s.img, (v) => Math.round(v * 255)))); insts.push(Buffer.from(inst));
	}
}
fs.writeFileSync(`${folder}/img.bin`, Buffer.concat(imgs)); fs.writeFileSync(`${folder}/inst.bin`, Buffer.concat(insts)); fs.writeFileSync(`${folder}/meta.json`, JSON.stringify({ pairs: meta, plain: N }));
const r3 = (v: number) => Math.round(v * 1000) / 1000, bins = Array.from({ length: BINS + 1 }, (_, b) => { const q = meta.filter((v) => v.bin === b); return { n: q.length, blob: r3(q.filter((v) => v.blob).length / q.length), cut: r3(q.filter((v) => v.cut).length / q.length), lost: r3(q.filter((v) => v.lost).length / q.length), wiped: r3(q.filter((v) => v.wiped).length / q.length) }; });
console.log(bins.map((b, i) => `${i ? `${(i - 1) * 10}–${i * 10}%` : '닿지 않음'} ${b.n}장 종류만 ${b.blob} 상자마다 ${b.cut} 상자를 잃음 ${b.lost} 그 가운데 알아보고도 지움 ${b.wiped}`).join('\n'));
const exact = CLASSES.map(() => 0), round = CLASSES.map(() => 0), kinds = CLASSES.map(() => 0); let worse = 0;
for (let n = 1; n <= N; n++) {
	const s = makeScene(PLAIN + n), f = m.backbone(s.img), inst = s.inst();
	for (const o of s.objects) { const cls = CLASSES.indexOf(o.cls), a = shareOf(cutOf(m, f, { box: o.box, cls }).map, inst, s, o.i).iou, b = shareOf(cutOf(m, f, { box: o.box, cls }, true).map, inst, s, o.i).iou; kinds[cls]++; exact[cls] += a; round[cls] += b; if (b < a) worse++; }
}
const things = kinds.reduce((a, b) => a + b, 0), mean = (v: number[]) => r3(v.reduce((a, b) => a + b, 0) / things);
console.log('반올림하지 않음', mean(exact), exact.map((v, c) => r3(v / kinds[c])), '\n반올림', mean(round), round.map((v, c) => r3(v / kinds[c])), worse / things);
fs.writeFileSync(new URL('../../src/sims/mask-rcnn/rates.ts', import.meta.url), `/* tools/train/mask_rates.mts 가 잰 값. 손으로 고치지 않는다. 배우지 않은 그림으로 쟀다 */
export const RATES = {
	/** 겹쳐 선 두 사람을 따로 오려 낸 비율. 첫 칸은 두 사람이 닿지 않을 때, 그다음은 뒷사람이 가려진 비율 10% 마다. blob 은 종류만 칠하기(U-Net), cut 은 상자마다 칠하기. lost 는 두 사람 가운데 하나라도 상자를 잃은 비율, wiped 는 그 가운데 알아보고도 겹쳐서 지운 비율(모두 그 칸의 그림 수로 나눴다) */
	pairs: ${JSON.stringify(bins)},
	/** 정답 상자를 주고 오린 조각이 정답과 겹친 비율. 종류의 차례는 CLASSES. round 는 상자의 자리를 특징 지도의 칸에 맞춰 반올림했을 때. worse 는 반올림해서 나빠진 물체의 비율 */
	align: { pictures: ${N}, things: ${things}, kinds: ${JSON.stringify(kinds)}, exact: { all: ${mean(exact)}, by: ${JSON.stringify(exact.map((v, c) => r3(v / kinds[c])))} }, round: { all: ${mean(round)}, by: ${JSON.stringify(round.map((v, c) => r3(v / kinds[c])))} }, worse: ${r3(worse / things)} }
} as const;
`);
