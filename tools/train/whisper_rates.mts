/*
  Whisper 쪽의 그래프에 쓸 숫자를 센다. 녹음 24개(세 사람, 여덟 낱말)에 잡음을 말소리의 0.25배에서 3배까지 열두 단계로, 씨앗을 바꿔 열 번씩 섞어
  듣고 이어 쓰는 모델과 CTC 모델이 쓴 글이 맞았는지, 배운 다른 낱말인지, 깨진 글인지, 비었는지 센다. src/sims/whisper/rates.json 을 만든다.

    node --experimental-transform-types tools/train/whisper_rates.mts
*/
import { register } from 'node:module';
import fs from 'node:fs';
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, next) { try { return await next(s, c); } catch (e) { if (/^\\.\\.?\\//.test(s) && !/\\.\\w+$/.test(s)) return next(s + '.ts', c); throw e; } }
export async function load(u, c, next) { if (!u.endsWith('.json')) return next(u, c); const { readFileSync } = await import('node:fs'), { fileURLToPath } = await import('node:url'); return { format: 'module', shortCircuit: true, source: 'export default ' + readFileSync(fileURLToPath(u), 'utf8') }; }`), import.meta.url);
const { count } = await import('../../src/sims/whisper/count.ts');
const t0 = Date.now(), r = await count(Array.from({ length: 10 }, (_, i) => i + 1), [1, 2, 3]);
console.log(r, `${((Date.now() - t0) / 1000).toFixed(0)}초`);
fs.writeFileSync(new URL('../../src/sims/whisper/rates.json', import.meta.url), JSON.stringify(r) + '\n');
