/* 모방 학습 식 옆 그래프의 숫자를 만든다: 운을 바꿔 여러 번 되풀이한 평균. 결과를 src/sims/imitation/average.ts 에 옮긴다.
   node tools/train/imitation_rates.mts 1 180   (오래 걸리니 나누어 돌리고 평균한다) */
import { ARMS, MOST, School } from '../../src/sims/imitation/algo.ts';
import { near } from '../../src/sims/imitation/road.ts';
const [a, b] = process.argv.slice(2).map(Number), n = b - a + 1, zero = () => Object.fromEntries(ARMS.map((k) => [k, [0, 0, 0, 0, 0, 0]])), far = zero(), back = zero(), full = zero(); let off = 0;
for (let s = a; s <= b; s++) { const S = new School(s).all(); for (const k of ARMS) S.grades[k].forEach((g, i) => { far[k][i] += (g.trip.out < 0 ? MOST : g.trip.out) / n; back[k][i] += g.back / n; full[k][i] += g.trip.lost ? 0 : 1; }); for (const r of S.grades.windy[5].runs) off = Math.max(off, ...r.path.map((c) => Math.abs(near(c.x, c.y).off))); }
const round = (o: Record<string, number[]>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.map((x) => +x.toFixed(1))]));
console.log(JSON.stringify({ n, far: round(far), back: round(back), full, '바람 부는 날 가장 벗어난 거리': +off.toFixed(2) }));
