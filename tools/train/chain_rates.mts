/*
  배우지 않은 문제를 두 모델에게 풀게 해, 걸음 수와 뽑는 횟수마다 투표로 맞힌 비율을 센다 (trap 은 같은 문제에 상관없는 숫자가 든 문장을 끼웠을 때). 사고의 사슬 쪽의 그래프에 쓰는 src/sims/chain-of-thought/rates.json 을 만든다.
  화면에서 도는 것과 같은 코드와 가중치를 그대로 부른다. 문제 400개 × 걸음 수 다섯 × 40번씩이라 몇 분 걸린다.

    node --experimental-transform-types tools/train/chain_rates.mts [문제 수] [쓰지 않고 보기만: show]
*/
import { registerHooks } from 'node:module';
import fs from 'node:fs';
registerHooks({ resolve(s, c, next) { const r = next(s, c); if (r.url.endsWith('.json')) r.importAttributes = { type: 'json' }; return r; } });
const { unpack } = await import('../../src/kit/nn.ts'), { rng } = await import('../../src/kit/rng.ts'), { Gpt } = await import('../../src/worlds/story/model.ts');
const { NUM, distract, luck, miscount, problem, read, slip, value, votes, writer } = await import('../../src/sims/chain-of-thought/algo.ts');
type Work = import('../../src/sims/chain-of-thought/algo.ts').Work;

const N = +(process.argv[2] ?? 400), show = process.argv.includes('show'), K = 40, MOST = 30, SIM = new URL('../../src/sims/chain-of-thought/', import.meta.url);
const load = (name: string) => new Gpt(unpack(JSON.parse(fs.readFileSync(new URL(`${name}.json`, SIM), 'utf8'))), 4), model = { chain: load('chain'), direct: load('direct') };
const pct = (a: number, b: number) => +((a / Math.max(1, b)) * 100).toFixed(1), rates: Record<string, number[][]> = { chain: [], direct: [], trap: [] };
for (const trap of [false, true]) for (let steps = 1; steps <= 5; steps++) {
	const right = { chain: Array(MOST + 1).fill(0), direct: Array(MOST + 1).fill(0) }, seen = { follow: 0, edits: 0, clean: 0, all: 0, right: 0, badPath: 0, none: 0, mode: 0, hard: 0, count: 0, slips: 0, topWrong: 0, wrong: 0, use: 0 };
	for (let i = 0; i < N; i++) {
		const q = problem(rng(steps * 100000 + i), steps), p = trap ? distract(q, rng(i)) : q;
		for (const name of trap ? (['chain'] as const) : (['chain', 'direct'] as const)) {
			const on = writer(model[name], p.ids), works: Work[] = Array.from({ length: K }, (_, k) => read(on(luck(i, k)))), ans = works.map((w) => w.answer), r = rng(i + 1);
			for (let n = 1; n <= MOST; n++) for (let t = 0; t < 10; t++) right[name][n] += +(votes(n === 1 ? [ans[(t * 4 + i) % K]] : r.shuffle(ans).slice(0, n))[0][0] === p.answer) / 10;
			if (name === 'direct') continue;
			const v = votes(ans), bad = ans.filter((a) => a !== p.answer);
			if (v[0][0] !== p.answer) { seen.mode++; if (v[0][1] > K * 0.6) seen.hard++; }
			if (bad.length) { seen.wrong += bad.length; seen.topWrong += votes(bad)[0][1]; }
			works.forEach((w) => { const at = slip(p, w.steps); seen.all++; if (w.answer === null) seen.none++; if (w.answer === p.answer) { seen.right++; if (at >= 0) seen.badPath++; } else if (at >= 0 && w.steps[at]) { seen.slips++; if (miscount(w.steps[at])) seen.count++; } });
			/* 맞게 적은 풀이에서, 다음 줄이 왼쪽 수로 이어 쓰는 중간 값을 고쳐 적으면 그 뒤가 따라오는가. 뒤로는 더하고 빼기만 남으니 답도 고친 만큼 달라져야 한다 */
			const best = on(null), w = read(best), at = w.steps.findIndex((s, j) => w.steps[j + 1]?.a === s.c), d = (i % 2 ? 1 : -1) * (1 + (i % 3)), c = w.steps[at]?.c + d;
			if (slip(p, w.steps) < 0 && at >= 0 && c > 0 && Math.min(...w.steps.slice(at).map((s) => s.c + d)) > 0) {
				const again = read(on(null, [...best.slice(0, at * 5 + 4), NUM + c]));
				seen.edits++; seen.use += +(again.steps[at + 1]?.a === c); seen.follow += +(again.answer === p.answer + d);
			}
		}
	}
	console.log(trap ? '함정' : '', `${steps}걸음`, Object.entries(trap ? { chain: right.chain } : right).map(([k, v]) => `${k} ` + [1, 3, 5, 10, 20, 30].map((n) => `${n}번 ${pct(v[n], N)}`).join(' ')).join(' | '));
	console.log('   ', `최빈답이 틀린 문제 ${pct(seen.mode, N)} (60% 넘게 몰림 ${pct(seen.hard, N)})`, `틀린 답 가운데 가장 많은 것의 몫 ${pct(seen.topWrong, seen.wrong)}`, `첫 실수가 셈 ${pct(seen.count, seen.slips)}`, `길은 다른데 답은 맞음 ${pct(seen.badPath, seen.right)}`, `답 없음 ${pct(seen.none, seen.all)}`, `고친 숫자를 다음 줄이 그대로 씀 ${pct(seen.use, seen.edits)} 답까지 따라감 ${pct(seen.follow, seen.edits)} (${seen.edits})`);
	for (const [k, v] of Object.entries(trap ? { trap: right.chain } : right)) rates[k].push(v.slice(1).map((x: number) => pct(x, N)));
}
if (!show) fs.writeFileSync(new URL('rates.json', SIM), JSON.stringify({ problems: N, ...rates }) + '\n');
