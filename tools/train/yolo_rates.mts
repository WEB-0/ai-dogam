/*
  YOLO 쪽(src/sims/yolo)에 싣는 숫자를 잰다. 배우지 않은 운동장 그림 600장(시드 300001–300600)에 화면에서 도는 것과 같은 코드를 돌려 src/sims/yolo/rates.ts 를 만든다.
  tools/train/yolo_ref.py 가 같은 것을 PyTorch 와 scikit-learn 으로 따로 재고, tests/yolo.test.ts 가 둘을 견준다.

    node --experimental-transform-types tools/train/yolo_rates.mts
*/
import { register } from 'node:module';
import fs from 'node:fs';
register('data:text/javascript,' + encodeURIComponent(`export async function load(u, c, next) { if (!u.endsWith('.json')) return next(u, c); const { readFileSync } = await import('node:fs'), { fileURLToPath } = await import('node:url'); return { format: 'module', shortCircuit: true, source: 'export default ' + readFileSync(fileURLToPath(u), 'utf8') }; }`), import.meta.url);
const { detect, loadScene } = await import('../../src/worlds/scene/model.ts');
const { buildScene, CLASSES, makeScene, moveItem } = await import('../../src/worlds/scene/scene.ts');
const { centerOf, iou, match } = await import('../../src/worlds/scene/geom.ts');
type Scene = ReturnType<typeof makeScene>;
const m = await loadScene(['yolo']), N = 600, BINS = 20;
const truth = (s: Scene) => s.objects.map((o) => ({ box: o.box, cls: CLASSES.indexOf(o.cls) })), at = (v: number) => Math.min(11, Math.floor(v / 8));

/* 1) 문턱과 점수. 문턱을 높이는 일은 겹친 것까지 지운 결과에서 점수가 낮은 것을 빼는 일과 같다 */
const all: { s: number; ok: boolean; iou: number }[] = [], seat = [0, 0, 0];
let things = 0;
for (let n = 1; n <= N; n++) {
	const s = makeScene(300000 + n), t = truth(s), d = detect(m.yolo(m.backbone(s.img)), { conf: 0 }), g = match(d, t);
	things += t.length;
	d.forEach((c, i) => {
		all.push({ s: c.score, ok: g.of[i] >= 0, iou: Math.max(0, ...t.filter((q) => q.cls === c.cls).map((q) => iou(q.box, c.box))) });
		/* 문턱 50% 를 넘어 맞힌 상자를, 물체의 한가운데가 놓인 칸(0), 바로 옆 칸(1), 더 먼 칸(2) 가운데 어디가 냈는가 */
		if (g.of[i] >= 0 && c.score > 0.5) { const [x, y] = centerOf(t[g.of[i]].box); seat[Math.min(2, Math.max(Math.abs(at(x) - c.col), Math.abs(at(y) - c.row)))]++; }
	});
}
const r3 = (v: number) => Math.round(v * 1000) / 1000, found: number[] = [], right: number[] = [];
for (let c = 0; c <= 95; c++) { const k = all.filter((d) => d.s > c / 100), ok = k.filter((d) => d.ok).length; found.push(r3(ok / things)); right.push(r3(ok / k.length)); }
const bins = Array.from({ length: BINS }, (_, b) => { const k = all.filter((d) => Math.min(BINS - 1, Math.floor(d.s * BINS)) === b && d.s > 0.01), n = k.length; return { n, hit: n ? r3(k.filter((d) => d.ok).length / n) : 0, iou: n ? r3(k.reduce((a, d) => a + d.iou, 0) / n) : 0 }; });

/* 2) 한 칸에 둘. 따로 있을 때 문턱 50% 에서 둘 다 찾은 쌍을 골라, 하나를 다른 하나의 한가운데로 옮겨 앞에 세운다. 뒤의 것이 절반 넘게 보일 때만 센다 */
const pair = { n: 0, both: 0 };
for (let seed = 1; seed <= 200; seed++) {
	const s = makeScene(seed), t = truth(s), g = match(detect(m.yolo(m.backbone(s.img)), { conf: 0.5 }), t);
	for (const i of t.keys()) for (const j of t.keys()) {
		if (i === j || g.missed.includes(i) || g.missed.includes(j) || s.objects[i].cls === 'tree' || s.objects[i].cls === 'goal' || s.spec.items[i].on !== undefined) continue;
		const a = centerOf(t[i].box), b = centerOf(t[j].box), sp = moveItem(s.spec, i, b[0] - a[0], b[1] - a[1]), q = buildScene({ ...sp, items: sp.items.map((it, k) => (k === i ? { ...it, z: 200 } : it)) }), u = truth(q), c = u.map((v) => centerOf(v.box));
		if (at(c[i][0]) !== at(c[j][0]) || at(c[i][1]) !== at(c[j][1]) || q.objects[j].visible < 0.5) continue;
		const h = match(detect(m.yolo(m.backbone(q.img)), { conf: 0.5 }), u);
		pair.n++; if (!h.missed.includes(i) && !h.missed.includes(j)) pair.both++;
	}
}
fs.writeFileSync(new URL('../../src/sims/yolo/rates.ts', import.meta.url), `/* tools/train/yolo_rates.mts 가 잰 값. 손으로 고치지 않는다. 배우지 않은 운동장 그림 ${N}장, 물체 ${things.toLocaleString('en-US')}개 */
export const RATES = {
	pictures: ${N}, things: ${things},
	/** 문턱이 0, 1, 2 … 95% 일 때 찾은 물체의 비율 */
	found: ${JSON.stringify(found)},
	/** 같은 문턱에서 남긴 상자 가운데 맞은 것(정답과 절반 넘게 겹치고 종류도 같음)의 비율 */
	right: ${JSON.stringify(right)},
	/** 점수 5% 구간마다 상자의 수, 맞은 비율, 정답과 겹친 정도(IoU)의 평균. 겹친 것까지 지운 뒤 점수가 1% 를 넘는 상자 */
	bins: ${JSON.stringify(bins).replaceAll('},', '},\n\t\t').replace('[{', '[\n\t\t{').replace('}]', '}\n\t]')},
	/** 문턱 50% 에서 맞힌 상자를 낸 칸: 물체의 한가운데가 놓인 칸, 바로 옆 칸, 더 먼 칸 */
	seat: ${JSON.stringify(seat)},
	/** 따로 있을 때 둘 다 찾은 두 물체를 옮겨 한가운데가 한 칸에 놓이게 했을 때: 해 본 수와 여전히 둘 다 찾은 수 */
	pair: ${JSON.stringify(pair)}
} as const;
`);
console.log('물체', things, '50%:', found[50], right[50], '15%:', found[15], right[15], '낸 칸', seat, '한 칸에 둘', pair, '\n', bins.map((b, i) => `${i * 5}: ${b.n} ${b.hit} ${b.iou}`).join(' | '));
