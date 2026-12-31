/*
  알파제로 편의 그래프와 글에 쓰는 숫자를 잰다. 화면에 싣는(줄인) 가중치로, 브라우저와 같은 코드를 돌린다.
    node --experimental-transform-types tools/train/boardgame_rates.mts   → src/sims/alphazero/measured.ts
  시험 판은 아무렇게나 두어 만든 1,000개. 둘 곳에 따라 결과가 갈리는 판만 골랐고, 정답은 끝까지 읽어 구한다. 신경망은 이 정답을 본 적이 없다.
*/
import { writeFileSync } from 'node:fs';
import { rng } from '../../src/kit/rng.ts';
import { exam, selfPlay, SETTING } from './boardgame.mts';
import { LAST, NETS, search, top } from '../../src/sims/alphazero/algo.ts';
import { EMPTY, ended, moves, play, type Pos } from '../../src/worlds/boardgame/four.ts';
import { inputs, look } from '../../src/worlds/boardgame/net.ts';
import { Guided } from '../../src/worlds/boardgame/puct.ts';
import { Uct } from '../../src/worlds/boardgame/uct.ts';

const BOARDS = 1000, TRIES = 100, SEEDS = 5, list = exam(BOARDS, 2024), pc = (v: number) => Math.round((1000 * v) / BOARDS) / 10;
/** 가장 많이 시험한 가지만 따라갔을 때 몇 수 앞까지 가는가 */
const trunk = (t: Guided) => { let d = 0, i = 0; for (;;) { let b = 0; for (let j = t.kid[i]; j && t.up[j] === i; j++) if (t.visits[j] && (!b || t.visits[j] > t.visits[b])) b = j; if (!b) return d; i = b; d++; } };
const first: number[] = [], after: number[] = [], depth: number[] = [];
for (let g = 0; g <= LAST; g++) {
	let f = 0, s = 0, d = 0;
	for (const { p, right } of list) {
		const o = [0, 0, 0, 0, 0]; look(NETS[g], p, o); if (right.includes(top(o))) f++;
		const t = search(g, p, TRIES); if (right.includes(t.pick())) s++; d += trunk(t);
	}
	first.push(pc(f)); after.push(pc(s)); depth.push(Math.round((10 * d) / BOARDS) / 10);
	console.log(g, first[g], after[g], depth[g]);
}
const loose = Object.fromEntries([100, 1000, 3000].map((n) => { let s = 0; for (let k = 0; k < SEEDS; k++) list.forEach(({ p, right }, i) => { if (right.includes(new Uct(p, 1 + i + k * BOARDS, n).run(n).pick())) s++; }); return [n, pc(s / SEEDS)]; }));
const rate = (g: number, n: number) => pc(list.filter(({ p, right }) => right.includes(search(g, p, n).pick())).length);
const slow = rate(0, 800), quick = rate(LAST, 10);
/** 독자가 빈 판에서 먼저 둘 때, g 세대가 n번씩 탐색하며 응수하면 독자가 이기는 길이 모두 몇 가지인가. 독자의 모든 수를 따라가 본다 */
export function ways(g: number, n: number): number {
	const net = { ...NETS[g], memo: new Map<number, Float32Array>() }, seen = new Map<number, number>();
	const go = (p: Pos): number => {
		const key = p.me + (p.me | p.op), old = seen.get(key); if (old !== undefined) return old;
		let sum = 0;
		for (const c of moves(p)) {
			const a = play(p, c), e = ended(a);
			if (e !== null) { if (e < 0) sum++; continue; }
			const q = play(a, new Guided(net, a, n).run(n).pick()); if (ended(q) === null) sum += go(q);
		}
		seen.set(key, sum); return sum;
	};
	return go(EMPTY);
}
const paths = [ways(0, TRIES), ways(LAST, TRIES)];
/* 마지막 세대 바로 앞의 다섯 세대에게 배울 때처럼 500판씩 더 두게 하고, 시험 판이 거기에 몇 번 나왔는지(좌우를 뒤집은 판도 센다)로 나누어 마지막 세대의 첫 느낌을 잰다 */
const met = new Map<string, number>(), name = (p: Pos) => { const x = new Int8Array(20); return x.slice(0, inputs(p, x)).join(); };
for (let g = LAST - 5; g < LAST; g++) {
	const net = { ...NETS[g], memo: new Map<number, Float32Array>() }, r = rng(900 + g);
	for (let i = 0; i < 500; i++) for (const q of selfPlay(net, r, { ...SETTING, sims: TRIES, warm: 10, open: 6 })) { const k = q.x.join(); met.set(k, (met.get(k) ?? 0) + 1); }
}
const hit = (some: typeof list) => Math.round((1000 * some.filter(({ p, right }) => { const o = [0, 0, 0, 0, 0]; look(NETS[LAST], p, o); return right.includes(top(o)); }).length) / some.length) / 10;
const never = list.filter((q) => !met.has(name(q.p))), often = list.filter((q) => (met.get(name(q.p)) ?? 0) >= 5), rare = [hit(never), hit(often)];
console.log('한 번도 안 나온 판', never.length, '다섯 번 이상', often.length, rare, '글에 쓰는 판이 나온 횟수', ['101233', '323340', '142440', '030303'].map((s) => met.get(name([...s].reduce((p, c) => play(p, +c), EMPTY))) ?? 0));
const luck = pc(list.reduce((s, q) => s + q.right.length / moves(q.p).length, 0));
console.log(loose, luck, slow, quick, paths);
writeFileSync('src/sims/alphazero/measured.ts', `/* tools/train/boardgame_rates.mts 가 만든 파일. 아무렇게나 두어 만든 판 ${BOARDS}개(둘 곳에 따라 결과가 갈리는 판)에서 정답인 열을 고른 비율(%)이다. 정답은 끝까지 읽어 구했다.
   FIRST 첫 느낌만으로, AFTER ${TRIES}번 탐색한 뒤 (0세대부터 차례로). LOOSE 아무렇게나 끝까지 두어 보는 몬테카를로 트리 탐색을 그 횟수만큼 했을 때(운을 ${SEEDS}번 바꾼 평균). LUCK 아무 열이나 찍을 때
   SLOW 0세대로 800번, QUICK 마지막 세대로 10번 탐색했을 때. WAYS 빈 판에서 독자가 먼저 둘 때 독자가 이기는 길의 수 [0세대, 마지막 세대] (기계는 ${TRIES}번 탐색, 독자의 모든 수를 따라가 셌다)
   DEPTH 가장 많이 시험한 가지만 따라가면 평균 몇 수 앞까지 읽었는가
   RARE 마지막 세대의 첫 느낌이, 혼자 2,500판을 더 두게 했을 때 [한 번도 나오지 않은 판에서, 다섯 번 이상 나온 판에서] 맞힌 비율 */
export const BOARDS = ${BOARDS}, TRIES = ${TRIES};
export const FIRST = [${first.join(', ')}];
export const AFTER = [${after.join(', ')}];
export const LOOSE = { ${Object.entries(loose).map(([n, v]) => `${n}: ${v}`).join(', ')} };
export const LUCK = ${luck}, SLOW = ${slow}, QUICK = ${quick};
export const WAYS = [${paths.join(', ')}];
export const DEPTH = [${depth.join(', ')}];
export const RARE = [${rare.join(', ')}];
`);
