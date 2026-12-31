/* 토픽 모델. 기준값은 tools/train/topic_ref.py 가 모두 따져 보기, scikit-learn, 따로 짠 파이썬 깁스 표집으로 만들었다 */
import { describe, expect, it } from 'vitest';
import ref from './topic-model.ref.json';
import { STORIES, TOPICS } from '../src/worlds/story/corpus.ts';
import { nameOf } from '../src/worlds/counts/texts.ts';
import { Topics, cross, matched } from '../src/sims/topic-model/algo.ts';
import { CHOSEN, COMMON, PICK, PRIOR, TRUTH, gather } from '../src/sims/topic-model/pile.ts';

const FINE = gather(CHOSEN, COMMON), ROUGH = gather(CHOSEN, []), LAST = 120;
const run = (p: typeof FINE, K: number, seed: number, sweeps = LAST) => { const t = new Topics(p.docs, p.names.length, K, PRIOR, seed); for (let i = 0; i < sweeps; i++) t.sweep(); return t; };
const table = (t: Topics) => cross(t.main(), TRUTH, t.K, PICK.length);
const heads = (p: typeof FINE, t: Topics, k: number, n: number) => t.heads(k, n).map((h) => nameOf(p.names[h.w]));
const seeds = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;

it('고른 글과 센 낱말이 파이썬으로 따로 나눈 것과 같다', () => {
	expect([...CHOSEN].sort((a, b) => a - b)).toEqual(ref.ids);
	expect([FINE.size, FINE.names.length]).toEqual([ref.words, ref.kinds]);
	expect(ref.ids.map((i) => FINE.docs[CHOSEN.indexOf(i)].length)).toEqual(ref.lengths);
});

describe('깁스 표집', () => {
	const { docs, pairs } = ref.tiny, P = { alpha: 1, beta: 0.2 }, V = 4, K = 2;
	/** 낱말과 묶음이 함께 이렇게 나올 확률. 감마 함수 대신 a(a+1)(a+2)… 를 그대로 곱한다 */
	const joint = (z: number[][]) => {
		const rise = (a: number, n: number) => { let v = 1; for (let i = 0; i < n; i++) v *= a + i; return v; };
		let v = 1;
		z.forEach((d) => { for (let k = 0; k < K; k++) v *= rise(P.alpha, d.filter((q) => q === k).length); });
		for (let k = 0; k < K; k++) { let n = 0; for (let w = 0; w < V; w++) { const c = docs.flat().filter((q, i) => q === w && z.flat()[i] === k).length; n += c; v *= rise(P.beta, c); } v /= rise(V * P.beta, n); }
		return v;
	};
	it('다시 뽑힐 확률은 전체 확률에서 바로 구한 조건부 확률과 같다', () => {
		const t = new Topics(docs, V, K, P, 3);
		for (let s = 0; s < 40; s++) {
			t.sweep();
			docs.forEach((d, i) => d.forEach((_, j) => {
				const all = Array.from({ length: K }, (_, k) => joint(t.at.map((a, x) => Array.from(a, (q, y) => (x === i && y === j ? k : q))))), s = all.reduce((a, b) => a + b);
				t.odds(i, j).forEach((o, k) => expect(o.p).toBeCloseTo(all[k] / s, 10));
			}));
		}
	});
	it('오래 돌리면 512가지를 모두 따져 구한 확률에 다가간다', () => {
		const t = new Topics(docs, V, K, P, 1), n = 120000, seen = pairs.map((r) => r.map(() => 0));
		for (let s = 0; s < n; s++) { t.sweep(); const z = t.at.flatMap((a) => [...a]); for (let i = 0; i < z.length; i++) for (let j = 0; j < z.length; j++) if (z[i] === z[j]) seen[i][j]++; }
		seen.forEach((r, i) => r.forEach((c, j) => expect(Math.abs(c / n - pairs[i][j])).toBeLessThan(0.012)));
	});
	it('센 수들이 낱말의 자리와 어긋나지 않는다', () => {
		const t = run(FINE, 4, 9, 15);
		t.at.forEach((a, d) => expect([...t.inDoc[d]]).toEqual([0, 1, 2, 3].map((k) => a.filter((q) => q === k).length)));
		expect(t.total.reduce((x, y) => x + y)).toBe(FINE.size);
		t.inTopic.forEach((c, k) => expect(c.reduce((x, y) => x + y)).toBe(t.total[k]));
	});
});

describe('이야기 60편', () => {
	const runs = seeds(100).map((s) => run(FINE, 3, s));
	it.each(ref.gibbs)('묶음 $K개, 씨앗 $seed: 같은 난수를 넣은 파이썬 코드와 120바퀴 뒤에 낱말 하나까지 같다', ({ K, seed, at }) => {
		expect(run(gather(ref.ids, COMMON), K, seed).at.map((a) => [...a].join('')).join('')).toBe(at);
	});
	it('묶음 셋이면 거의 언제나 실제 주제끼리 모인다 (100번 가운데 95번 넘게)', () => {
		expect(runs.filter((t) => matched(table(t)) >= 57).length).toBeGreaterThan(95);
	});
	it('화면이 처음부터 차례로 쓰는 씨앗 300개(7번부터) 가운데 여덟은 섞인 채 멈춘다. 나머지는 57편 넘게 모인다', () => {
		expect(Array.from({ length: 300 }, (_, i) => matched(table(run(FINE, 3, 7 + i)))).filter((n) => n < 57).length).toBe(8);
	});
	it('scikit-learn 의 LDA 와 같은 글, 같은 낱말을 모은다', () => {
		const t = run(FINE, 3, 7), mine = t.main(), other = ref.sklearn.main;
		const T = Array.from({ length: 3 }, () => [0, 0, 0]);
		ref.ids.forEach((id, n) => T[mine[CHOSEN.indexOf(id)]][other[n]]++);
		expect(matched(T)).toBeGreaterThanOrEqual(58);
		T.forEach((row, k) => { const twin = ref.sklearn.heads[row.indexOf(Math.max(...row))].map(nameOf); expect(heads(FINE, t, k, 6).filter((w) => twin.includes(w)).length).toBeGreaterThanOrEqual(5); });
	});
	it('묶음 둘이면 언제나 다른 주제가 섞이고, 다섯이면 빈 묶음 없이 한 주제가 갈라진다 (200번)', () => {
		for (const s of seeds(200)) {
			expect(matched(table(run(FINE, 2, s)))).toBeLessThanOrEqual(40);
			const t = table(run(FINE, 5, s));
			expect(Math.min(...t.map((r) => r[0] + r[1] + r[2]))).toBeGreaterThan(0);
			expect(PICK.some((_, h) => t.filter((r) => r[h] >= 4).length > 1)).toBe(true);
		}
	});
	it('같은 낱말도 글에 따라 다른 묶음에 든다: 이야기를 들은 글과 고개를 든 꽃', () => {
		const w = FINE.names.indexOf('들었다');
		const same = runs.map((t) => { const main = t.main(); let ok = 0, all = 0; FINE.docs.forEach((d, i) => d.forEach((q, j) => { if (q === w) { all++; if (t.at[i][j] === main[i]) ok++; } })); return ok / all; });
		expect(mean(same)).toBeGreaterThan(0.88);
	});
});

describe('해 보기 글', () => {
	it('묶음 둘: 한 목록에 책과 꽃이 함께 오르고 주제 둘이 한 묶음에 든다', () => {
		const t = run(FINE, 2, 5);
		expect(table(t).map((r) => r.join())).toContain('0,20,20');
		expect([0, 1].some((k) => { const h = heads(FINE, t, k, 2); return h.includes('책') && h.includes('꽃'); })).toBe(true);
	});
	it('묶음 다섯: 꽃밭은 꽃과 텃밭으로, 책은 혼자 읽은 글과 읽어 준 글로 갈라진다', () => {
		const t = run(FINE, 5, 65), c = table(t), main = t.main();
		expect(PICK.map((_, h) => c.filter((r) => r[h] >= 4).length)).toEqual([1, 2, 2]);
		const of = (...plots: string[]) => new Set(CHOSEN.flatMap((i, d) => (plots.includes(STORIES[i].plot) ? [main[d]] : [])));
		const five = [of('꽃씨', '목마른 꽃'), of('텃밭'), of('도서관', '밤늦게 읽는 책'), of('이야기 시간'), of('집에서 찾기', '두고 온 물건', '할머니의 안경', '주인 찾아 주기')];
		expect(five.map((s) => s.size)).toEqual([1, 1, 1, 1, 1]);
		expect(new Set(five.flatMap((s) => [...s])).size).toBe(5);
	});
	it('도서관에 책을 두고 온 글: 책·도서관과 두고·왔다·잃어버리지가 다른 묶음이다', () => {
		const t = run(FINE, 3, 6), d = CHOSEN.indexOf(58), at = (k: string) => FINE.texts[d].filter((w) => w.text === k).map((w) => t.at[d][w.at]), c = table(t);
		const of = (h: number) => c.findIndex((r) => r[h] >= 18);
		for (const w of ['책', '도서관']) for (const k of at(w)) expect(k).toBe(of(1));
		for (const w of ['두고', '왔다', '잃어버리지']) for (const k of at(w)) expect(k).toBe(of(0));
	});
	it('조사까지 세면 세 목록의 앞 세 자리가 모두 조사이고, 글은 그대로 모인다', () => {
		const t = run(ROUGH, 3, 8);
		for (const k of [0, 1, 2]) for (const h of t.heads(k, 3)) expect(ROUGH.names[h.w]).toMatch(/^##/);
		expect(matched(table(t))).toBe(60);
	});
	it('열 가지 주제 200편을 묶음 열 개로: 스무 번 평균 107편', () => {
		const all = gather(STORIES.map((_, i) => i), COMMON), truth = STORIES.map((s) => TOPICS.indexOf(s.topic));
		expect(Math.round(mean(seeds(20).map((s) => matched(cross(run(all, 10, s, 200).main(), truth, 10, 10)))))).toBe(107);
	});
});
