/*
  Grad-CAM 쪽(src/sims/grad-cam)에 적은 비율을 잰다. 모델이 배우지 않은 운동장 그림(시드 900001부터 500장)에서 맞힌 ‘있다’(0.5보다 큰 답)마다
    on    지도가 가장 짙은 화소가 그 물건의 상자 안(둘레 2화소까지)에 있는가
    dark  지도를 가장 많이 덮게 놓은 가리개로 가렸을 때의 확률
    any   같은 가리개를 아무 데나 놓았을 때의 확률
  를 세어 src/sims/grad-cam/rates.ts 를 만든다. tests/grad-cam.test.ts 가 앞의 40장을 다시 세어 견준다.

    node --experimental-transform-types tools/train/gradcam_rates.mts [첫 시드 앞자리]     다른 앞자리를 주면 파일을 쓰지 않고 재기만 한다
*/
import { register } from 'node:module';
import { writeFileSync } from 'node:fs';
register('data:text/javascript,' + encodeURIComponent(`export async function load(u, c, next) { if (!u.endsWith('.json')) return next(u, c); const { readFileSync } = await import('node:fs'), { fileURLToPath } = await import('node:url'); return { format: 'module', shortCircuit: true, source: 'export default ' + readFileSync(fileURLToPath(u), 'utf8') }; }`));
const { loadScene } = await import('../../src/worlds/scene/model.ts');
const { count, PICTURES, FEW, FROM } = await import('../../src/sims/grad-cam/count.ts');
const from = Number(process.argv[2] ?? FROM), m = await loadScene(['present']), few = count(m, from, FEW), all = count(m, from, PICTURES);
console.log(JSON.stringify(all), all.map((r) => (r.on / r.right).toFixed(3)).join(' '));
if (from === FROM) writeFileSync(new URL('../../src/sims/grad-cam/rates.ts', import.meta.url), `/* tools/train/gradcam_rates.mts 가 만든 파일. 물건 여섯 가지(CLASSES 의 차례)마다 맞힌 답의 수와, 확률의 합 */\nexport interface Rate { right: number; on: number; before: number; dark: number; any: number }\nexport const RATES: readonly Rate[] = ${JSON.stringify(all)};\n/** 앞의 ${FEW}장만 센 것. 시험이 다시 세어 견준다 */\nexport const FIRST: readonly Rate[] = ${JSON.stringify(few)};\n`);
