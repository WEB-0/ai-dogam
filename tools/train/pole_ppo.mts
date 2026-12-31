/* PPO 편의 그래프와 글에 쓰는 숫자를 센다. 화면과 똑같은 algo.ts 로 묶는 폭, 되풀이 횟수, 학습률마다 수레 100대(씨앗 1–100)를 150판씩 가르친다. 액터-크리틱 편도 같은 자로 잰다. 몇 분 걸린다.

     node tools/train/pole_ppo.mts src/sims/ppo/measured.ts
     node tools/train/pole_ppo.mts --records src/sims/ppo/records.ts      ‘스무 대씩의 기록’에 그리는 수레가 판마다 버틴 시간(반 분)
     node tools/train/pole_ppo.mts --rounds      PyTorch 로 따로 짠 것(pole_ppo_ref.py)에 넘길 판들을 적는다. 배우기 전의 θ 와 짝의 예상, 걸음마다의 0.1초 뒤 기울기와 민 쪽, 넘어져서 끝났는지 */
import fs from 'node:fs';
import { ActorCritic, BETAS, USUAL as SAME } from '../../src/sims/a2c/algo.ts';
import { ALPHA, broke, nameOf, OFTEN, Ppo, RATES, SIZE, TIMES, TOTAL, USUAL, WIDTHS, type Rule } from '../../src/sims/ppo/algo.ts';
import { learned } from '../../src/sims/reinforce/algo.ts';
import { pack } from '../../src/worlds/cartpole/crew.ts';
import { lean, walk } from '../../src/worlds/cartpole/curve.ts';

if (process.argv[2] === '--rounds') {
	const study = (seed: number, eps: number, times: number, alpha: number, n: number) => { const p = new Ppo(seed, { eps, times, alpha }), rounds = Array.from({ length: n }, () => { const h = [...p.curve.h], v = [...p.critic.v]; while (!p.go()); const r = p.save().round!, s = walk(r).s; return { h, v, u: s.map(lean), a: [...r.push], fell: Math.abs(s.at(-1)![2]) > Math.PI / 15 }; }); return { seed, eps: eps < Infinity ? eps : null, times, alpha, rounds }; };
	process.stdout.write(JSON.stringify([study(14, WIDTHS[USUAL], TIMES[OFTEN], ALPHA, 40), study(14, Infinity, TIMES[OFTEN], ALPHA, 56), study(3, 0.05, 10, 0.3, 30)]));
	process.exit(0);
}

if (process.argv[2] === '--records') {
	/* 막대로 고를 수 있는 설정 모두와, 학습률을 키운 해 보기의 둘 */
	const rules: Rule[] = [...TIMES.flatMap((times) => (times === 1 ? [Infinity] : WIDTHS).map((eps) => ({ eps, times, alpha: ALPHA }))), ...[WIDTHS[USUAL], Infinity].map((eps) => ({ eps, times: TIMES[OFTEN], alpha: RATES[RATES.length - 1] }))];
	const lines = rules.map((r) => `\t'${nameOf(r)}': '${pack(Array.from({ length: SIZE }, (_, i) => { const p = new Ppo(i + 1, r); while (p.out.length < TOTAL) p.go(); return p.out; }), TOTAL)}'`);
	fs.writeFileSync(process.argv[3], `/* tools/train/pole_ppo.mts --records 가 만든 파일. 수레 ${SIZE}대(씨앗 1–${SIZE})가 ${TOTAL}판을 배우며 판마다 버틴 걸음 수다. 이름은 ‘폭 되풀이 학습률’이고, 푸는 법은 worlds/cartpole/crew.ts 의 unpack 에 있다 */\nexport const RECORDS: Record<string, string> = {\n${lines.join(',\n')}\n};\n`);
	process.exit(0);
}

const CARTS = 100;
const mean = (a: readonly number[]) => a.reduce((x, y) => x + y, 0) / a.length;
const at = (v: number[], q: number) => [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(q * v.length))];
function count(make: (seed: number) => { go(): boolean; readonly out: readonly number[] }) {
	const outs = Array.from({ length: CARTS }, (_, i) => { const p = make(i + 1); while (p.out.length < TOTAL) p.go(); return p.out; }), when = outs.map((o) => learned(o) || Infinity), some = when.filter((w) => w < Infinity), end = outs.map((o) => mean(o.slice(-10)));
	const q = (v: number) => { const x = at(when, v); return x < Infinity ? x : 0; }, miss = outs.flatMap((o, i) => (when[i] < TOTAL - 20 ? [mean(o.slice(when[i]).map((t) => (t < 9.99 ? 100 : 0)))] : []));
	return { learned: some.length, when: [q(0.1), q(0.5), q(0.9)], broke: outs.filter((o) => broke(o)).length, up: end.filter((t) => t >= 5).length, miss: Math.round(mean(miss)), low: +at(end, 0.1).toFixed(1) };
}
const say = (o: object) => `{ ${Object.entries(o).map(([k, v]) => `${k}: ${Array.isArray(v) ? `[${v.join(', ')}]` : v}`).join(', ')} }`;
const memo = new Map<string, ReturnType<typeof count>>(), ppo = (r: Rule) => { const key = JSON.stringify([r.eps, r.times, r.alpha ?? ALPHA].map(String)); let m = memo.get(key); if (!m) { memo.set(key, (m = count((s) => new Ppo(s, r)))); console.log(key, say(m)); } return m; };
const line = (o: object) => '\t' + say(o), list = (a: string[]) => a.join(',\n');
const once = count((s) => new ActorCritic(s, BETAS[SAME])); console.log('a2c', say(once));
const widths = WIDTHS.map((eps) => line({ eps, ...ppo({ eps, times: TIMES[OFTEN] }) }));
const often = [...TIMES, 100], tied = often.map((times) => line({ times, ...ppo({ eps: WIDTHS[USUAL], times }) })), loose = often.map((times) => line({ times, ...ppo({ eps: Infinity, times }) }));
const [fast, wild] = [WIDTHS[USUAL], Infinity].map((eps) => RATES.map((alpha) => line({ alpha, ...ppo({ eps, times: TIMES[OFTEN], alpha }) })));
fs.writeFileSync(process.argv[2], `/* tools/train/pole_ppo.mts 가 만든 파일. 수레 ${CARTS}대씩을 ${TOTAL}판씩 가르쳐 센 값이다.
   learned 다섯 판을 내리 10초 버틴 적이 있는 수레, when 은 10%, 50%, 90%가 그렇게 되기까지 걸린 판(못 하면 0), broke 는 그렇게 배운 뒤에 최근 열 판의 평균이 5초 밑으로 떨어진 적이 있는 수레
   up 끝에 막대를 세우는(최근 열 판 평균 5초 넘는) 수레, miss 배운 뒤에도 10초를 못 버틴 판의 %, low 는 끝의 최근 열 판 평균의 아래 10% 자리(초) */
export const CARTS = ${CARTS}, ROUNDS = ${TOTAL};
/** 액터-크리틱 편(걸음마다 한 번) */
export const ONCE = ${say(once)};
/** 되풀이 ${TIMES[OFTEN]}번, 묶는 폭마다 */
export const WIDE = [
${list(widths)}
];
/** 되풀이 횟수마다: 폭 ${WIDTHS[USUAL]}로 묶었을 때와 묶지 않았을 때 */
export const TIED = [
${list(tied)}
];
export const LOOSE = [
${list(loose)}
];
/** 되풀이 ${TIMES[OFTEN]}번, 학습률마다: 폭 ${WIDTHS[USUAL]}로 묶었을 때와 묶지 않았을 때 */
export const FAST = [
${list(fast)}
];
export const WILD = [
${list(wild)}
];
`);
