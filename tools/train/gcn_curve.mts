/* GCN(src/sims/gcn)의 층 수별 성적. 화면에 미리 계산해 싣는 숫자를 만든다.
     node --experimental-strip-types tools/train/gcn_curve.mts [씨앗 수] > curve.txt
   씨앗은 1부터. 다 돌리는 데 10분쯤 걸린다. */
import { KARATE, KARATE_EDGES } from '../../src/data/karate.ts';
import { neighbors } from '../../src/worlds/karate/graph.ts';
import { rewire } from '../../src/sims/louvain/algo.ts';
import { fit, tally } from '../../src/sims/gcn/algo.ts';
const runs = Number(process.argv[2] ?? 100), side = KARATE.map((m) => m.side), near = neighbors(34, KARATE_EDGES), S = Array.from({ length: runs }, (_, i) => i + 1);
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length, at = (v: number[], q: number) => [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(q * v.length))];
const say = (tag: string, T: { right: number; wrong: number; blank: number }[]) => { const r = T.map((t) => t.right); console.log(tag, JSON.stringify([+mean(r).toFixed(2), at(r, 0.1), at(r, 0.9)]), '가운데', at(r, 0.5), '틀림', mean(T.map((t) => t.wrong)).toFixed(2), '모름', mean(T.map((t) => t.blank)).toFixed(2), '모두 모름', T.filter((t) => t.blank === 32).length); };
for (const L of [2, 3]) say(`이름표 17·26, 층 ${L}`, S.map((s) => tally(fit(near, L, [16, 25], side, s).answers(), side, [16, 25])));
say('상대를 뒤섞은 연결망, 층 2', S.map((s) => tally(fit(neighbors(34, rewire(34, KARATE_EDGES, s)), 2, [0, 33], side, s).answers(), side, [0, 33])));
for (const L of [0, 1, 2, 3, 4, 5, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 28, 32]) say(`층 ${L}`, S.map((s) => tally(fit(near, L, [0, 33], side, s).answers(), side, [0, 33])));
console.log('섞지 않고 층 32: 사범과 회장을 구별한 횟수', S.filter((s) => { const p = fit(near, 32, [0, 33], side, s, false).answers(); return p[0] < 0.1 && p[33] > 0.9; }).length, '/', runs);
