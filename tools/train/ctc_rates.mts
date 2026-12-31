/*
  CTC 쪽의 그래프 아래에 적은 숫자를 센다. 녹음 24개(세 사람, 여덟 낱말)를 화면에서처럼 0.36초로 자르고, 잡음을 말소리의 0.25배에서 2배까지 여덟 단계로 씨앗을 바꿔 열 번씩 섞어
  칸마다 1등인 글자만 고른 글과, 같은 글이 되는 길을 모두 더해 점수가 가장 큰 글이 맞았는지 센다. src/sims/ctc/rates.json 을 만든다.

    node --experimental-transform-types tools/train/ctc_rates.mts
*/
import { register } from 'node:module';
import fs from 'node:fs';
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, next) { try { return await next(s, c); } catch (e) { if (/^\\.\\.?\\//.test(s) && !/\\.\\w+$/.test(s)) return next(s + '.ts', c); throw e; } }
export async function load(u, c, next) { if (!u.endsWith('.json')) return next(u, c); const { readFileSync } = await import('node:fs'), { fileURLToPath } = await import('node:url'); return { format: 'module', shortCircuit: true, source: 'export default ' + readFileSync(fileURLToPath(u), 'utf8') }; }`), import.meta.url);
const { count } = await import('../../src/sims/ctc/count.ts');
const seeds = Array.from({ length: 10 }, (_, i) => i + 1), t0 = Date.now(), r = await count(seeds);
console.log(r, `${((Date.now() - t0) / 1000).toFixed(0)}초`);
fs.writeFileSync(new URL('../../src/sims/ctc/rates.json', import.meta.url), JSON.stringify(r) + '\n');
