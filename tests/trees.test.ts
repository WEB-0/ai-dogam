import { describe, expect, test } from 'vitest';
import { rng } from '../src/kit/rng';
import { add, presort, record, signs, start, total, type Step } from '../src/sims/adaboost/algo';
import { CHIN, FRESH as NEW, LEARN as TAUGHT } from '../src/sims/adaboost/chin';
import { ask, Grove, growth, plant, type Habit } from '../src/sims/random-forest/algo';
import { alone, judge, learnTrust, outOfFold, overlap, train, vote, weigh, type Spec } from '../src/sims/stacking/algo';
import { ALL, FRESH, LEARN, SEXED, WORLD } from '../src/worlds/trees/sexed';
import { best, gini, grow, isLeaf, leafOf, leaves, nodes, says, split, sweep, wrong } from '../src/worlds/trees/tree';

describe('의사결정나무', () => {
	const root = grow(ALL, LEARN, { box: WORLD }), cuts = nodes(root).filter((a) => a.cut);
	const upTo = (r: typeof root, d: number) => nodes(r).filter((a) => a.cut && a.depth < d).length;

	test('배우는 200마리와 떼어 둔 133마리는 겹치지 않는다', () => {
		expect([LEARN.length, FRESH.length, new Set([...LEARN, ...FRESH]).size]).toEqual([200, 133, 333]);
	});
	/* scikit-learn 1.10 DecisionTreeClassifier(max_depth=1) 을 특징 하나씩만 주고 배우게 한 결과 */
	test('특징마다 고르는 기준값과 섞인 정도가 scikit-learn 과 같다', () => {
		const a = best(ALL, LEARN, [0])!, b = best(ALL, LEARN, [1])!;
		expect(a.t).toBe(3712.5); expect(a.mix).toBeCloseTo(0.37135001683312757, 12);
		expect(b.t).toBe(219.5); expect(b.mix).toBeCloseTo(0.4387488947833775, 12);
	});
	/* 마디마다 그 마디의 펭귄만 scikit-learn 에 주고 깊이 1로 배우게 했을 때의 섞인 정도. 위층부터 왼쪽부터 */
	test('끝까지 자란 나무의 질문 43개가 저마다 scikit-learn 이 찾은 최선과 같다', () => {
		const ref = [0.371350017, 0.185737977, 0.388686001, 0.304861111, 0.31812179, 0.413333333, 0.1, 0.227434077, 0.274873354, 0.311111111, 0.3, 0.2, 0.375, 0.055363322, 0.145238095, 0.3125, 0.166666667, 0, 0.25, 0, 0.4375, 0.078431373, 0, 0.110185185, 0.375, 0.333333333, 0.364583333, 0.333333333, 0, 0.065843621, 0.25, 0, 0.419047619, 0, 0.148148148, 0, 0.3, 0.342857143, 0.333333333, 0.333333333, 0.3, 0.25, 0];
		expect(cuts.length).toBe(ref.length);
		cuts.forEach((a, i) => { expect(a.q).toBe(i + 1); expect(a.cut!.mix, `질문 ${a.q}`).toBeCloseTo(ref[i], 8); });
	});
	test('깊이 1, 2, 3 에서 틀리는 수가 scikit-learn 과 같다', () => {
		const got = [1, 2, 3].map((d) => { const u = upTo(root, d); return [wrong(root, ALL, LEARN, u), wrong(root, ALL, FRESH, u)]; });
		expect(got).toEqual([[54, 38], [54, 38], [29, 25]]);
		expect(wrong(root, ALL, LEARN)).toBe(3);
	});
	test('섞인 정도 곡선은 자리마다 직접 세어 계산한 값과 같다', () => {
		for (const f of [0, 1]) for (const c of sweep(ALL, LEARN, f)) {
			let n = [0, 0], one = [0, 0];
			for (const i of LEARN) { const k = ALL.x[f][i] > c.t ? 1 : 0; n[k]++; one[k] += ALL.y[i]; }
			const G = (k: number) => 1 - (one[k] / n[k]) ** 2 - (1 - one[k] / n[k]) ** 2;
			expect(c.mix).toBeCloseTo((n[0] * G(0) + n[1] * G(1)) / LEARN.length, 12);
			expect(split(ALL, LEARN, f, c.t).mix).toBeCloseTo(c.mix, 12);
		}
		expect(gini(5, 5)).toBe(0.5); expect(gini(0, 9)).toBe(0);
	});
	/* 두 번만 묻는 나무를 남김없이 만들어 본다. 넘파이로 따로 돌린 완전 탐색도 27, 207mm 였다 */
	test('깊이 2에서는 날개 207mm 로 시작하는 나무가 가장 덜 틀리고, 욕심쟁이 나무는 54마리를 틀린다', () => {
		const few = (rows: number[]) => { const c = (r: number[]) => { const one = r.reduce((s, i) => s + ALL.y[i], 0); return Math.min(one, r.length - one); }; let b = c(rows); for (const f of [0, 1]) for (const q of sweep(ALL, rows, f)) b = Math.min(b, c(rows.filter((i) => ALL.x[f][i] <= q.t)) + c(rows.filter((i) => ALL.x[f][i] > q.t))); return b; };
		const all = [0, 1].flatMap((f) => sweep(ALL, LEARN, f).map((q) => ({ f, t: q.t, e: few(LEARN.filter((i) => ALL.x[f][i] <= q.t)) + few(LEARN.filter((i) => ALL.x[f][i] > q.t)) }))).sort((a, b) => a.e - b.e);
		expect(all[0]).toEqual({ f: 1, t: 207, e: 27 }); expect(all[1].e).toBeGreaterThan(27);
		const wing = grow(ALL, LEARN, { first: { f: 1, t: 207 }, box: WORLD });
		expect(wrong(wing, ALL, LEARN, upTo(wing, 2))).toBe(27);
	});
	test('네모와 잎이 서로 맞는다', () => {
		const ls = leaves(root);
		expect(ls.length).toBe(44); expect(ls.filter((a) => a.rows.length === 1).length).toBe(18);
		expect(ls.reduce((s, a) => s + a.rows.length, 0)).toBe(200);
		for (const a of ls) for (const i of a.rows) {
			expect(leafOf(root, (f) => ALL.x[f][i])).toBe(a);
			expect(ALL.x[0][i] >= a.box[0] && ALL.x[0][i] <= a.box[1] && ALL.x[1][i] >= a.box[2] && ALL.x[1][i] <= a.box[3]).toBe(true);
		}
		expect(ls.every((a) => isLeaf(a) && (says(a) === 1) === a.n1 > a.n0)).toBe(true);
	});
	test('글에 적은 숫자', () => {
		const s = split(ALL, LEARN, 0, 5500);
		expect([s.r0, s.r1]).toEqual([0, 16]);
		const w = split(ALL, LEARN, 1, 207); expect([w.l0, w.l1, w.r0, w.r1]).toEqual([69, 56, 36, 39]);
		const by = (d: number) => wrong(root, ALL, FRESH, upTo(root, d));
		expect(by(12)).toBeGreaterThan(by(3));
	});
});

describe('랜덤 포레스트', () => {
	const mixed: Habit = { redraw: true, lottery: true }, same: Habit = { redraw: false, lottery: false };
	const wood = (seed: number, habit = mixed) => new Grove({ d: ALL, learn: LEARN, fresh: FRESH, world: WORLD, seed, habit, NX: 152, NY: 112 });
	const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
	test('다시 뽑지도 제비를 뽑지도 않으면 앞 쪽의 나무와 같은 나무다', () => {
		const a = plant(ALL, LEARN, rng(1), same), b = grow(ALL, LEARN, { box: WORLD });
		expect((a.size - 1) / 2).toBe(43);
		expect(LEARN.filter((i) => ask(a, [ALL.x[0][i], ALL.x[1][i]]) !== ALL.y[i]).length).toBe(3);
		let differ = 0;
		for (let x = 2610; x < 6400; x += 41) for (let y = 170.3; y < 233; y += 0.9) if (ask(a, [x, y]) !== says(leafOf(b, (f) => [x, y][f]))) differ++;
		expect(differ).toBe(0);
	});
	test('칸으로 찍은 지도는 나무에게 직접 물은 답과 같다', () => {
		const g = wood(3).upTo(6), NX = 152, NY = 112;
		g.trees.forEach((a, k) => { for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const x = [WORLD[0] + ((i + 0.5) * (WORLD[1] - WORLD[0])) / NX, WORLD[2] + ((j + 0.5) * (WORLD[3] - WORLD[2])) / NY]; if (g.maps[k][j * NX + i] !== ask(a, x)) throw new Error(`${k} ${i} ${j}`); } });
		const v6 = Array.from(g.votes(6)), v2 = Array.from(g.votes(2)), again = Array.from(g.votes(6));
		expect(again).toEqual(v6); expect(v2.every((v, q) => v === g.maps[0][q] + g.maps[1][q])).toBe(true);
	});
	/* scikit-learn 1.10 RandomForestClassifier(100, max_features=1) 을 씨앗 30개로 돌린 평균: 1그루 75.7, 5그루 79.4, 20그루 80.3, 100그루 80.2, 한 그루씩 76.3 (%) */
	test('나무 수에 따른 점수가 scikit-learn 과 비슷하고, 어느 정도 뒤로는 거의 그대로다', () => {
		const gs = Array.from({ length: 30 }, (_, s) => wood(s + 1).upTo(100)), at = (n: number) => 100 * mean(gs.map((g) => g.voted[n - 1])), solo = 100 * mean(gs.map((g) => mean(g.solo)));
		expect(Math.abs(at(5) - 79.4)).toBeLessThan(1.2); expect(Math.abs(at(20) - 80.3)).toBeLessThan(1); expect(Math.abs(at(100) - 80.2)).toBeLessThan(0.8); expect(Math.abs(solo - 76.3)).toBeLessThan(0.6);
		expect(Math.abs(at(100) - at(20))).toBeLessThan(0.6);
		expect(gs.every((g) => g.voted[99] > mean(g.solo))).toBe(true);
		const ends = gs.map((g) => g.voted[99]), first = gs.map((g) => g.solo[0]);
		expect(Math.max(...ends) - Math.min(...ends)).toBeLessThan(0.05); expect(Math.max(...first) - Math.min(...first)).toBeGreaterThan(0.1);
		for (const g of gs) expect(g.trees.reduce((s, a) => s + (a.size - 1) / 2, 0)).toBeGreaterThan(3000);
	}, 30000);
	test('표의 비율이 흔들리는 폭은 식 √(p(1−p)/B) 와 맞는다', () => {
		const share = Array.from({ length: 160 }, (_, s) => mean(wood(500 + s).answers(25, [3800, 196]))), p = mean(share), sd = Math.sqrt(mean(share.map((v) => (v - p) ** 2)));
		expect(sd / Math.sqrt((p * (1 - p)) / 25)).toBeGreaterThan(0.82); expect(sd / Math.sqrt((p * (1 - p)) / 25)).toBeLessThan(1.18);
	}, 30000);
	test('글에 적은 숫자', () => {
		expect(Math.round(100 * wood(1, same).upTo(100).voted[99])).toBe(77);
		const g = wood(8).upTo(100); expect(Math.round(100 * Math.max(...g.solo))).toBe(86); expect(Math.round(100 * g.voted[99])).toBe(81);
		expect(growth(wood(1).upTo(30).trees, ALL, FRESH)).toEqual(wood(1).upTo(30).voted);
	});
});

describe('투표·스태킹', () => {
	const d = { x: [1, 2, 3, 4].map((c) => Float64Array.from(SEXED, (p) => p[c])), y: Uint8Array.from(SEXED, (p) => p[5]) };
	const near = (k: number): Spec => ({ kind: 'near', see: [0, 2], k });
	const K9 = near(9), K15 = near(15), K25 = near(25), TREE: Spec = { kind: 'tree', see: [0, 3], k: 4 }, BILL: Spec = { kind: 'line', see: [0, 1] }, BEST: Spec = { kind: 'line', see: [1, 3] };
	const learned = LEARN.map((i) => d.y[i]), truth = FRESH.map((i) => d.y[i]);
	const say = (s: Spec) => judge(train(s, d, LEARN), d, FRESH), miss = (p: readonly number[]) => p.map((v, j) => (v > 0.5 ? 1 : 0) !== truth[j]);
	const right = (ss: readonly Spec[]) => { const P = ss.map(say); return truth.filter((y, j) => vote(P.map((p) => p[j])) === y).length; };
	const stacked = (ss: readonly Spec[]) => { const P = ss.map(say), w = learnTrust(ss.map((s) => outOfFold(s, d, LEARN, 5, 1)), learned); return truth.filter((y, j) => weigh(w, P.map((p) => p[j])) === y).length; };

	/* scikit-learn 1.10: StandardScaler + KNeighborsClassifier / LogisticRegression(C=1), DecisionTreeClassifier(max_depth=4) */
	test('모델 여섯의 답이 scikit-learn 과 같다', () => {
		expect([K9, K15, K25, TREE, BILL, BEST].map((s) => miss(say(s)).filter(Boolean).length)).toEqual([33, 33, 32, 29, 27, 14]);
		[0.770479, 0.621555, 0.893247, 0.973371, 0.316843].forEach((v, j) => expect(say(BILL)[j]).toBeCloseTo(v, 5));
		[0.927167, 0.99381, 0.997299, 0.997159, 0.176641].forEach((v, j) => expect(say(BEST)[j]).toBeCloseTo(v, 5));
	});
	/* 같은 답을 SciPy 의 L-BFGS-B(무게의 아래 끝을 0으로)에 넣어 얻은 값. 마지막이 절편 */
	test('스태킹이 배운 믿음이 SciPy 와 같다', () => {
		const w = (ss: readonly Spec[]) => learnTrust(ss.map((s) => outOfFold(s, d, LEARN, 5, 1)), learned);
		const same = (got: number[], ref: number[]) => ref.forEach((v, i) => expect(got[i]).toBeCloseTo(v, 3));
		same(w([K15, TREE, BILL]), [0.9598, 1.5613, 1.6673, 0.2359]);
		same(w([K15, K9, BEST]), [0.4599, 1.4816, 3.0542, 0.1144]);
		same(w([K15, K9, K25, TREE, BILL]), [0, 1.0802, 0, 1.5272, 1.6025, 0.283]);
	});
	test('화면과 글에 적은 점수: 다른 셋 85, 닮은 셋 75, 뛰어난 하나와 닮은 둘 77, 스태킹 91', () => {
		const p = (n: number) => Math.round((100 * n) / FRESH.length);
		expect([right([K15, TREE, BILL]), right([K9, K15, K25]), right([K9, K15, BEST])]).toEqual([113, 100, 102]);
		expect([p(113), p(100), p(102), p(133 - 14), p(stacked([K9, K15, BEST])), p(stacked([TREE, BEST]))]).toEqual([85, 75, 77, 89, 91, 88]);
	});
	/* 다섯 묶음은 저마다 40마리(암컷 21, 수컷 19)다. 한 마리의 치수를 터무니없게 바꾸면 그 마리를 보고 배운 네 모델의 답은 달라지고,
	   그 마리가 든 묶음에 답하는 모델은 그 마리를 본 적이 없으므로 나머지 39마리에 대한 답이 그대로여야 한다 */
	test('자기가 배우지 않은 묶음에만 답한다', () => {
		const base = outOfFold(BEST, d, LEARN, 5, 1);
		for (const i of [LEARN[7], LEARN[80], LEARN[150]]) {
			const x = d.x.map((c) => Float64Array.from(c)); x[1][i] = 40; x[3][i] = 20000;
			const moved = outOfFold(BEST, { x, y: d.y }, LEARN, 5, 1);
			expect(moved.filter((v, j) => v === base[j]).length).toBe(39);
		}
	});
	test('서로 상관없이 틀릴 때의 투표 점수가 모든 경우를 늘어놓고 더한 값과 같다', () => {
		for (const p of [[0.75, 0.78, 0.8], [0.6, 0.9], [0.5, 0.7, 0.8, 0.9], [0.9]]) {
			let s = 0;
			for (let m = 0; m < 1 << p.length; m++) { let q = 1, k = 0; p.forEach((v, i) => { if (m >> i & 1) { q *= v; k++; } else q *= 1 - v; }); s += 2 * k > p.length ? q : 2 * k === p.length ? q / 2 : 0; }
			expect(alone(p)).toBeCloseTo(s, 12);
		}
		expect(overlap([true, true, false, false], [true, false, true, false])).toBeCloseTo(1 / 3, 12);
	});
	test('자료를 서른 번 다시 나누어도 다른 셋은 평균보다 오르고 닮은 셋은 그대로다', () => {
		let up = 0, same = 0; const r = rng(77);
		for (let t = 0; t < 30; t++) {
			const all = r.shuffle(SEXED.map((_, i) => i)), a = all.slice(0, 200), b = all.slice(200);
			const gain = (ss: readonly Spec[]) => { const P = ss.map((s) => judge(train(s, d, a), d, b)), ok = (f: (j: number) => number) => b.filter((i, j) => f(j) === d.y[i]).length / b.length; return ok((j) => vote(P.map((p) => p[j]))) - ss.reduce((s, _, k) => s + ok((j) => (P[k][j] > 0.5 ? 1 : 0)), 0) / ss.length; };
			if (gain([K15, TREE, BILL]) > 0.02) up++;
			if (Math.abs(gain([K9, K15, K25])) < 0.02) same++;
		}
		expect(up).toBeGreaterThanOrEqual(27); expect(same).toBeGreaterThanOrEqual(27);
	});
});

describe('에이다부스트', () => {
	const truth = signs(CHIN.y), sorted = presort(CHIN, TAUGHT);
	const teach = (y: Int8Array, T = 100, rows: readonly number[] = TAUGHT) => { const o = rows === TAUGHT ? sorted : presort(CHIN, rows); let p = start(y.length, rows); const all: Step[] = [p]; for (let t = 0; t < T; t++) all.push((p = add(CHIN, y, rows, o, p))); return all; };
	const flip = (who: readonly number[]) => { const y = Int8Array.from(truth); for (const i of who) y[i] = -y[i]; return y; };
	const miss = (all: Step[], y: Int8Array, rows: readonly number[]) => record(all[all.length - 1].lines, CHIN, y, rows).map((v) => Math.round(rows.length * (1 - v)));
	const right = teach(truth);

	test('선마다 가능한 모든 자리와 두 방향을 세어 본 것 가운데 무게로 잰 틀린 비율이 가장 작다', () => {
		for (const y of [truth, flip([50])]) {
			const all = teach(y, 40);
			for (let t = 0; t < 40; t++) {
				const w = all[t].w, l = all[t + 1].lines[t]; let low = 1;
				for (const f of [0, 1]) for (const c of [...new Set(TAUGHT.map((i) => CHIN.x[f][i]))].sort((p, q) => p - q).slice(0, -1)) {
					/* 값과 값 사이에만 긋는다. 가장 큰 값 뒤에 그으면 모두가 한쪽이라 선이 아니다 */
					let e = 0; for (const i of TAUGHT) if ((CHIN.x[f][i] > c ? 1 : -1) !== y[i]) e += w[i];
					low = Math.min(low, e, 1 - e);
				}
				expect(l.err).toBeCloseTo(low, 10);
			}
		}
	});
	/* 무게를 고친 뒤에는 방금 그은 선이 꼭 절반을 틀리게 된다. 그래서 다음 선은 다른 자리로 간다 */
	test('무게의 합은 늘 1이고, 새 무게로 재면 방금 그은 선은 절반을 틀린다', () => {
		for (let t = 1; t <= 100; t++) {
			const { w, lines } = right[t], l = lines[t - 1]; let all = 0, bad = 0;
			for (const i of TAUGHT) { all += w[i]; if ((CHIN.x[l.f][i] > l.t ? l.s : -l.s) !== truth[i]) bad += w[i]; }
			expect(all).toBeCloseTo(1, 12); expect(bad).toBeCloseTo(0.5, 10);
			expect(l.a).toBeCloseTo(0.5 * Math.log((1 - l.err) / l.err), 12);
		}
	});
	/* 넘파이로 따로 짠 완전 탐색 구현에서 얻은 값 */
	test('선과 틀린 수가 따로 짠 파이썬 구현과 같다', () => {
		const l = right[8].lines;
		expect(l.map((v) => [v.f, v.s])).toEqual([[0, 1], [1, -1], [0, 1], [1, -1], [1, -1], [0, 1], [0, -1], [1, -1]]);
		[50.15, 4175, 45.3, 2912.5, 4425, 42.35, 32.8, 4525].forEach((t, i) => expect(l[i].t).toBeCloseTo(t, 6));
		[0.175, 0.245, 0.23, 0.231, 0.242, 0.242, 0.228, 0.278].forEach((e, i) => expect(l[i].err).toBeCloseTo(e, 2));
		const a = miss(right, truth, TAUGHT), b = miss(right, truth, NEW), at = [1, 2, 3, 4, 5, 10, 20, 40, 100];
		expect(at.map((t) => a[t])).toEqual([35, 35, 18, 35, 8, 5, 2, 0, 0]);
		expect(at.map((t) => b[t])).toEqual([25, 25, 14, 24, 11, 8, 5, 5, 5]);
	});
	test('배운 자료에서 틀린 비율은 이론이 말하는 위 끝을 넘지 않는다', () => {
		let top = 1; const a = miss(right, truth, TAUGHT);
		right[100].lines.forEach((l, t) => { top *= 2 * Math.sqrt(l.err * (1 - l.err)); expect(a[t + 1] / TAUGHT.length).toBeLessThanOrEqual(top + 1e-12); });
	});
	test('이름표 한 장이 틀리면 열다섯 번째 선에서 그 한 마리가 전체 무게의 20%를 가진다', () => {
		const all = teach(flip([50]), 15), w = all[15].w;
		expect(TAUGHT).toContain(50); expect(Math.max(...w)).toBe(w[50]);
		expect(w[50]).toBeCloseTo(0.2, 2); expect(Math.round(w[50] * 200)).toBe(41);
	});
	test('이름표 서른 장이 틀리면 선을 백 개까지 더할 때 새 펭귄에서 더 틀린다', () => {
		const bad = rng(78).shuffle(TAUGHT).slice(0, 30), f = miss(teach(flip(bad)), truth, NEW);
		expect([f[20], f[100]]).toEqual([8, 12]);
		let up = 0, down = 0, a = 0, b = 0;
		for (let s = 1; s <= 40; s++) { const g = miss(teach(flip(rng(s).shuffle(TAUGHT).slice(0, 30))), truth, NEW); a += g[20]; b += g[100]; if (g[100] > g[20]) up++; if (g[100] < g[20]) down++; }
		expect(b / 40).toBeGreaterThan(a / 40 + 1); expect(up).toBeGreaterThan(2 * down);
	});
	test('자료를 서른 번 다시 나누어도 선 다섯 개가 하나보다, 스무 개가 다섯 개보다 새 펭귄을 잘 맞힌다', () => {
		let five = 0, one = 0, twenty = 0, won = 0;
		for (let s = 1; s <= 30; s++) { const o = rng(1000 + s).shuffle(Array.from(truth, (_, i) => i)), a = o.slice(0, 200), b = o.slice(200), f = miss(teach(truth, 20, a), truth, b); one += f[1]; five += f[5]; twenty += f[20]; if (f[5] < f[1]) won++; }
		expect(won).toBeGreaterThanOrEqual(28); expect(five).toBeLessThan(one * 0.6); expect(twenty).toBeLessThan(five * 0.8);
		expect(Math.sign(total(right[5].lines, [50, 3700]))).toBe(1); expect(Math.sign(total(right[5].lines, [50, 5500]))).toBe(-1); expect(Math.sign(total(right[5].lines, [38, 3700]))).toBe(-1);
	});
});
