/*
  흐린 덩어리로 집과 나무 모형을 미리 학습해 둔다. 브라우저에서 학습할 때와 같은 코드(src/sims/gaussian-splatting/fit.ts)를 쓴다.
    node --experimental-transform-types tools/train/space_splat.mjs <중간 결과를 둘 폴더> [고치는 횟수=5000]
  사진 32장으로 배운 것과 4장으로 배운 것을 덩어리 10, 100, 1,000, 4,000개로 하나씩, 모두 여덟 벌 만든다.
  만드는 것: src/sims/gaussian-splatting/blobs.json. 벌마다 자리는 16비트, 나머지는 8비트로 줄인다(#kit/nn.ts 의 unpack 이 읽는 꼴).
  이미 배운 벌은 중간 결과 폴더에서 읽어 다시 쓰고, 끝에서 줄인 값으로 찍지 않은 자리 24곳을 재어 적는다.
*/
import fs from 'node:fs';
import { rng } from '../../src/kit/rng.ts';
import { differ, psnr } from '../../src/worlds/space/compare.ts';
import { orbit } from '../../src/worlds/space/camera.ts';
import { SPOTS, UNSEEN } from '../../src/worlds/space/photos.ts';
import { photo, photograph } from '../../src/worlds/space/scene.ts';
import { COUNTS, read, shot } from '../../src/sims/gaussian-splatting/algo.ts';
import { Fit, PLAN, scatter } from '../../src/sims/gaussian-splatting/fit.ts';
import { MH, MW, NUMS } from '../../src/sims/gaussian-splatting/splat.ts';

const [dir, steps = 5000] = process.argv.slice(2);
if (!dir) throw new Error('중간 결과를 둘 폴더를 적어 주세요');
fs.mkdirSync(dir, { recursive: true });
/** 숫자들을 가장 큰 값에 맞추어 8비트나 16비트 정수로 줄인다. tools/train/export_weights.py 의 pack 과 같다 */
function pack(a, shape, bits) {
	const top = bits === 8 ? 127 : 32767, scale = a.reduce((m, v) => Math.max(m, Math.abs(v)), 0) / top || 1, I = bits === 8 ? Int8Array : Int16Array;
	return { shape, bits, scale, data: Buffer.from(I.from(a, (v) => Math.round(v / scale)).buffer).toString('base64') };
}
const pick = (b, from, to, move = 0) => { const n = b.length / NUMS, o = []; for (let i = 0; i < n; i++) for (let c = from; c < to; c++) o.push(b[NUMS * i + c] + move); return o; };

const cams = SPOTS.map((p) => ({ cam: orbit(p), w: MW, h: MH, rgb: photograph(orbit(p), MW, MH, 4) }));
const real = UNSEEN.map((p) => photo(p, MW, MH, 4).data), mean = (f) => UNSEEN.reduce((s, p, i) => s + f(p, i), 0) / UNSEEN.length, packs = {};
for (const few of [32, 4]) for (const n of COUNTS) {
	const file = `${dir}/${few}-${n}-${steps}.f64`;
	if (!fs.existsSync(file)) {
		const r = rng(1), fit = new Fit(scatter(n, r), cams.slice(0, few), r, { ...PLAN, steps: +steps }), t = Date.now();
		while (fit.at < steps) fit.step();
		fs.writeFileSync(file, Buffer.from(fit.b.buffer));
		console.log(`사진 ${few}장, 덩어리 ${n}개: ${((Date.now() - t) / 1000).toFixed(0)}초, 옮긴 덩어리 ${fit.moved}`);
	}
	const raw = fs.readFileSync(file), b = new Float64Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
	/* 방향 네 숫자는 길이를 1로 맞춘다 */
	for (let k = 6; k < b.length; k += NUMS) { const l = Math.hypot(b[k], b[k + 1], b[k + 2], b[k + 3]); for (let c = 0; c < 4; c++) b[k + c] /= l; }
	const p = (packs[`${few}-${n}`] = { p: pack(pick(b, 0, 3), [n, 3], 16), s: pack(pick(b, 3, 6, 3), [n, 3], 8), q: pack(pick(b, 6, 10), [n, 4], 8), c: pack(pick(b, 10, 13, -0.5), [n, 3], 8), o: pack(pick(b, 13, 14), [n], 8) });
	const tell = (v) => `${mean((q, i) => psnr(shot(v, q).data, real[i])).toFixed(2)} dB, 다른 곳 ${(100 * mean((q, i) => differ(shot(v, q).data, real[i]).share)).toFixed(1)}%`;
	console.log(`사진 ${few}장, 덩어리 ${n}개 │ 찍지 않은 자리 24곳: ${tell(b)} │ 줄인 뒤 ${tell(read(p))}`);
}
const out = new URL('../../src/sims/gaussian-splatting/blobs.json', import.meta.url);
fs.writeFileSync(out, JSON.stringify(packs));
console.log(out.pathname, (fs.statSync(out).size / 1024).toFixed(0), 'KB');
