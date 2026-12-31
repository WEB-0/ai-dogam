/* DQN 편의 막대그래프와 글에 쓰는 숫자를 센다. 화면과 똑같은 algo.ts 로 설정마다 수레 40대(씨앗 1–40)를 150판씩 가르친다. 한가한 컴퓨터에서 5분쯤 걸린다.

     node tools/train/pole_dqn.mts src/sims/dqn/measured.ts [판마다 버틴 시간을 남길 파일.json] */
import fs from 'node:fs';
import { crashes, Dqn, Grid, KEEPS, learned } from '../../src/sims/dqn/algo.ts';

const CARTS = 40, TOTAL = 150, LAST = 50, CELLS = [12, 24, 40, 4];
const [to, raw] = process.argv.slice(2), all: Record<string, number[][]> = {};
const teach = (p: Dqn | Grid) => { while (p.out.length < TOTAL) p.go(); return p.out.map((x) => Math.round(x * 100) / 100); };
const count = (V: number[][]) => ({
	last: Math.round((10 * V.reduce((s, v) => s + v.slice(-LAST).reduce((a, b) => a + b, 0), 0)) / (V.length * LAST)) / 10,
	learned: V.filter((v) => learned(v)).length, crashed: V.filter((v) => crashes(v).length).length
});
for (const [name, make] of [
	...[...KEEPS].sort((a, b) => (a === 15000 ? -1 : b === 15000 ? 1 : a - b)).map((keep) => [`keep ${keep}`, (s: number) => new Dqn(s, { keep })] as const),
	/* 걸음마다 사본을 새로 베끼면 사본이 없는 것과 같다 */
	['copy 1', (s: number) => new Dqn(s, { copy: 1 })] as const,
	...CELLS.map((n) => [`cells ${n}`, (s: number) => new Grid(s, n)] as const)
]) {
	all[name] = Array.from({ length: CARTS }, (_, i) => teach(make(i + 1)));
	console.error(name, JSON.stringify(count(all[name])));
	if (raw) fs.writeFileSync(raw, JSON.stringify(all));
}
/** 처음으로 다섯 판을 내리 10초 버틴 판의 평균 */
const first = (V: number[][]) => { const w = V.map((v) => learned(v)).filter(Boolean); return Math.round((10 * w.reduce((a, b) => a + b, 0)) / w.length) / 10; };
const row = (key: string, n: number) => { const c = count(all[`${key} ${n}`]); return `	{ ${key}: ${n}, last: ${c.last}, learned: ${c.learned}, crashed: ${c.crashed} }`; };
fs.writeFileSync(to, `/* tools/train/pole_dqn.mts 가 만든 파일. 설정마다 수레 ${CARTS}대를 ${TOTAL}판씩 가르쳐 센 값이다.
   last 마지막 ${LAST}판에서 버틴 시간의 평균(초), learned 다섯 판을 내리 10초 버틴 적이 있는 수레, crashed 그 뒤에 무너진(세 판을 내리 2초도 못 버틴) 수레 */
export const CARTS = ${CARTS}, LAST = ${LAST};
export const MEMORY = [
${KEEPS.map((k) => row('keep', k)).join(',\n')}
];
export const TABLE = [
${[...CELLS].sort((a, b) => a - b).map((n) => row('cells', n)).join(',\n')}
];
/** 5분치를 기억할 때, 목표를 내는 사본을 둔 신경망과 두지 않은 신경망. first 는 처음으로 다섯 판을 내리 10초 버틴 판의 평균 */
export const COPIED = { with: { first: ${first(all[`keep ${KEEPS.at(-1)}`])}, learned: ${count(all[`keep ${KEEPS.at(-1)}`]).learned} }, without: { first: ${first(all['copy 1'])}, learned: ${count(all['copy 1']).learned} } };
`);
