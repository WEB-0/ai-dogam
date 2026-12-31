/* 정책 경사 편의 막대그래프와 글에 쓰는 숫자를 센다. 화면과 똑같은 algo.ts 로 크기마다 수레 100대(씨앗 1–100)를 400판씩 가르친다. 1분이면 끝난다.
   씨앗 1001–1100 으로 다시 세면 크기마다 up 0 70 63 41 31, stuck 0 3 16 33 58 이다. 그래프 밑의 ‘열 대 안팎씩 달라지지만 크게 고칠수록 많이 굳는다’는 이 둘을 견준 말이다

     node tools/train/pole_reinforce.mts src/sims/reinforce/measured.ts */
import fs from 'node:fs';
import { ALPHAS, learned, Reinforce } from '../../src/sims/reinforce/algo.ts';
import { Crew } from '../../src/worlds/cartpole/crew.ts';

const CARTS = 100, TOTAL = 400;
const rows = ALPHAS.map((alpha) => {
	const crew = new Crew(CARTS, TOTAL, (i) => new Reinforce(i + 1, alpha)); crew.work(Infinity);
	const L = crew.look(TOTAL), count = (f: string) => L.filter((c) => c.fate === f).length;
	/* 다섯 판을 내리 10초 버티기까지 걸린 판 수의 가운데 값. 끝내 못 한 수레는 맨 뒤로 친다 */
	const when = Array.from({ length: CARTS }, (_, i) => { const p = new Reinforce(i + 1, alpha); while (p.out.length < TOTAL) p.go(); return learned(p.out) || Infinity; }).sort((a, b) => a - b);
	const half = when[CARTS / 2];
	return `	{ alpha: ${alpha}, up: ${count('up')}, stuck: ${count('stuck')}, learned: ${when.filter((x) => x < Infinity).length}, half: ${half < Infinity ? half : 0} }`;
});
fs.writeFileSync(process.argv[2], `/* tools/train/pole_reinforce.mts 가 만든 파일. 고치는 크기마다 수레 ${CARTS}대를 ${TOTAL}판씩 가르쳐 센 값이다.
   up 세운 수레, stuck 굳은 수레(뜻은 worlds/cartpole/crew.ts), learned 다섯 판을 내리 10초 버틴 적이 있는 수레, half 절반이 그렇게 되기까지 걸린 판 수(절반이 못 하면 0) */
export const CARTS = ${CARTS};
export const SIZES = [
${rows.join(',\n')}
];
`);
