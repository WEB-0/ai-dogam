/*
  U-Net 쪽(src/sims/unet)에 싣는 숫자를 잰다. 화면에서 도는 것과 같은 코드를 배우지 않은 운동장 그림 600장에 돌려 src/sims/unet/rates.ts 를 만든다.
    길을 끊고 이은 네 모델이 종류마다 정답과 겹친 비율, 테두리에서의 거리마다 틀린 점의 비율
    raw   다 배운 모델에서 길만 끊었을 때 (다시 배우지 않음)
    wide  길 없이 가중치만 늘린 모델. 브라우저에는 싣지 않으므로 tests/unet.ref.json 에 파이썬이 적어 둔 값을 옮긴다
    again 먼저 있던 none 과 both 를 나머지 두 모델과 같은 방법으로 다시 배웠을 때. 이것도 파이썬이 잰 값이다
    whole 내려가는 길까지 풀어 놓고 똑같이 더 배웠을 때 (scene_unet.py --whole). 이것도 파이썬이 잰 값이다
  tools/train/scene_unet.py --export 가 같은 것을 PyTorch, SciPy, scikit-learn 으로 따로 재고, tests/unet.test.ts 가 둘을 견준다.

    node --experimental-transform-types tools/train/unet_rates.mts [600]
*/
import { register } from 'node:module';
import fs from 'node:fs';
register('data:text/javascript,' + encodeURIComponent(`export async function load(u, c, next) { if (!u.endsWith('.json')) return next(u, c); const { readFileSync } = await import('node:fs'), { fileURLToPath } = await import('node:url'); return { format: 'module', shortCircuit: true, source: 'export default ' + readFileSync(fileURLToPath(u), 'utf8') }; }`));
const { loadScene } = await import('../../src/worlds/scene/model.ts');
const { makeScene, SEG } = await import('../../src/worlds/scene/scene.ts');
const { answerOf, climb, edgeOf, gradeOf, knownOf, NEAR, readPaths, WAYS } = await import('../../src/sims/unet/algo.ts');
const paths = JSON.parse(fs.readFileSync('src/sims/unet/paths.json', 'utf8')), ref = JSON.parse(fs.readFileSync('tests/unet.ref.json', 'utf8'));
const N = Number(process.argv[2] ?? 600), FAR = 6, m = await loadScene(['unet']), W = { ...m.weights, ...readPaths(paths) };
const KEYS = [...WAYS, 'raw'] as const, sum = Object.fromEntries(KEYS.map((k) => [k, { hit: SEG.map(() => 0), all: SEG.map(() => 0), wrong: 0, near: 0, at: Array(FAR + 1).fill(0), deepWrong: 0, worse: 0, known: 0 }])), points = Array(FAR + 1).fill(0);
let deep = 0, things = 0;
for (let n = 1; n <= N; n++) {
	const s = makeScene(300000 + n), f = m.backbone(s.img), truth = s.seg(96), edge = edgeOf(truth), inst = s.inst(), left: Record<string, number> = {};
	for (const d of edge) if (d <= FAR) points[d]++;
	for (const k of KEYS) {
		const label = answerOf(climb(W, f, k === 'raw' ? 'none' : k, k === 'raw').prob).label, g = gradeOf(label, truth, edge), t = sum[k];
		g.hit.forEach((v, c) => { t.hit[c] += v; t.all[c] += g.all[c]; });
		t.wrong += g.wrong; t.near += g.near; t.deepWrong += g.deepWrong; left[k] = g.wrong; const known = knownOf(label, truth, inst, s.objects.length); t.known += known.filter(Boolean).length; if (k === 'none') { deep += g.deep; things += known.length; }
		label.forEach((v, i) => { if (v !== truth[i] && edge[i] <= FAR) t.at[edge[i]]++; });
	}
	for (const k of KEYS) if (left[k] >= left.none) sum[k].worse++;
}
const r = (v: number, d = 4) => Number(v.toFixed(d)), size = (names: string[]) => names.reduce((a, n) => a + W[n].w.length + W[n].b.length, 0);
const SIZES = { none: size(['n1', 'n2', 'n3']), mid: size(['mid0', 'mid1', 'mid2', 'mid3']), top: size(['top1', 'top2', 'top3']), both: size(['u0', 'u1', 'u2', 'u3']), raw: size(['u0', 'u1', 'u2', 'u3']) };
const rows = KEYS.map((k) => { const t = sum[k], by = t.hit.map((v, c) => v / t.all[c]); return `\t${k}: ${JSON.stringify({ weights: SIZES[k], all: r(by.reduce((a, b) => a + b, 0) / by.length), by: by.map((v) => r(v, 3)), wrong: r(t.wrong / N / 9216), near: r(t.near / t.wrong, 3), deep: r(t.deepWrong / deep, 5), edge: t.at.slice(1).map((v, i) => r(v / points[i + 1])), worse: t.worse, known: r(t.known / things, 3) })}`; });
fs.writeFileSync('src/sims/unet/rates.ts', `/* tools/train/unet_rates.mts 가 잰 값. 손으로 고치지 않는다. 배우지 않은 운동장 그림 ${N}장으로 쟀다
   weights 올라오는 길의 가중치 수 · all 여덟 종류의 겹친 비율(IoU)의 평균 · by 종류마다의 겹친 비율(SEG 의 차례) · wrong 틀린 점의 비율 · near 틀린 점 가운데 테두리에서 ${NEAR}화소 안에 있는 비율
   deep 테두리에서 5화소보다 멀리 있는 점 가운데 틀린 비율 · edge 테두리에서 1, 2, … ${FAR}화소 떨어진 점 가운데 틀린 비율 · worse 길을 모두 끊은 것보다 덜 틀리지 않은 그림의 수 · known 절반 넘는 점을 제 종류로 칠한 물체의 비율
   none 모두 끊음 · mid 아래쪽 길만 · top 위쪽 길만 · both 모두 이음 · raw 다 배운 뒤 길만 끊음 · wide 길 없이 가중치만 늘림 · again 모두 끊음과 모두 이음을 나머지 둘과 같은 방법으로 다시 배웠을 때의 all · whole 셋을 내려가는 길까지 풀어 놓고 똑같이 더 배웠을 때의 all */
export const RATES = {
\tpictures: ${N}, things: ${things},
${rows.join(',\n')},
\twide: ${JSON.stringify({ weights: ref.models.wide.weights, all: ref.models.wide.miou })},
\tagain: ${JSON.stringify({ none: ref.models.none2.miou, both: ref.models.both2.miou })},
\twhole: ${JSON.stringify({ none: ref.whole.none.miou, wide: ref.whole.wide.miou, both: ref.whole.both.miou })}
} as const;
`);
console.log(fs.readFileSync('src/sims/unet/rates.ts', 'utf8'));
