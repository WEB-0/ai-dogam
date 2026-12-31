import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { KARATE, KARATE_EDGES } from '../src/data/karate';
import { answers, FIRST, Gat, hear, learn, RUNS, STEPS, type Read } from '../src/sims/gat/algo';
import { grade, tally } from '../src/sims/gcn/algo';
import { rng } from '../src/kit/rng';
import { neighbors } from '../src/worlds/karate/graph';
/* tools/train/gat_ref.py 가 적은 값. PyTorch Geometric 의 GATConv 를 같은 처음 숫자에서 자동 미분과 Adam 으로 200번 고쳤다 */
import ref from './gat.ref.json';

const n = KARATE.length, side = KARATE.map((m) => m.side), near = neighbors(n, KARATE_EDGES), HEADS = [0, 33], id = (no: number) => no - 1, SLOW = 60000;
const BOTH = [9, 14, 20, 32].map(id), pct = (v: number) => Math.round(100 * v), mean = (v: readonly number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const at = (seed: number, pick = true) => learn(near, HEADS, side, seed, pick), score = (r: Read) => { const t = tally(answers(r, near), side, HEADS); return [t.right, t.wrong, t.blank]; };
/** i 가 친구들에게서 듣는 몫. 크게 듣는 차례 */
const friends = (r: Read, i: number) => { const h = hear(r, near, i); return h.who.slice(1).map((j, k) => ({ j, share: h.share[k + 1] })).sort((a, b) => b.share - a.share); };

describe('배우기', () => {
	it('거꾸로 보낸 기울기가 수치 미분과 같다', () => {
		for (const pick of [true, false]) for (const steps of [12, 120]) {
			const g = new Gat(near, HEADS, side, 5, pick); while (g.t < steps) g.step();
			const got = g.slope().map((v) => v.slice()), e = 1e-6;
			[g.H, g.a1, g.a2, g.C, g.d].forEach((w, h) => {
				if (!pick && (h === 1 || h === 2)) return void expect(got[h].every((v) => v === 0)).toBe(true);
				for (let i = 0; i < w.length; i += w.length > 100 ? 7 : 1) { const v = w[i]; w[i] = v + e; const up = g.loss(); w[i] = v - e; const down = g.loss(); w[i] = v; expect(got[h][i]).toBeCloseTo((up - down) / (2 * e), 8); }
			});
		}
	});
	it('PyTorch Geometric 의 GATConv 로 200번 배운 틀린 정도, 확률, 몫과 같다', () => {
		for (const t of ref) {
			const g = new Gat(near, HEADS, side, t.seed, t.pick), loss: number[] = [];
			while (g.t < STEPS) { if ([0, 9, 99, 199].includes(g.t)) loss.push(g.loss()); g.step(); }
			loss.forEach((v, k) => expect(v).toBeCloseTo(t.loss[k], 10));
			const r = g.read(); answers(r, near).forEach((v, i) => expect(v).toBeCloseTo(t.p[i], 8)); near.forEach((_, i) => hear(r, near, i).share.forEach((v, k) => expect(v).toBeCloseTo(t.share[i][k], 8)));
		}
	});
	it('끝자리가 브라우저마다 다른 함수를 쓰지 않는다', () => { const code = readFileSync(new URL('../src/sims/gat/algo.ts', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, ''); expect(code).not.toMatch(/Math\.(exp|log|pow|sin|cos|tanh)|\*\*/); });
});

describe('몫', () => {
	const r = at(FIRST);
	it('모두 더하면 1이고, 막으면 남은 말의 몫이 비율을 지킨 채 커진다', () => {
		near.forEach((f, i) => {
			const h = hear(r, near, i); expect(h.share.reduce((a, b) => a + b)).toBeCloseTo(1, 12);
			for (const j of f) { const cut = hear(r, near, i, [j]), k = cut.who.indexOf(j); expect(cut.share[k]).toBe(0); expect(cut.share.reduce((a, b) => a + b)).toBeCloseTo(1, 12); cut.share.forEach((v, q) => { if (q !== k) expect(v).toBeCloseTo(h.share[q] / (1 - h.share[k]), 12); }); }
			expect(hear(r, near, i, f).share).toEqual([1, ...f.map(() => 0)]);
		});
	});
	it('어텐션을 끄면 얼마나 배워도 똑같은 몫이고, 처음에는 어텐션도 그렇다', () => { for (const q of [at(FIRST, false), new Gat(near, HEADS, side, FIRST).read()]) near.forEach((f, i) => hear(q, near, i).share.forEach((v) => expect(v).toBeCloseTo(1 / (f.length + 1), 14))); });
	it('헤드가 하나이면 누가 듣든 이웃의 순위가 같다', () => { for (const seed of [FIRST, 1, 2, 3]) { const q = at(seed); near.forEach((_, i) => { const h = hear(q, near, i), order = h.who.map((_, k) => k).sort((a, b) => h.share[b] - h.share[a]); order.slice(1).forEach((k, m) => expect(q.voice[h.who[k]]).toBeLessThan(q.voice[h.who[order[m]]])); }); } });
});

describe('화면의 숫자', () => {
	const r = at(FIRST), even = at(FIRST, false), wrong = (q: Read) => grade(answers(q, near), side, HEADS).flatMap((v, i) => (v === -1 ? [i + 1] : []));
	it('어텐션은 29명, 같은 비율은 31명을 맞힌다', () => { expect(score(r)).toEqual([29, 3, 0]); expect(wrong(r)).toEqual([2, 3, 9]); expect(score(even)).toEqual([31, 1, 0]); expect(wrong(even)).toEqual([9]); });
	it('2번은 31번의 말을 69% 듣고 틀리는데, 그 말을 막으면 맞는다', () => {
		const i = id(2), [top] = friends(r, i); expect([top.j, pct(top.share), pct(hear(r, near, i).p), side[i]]).toEqual([id(31), 69, 99, 0]);
		expect(pct(hear(r, near, i, [top.j]).p)).toBe(0); expect(pct(hear(even, near, i).p)).toBe(0); expect(near[i].length).toBe(9);
	});
	it('24번은 28번의 말을 51% 듣는데, 누구의 말을 막아도 답이 100% 그대로다', () => {
		const i = id(24), [top] = friends(r, i); expect([top.j, pct(top.share), pct(hear(r, near, i).p), side[i]]).toEqual([id(28), 51, 100, 1]);
		for (const j of near[i]) expect(pct(hear(r, near, i, [j]).p)).toBe(100);
		expect(near[i].filter((j) => r.word[j] < 0)).toEqual([id(26)]); // 회장 편으로 보태지 않는 말은 26번의 것뿐
	});
	it('사범과 회장은 둘 다의 친구 네 사람의 말을 가장 작게 듣는다', () => {
		expect(near[0].filter((i) => near[33].includes(i))).toEqual(BOTH); expect(near[0].length).toBe(16);
		for (const i of HEADS) expect(friends(r, i).slice(-4).map((f) => f.j).sort((a, b) => a - b)).toEqual(BOTH);
	});
	it('처음 숫자를 바꾸어 배우면 24번의 답은 늘 회장 편인데 가장 굵은 줄은 달라진다', () => {
		const top: number[] = []; for (let seed = 3; seed < 23; seed++) { const q = at(seed); expect(hear(q, near, id(24)).p).toBeGreaterThan(0.99); top.push(friends(q, id(24))[0].j + 1); }
		expect(top.slice(0, 5)).toEqual([34, 26, 28, 34, 30]); expect(new Set(top).size).toBe(5);
	});
	it('미리 적어 둔 100번의 성적이 다시 배운 것과 맞는다', () => {
		const all = Array.from({ length: RUNS.runs }, (_, s) => [at(s + 1), at(s + 1, false)]), a = all.map(([q]) => score(q)[0]), b = all.map(([, q]) => score(q)[0]);
		expect(mean(a)).toBeCloseTo(RUNS.pick, 8); expect(mean(b)).toBeCloseTo(RUNS.even, 8); expect(a.filter((v, k) => v > b[k]).length).toBe(RUNS.better);
		expect(all.filter(([q]) => HEADS.every((i) => { const f = friends(q, i), of = (both: boolean) => mean(f.filter((v) => BOTH.includes(v.j) === both).map((v) => v.share)); return of(true) < of(false); })).length).toBe(RUNS.quiet);
	}, SLOW);
	it('답을 알려 준 사람을 16명으로 늘리면 두 방법의 성적이 거의 같다', () => {
		const half = RUNS.more.known / 2 - 1, sum = [0, 0];
		for (let s = 1; s <= RUNS.runs; s++) {
			const rest = rng(s).shuffle([...Array(n).keys()].filter((i) => !HEADS.includes(i))), known = [...HEADS, ...[0, 1].flatMap((v) => rest.filter((i) => side[i] === v).slice(0, half))];
			[true, false].forEach((pick, k) => (sum[k] += tally(answers(learn(near, known, side, s, pick), near), side, known).right));
		}
		expect(sum[0] / RUNS.runs).toBeCloseTo(RUNS.more.pick, 8); expect(sum[1] / RUNS.runs).toBeCloseTo(RUNS.more.even, 8);
	}, SLOW);
	it('어텐션만 틀린 사람은 거의 모두, 가장 크게 들은 말이 반대편으로 보탠다', () => {
		let all = 0, pulled = 0;
		for (let s = 1; s <= RUNS.runs; s++) { const q = at(s), a = grade(answers(q, near), side, HEADS), b = grade(answers(at(s, false), near), side, HEADS); near.forEach((_, i) => { if (a[i] !== -1 || b[i] !== 1) return; const h = hear(q, near, i), top = h.who[h.share.indexOf(Math.max(...h.share))]; all++; if (+(q.word[top] > 0) !== side[i]) pulled++; }); }
		expect(all).toBeGreaterThan(150); expect(pulled / all).toBeGreaterThan(0.95);
	}, SLOW);
});
