/*
  Faster R-CNN 쪽(src/sims/faster-rcnn)에 싣는 숫자를 잰다. 배우지 않은 운동장 그림(시드 300001부터)에 화면에서 도는 것과 같은 코드를 돌려 src/sims/faster-rcnn/rates.ts 를 만든다.
  자리의 수를 바꾸며 재는 것은 600장, YOLO 와 견주는 것은 종류마다의 차이가 흔들리지 않게 3,000장으로 한다.
  tools/train/faster_ref.py 가 같은 것을 PyTorch 와 NumPy 로 따로 재고, tests/faster-rcnn.test.ts 가 둘을 견준다.

    node --experimental-transform-types tools/train/faster_rates.mts [첫 시드 앞자리]     다른 앞자리를 주면 파일을 쓰지 않고 재기만 한다
*/
import { register } from 'node:module';
import fs from 'node:fs';
register('data:text/javascript,' + encodeURIComponent(`export async function load(u, c, next) { if (!u.endsWith('.json')) return next(u, c); const { readFileSync } = await import('node:fs'), { fileURLToPath } = await import('node:url'); return { format: 'module', shortCircuit: true, source: 'export default ' + readFileSync(fileURLToPath(u), 'utf8') }; }`), import.meta.url);
const { detect, loadScene } = await import('../../src/worlds/scene/model.ts');
const { CLASSES, makeScene } = await import('../../src/worlds/scene/scene.ts');
const { iou, match } = await import('../../src/worlds/scene/geom.ts');
const { choose, MOST, settle, TOUCH } = await import('../../src/sims/faster-rcnn/algo.ts');
const FROM = Number(process.argv[2] ?? 300000), N = 600, ALL = 3000, SOME = 24, WANT = 0.9;
const m = await loadScene(['yolo', 'rcnn']);
type Hit = { s: number; ok: boolean; cls: number; n: number };
const kinds = CLASSES.map(() => 0), more = CLASSES.map(() => 0), counts: number[] = [], reach = Array(MOST).fill(0), found = Array(MOST).fill(0), wrong = Array(MOST).fill(0), empty = Array(MOST).fill(0), yolo: Hit[] = [], faster: Hit[] = [];
let saved = 0;
for (let n = 1; n <= ALL; n++) {
	const s = makeScene(FROM + n), t = s.objects.map((o) => ({ box: o.box, cls: CLASSES.indexOf(o.cls) })), f = m.backbone(s.img);
	for (const q of t) { more[q.cls]++; if (n <= N) kinds[q.cls]++; }
	counts.push(t.length);
	const y = detect(m.yolo(f), { conf: 0 }), g = match(y, t);
	y.forEach((d, i) => yolo.push({ s: d.score, ok: g.of[i] >= 0, cls: d.cls, n: n - 1 }));
	const looks = choose(m.rpn(f), n <= N ? MOST : SOME).map((p, rank) => ({ rank, box: p.box, out: m.roi(f, p.box) })), touch = t.map((q) => looks.findIndex((l) => iou(l.box, q.box) >= TOUCH));
	let none = 0;
	if (n <= N) for (let k = 1; k <= MOST; k++) {
		const part = looks.slice(0, k), d = settle(part).kept.map((i) => part[i].out), h = match(d, t), got = h.of.filter((v) => v >= 0).length;
		if (k <= looks.length && looks[k - 1].out.score <= 0.5) none++;
		reach[k - 1] += touch.filter((v) => v >= 0 && v < k).length; found[k - 1] += got; wrong[k - 1] += d.length - got; empty[k - 1] += none / k;
		saved += touch.filter((v, j) => (v < 0 || v >= k) && !h.missed.includes(j)).length;
	}
	/* 문턱을 높이는 일은 겹친 것까지 지운 결과에서 점수가 낮은 것을 빼는 일과 같다 */
	const part = looks.slice(0, SOME), d = settle(part, 0).kept.map((i) => part[i].out), h = match(d, t);
	d.forEach((o, i) => faster.push({ s: o.score, ok: h.of[i] >= 0, cls: o.cls, n: n - 1 }));
}
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0), things = sum(kinds), r3 = (v: number) => Math.round(v * 1000) / 1000;
/** 남긴 상자의 90% 가 맞는 가장 낮은 문턱과, 그때 찾은 비율 */
function even(list: Hit[]) {
	const o = list.slice().sort((a, b) => b.s - a.s);
	let ok = 0, at = 0;
	o.forEach((d, i) => { if (d.ok) ok++; if (ok / (i + 1) >= WANT) at = i + 1; });
	const use = o.slice(0, at).filter((d) => d.ok);
	return { conf: r3(o[at - 1].s), all: r3(use.length / sum(more)), by: more.map((k, c) => r3(use.filter((d) => d.cls === c).length / k)) };
}
/* 그림마다 놓친 물체와 틀린 상자를 더해 어느 쪽이 적은가 */
const slips = (list: Hit[], conf: number) => { const e = counts.slice(); for (const d of list) if (r3(d.s) >= conf) e[d.n] += d.ok ? -1 : 1; return e; };
const ey = even(yolo), ef = even(faster), a = slips(yolo, ey.conf), b = slips(faster, ef.conf), duel = { yolo: a.filter((v, i) => v < b[i]).length, faster: a.filter((v, i) => v > b[i]).length, same: a.filter((v, i) => v === b[i]).length };
const mul = (names: string, side: number) => names.split(' ').reduce((a, n) => a + m.weights[n].w.length * side * side, 0);
const out = {
	reach: reach.map((v) => r3(v / things)), found: found.map((v) => r3(v / things)), wrong: wrong.map((v) => r3(v / N)), empty: empty.map((v) => r3(v / N)), saved,
	even: { yolo: ey, faster: ef },
	cost: { eye: mul('c1', 48) + mul('c2 c3', 24) + mul('c4 c5 c6', 12), yolo: mul('y0 y1 y2', 12), rpn: mul('r0 r1 r2', 12), roi: mul('b0', 5) + mul('b1 b2', 1) }
};
if (FROM === 300000) fs.writeFileSync(new URL('../../src/sims/faster-rcnn/rates.ts', import.meta.url), `/* tools/train/faster_rates.mts 가 잰 값. 손으로 고치지 않는다. 배우지 않은 운동장 그림 ${N}장, 물체 ${things.toLocaleString('en-US')}개 */
export const RATES = {
	pictures: ${N}, things: ${things}, /** 종류마다의 수 */ kinds: ${JSON.stringify(kinds)},
	/** 자리를 1, 2 … ${MOST}곳 볼 때, 어느 자리와든 ${100 * TOUCH}% 넘게 겹친 물체의 비율 */
	reach: ${JSON.stringify(out.reach)},
	/** 같은 때 끝에 찾은 물체의 비율 (문턱 50%) */
	found: ${JSON.stringify(out.found)},
	/** 같은 때 그림 한 장에 나온 틀린 상자의 수 */
	wrong: ${JSON.stringify(out.wrong)},
	/** 같은 때 둘째 단계의 답이 문턱을 넘지 못한 자리의 비율 */
	empty: ${JSON.stringify(out.empty)},
	/** 짚은 자리가 없었는데 끝에 찾은 물체의 수. 1곳부터 ${MOST}곳까지 모두 더했다 */
	saved: ${saved},
	/** 남긴 상자의 ${100 * WANT}% 가 맞도록 문턱(conf)을 맞추었을 때 찾은 비율. by 는 사람, 공, 강아지, 가방, 나무, 골대. Faster R-CNN 은 자리 ${SOME}곳 */
	some: ${SOME}, want: ${WANT},
	even: {
		pictures: ${ALL}, things: ${sum(more)},
		yolo: ${JSON.stringify(out.even.yolo)},
		faster: ${JSON.stringify(out.even.faster)},
		/** 그림마다 놓친 물체와 틀린 상자를 더해 견주었을 때, 그 방법이 더 적은 그림의 수와 같은 그림의 수 */
		duel: ${JSON.stringify(duel)}
	},
	/** 곱셈의 수: 특징 뽑기, YOLO 의 머리, 자리 고르기, 자리 하나 다시 보기 */
	cost: ${JSON.stringify(out.cost)}
} as const;
`);
for (const k of [1, 5, 8, 12, 24, 50, 100]) console.log(String(k).padStart(3), '짚음', out.reach[k - 1], '찾음', out.found[k - 1], '틀림', out.wrong[k - 1], '배경', out.empty[k - 1]);
console.log('물체', things, kinds, '짚지 않고 찾음', saved, '| 3,000장', sum(more), more, '\n', JSON.stringify(out.even), duel, out.cost);
