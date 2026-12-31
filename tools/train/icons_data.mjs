/* 작은 그림과 괴물 얼굴을 학습용 npy 로 뽑는다.  node tools/train/icons_data.mjs 나갈폴더 [그림 수=26400] [괴물 수=24000]
   rgb.npy [N,64,64,3] 0…255, line.npy [N,64,64] 0…255, word.npy [N,3] (물건, 색, 배경), monster.npy, monster_attr.npy
   배우지 않게 뺀 글 12가지(UNSEEN)는 넣지 않는다. */
import fs from 'node:fs';
import path from 'node:path';
import { draft, draw, isUnseen } from '../../src/worlds/icons/icons.ts';
import { drawMonster, monster } from '../../src/worlds/icons/monsters.ts';
import { rng } from '../../src/kit/rng.ts';

const [out, n1 = '26400', n2 = '24000'] = process.argv.slice(2), N = Number(n1), M = Number(n2), S = 64;
fs.mkdirSync(out, { recursive: true });
function open(name, shape, type = '|u1') {
	const f = fs.openSync(path.join(out, name), 'w'), h = `{'descr': '${type}', 'fortran_order': False, 'shape': (${shape.join(', ')},), }`, pad = 64 - ((10 + h.length + 1) % 64), len = h.length + pad + 1, b = Buffer.alloc(10);
	b.write('\x93NUMPY', 0, 'latin1'); b[6] = 1; b[7] = 0; b.writeUInt16LE(len, 8);
	fs.writeSync(f, Buffer.concat([b, Buffer.from(h + ' '.repeat(pad) + '\n', 'latin1')]));
	return (a) => fs.writeSync(f, new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
}
const bytes = (a) => Uint8Array.from(a, (v) => Math.max(0, Math.min(255, Math.round(v * 255))));
if (N) {
	const r = rng(20211220), rgb = open('rgb.npy', [N, S, S, 3]), line = open('line.npy', [N, S, S]), word = open('word.npy', [N, 3]);
	for (let i = 0; i < N; ) { const p = draft(r); if (isUnseen(p)) continue; const g = draw(p, S); rgb(bytes(g.rgb)); line(bytes(g.line)); word(Uint8Array.of(p.kind, p.color, p.place)); if (++i % 4000 === 0) console.log('그림', i); }
}
if (M) {
	const r = rng(20181212), rgb = open('monster.npy', [M, S, S, 3]), attr = open('monster_attr.npy', [M, 14], '<f4');
	for (let i = 0; i < M; ) { const p = monster(r); rgb(bytes(drawMonster(p, S).rgb)); attr(Float32Array.of(p.w, p.h, p.m, p.taper, p.tilt, p.x, p.turn, p.top, p.eyes, p.mouth, p.skin, p.back, p.mark, p.pale ? 1 : 0)); if (++i % 4000 === 0) console.log('괴물', i); }
}
