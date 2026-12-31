/*
  운동장 그림 학습 자료를 만들어 .npy 로 내보낸다. 브라우저에서 쓰는 것과 똑같은 코드(src/worlds/scene/scene.ts)로 그린다.
    node tools/train/scene_data.mjs <내보낼 폴더> [학습 장 수=6000] [검증=400] [시험=600] [crowd]
  화면에서 쓰는 작은 시드(1…99999)는 학습에 쓰지 않는다: 학습 100001~, 검증 200001~, 시험 300001~
  끝에 crowd 를 붙이면 사람 둘이나 셋이 바짝 겹쳐 선 그림만 만든다 (scene_mask.py 가 쓴다): 학습 400001~, 검증 500001~, 시험 600001~
*/
import { mkdirSync, writeFileSync } from 'node:fs';
import { CLASSES, makeScene, SIZE } from '../../src/worlds/scene/scene.ts';

const [, , dir, a = '6000', b = '400', c = '600', kind = ''] = process.argv;
if (!dir) throw new Error('내보낼 폴더를 적어 주세요');
mkdirSync(dir, { recursive: true });
/** 물체는 한 장에 많아야 M 개 */
const M = 16, S2 = SIZE * SIZE;
function npy(file, data, shape) {
	const type = { Uint8Array: '|u1', Float32Array: '<f4' }[data.constructor.name];
	let head = `{'descr': '${type}', 'fortran_order': False, 'shape': (${shape.join(', ')},), }`;
	head += ' '.repeat((64 - ((10 + head.length + 1) % 64)) % 64) + '\n';
	const h = Buffer.alloc(10); h.write('\x93NUMPY', 0, 'latin1'); h[6] = 1; h[7] = 0; h.writeUInt16LE(head.length, 8);
	writeFileSync(file, Buffer.concat([h, Buffer.from(head, 'latin1'), Buffer.from(data.buffer, data.byteOffset, data.byteLength)]));
}
for (const [name, n, base] of [['train', +a, kind === 'crowd' ? 400000 : 100000], ['val', +b, kind === 'crowd' ? 500000 : 200000], ['test', +c, kind === 'crowd' ? 600000 : 300000]]) {
	const img = new Uint8Array(n * S2 * 3), seg = new Uint8Array(n * S2), inst = new Uint8Array(n * S2), part = new Uint8Array(n * S2), obj = new Float32Array(n * M * 12).fill(-1), kp = new Float32Array(n * M * 14 * 3), cnt = new Uint8Array(n), t0 = Date.now();
	for (let i = 0; i < n; i++) {
		const s = makeScene(base + 1 + i, kind === 'crowd' ? { crowd: true, people: 2 + (i % 2) } : {}), id = s.inst(), k = s.plate.n / SIZE, v = new Int32Array(8);
		if (s.objects.length > M) throw new Error('물체가 너무 많습니다');
		for (let p = 0; p < S2 * 3; p++) img[i * S2 * 3 + p] = Math.round(s.img[p] * 255);
		seg.set(s.seg(), i * S2); inst.set(id, i * S2);
		/* 부분 번호 + 1: 그 화소를 차지한 물체 안에서 가장 많은 부분 */
		for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
			const o = id[y * SIZE + x] - 1; if (o < 0) continue;
			v.fill(0); let m = 0;
			for (let q = 0; q < k * k; q++) { const at = (y * k + Math.floor(q / k)) * s.plate.n + x * k + (q % k); if (s.plate.top[at] === o) { const e = s.plate.part[at]; if (++v[e] > v[m]) m = e; } }
			part[i * S2 + y * SIZE + x] = m + 1;
		}
		cnt[i] = s.objects.length;
		s.objects.forEach((o, j) => {
			obj.set([CLASSES.indexOf(o.cls), ...o.box, ...o.full, o.visible, o.group, o.z], (i * M + j) * 12);
			o.keypoints?.forEach((q, e) => kp.set([q.x, q.y, q.v], ((i * M + j) * 14 + e) * 3));
		});
	}
	npy(`${dir}/${name}_img.npy`, img, [n, SIZE, SIZE, 3]); npy(`${dir}/${name}_seg.npy`, seg, [n, SIZE, SIZE]); npy(`${dir}/${name}_inst.npy`, inst, [n, SIZE, SIZE]); npy(`${dir}/${name}_part.npy`, part, [n, SIZE, SIZE]);
	npy(`${dir}/${name}_obj.npy`, obj, [n, M, 12]); npy(`${dir}/${name}_kp.npy`, kp, [n, M, 14, 3]); npy(`${dir}/${name}_cnt.npy`, cnt, [n]);
	console.log(name, n, '장', ((Date.now() - t0) / 1000).toFixed(0) + '초');
}
