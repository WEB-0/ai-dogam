/* NMF 편의 처음 조각과 그래프 값을 만든다.  node tools/train/nmf.mts
   화면과 똑같은 코드(src/sims/nmf)를 돌려 src/sims/nmf/start.ts 를 쓴다. 기준값(tests/nmf.ref.json)은 tools/train/nmf_ref.py 가 만든다. */
import fs from 'node:fs';
const root = new URL('../../', import.meta.url).pathname, file = root + 'src/sims/nmf/start.ts';
if (!fs.existsSync(file)) fs.writeFileSync(file, "export const START = '';\n");
const { learned, sheets, noise } = await import('../../src/sims/nmf/data.ts'), { miss, pieces } = await import('../../src/sims/nmf/algo.ts');
const P = pieces(learned(16, true)), start = Buffer.from(P.flatMap((p) => Array.from(p, (v) => Math.round(v * 255)))).toString('base64');
const line = (plus: boolean) => [2, 4, 6, 8, 12, 16, 20, 24, 28, 32].map((r) => [r, Number((miss(sheets(), learned(r, plus)) * 100).toFixed(2))]);
fs.writeFileSync(file, `/* tools/train/nmf.mts 가 만든 파일. 글씨 200장을 100번 고쳐 배운 결과다. 화면의 코드로 다시 셈하면 똑같이 나온다 (tests/nmf.test.ts) */
/** 더하기만 써서 배운 조각 16개. 칸마다 1바이트(0…255) */
export const START = '${start}';
/** 조각의 수와, 글씨 200장이 칸마다 어긋난 정도(%) */
export const PLUS = ${JSON.stringify(line(true))} as const;
export const BOTH = ${JSON.stringify(line(false))} as const;
`);
if (process.argv[2]) { const s = noise(16); fs.writeFileSync(process.argv[2], JSON.stringify({ A: [...s.A], Q: [...s.Q], n: sheets().n, m: sheets().m, at: [...sheets().at], cell: [...sheets().cell], ink: [...sheets().ink] })); }
