/* SAC 편의 막대그래프와 글에 쓰는 숫자를 세고, 기록 그래프의 가는 선(스무 대씩)을 적는다. 화면과 똑같은 algo.ts 로 덤의 크기마다 수레 100대(씨앗 1–100)를 100판씩 가르친다. 1–2분 걸린다.

     node tools/train/pole_sac.mts src/sims/sac/measured.ts */
import fs from 'node:fs';
import { BONUS, LONG, run, Sac } from '../../src/sims/sac/algo.ts';
import { rng } from '../../src/kit/rng.ts';

const CARTS = 100, TOTAL = 100, SHOWN = 20;
const mean = (a: readonly number[]) => a.reduce((x, y) => x + y, 0) / a.length;
const logs: string[] = [], stood: string[] = [];
function count(alpha: number, first?: number) {
	const team = Array.from({ length: CARTS }, (_, i) => { const p = new Sac(i + 1, alpha, TOTAL, first); while (p.out.length < TOTAL) p.go(); return p; });
	const late = (p: Sac, n: number) => mean(p.up.slice(Math.max(0, n - 10), n)), end = team.map((p) => late(p, TOTAL)), when = team.map((p) => { for (let n = 10; n <= TOTAL; n++) if (late(p, n) >= LONG / 2) return n; return Infinity; }).sort((a, b) => a - b)[CARTS / 2 - 1];
	if (first === undefined) {
		logs.push(Buffer.from(team.slice(0, SHOWN).flatMap((p) => p.out.map((x) => Math.round(x)))).toString('base64'));
		stood.push(Array.from({ length: TOTAL }, (_, i) => team.slice(0, SHOWN).filter((p) => late(p, i + 1) >= LONG / 2).length.toString(36)).join(''));
	}
	const mid = team.map((p) => mean([1, 2, 3].map((k) => run(p, rng(900 + k), true).pts)));
	return { up: end.filter((t) => t >= LONG / 2).length, still: end.filter((t) => t < LONG / 20).length, score: Math.round(mean(team.map((p) => mean(p.out.slice(-10))))), middle: Math.round(mean(mid)), when: when < Infinity ? when : 0 };
}
const say = (o: object) => `{ ${Object.entries(o).map(([k, v]) => `${k}: ${v}`).join(', ')} }`;
const rows = BONUS.map((alpha) => { const m = say({ alpha, ...count(alpha) }); console.log(m); return '\t' + m; });
const hope = [0.8, 1, 1.1].map((first) => { const m = say({ first, none: count(0, first).up, usual: count(0.1, first).up }); console.log('첫 예상', m); return '\t' + m; });
fs.writeFileSync(process.argv[2], `/* tools/train/pole_sac.mts 가 만든 파일. 수레 ${CARTS}대씩을 ${TOTAL}판씩 가르쳐 센 값이다.
   up 마지막 열 판에서 막대를 평균 ${LONG / 2}초 넘게(판의 절반 넘게) 세운 수레, still 평균 ${LONG / 20}초도 못 세운 수레, score 마지막 열 판의 평균 점수, middle 다 배운 뒤 가운데 값으로만 밀었을 때의 평균 점수, when 절반이 막대를 세우게 되기까지 걸린 판(못 하면 0) */
export const CARTS = ${CARTS}, ROUNDS = ${TOTAL};
/** 덤의 크기마다 */
export const TEAMS = [
${rows.join(',\n')}
];
/** 짝의 첫 예상을 가만히 있을 때 받을 점수의 몇 배(first)로 두느냐에 따라 막대를 세우게 된 수레: 덤 없이(none), 덤 0.1(usual). 화면은 0.9배에서 시작한다 */
export const HOPE = [
${hope.join(',\n')}
];
/** 덤의 크기마다, 앞의 ${SHOWN}대(씨앗 1–${SHOWN})가 판마다 받은 점수. 수레 ${SHOWN} × 판 ${TOTAL}, 한 판이 한 바이트다 */
export const LOGS = [
${logs.map((q) => `\t'${q}'`).join(',\n')}
];
/** 덤의 크기마다, 그 ${SHOWN}대 가운데 최근 열 판에서 막대를 평균 ${LONG / 2}초 넘게 세운 수레가 몇 대인가. n 판을 마친 때(n = 1–${TOTAL})마다 한 글자(36진수) */
export const STOOD = [
${stood.map((q) => `\t'${q}'`).join(',\n')}
];
`);
