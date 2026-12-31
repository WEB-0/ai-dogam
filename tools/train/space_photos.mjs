/*
  NeRF 가 배울 사진을 찍어 .npy 로 내보낸다. 브라우저에서 ‘실제 모습’을 그리는 코드(src/worlds/space/scene.ts)를 그대로 쓴다.
    node tools/train/space_photos.mjs <내보낼 폴더>
  all_rgb.npy [32, H, W, 3] 와 front_rgb.npy [16, …], 시험용 unseen_rgb.npy [24, …]. *_cam.npy 는 사진마다 [e, r, u, f] 열두 숫자.
*/
import { mkdirSync, writeFileSync } from 'node:fs';
import { orbit } from '../../src/worlds/space/camera.ts';
import { FRONT, SPOTS, UNSEEN } from '../../src/worlds/space/photos.ts';
import { photograph } from '../../src/worlds/space/scene.ts';

const dir = process.argv[2];
if (!dir) throw new Error('내보낼 폴더를 적어 주세요');
mkdirSync(dir, { recursive: true });
export const W = 100, H = 80;
function npy(file, data, shape) {
	let head = `{'descr': '<f4', 'fortran_order': False, 'shape': (${shape.join(', ')},), }`;
	head += ' '.repeat((64 - ((10 + head.length + 1) % 64)) % 64) + '\n';
	const h = Buffer.alloc(10); h.write('\x93NUMPY', 0, 'latin1'); h[6] = 1; h[7] = 0; h.writeUInt16LE(head.length, 8);
	writeFileSync(file, Buffer.concat([h, Buffer.from(head, 'latin1'), Buffer.from(data.buffer, data.byteOffset, data.byteLength)]));
}
for (const [name, poses] of [['all', SPOTS], ['front', FRONT], ['unseen', UNSEEN]]) {
	const rgb = new Float32Array(poses.length * W * H * 3), cam = new Float32Array(poses.length * 12);
	poses.forEach((p, i) => { const c = orbit(p); rgb.set(photograph(c, W, H, 4), i * W * H * 3); cam.set([...c.e, ...c.r, ...c.u, ...c.f], i * 12); });
	npy(`${dir}/${name}_rgb.npy`, rgb, [poses.length, H, W, 3]);
	npy(`${dir}/${name}_cam.npy`, cam, [poses.length, 12]);
	console.log(name, poses.length, '장');
}
