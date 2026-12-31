/* 71번 호프필드 네트워크. 바깥 기준은 NumPy 로 따로 짠 것(tools/train/hopfield.py 가 hopfield.ref.json 에 적는다)과 칸이 12개인 작은 신경망의 완전 탐색 */
import { expect, test } from 'vitest';
import ref from './hopfield.ref.json';
import { rng } from '../src/kit/rng';
import { after, capacity, differ, energy, judge, learn, LETTERS, levels, MEASURED, mess, N, opposite, recall, SMILE, STRAY, strays, tally, votes, wipe, type Cells } from '../src/sims/hopfield/algo';

const cells = LETTERS.map((l) => l.cells), [G, NN, MM, , O, R] = cells; // ㄱ ㄴ ㅁ ㅅ ㅇ ㄹ
const first = (k: number) => cells.slice(0, k);
const read = (s: string): Cells => Int8Array.from(s, (c) => (c === '#' ? 1 : -1));
const reach = (W: Float32Array, s: Cells, seed: number) => after(s, recall(W, s, rng(seed)));
/** 칸을 살피는 차례를 바꾸어 가며 되살려, 모두 같은 그림에서 멈추는지 */
const always = (W: Float32Array, s: Cells, goal: Cells, n = 200) => { for (let q = 1; q <= n; q++) if (differ(reach(W, s, q), goal)) return false; return true; };

test('가중치, 표, 에너지, 되살린 그림이 NumPy 로 짠 것과 같다', () => {
	expect(Array.from(learn(first(3)).slice(0, N))).toEqual(ref.w);
	for (const [k, e] of Object.entries(ref.letters)) { const W = learn(first(+k)); expect(first(+k).map((p) => energy(W, p))).toEqual(e); }
	for (const c of ref.cases) {
		const W = learn(first(c.k)), s = read(c.start);
		c.h.forEach((v, i) => { expect(votes(W, s, i)).toBe(v); const { on, off } = tally(W, s, i); expect(on).toBeGreaterThanOrEqual(0); expect(off).toBeGreaterThanOrEqual(0); });
		let q = 0;
		const flips = recall(W, s, { shuffle: <T,>(a: readonly T[]) => c.orders[q++].map((i) => a[i]) });
		expect(flips.length).toBe(c.flips); expect(differ(after(s, flips), read(c.end))).toBe(0);
		const e = levels(W, s, flips);
		expect(e[0]).toBe(c.e0); expect(e.at(-1)).toBe(c.e1);
		for (let k = 1; k < e.length; k++) expect(e[k]).toBeLessThan(e[k - 1]);
	}
});
test('칸 12개짜리 신경망의 그림 4,096장을 모두 넣어 보면, 언제나 이웃보다 낮거나 같은 자리에서 멈춘다', () => {
	const n = 12, all = Array.from({ length: 1 << n }, (_, b) => Int8Array.from({ length: n }, (_, i) => ((b >> i) & 1 ? 1 : -1)));
	for (const seed of [1, 2, 3]) {
		const r = rng(seed), ps = [r.int(4096), r.int(4096), r.int(4096)].map((b) => all[b]), W = learn(ps);
		/* 뜻풀이 그대로: 두 칸의 값이 같은 그림마다 +1, 다른 그림마다 −1. 짝마다 한 번씩 더한다 */
		const E = all.map((s) => { let e = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) e -= ps.reduce((w, p) => w + (p[i] === p[j] ? 1 : -1), 0) * (s[i] === s[j] ? 1 : -1); return e; });
		all.forEach((s, b) => {
			expect(energy(W, s)).toBe(E[b]);
			expect(E[4095 - b]).toBe(E[b]); // 켜짐과 꺼짐을 모두 뒤바꾼 그림의 에너지
			const o = reach(W, s, b + 1), at = o.reduce((v, x, i) => v + (x > 0 ? 1 << i : 0), 0);
			expect(E[at]).toBeLessThanOrEqual(E[b]);
			for (let i = 0; i < n; i++) expect(E[at ^ (1 << i)]).toBeGreaterThanOrEqual(E[at]);
		});
	}
});
test('처음 화면과 예상하기: 아래 반을 지운 ㄴ은 ㄴ으로, ㅁ은 ㄱ으로 간다', () => {
	const W = learn(first(3));
	expect(differ(NN, wipe(NN, 50))).toBe(26);
	expect(always(W, wipe(NN, 50), NN)).toBe(true); expect(always(W, wipe(G, 50), G)).toBe(true); expect(always(W, wipe(MM, 50), G)).toBe(true);
	expect(N - differ(wipe(MM, 50), MM)).toBe(68); expect(N - differ(wipe(MM, 50), G)).toBe(84); expect(N - differ(wipe(MM, 50), NN)).toBeLessThan(68);
	/* 화면에서 뒤집는 차례로 30칸까지는 세 글자 모두 돌아온다 */
	for (const p of first(3)) for (let k = 0; k <= 30; k += 5) { let ok = 0; for (let q = 1; q <= 50; q++) if (!differ(reach(W, mess(p, k), q), p)) ok++; expect(ok).toBeGreaterThanOrEqual(k <= 25 ? 50 : 40); }
});
test('해 보기의 말이 맞다', () => {
	const three = learn(first(3)), four = learn(first(4)), five = learn(first(5)), eight = learn(first(8));
	/* 외우지 않은 ㅇ 은 가장 닮은 ㅁ 이 된다 */
	expect(always(three, O, MM)).toBe(true);
	expect(first(3).map((p) => N - differ(p, O))).toEqual([62, 62, 76]);
	/* 뒤바뀐 ㄴ 도 골짜기이고, 15칸을 망가뜨려도 돌아온다 */
	const back = opposite(NN);
	expect(always(three, mess(back, 15), back)).toBe(true); expect(energy(three, back)).toBe(energy(three, NN));
	expect(judge(back, first(3), -1)).toEqual({ kind: 'inverse', near: 1, gap: 0 });
	/* 웃는 얼굴을 더 외워도 네 장이 모두 제자리이고, 30칸을 뒤집어도 돌아온다 */
	const more = [...first(3), SMILE.cells], W = learn(more);
	for (const p of more) expect(recall(W, p, rng(1)).length).toBe(0);
	expect(always(W, mess(SMILE.cells, 30), SMILE.cells)).toBe(true);
	/* 네 개까지는 온전하고, 다섯 개째 ㅇ 은 외운 적 없는 그림이 되고, 여덟 개면 ㅁ 만 남는다 */
	for (const p of first(4)) expect(recall(four, p, rng(1)).length).toBe(0);
	for (let q = 1; q <= 100; q++) expect(judge(reach(five, O, q), first(5), 4).kind).toBe('mixed');
	expect(first(8).map((p) => recall(eight, p, rng(1)).length === 0)).toEqual([false, false, true, false, false, false, false, false]);
	expect(always(eight, R, MM)).toBe(true);
});
test('대개 가장 닮은 글자(뒤바뀐 것까지)로 간다', () => {
	const W = learn(first(3));
	let hit = 0, all = 0;
	for (let q = 0; q < 1500; q++) {
		const r = rng(q + 1), s = first(3)[r.int(3)].slice();
		for (const i of r.shuffle(Array.from(s, (_, i) => i)).slice(0, 25 + r.int(16))) s[i] = -s[i];
		const m = first(3).map((p) => N - 2 * differ(p, s)), top = Math.max(...m.map(Math.abs)), who = m.flatMap((v, i) => (Math.abs(v) === top ? [i] : []));
		if (who.length > 1) continue;
		all++;
		if (!differ(reach(W, s, q + 1), m[who[0]] > 0 ? first(3)[who[0]] : opposite(first(3)[who[0]]))) hit++;
	}
	expect(hit / all).toBeGreaterThan(0.9);
});
test('다섯 개를 외우면 셋에 한 번 넘게 외운 적 없는 그림에서 멈춘다. 네 개까지는 그런 일이 거의 없다', () => {
	for (const seed of [1, 2, 3]) expect(Math.abs(strays(5, 5000, seed) - STRAY)).toBeLessThan(0.015);
	expect(strays(4, 3000)).toBeLessThan(0.01);
});
test('그래프: 미리 잰 값이 다시 재도 같고 NumPy 로 잰 값과 맞는다. 닮은 글자가 훨씬 먼저 무너진다', () => {
	for (const m of [1, 3]) { expect(capacity(m, true)).toBeCloseTo(MEASURED.alike[m - 1], 3); expect(capacity(m, false)).toBeCloseTo(MEASURED.random[m - 1], 3); }
	for (const [m, v] of Object.entries(ref.alike)) expect(Math.abs(MEASURED.alike[+m - 1] - v)).toBeLessThan(0.025);
	for (const [m, v] of Object.entries(ref.random)) expect(Math.abs(MEASURED.random[+m - 1] - v)).toBeLessThan(0.025);
	expect(MEASURED.random[6]).toBeGreaterThan(0.99); expect(MEASURED.random[19]).toBeLessThan(0.3); expect(MEASURED.alike[4]).toBeLessThan(0.6);
}, 60_000);
