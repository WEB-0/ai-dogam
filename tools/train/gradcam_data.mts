/* 122번 Grad-CAM 의 그림 세 장을 화소로 적는다(기준값을 만드는 gradcam_ref.py 가 읽는다).
     node --experimental-transform-types tools/train/gradcam_data.mts <자료 폴더> */
import { mkdirSync, writeFileSync } from 'node:fs';
import { PICTURES, scene } from '../../src/sims/grad-cam/pictures.ts';

const dir = process.argv[2];
if (!dir) throw new Error('자료 폴더를 적어 주세요');
mkdirSync(dir, { recursive: true });
for (const p of PICTURES) writeFileSync(`${dir}/${p.key}.bin`, Buffer.from(scene(p.key).img.buffer));
