/*
  초해상도 편의 번호판 그림을 만든다. 화면이 쓰는 코드(src/sims/srcnn/plate.ts)로 그대로 그린다.
      node tools/train/srcnn_plates.mts <장수> <씨앗> <만들 파일.u8>
  만드는 파일: 번호판마다 밝기(0…255) 72×24개. 곁의 .json 에 숫자와 어긋난 정도를 적는다.
*/
import fs from 'node:fs';
import { rng } from '../../src/kit/rng.ts';
import { anyPlate, drawPlate, H, W } from '../../src/sims/srcnn/plate.ts';

const [n, seed, file] = [Number(process.argv[2]), Number(process.argv[3]), process.argv[4]], r = rng(seed), out = new Uint8Array(n * W * H), about = [];
for (let i = 0; i < n; i++) { const p = anyPlate(r); out.set(drawPlate(p).map((v) => Math.round(v * 255)), i * W * H); about.push([...p.digits, +p.dx.toFixed(5), +p.dy.toFixed(5), +p.paper.toFixed(5), +p.black.toFixed(5), +p.body.toFixed(5)]); }
fs.writeFileSync(file, out); fs.writeFileSync(file.replace(/\.u8$/, '.json'), JSON.stringify(about));
