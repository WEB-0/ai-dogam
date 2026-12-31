/*
  가까이서 본 운동장 그림(src/worlds/pull/snaps.ts)과 거기에 붙인 문장을 만들어 .npy 로 내보낸다. 화면에서 쓰는 것과 똑같은 코드로 그린다.
    node --experimental-transform-types --no-warnings tools/train/clip_data.mjs <폴더> <이름> <첫 시드> <장 수> [red | pair]
    node --experimental-transform-types --no-warnings tools/train/clip_data.mjs <폴더> gallery          화면의 그림 24장과, 화면에 나올 수 있는 문장 전부
      snaps-<이름>-img.npy   n×48×48×3, 0…255 (96×96 그림을 네 화소씩 평균 낸 것. 모델이 보는 그림이다)
      snaps-<이름>-cap.npy   n×24×24, 그림마다 문장 24개의 조각 번호. 0 은 빈칸
      snaps-<이름>.json      그림마다의 정답 (tell 의 결과)
  시드: 화면 1…99999, 학습 100001~, 시험 300001~, 배운 적 없는 짝 400001~. red 는 빨간 가방만, pair 는 골대 앞의 강아지만 그린다.
*/
import { mkdirSync, writeFileSync } from 'node:fs';
import { rng } from '../../src/kit/rng.ts';
import { small } from '../../src/worlds/pull/eye.ts';
import { caption, compose, encode, snap, tell } from '../../src/worlds/pull/snaps.ts';
import { sentences, specs } from '../../src/sims/clip/algo.ts';
import { buildScene } from '../../src/worlds/scene/scene.ts';

const [, , dir, name, from, count, kind = ''] = process.argv, shown = name === 'gallery' ? specs() : null, n = shown?.length ?? +count, SIDE = 48, CAPS = 24, LONG = 24;
mkdirSync(dir, { recursive: true });
function npy(file, data, shape) {
	let head = `{'descr': '|u1', 'fortran_order': False, 'shape': (${shape.join(', ')},), }`;
	head += ' '.repeat((64 - ((10 + head.length + 1) % 64)) % 64) + '\n';
	const h = Buffer.alloc(10); h.write('\x93NUMPY', 0, 'latin1'); h[6] = 1; h.writeUInt16LE(head.length, 8);
	writeFileSync(file, Buffer.concat([h, Buffer.from(head, 'latin1'), Buffer.from(data.buffer)]));
}
/** 배우는 그림에 없는 짝을 일부러 넣은 그림 */
function odd(seed) {
	const r = rng(seed * 7 + 1), more = [[], [{ thing: '공' }], [{ thing: '나무' }], [{ thing: '사람' }]];
	return compose(kind === 'red' ? [{ thing: '가방', color: '빨간' }, ...r.pick([...more, [{ thing: '강아지' }], [{ thing: '골대' }]])] : [{ thing: '강아지', how: r.pick(['서 있는', '달리는', '앉은']) }, { thing: '골대' }, ...r.pick([[], [], more[1]])], seed);
}
const img = new Uint8Array(n * SIDE * SIDE * 3), cap = new Uint8Array(n * CAPS * LONG), told = [];
for (let i = 0; i < n; i++) {
	const spec = shown?.[i] ?? (kind ? odd(+from + i) : snap(+from + i)), { seed } = spec, what = tell(spec), r = rng(seed * 13 + 5), v = small(buildScene(spec).img);
	for (let k = 0; k < v.length; k++) img[i * v.length + k] = Math.round(v[k] * 255);
	for (let c = 0; c < CAPS; c++) { const ids = encode(caption(what, r)); if (ids.length > LONG) throw new Error('문장이 너무 길다: ' + ids.length); cap.set(ids, (i * CAPS + c) * LONG); }
	told.push(what.map((g) => ({ ...g, x: Math.round(g.x * 100) / 100 })));
}
npy(`${dir}/snaps-${name}-img.npy`, img, [n, SIDE, SIDE, 3]); npy(`${dir}/snaps-${name}-cap.npy`, cap, [n, CAPS, LONG]); writeFileSync(`${dir}/snaps-${name}.json`, JSON.stringify(told));
if (shown) writeFileSync(`${dir}/sentences.json`, JSON.stringify(sentences()));
console.log(name, n, '장');
