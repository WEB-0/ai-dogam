/*
  123번 LIME 의 재료를 만든다. 브라우저에서 쓰는 것과 똑같은 코드로 그리고 나눈다.
    node --experimental-transform-types tools/train/lime_data.mts <자료 폴더>        (뒤에 cuts 를 붙이면 3번만)
    python tools/train/lime_lawn.py <자료 폴더>
  1. 나 모델이 배울 그림 (치우침: 강아지가 있으면 잔디밭, 없으면 모래밭이나 흙밭). 8×8 칸 평균으로 줄여 적는다
  2. 시험 그림 두 벌: 같은 치우침(near)과 짝을 뒤집은 것(flip). 가 모델(운동장 모델의 ‘강아지가 있는가’)의 답도 함께 적는다
  3. 화면에 쓰는 그림 세 장의 조각 (src/sims/lime/cuts.json). 화면에서 계산하면 휴대전화에서 0.3초를 넘기기 때문이다
*/
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { buildScene, makeScene, type Scene } from '../../src/worlds/scene/scene.ts';
import { PICTURES, spec } from '../../src/sims/lime/pictures.ts';
import { shrink8 } from '../../src/sims/lime/lawn.ts';
import { pack, slicer } from '../../src/sims/lime/slices.ts';

const [, , dir, only] = process.argv;
if (!dir) throw new Error('자료 폴더를 적어 주세요');
mkdirSync(dir, { recursive: true });
/* 모델이 부르는 .json 을 node 가 읽게 한다 */
registerHooks({ load: (u, c, next) => (u.endsWith('.json') && u.includes('/src/') ? { format: 'module', shortCircuit: true, source: 'export default ' + readFileSync(new URL(u), 'utf8') } : next(u, c)) });

/** 번호가 짝수면 강아지를 넣는다. 자리가 없어 못 넣은 그림은 강아지 없는 그림이 된다 */
function picture(seed: number, flip: boolean): { scene: Scene; dog: boolean } {
	const s = makeScene(seed, { dogs: seed % 2 ? 1 : 0 }).spec, dog = s.items.some((x) => x.cls === 'dog');
	const grounds = dog !== flip ? [1, 3] : [0, 2];
	return { scene: buildScene({ ...s, bg: { ...s.bg, ground: grounds[(seed >> 1) & 1] } }), dog };
}
async function write(name: string, from: number, n: number, flip: boolean, score: boolean) {
	const y = new Uint8Array(n), x = new Float32Array(n * 192), a = new Float32Array(n);
	const m = score ? await (await import('../../src/worlds/scene/model.ts')).loadScene(['present']) : null;
	for (let i = 0; i < n; i++) {
		const { scene, dog } = picture(from + i, flip);
		y[i] = +dog; x.set(shrink8(scene.img), i * 192);
		if (m) a[i] = m.present(m.backbone(scene.img)).probs[2];
	}
	writeFileSync(`${dir}/${name}.y`, y); writeFileSync(`${dir}/${name}.x`, Buffer.from(x.buffer)); if (m) writeFileSync(`${dir}/${name}.a`, Buffer.from(a.buffer));
	console.log(name, n, '장, 강아지', y.reduce((s, v) => s + v, 0));
}
writeFileSync(`${dir}/img.bin`, Buffer.from(buildScene(spec('lawn')).img.buffer));
const cuts = Object.fromEntries(PICTURES.map((p) => [p.key, pack(slicer(buildScene(spec(p.key)).img), 40)]));
writeFileSync(new URL('../../src/sims/lime/cuts.json', import.meta.url), JSON.stringify(cuts));
console.log('조각', Object.values(cuts).map((c) => JSON.stringify(c).length));
if (only !== 'cuts') { await write('learn', 700001, 2400, false, false); await write('near', 800001, 500, false, true); await write('flip', 800001, 500, true, true); }
