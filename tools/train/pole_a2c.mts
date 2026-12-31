/* 액터-크리틱 편의 막대그래프와 글에 쓰는 숫자를 센다. 화면과 똑같은 algo.ts 로, 짝 없이(앞 편의 정책 경사, 막대를 세운 수레가 가장 많았던 크기 0.03) 그리고 짝이 배우는 크기마다 수레 100대(씨앗 1–100)를 400판씩 가르친다. 5분이면 끝난다.

     node tools/train/pole_a2c.mts src/sims/a2c/measured.ts
     node tools/train/pole_a2c.mts --records src/sims/a2c/records.ts      ‘스무 대씩의 기록’에 그리는 수레가 판마다 버틴 시간(10초) */
import fs from 'node:fs';
import { ActorCritic, BETAS, LONE, SIZE, TOTAL } from '../../src/sims/a2c/algo.ts';
import { learned, Reinforce } from '../../src/sims/reinforce/algo.ts';
import { pack, type Learner } from '../../src/worlds/cartpole/crew.ts';
import { KNOTS } from '../../src/worlds/cartpole/curve.ts';

if (process.argv[2] === '--records') {
	const all = (make: (seed: number) => Learner) => `'${pack(Array.from({ length: SIZE }, (_, i) => { const p = make(i + 1); while (p.out.length < TOTAL) p.go(); return p.out; }), TOTAL)}'`;
	fs.writeFileSync(process.argv[3], `/* tools/train/pole_a2c.mts --records 가 만든 파일. 수레 ${SIZE}대(씨앗 1–${SIZE})가 ${TOTAL}판을 배우며 판마다 버틴 걸음 수다. SINGLE 은 짝 없이, PAIRED 는 짝이 배우는 크기(BETAS)마다. 푸는 법은 worlds/cartpole/crew.ts 의 unpack 에 있다 */
export const SINGLE = ${all((s) => new Reinforce(s, LONE))};
export const PAIRED = [
${BETAS.map((b) => `\t${all((s) => new ActorCritic(s, b))}`).join(',\n')}
];
`);
	process.exit(0);
}

const CARTS = 100, EARLY = 30, WHEN = [50, 100, 200, 400];
const mean = (a: readonly number[]) => a.reduce((x, y) => x + y, 0) / a.length;
const at = (v: number[], q: number) => [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(q * v.length))];
/** 막대가 기우는 쪽으로 미는 곡선이 되려면 왼쪽 매듭은 내려가고 오른쪽 매듭은 올라가야 한다 */
const WAY = KNOTS.map((k) => (Math.abs(k) === 4 || Math.abs(k) === 8 ? Math.sign(k) : 0));

function count(make: (seed: number) => Learner) {
	const when: number[] = [], miss: number[] = [], mid: number[][] = []; let right = 0, moved = 0;
	for (let i = 1; i <= CARTS; i++) {
		const p = make(i); let was = p.curve.h.slice();
		while (p.out.length < TOTAL) if (p.go() && p.out.length <= EARLY) { const h = p.curve.h; WAY.forEach((w, k) => { const d = (h[k] - was[k]) * w; if (d) { moved++; if (d > 0) right++; } }); was = h.slice(); }
		const w = learned(p.out); when.push(w || Infinity); mid.push(WHEN.map((n) => mean(p.out.slice(n - 10, n))));
		if (w && w <= TOTAL - 50) miss.push(mean(p.out.slice(w).map((t) => (t < 9.99 ? 100 : 0))));
	}
	const some = when.filter((x) => x < Infinity), q = (v: number) => { const x = at(when, v); return x < Infinity ? x : 0; }, ends = (v: number) => WHEN.map((_, k) => +at(mid.map((m) => m[k]), v).toFixed(1));
	return { up: mid.filter((m) => m[3] >= 5).length, learned: some.length, first: some.length ? Math.min(...some) : 0, last: some.length ? Math.max(...some) : 0, when: [q(0.1), q(0.5), q(0.9)], miss: miss.length ? Math.round(mean(miss)) : 0, right: Math.round((100 * right) / moved), low: ends(0.1), high: ends(0.9) };
}
const say = (o: object) => `{ ${Object.entries(o).map(([k, v]) => `${k}: ${Array.isArray(v) ? `[${v.join(', ')}]` : v}`).join(', ')} }`;
const lone = count((s) => new Reinforce(s, LONE)), rows = BETAS.map((beta) => ({ beta, ...count((s) => new ActorCritic(s, beta)) }));
fs.writeFileSync(process.argv[2], `/* tools/train/pole_a2c.mts 가 만든 파일. 수레 ${CARTS}대씩을 ${TOTAL}판씩 가르쳐 센 값이다. ALONE 은 짝 없이, PAIRS 는 짝이 배우는 크기마다.
   up 끝에 막대를 세우는(최근 열 판 평균 5초 넘는) 수레. learned 다섯 판을 내리 10초 버틴 적이 있는 수레, first 와 last 는 그 가운데 가장 먼저와 가장 나중에 그렇게 된 판, when 은 10%, 50%, 90%가 그렇게 되기까지 걸린 판(못 하면 0)
   miss 그렇게 된 뒤에도 10초를 못 버틴 판의 %. right 처음 ${EARLY}판에서 곡선의 매듭(±4도, ±8도)이 옳은 쪽으로 움직인 %. low 와 high 는 ${WHEN.join(', ')}판째에 최근 열 판을 버틴 시간의 아래 10%와 위 10% 자리(초) */
export const CARTS = ${CARTS}, EARLY = ${EARLY};
export const ALONE = ${say(lone)};
export const PAIRS = [
${rows.map((r) => '\t' + say(r)).join(',\n')}
];
`);
