/*
  초해상도 편의 번호판 결과를 잰다. 화면과 같은 코드로 번호판을 그리고, 줄이고, 되살리고, 읽는다.
      node tools/train/srcnn_rates.mts [장수] > 보고,  끝에 src/sims/srcnn/measured.ts 를 쓴다
  net  신경망이 되살린 번호판을 열 숫자의 모양과 견주어 읽었을 때 틀린 숫자의 비율
  best 숫자의 모양, 자리, 밝기를 모두 아는 채로 작은 사진을 바로 읽었을 때 (열 숫자를 하나씩 넣어 줄여 보고 차이가 가장 작은 것).
       잡음이 정규분포이므로 이보다 덜 틀리게 읽는 방법은 없다
*/
import fs from 'node:fs';
import { rng } from '../../src/kit/rng.ts';
import { grow, mse, netsOf, psnr, read, run, SCALES, shrink } from '../../src/sims/srcnn/algo.ts';
import { anyPlate, BLACK, COUNT, drawPlate, H, ink, LEFT, NOISE, PAPER, TOP, W } from '../../src/sims/srcnn/plate.ts';
import { resize } from '../../src/worlds/change/resize.ts';

const root = new URL('../../src/sims/srcnn/', import.meta.url), nets = netsOf(JSON.parse(fs.readFileSync(new URL('weights.json', root), 'utf8')));
const N = Number(process.argv[2] ?? 1000), net: number[] = [], best: number[] = [], spoilt: number[] = [], says: string[] = [];
for (const s of SCALES) {
	const r = rng(91), mix = new Map<string, number>(), hist = new Array(COUNT + 1).fill(0);
	const mark = LEFT.map((l) => Array.from({ length: 10 }, (_, d) => { const m = new Float32Array(W * H); ink(d, l, TOP, m); return resize(m.map((v) => v * (BLACK - PAPER)), W, H, W / s, H / s); }));
	let a = 0, b = 0, base = 0, got = 0;
	for (let k = 0; k < N; k++) {
		const digits = anyPlate(r), y = drawPlate(digits), small = shrink({ w: W, h: H, y }, s, NOISE, 5000 + k), blur = grow(small, W, H), out = run(nets.plate[s], blur, W, H), clean = resize(y, W, H, W / s, H / s);
		const said = read(out), bad = said.filter((d, i) => d !== digits[i]).length;
		a += bad; hist[bad]++; base += psnr(mse(blur, y, W, H)); got += psnr(mse(out, y, W, H));
		said.forEach((d, i) => { if (d !== digits[i]) mix.set(`${digits[i]}→${d}`, (mix.get(`${digits[i]}→${d}`) ?? 0) + 1); });
		digits.forEach((t, i) => {
			let pick = -1, least = Infinity;
			for (let d = 0; d < 10; d++) { let e = 0; for (let j = 0; j < clean.length; j++) e += (clean[j] + mark[i][d][j] - mark[i][t][j] - small.y[j]) ** 2; if (e < least) { least = e; pick = d; } }
			if (pick !== t) b++;
		});
	}
	net.push(+(a / N / COUNT).toFixed(4)); best.push(+(b / N / COUNT).toFixed(4)); spoilt.push(+(1 - hist[0] / N).toFixed(3));
	says.push(`${s}배  신경망 ${(a / N / COUNT * 100).toFixed(1)}%  바로 읽기 ${(b / N / COUNT * 100).toFixed(1)}%  판마다 틀린 수(0…7) ${hist.join('/')}  보간 ${(base / N).toFixed(2)} 신경망 ${(got / N).toFixed(2)} dB\n     자주 바뀐 숫자 ${[...mix].sort((x, y) => y[1] - x[1]).slice(0, 14).map(([k, v]) => k + ' ' + v).join(', ')}`);
}
console.log(says.join('\n'));
if (N >= 1000) fs.writeFileSync(new URL('measured.ts', root), `/* tools/train/srcnn_rates.mts 가 잰 값. 번호판 ${N}장(숫자 ${N * COUNT}개)을 배율 2, 3, 4 로 줄였다가 되살려 읽었다 */
export const PLATES = ${N};
/** 틀린 숫자의 비율. net 신경망이 되살린 것을 읽기, best 숫자의 모양과 자리를 모두 아는 채 작은 사진을 바로 읽기 */
export const MISREAD = { net: [${net.join(', ')}], best: [${best.join(', ')}] };
/** 숫자가 하나라도 틀린 번호판의 비율 */
export const SPOILT = [${spoilt.join(', ')}];
`);
