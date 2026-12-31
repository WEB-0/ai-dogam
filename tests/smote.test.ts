import { expect, test } from 'vitest';
import { TUMORS } from '../src/data/tumor';
import { ask, between, copies, draw, grade, nearest, Poll, type Case, type Pt } from '../src/sims/smote/algo';
import { rng } from '../src/kit/rng';

const ALL: Case[] = TUMORS.map((t) => ({ y: t.y, p: [t.x[0], t.x[1]] }));
const deal = (s: number) => { const d = draw(ALL, 194, 6, rng(s)); return { d, made: between(d.few, 188, 3, rng(s + 5000)), dup: copies(d.few, 188) }; };
const one = (q: { p: Pt }): Case => ({ p: q.p, y: 1 });
const GRID: Pt[] = []; for (let j = 0; j < 40; j++) for (let i = 0; i < 40; i++) GRID.push([-2.5 + (i * 8) / 39.3, -2.5 + (j * 7) / 39.7]);
const learn = (poll: Poll, L: readonly Case[]) => { for (const c of L) poll.add(c.p, c.y); return poll; };

/* scikit-learn 1.10 KNeighborsClassifier(5, algorithm='brute') 에 똑같은 점을 주고 얻은 값.
   [놓친 악성, 헛경보, 바둑판 1,600자리 가운데 악성이라고 답한 수, 그 자리 번호의 합] */
const REF: Record<number, Record<'orig' | 's20' | 's188' | 'c188', number[]>> = {
	1980: { orig: [129, 0, 402, 424628], s20: [71, 1, 679, 597652], s188: [50, 8, 750, 643582], c188: [69, 6, 722, 615105] },
	1: { orig: [90, 2, 377, 325698], s20: [70, 2, 527, 412549], s188: [60, 3, 548, 431240], c188: [62, 3, 541, 424798] },
	2: { orig: [115, 0, 517, 462741], s20: [101, 0, 595, 516473], s188: [98, 0, 623, 531429], c188: [99, 0, 617, 522761] },
	3: { orig: [104, 0, 468, 367454], s20: [77, 2, 605, 509598], s188: [71, 2, 625, 524706], c188: [71, 2, 620, 520385] },
	4: { orig: [145, 0, 302, 312617], s20: [80, 5, 572, 546397], s188: [64, 8, 620, 580763], c188: [81, 8, 590, 559012] },
	5: { orig: [119, 0, 298, 300864], s20: [60, 3, 609, 539855], s188: [46, 22, 676, 579763], c188: [63, 5, 615, 538254] }
};
test('다섯 이웃의 투표가 scikit-learn 의 KNeighborsClassifier 와 같다', () => {
	for (const s of [1980, 1, 2, 3, 4, 5]) {
		const { d, made, dup } = deal(s), sets = { orig: [], s20: made.slice(0, 20), s188: made, c188: dup };
		for (const [name, extra] of Object.entries(sets)) {
			const L = [...d.learn, ...extra.map(one)], g = grade(learn(ask(d.exam), L), d.exam);
			const q = learn(new Poll(Float64Array.from(GRID, (p) => p[0]), Float64Array.from(GRID, (p) => p[1])), L);
			let ones = 0, sum = 0; GRID.forEach((_, i) => { if (q.says(i)) { ones++; sum += i; } expect(q.lead(i) > 0).toBe(q.says(i) === 1); });
			expect([g.miss, g.alarm, ones, sum], `${s} ${name}`).toEqual(REF[s][name as 'orig']);
			expect([g.ones, g.zeros]).toEqual([206, 163]);
		}
	}
});
test('새 점은 악성 한 점과 그 가까운 이웃 셋 가운데 하나를 잇는 선 위에 있다', () => {
	for (let s = 0; s < 50; s++) {
		const { d, made } = deal(s), few = d.few;
		expect(few).toHaveLength(6);
		made.forEach((q, i) => {
			expect(q.a).toBe(i % 6); expect(q.b).not.toBe(q.a);
			const dist = (j: number) => Math.hypot(few[j][0] - few[q.a][0], few[j][1] - few[q.a][1]);
			expect(few.filter((_, j) => j !== q.a && dist(j) < dist(q.b)).length).toBeLessThan(3);
			const [A, B] = [few[q.a], few[q.b]];
			/* 선에서 벗어난 만큼은 0, 두 끝까지의 거리를 더하면 선의 길이 */
			expect(Math.hypot(q.p[0] - A[0], q.p[1] - A[1]) + Math.hypot(q.p[0] - B[0], q.p[1] - B[1])).toBeCloseTo(dist(q.b), 9);
			expect(q.t).toBeGreaterThanOrEqual(0); expect(q.t).toBeLessThan(1);
		});
	}
	expect(nearest([[0, 0], [1, 0], [5, 0], [2.4, 0]], 2)).toEqual([[1, 3], [0, 3], [3, 1], [1, 0]]);
});
test('글에 적은 숫자: 처음에 보이는 200건', () => {
	const { d, made, dup } = deal(1980), base = learn(ask(d.exam), d.learn), g = (L: Case[]) => { const q = grade(learn(base.copy(), L), d.exam); return [q.miss, q.alarm]; };
	expect(g([])).toEqual([129, 0]); expect(g(made.map(one))).toEqual([50, 8]); expect(g(dup.map(one))).toEqual([69, 6]);
	/* 만든 점까지 섞어 반씩 나눈 시험. 화면과 똑같이 나눈다 */
	const r = rng(1980 + 9000), half = (k: number) => r.shuffle(Array.from({ length: k }, (_, i) => i % 2 === 0)), side = [...half(194), ...half(6), ...half(188)], pool = [...d.learn, ...made.map(one)];
	const L = pool.filter((_, i) => side[i]), E = pool.filter((_, i) => !side[i]), leak = grade(learn(ask(E), L), E), real = grade(learn(ask(d.exam), L), d.exam);
	expect([leak.ones, leak.miss, real.ones, real.miss]).toEqual([97, 0, 206, 43]);
});
test('배우는 자료의 두 특징은 평균 0, 표준편차 1이고 시험 자료와 겹치지 않는다', () => {
	const { d } = deal(1980);
	expect(d.learn).toHaveLength(200); expect(d.exam).toHaveLength(369);
	for (const k of [0, 1]) { const v = d.learn.map((c) => c.p[k]), m = v.reduce((a, b) => a + b, 0) / 200; expect(m).toBeCloseTo(0, 10); expect(v.reduce((a, b) => a + (b - m) ** 2, 0) / 200).toBeCloseTo(1, 10); }
	const back = [...d.learn, ...d.exam].map((c) => `${(c.p[0] * d.s[0] + d.m[0]).toFixed(6)},${(c.p[1] * d.s[1] + d.m[1]).toFixed(6)},${c.y}`).sort();
	expect(back).toEqual(ALL.map((c) => `${c.p[0].toFixed(6)},${c.p[1].toFixed(6)},${c.y}`).sort());
});
test('400번 새로 뽑아도 놓친 악성은 줄고 헛경보는 늘어난다. 복사는 덜 줄고, 섞은 시험은 점수를 부풀린다', { timeout: 60_000 }, () => {
	const sum = { o: [0, 0], s: [0, 0], c: [0, 0], leak: 0, real: 0 }; let less = 0, more = 0, beats = 0, inflated = 0;
	for (let s = 1; s <= 400; s++) {
		const { d, made, dup } = deal(s), base = learn(ask(d.exam), d.learn), o = grade(base, d.exam);
		const a = grade(learn(base.copy(), made.map(one)), d.exam), c = grade(learn(base.copy(), dup.map(one)), d.exam);
		const pool = rng(s + 9000).shuffle([...d.learn, ...made.map(one)]), L = pool.slice(0, 194), E = pool.slice(194), leak = grade(learn(ask(E), L), E), real = grade(learn(ask(d.exam), L), d.exam);
		[[sum.o, o], [sum.s, a], [sum.c, c]].forEach(([t, g]) => { (t as number[])[0] += (g as typeof o).miss / 206; (t as number[])[1] += (g as typeof o).alarm / 163; });
		sum.leak += leak.miss / leak.ones; sum.real += real.miss / 206;
		if (a.miss < o.miss) less++; if (a.alarm >= o.alarm) more++; if (a.miss <= c.miss) beats++; if (leak.miss / leak.ones < real.miss / 206) inflated++;
	}
	expect(sum.o[0] / 400).toBeCloseTo(0.62, 2); expect(sum.o[1] / 400).toBeCloseTo(0.001, 3);
	expect(sum.s[0] / 400).toBeCloseTo(0.26, 2); expect(sum.s[1] / 400).toBeCloseTo(0.07, 2);
	expect(sum.c[0] / 400).toBeCloseTo(0.36, 2); expect(sum.leak / 400).toBeCloseTo(0.02, 2); expect(sum.real / 400).toBeCloseTo(0.23, 2);
	expect(less).toBe(400); expect(more).toBe(400); expect(beats).toBeGreaterThan(380); expect(inflated).toBeGreaterThan(390);
});
test('자리마다 세 장이 되면 더 복사해도 답이 달라지지 않는다', () => {
	for (const s of [1980, 7, 8, 9]) {
		const { d, dup } = deal(s), poll = learn(ask(GRID.map((p) => ({ p, y: 0 }))), d.learn), says = () => GRID.map((_, i) => poll.says(i)).join('');
		dup.slice(0, 12).forEach((q) => poll.add(q.p, 1)); const at12 = says();
		dup.slice(12).forEach((q) => poll.add(q.p, 1)); expect(says()).toBe(at12);
	}
});
