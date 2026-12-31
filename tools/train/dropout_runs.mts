/* 드롭아웃 편의 그래프에 쓸 평균. 화면과 똑같은 algo.ts 를 씨앗 40개, 끄는 비율 열 가지로 끝까지 돌린다.
   node tools/train/dropout_runs.mts > src/sims/dropout/runs.ts   (코어 하나로 15초쯤) */
import { finish, newGap, scatter, seenGap } from '../../src/sims/dropout/algo.ts';
const SEEDS = 40, r3 = (v: number) => Math.round(v * 1000) / 1000, avg = (a: number[]) => a.reduce((p, q) => p + q, 0) / a.length;
const seen: number[][] = [], fresh: number[][] = [];
for (let i = 0; i < 10; i++) { seen.push([]); fresh.push([]); for (let s = 1; s <= SEEDS; s++) { const n = finish(s, i / 10); seen[i].push(seenGap(n, scatter(1000 + s))); fresh[i].push(newGap(n)); } }
console.log(`/* tools/train/dropout_runs.mts 가 만든 파일. 점 묶음 ${SEEDS}개로 저마다 끝까지 배운 결과. 차례는 끄는 비율 0, 10, … 90% */
export const TIMES = ${SEEDS};
/** 배운 점에서 평균 틀린 만큼 */
export const SEEN = ${JSON.stringify(seen.map((a) => r3(avg(a))))};
/** 처음 보는 자리에서 평균 틀린 만큼 */
export const FRESH = ${JSON.stringify(fresh.map((a) => r3(avg(a))))};
/** 모두 켜고 배운 것보다 처음 보는 자리에서 덜 틀린 횟수 */
export const WINS = ${JSON.stringify(fresh.map((a) => a.filter((v, k) => v < fresh[0][k]).length))};`);
