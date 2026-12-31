/* 연합 학습 편의 그래프에 쓸 평균. 화면과 똑같은 algo.ts 로, 어떤 숫자끼리 짝이 되고 어떤 사진이 어느 전화기로 가는지를 씨앗마다 바꾸어 스무 바퀴씩 돌린다.
   node tools/train/federated_runs.mts > src/sims/federated/runs.ts   (코어 하나로 4분쯤) */
import { train8 } from '../../src/worlds/digits/train8.ts';
import { digits8 } from '../../src/worlds/digits/digits8.ts';
import { rng } from '../../src/kit/rng.ts';
import { album, blank, blend, deal, grade, KINDS, learn, ROUNDS, STEPS, total } from '../../src/sims/federated/algo.ts';

const TIMES = Number(process.argv[2] ?? 30), T = train8(), train = album(T), test = album(digits8()), r1 = (v: number) => Math.round(v * 10) / 10;
const all = T.labels.map((_, i) => i);
/** 씨앗마다 숫자 짝과 사진의 차례를 섞어 나눈다 */
function mixed(kinds: number, seed: number): number[][] {
	const r = rng(seed), order = r.shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]), turn = r.shuffle(all);
	return deal(turn.map((i) => T.labels[i]), kinds, order).map((ids) => ids.map((i) => turn[i]));
}
function run(parts: readonly number[][], steps: number): { first: number; last: number } {
	let w = blank(), first = 0;
	for (let r = 1; r <= ROUNDS; r++) { w = blend(parts.map((ids) => learn(w.slice(), train, ids, steps)), parts.map((p) => p.length)); if (r === 1) first = total(grade(w, test)) / 10; }
	return { first, last: total(grade(w, test)) / 10 };
}
const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
const first: number[][] = [], last: number[][] = [], spread: number[][][] = [], pool: number[] = [], wins: number[] = [];
for (const steps of STEPS) pool.push(total(grade(learn(blank(), train, all, steps * ROUNDS), test)) / 10);
const got = KINDS.map((kinds) => STEPS.map((steps) => Array.from({ length: TIMES }, (_, s) => { const v = run(mixed(kinds, s + 1), steps); if (process.stderr.isTTY) process.stderr.write('.'); return v; })));
KINDS.forEach((_, i) => { first.push(STEPS.map((_, j) => r1(mean(got[i][j].map((v) => v.first))))); last.push(STEPS.map((_, j) => r1(mean(got[i][j].map((v) => v.last))))); spread.push(STEPS.map((_, j) => { const a = got[i][j].map((v) => v.last); return [r1(Math.min(...a)), r1(Math.max(...a))]; })); });
STEPS.forEach((_, j) => wins.push(got[KINDS.length - 1][j].filter((v, s) => v.last < got[0][j][s].last).length));
console.log(`/* tools/train/federated_runs.mts 가 만든 파일. 숫자 짝과 사진 나누기를 바꾸어 ${TIMES}번 되풀이한 결과. 줄은 KINDS(10, 8, 6, 4, 2가지), 칸은 STEPS 의 차례이고 값은 시험 그림 1,000장에서 맞힌 비율(%) */
export const TIMES = ${TIMES};
/** 스무 바퀴 뒤 평균 낸 모델 */
export const LAST = ${JSON.stringify(last)};
/** 그 가운데 가장 낮은 것과 가장 높은 것 */
export const SPREAD = ${JSON.stringify(spread)};
/** 첫 바퀴에 평균 낸 모델 */
export const FIRST = ${JSON.stringify(first)};
/** 같은 걸음 수만큼 한곳에 모아 배운 모델 */
export const POOLED = ${JSON.stringify(pool.map(r1))};
/** 두 가지씩 나눈 쪽이 골고루 나눈 쪽보다 덜 맞힌 횟수 */
export const WORSE = ${JSON.stringify(wins)};`);
