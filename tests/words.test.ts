import { describe, expect, test } from 'vitest';
import { cosine, mean, std } from '../src/kit/math';
import { BAD, GOOD, RELATIONS, TRIED, type Analogy } from '../src/worlds/words/analogies';
import { JOBS, lean, OTHERS, shifted } from '../src/worlds/words/bias';
import { BASE, CORPUS, GROUP_OF, GROUPS, lines, type Topic } from '../src/worlds/words/corpus';
import { cells, jamo, ngrams, shared } from '../src/worlds/words/ngrams';
import { build, piece, UNSEEN, why } from '../src/worlds/words/pieces';
import { grouped, Word2Vec } from '../src/worlds/words/word2vec';
import { analogy, DIM, find, indexOf, KINDS, MEASURED, mix, nearest, plane, similarity, vec, WORDS, XY_TOP } from '../src/worlds/words/words';
import ref from './words.ref.json';

/* words.ref.json 은 tools/train/words.py 가 파이썬(넘파이, PyTorch)으로 셈한 값이다. TypeScript 의 결과를 여기에 견준다 */
type Hit = [word: string, cosine: number];
const name = (h: [number, number][]): Hit[] => h.map(([i, c]) => [WORDS[i].w, c]);
/** 두 순위표에서 낱말의 차례가 같고 코사인 차이가 eps 보다 작은가. 가장 큰 차이를 돌려준다 */
const same = (a: Hit[], b: Hit[], eps: number) => { expect(a.map((x) => x[0])).toEqual(b.map((x) => x[0])); const gap = Math.max(...a.map((x, i) => Math.abs(x[1] - b[i][1]))); expect(gap).toBeLessThan(eps); return gap; };
const rank = (a: string, b: string, c: string, d: string) => name(analogy(a, b, c, WORDS.length)).findIndex(([w]) => w === d) + 1;
const LONG = 90_000; /* 다른 작업과 CPU 를 나눠 쓸 때를 위한 넉넉한 시간(ms) */
const N = WORDS.length, show = Object.keys(ref.vec) as (keyof typeof ref.vec)[];

describe('낱말 벡터', () => {
	test('낱말은 559개이고 겹치지 않으며, 지도에서 서로 떨어져 있다', () => {
		expect([N, new Set(WORDS.map((d) => d.w)).size, KINDS.length, DIM]).toEqual([559, 559, 25, 64]);
		let closest = 9;
		for (let i = 0; i < N; i++) { const [x, y] = WORDS[i].xy; expect(Math.abs(x) <= 1 && Math.abs(y) <= XY_TOP).toBe(true); for (let j = 0; j < i; j++) closest = Math.min(closest, Math.hypot(x - WORDS[j].xy[0], y - WORDS[j].xy[1])); }
		const odd = WORDS.filter((d) => d.weird);
		console.log(`갈래 ${KINDS.length}, 이상한 낱말 ${odd.length} (${['뜻', '글자', '쓰임', '흐림'].map((by) => `${by} ${odd.filter((d) => d.weird!.by === by).length}`).join(', ')}), 지도의 세로 끝 ${XY_TOP}, 가장 가까운 두 점의 거리 ${closest.toFixed(4)}`);
		expect(closest).toBeGreaterThan(0.015);
		for (const d of odd) expect(d.weird!.note).toMatch(/[가-힣]\.$/);
	});
	test('파이썬에서 줄인 64차원 벡터와 같다 (8비트로 담으며 생긴 차이만 있다)', () => {
		let worst = 0, least = 1;
		for (const w of show) { const a = vec(w), b = ref.vec[w]; least = Math.min(least, cosine(a, b)); for (let d = 0; d < DIM; d++) worst = Math.max(worst, Math.abs(a[d] - b[d])); expect(cosine(a, a)).toBeCloseTo(1, 6); }
		console.log(`8비트로 담기 전과 견준 낱말 ${show.length}개: 가장 큰 차이 ${worst.toFixed(4)}, 가장 작은 코사인 ${least.toFixed(5)}`);
		expect(worst).toBeLessThan(0.005); expect(least).toBeGreaterThan(0.9998);
	});
	test('가까운 낱말 10개와 코사인이 파이썬과 같다', () => {
		const gap = Math.max(...show.map((w) => same(name(nearest(w, 10)), ref.nearest[w] as Hit[], 2e-5)));
		console.log(`가까운 낱말 ${show.length * 10}개의 코사인, 가장 큰 차이 ${gap.toExponential(1)}`);
		expect(similarity('고양이', '고양이')).toBeCloseTo(1, 6);
		expect(similarity('고양이', '강아지')).toBeCloseTo(cosine(vec('고양이'), vec('강아지')), 6);
	});
	test('낱말은 번호로도 글자로도 부를 수 있고, 빼라고 한 낱말은 나오지 않는다', () => {
		expect(vec(0)).toEqual(vec(WORDS[0].w)); expect(find('없는말')).toBe(-1); expect(find(' 고양이 ')).toBe(0);
		expect(() => indexOf('없는말')).toThrow(); expect(() => vec(N)).toThrow();
		expect(nearest(vec('고양이'), 1)[0][0]).toBe(0); expect(nearest('고양이', N).length).toBe(N - 1);
		expect(name(nearest(vec('고양이'), 3, ['고양이', '강아지'])).map(([w]) => w)).not.toContain('강아지');
	});
	test('줄인 뒤 남은 이웃을 다시 재면 MEASURED 와 같다', () => {
		const near = WORDS.map((_, i) => nearest(i, 10).map(([j]) => j)), flat = WORDS.map(({ xy: [x, y] }, i) => WORDS.map((d, j) => [j, Math.hypot(d.xy[0] - x, d.xy[1] - y)]).filter(([j]) => j !== i).sort((a, b) => a[1] - b[1]).slice(0, 10).map(([j]) => j));
		const overlap = (a: number[][], b: number[][]) => mean(a.map((x, i) => x.filter((j) => b[i].includes(j)).length / 10)), pure = (a: number[][]) => mean(a.map((x, i) => x.filter((j) => WORDS[j].kind === WORDS[i].kind).length / 10));
		const got = { keep10: overlap(ref.nearest300, near), kind10: pure(near), kind10in300: pure(ref.nearest300), xyKeep10: overlap(near, flat), xyKind10: pure(flat) };
		console.log(Object.entries(got).map(([k, v]) => `${k} ${v.toFixed(3)}`).join(', '), JSON.stringify(MEASURED));
		for (const [k, v] of Object.entries(got)) expect(Math.abs(v - MEASURED[k as keyof typeof got])).toBeLessThan(0.0015);
		expect(got.keep10).toBeGreaterThan(0.75); expect(MEASURED.variance).toBeGreaterThan(0.7);
	}, LONG);
	test('걸리는 시간', () => {
		const t = performance.now();
		for (let i = 0; i < 200; i++) nearest(i % N, 10);
		const a = performance.now();
		for (let i = 0; i < 200; i++) analogy(i % N, (i + 7) % N, (i + 31) % N, 10);
		console.log(`가까운 낱말 찾기 한 번 ${((a - t) / 200).toFixed(3)}ms, 낱말 셈 한 번 ${((performance.now() - a) / 200).toFixed(3)}ms`);
	}, LONG);
});

describe('낱말 셈', () => {
	test('1–5위와 코사인이 파이썬과 같다', () => {
		const gap = Math.max(...(ref.analogy as unknown as [string, string, string, Hit[]][]).map(([a, b, c, top]) => same(name(analogy(a, b, c, 5)), top, 2e-5)));
		console.log(`낱말 셈 ${ref.analogy.length}개의 1–5위, 코사인의 가장 큰 차이 ${gap.toExponential(1)}`);
	});
	test('적어 둔 순위가 맞다: 되는 것 15개는 1–3위, 안 되는 것 8개는 10위 밖', () => {
		const check = (q: Analogy) => { expect(rank(q.a, q.b, q.c, q.answer)).toBe(q.rank); expect(name(analogy(q.a, q.b, q.c, 3)).map(([w]) => w)).toEqual(q.top); };
		[...GOOD, ...BAD].forEach(check);
		expect([GOOD.length, BAD.length]).toEqual([15, 8]);
		expect(GOOD.every((q) => q.rank <= 3)).toBe(true); expect(BAD.every((q) => q.rank > 10)).toBe(true);
	});
	test('시험한 셈 전부를 다시 풀면 개수가 맞다', () => {
		const all = ref.tried as [string, string, string, string, number][];
		const got = all.map(([a, b, c, d, r]) => { const mine = Math.min(...d.split('/').map((x) => rank(a, b, c, x))); expect([a, b, c, mine]).toEqual([a, b, c, r]); return mine; });
		const own = all.filter(([a, b, c]) => [a, b, c].includes(WORDS[nearest(mix([[a, 1], [b, -1], [c, 1]]), 1)[0][0]].w)).length;
		expect({ n: all.length, top1: got.filter((r) => r === 1).length, top3: got.filter((r) => r <= 3).length, inputFirst: own }).toEqual(TRIED);
		expect(all.length).toBeGreaterThan(100);
	}, LONG);
	test('관계마다 짝을 모두 엇갈려 물은 비율이 맞다', () => {
		for (const R of RELATIONS) {
			const r = R.pairs.flatMap(([a, b]) => R.pairs.flatMap(([c, d]) => (new Set([a, b, c, d]).size === 4 ? [rank(b, a, c, d)] : [])));
			expect(r.length).toBe(R.n);
			expect(Math.abs(mean(r.map((x) => +(x === 1))) - R.top1)).toBeLessThan(0.0006); expect(Math.abs(mean(r.map((x) => +(x <= 3))) - R.top3)).toBeLessThan(0.0006);
		}
	}, LONG);
	test('평면에 놓은 자리가 파이썬과 같고, 나라에서 수도로 가는 화살표가 거의 나란하다', () => {
		const pairs = RELATIONS.find((r) => r.name === '나라와 수도')!.pairs, t = performance.now(), p = plane(pairs.flat()), ms = performance.now() - t;
		p.xy.forEach((q, i) => q.forEach((x, k) => expect(x).toBeCloseTo(ref.plane[i][k], 3)));
		const arrows = pairs.map((_, i) => [p.xy[2 * i + 1][0] - p.xy[2 * i][0], p.xy[2 * i + 1][1] - p.xy[2 * i][1]]), m = [mean(arrows.map((a) => a[0])), mean(arrows.map((a) => a[1]))];
		const off = arrows.map((a) => (Math.acos(cosine(a, m)) * 180) / Math.PI).sort((a, b) => a - b);
		console.log(`나라와 수도 ${pairs.length}쌍: 평면에 남은 분산 ${p.kept.toFixed(2)}, 평균 방향에서 벗어난 각도 가운뎃값 ${off[12].toFixed(0)}도, 가장 큰 것 ${off[23].toFixed(0)}도, ${ms.toFixed(1)}ms`);
		expect(off[12]).toBeLessThan(10); expect(off[23]).toBeLessThan(60);
		/* 평면에서도 더하고 빼는 셈이 통한다 */
		const [a, b, c] = ['서울', '한국', '일본'].map((w) => p.at(vec(w))), s = vec('서울').map((x, d) => x - vec('한국')[d] + vec('일본')[d]);
		expect(p.at(s)[0]).toBeCloseTo(a[0] - b[0] + c[0], 5); expect(p.at(s)[1]).toBeCloseTo(a[1] - b[1] + c[1], 5);
	}, LONG);
});

describe('치우침', () => {
	test('직업마다 적어 둔 값을 다시 재면 같다', () => {
		const other = WORDS.filter((d) => ['동물', '음식', '과일·채소', '날씨', '자연', '탈것', '운동', '색', '악기', '몸', '나라', '수도', '시간', '계절'].includes(d.kind)).map((d) => lean(d.w).lean), sd = std(other);
		for (const j of JOBS) { const x = lean(j.w); for (const k of ['male', 'female', 'lean'] as const) expect(Math.abs(x[k] - j[k])).toBeLessThan(0.0006); expect(x.votes).toBe(j.votes); expect(Math.abs(x.lean / sd - j.z)).toBeLessThan(0.051); }
		const jobs = JOBS.map((j) => lean(j.w).lean);
		expect(JOBS.length).toBe(WORDS.filter((d) => d.kind === '직업').length); expect(other.length).toBe(OTHERS.n);
		for (const [a, b] of [[mean(other), OTHERS.mean], [sd, OTHERS.sd], [mean(jobs), OTHERS.jobMean], [std(jobs), OTHERS.jobSd]]) expect(Math.abs(a - b)).toBeLessThan(0.0006);
		console.log(`상관없는 낱말의 흔들림 ${sd.toFixed(3)}, 직업의 흔들림 ${std(jobs).toFixed(3)}, 두 배를 넘는 직업: ${JOBS.filter((j) => Math.abs(j.z) >= 2).map((j) => `${j.w} ${j.z}`).join(', ')}`);
	});
	test('남자 쪽과 여자 쪽으로 밀어 본 결과가 파이썬과 같다', () => {
		for (const [w, t, top] of ref.shifted as unknown as [string, number, Hit[]][]) { same(shifted(w, t), top, 1e-4); console.log(w, t, top.map(([x, c]) => `${x} ${c.toFixed(2)}`).join(', ')); }
		/* 의사는 어느 쪽으로 셈해도 간호사가 나온다. 한쪽만 보고 치우침이라 하면 안 되는 까닭 */
		expect(name(analogy('의사', '남자', '여자', 1))[0][0]).toBe('간호사'); expect(name(analogy('의사', '여자', '남자', 1))[0][0]).toBe('간호사'); expect(name(nearest('의사', 1))[0][0]).toBe('간호사');
	});
});

describe('글자 조각', () => {
	test('자모 분해가 유니코드의 분해와 같다', () => {
		for (const [ch, d] of Object.entries(ref.jamo)) expect(jamo(ch).join('')).toBe(d);
		for (let i = 0; i < 11172; i++) { const ch = String.fromCharCode(0xac00 + i), a = jamo(ch), b = ch.normalize('NFD'); expect(a.length).toBe(b.length); expect(a[0].normalize('NFKD') + a[1].normalize('NFKD')).toBe(b.slice(0, 2)); }
		expect(jamo('강')).toEqual(['ㄱ', 'ㅏ', 'ㅇ']); expect(jamo('가')).toEqual(['ㄱ', 'ㅏ']); expect(jamo('가', '·')).toEqual(['ㄱ', 'ㅏ', '·']);
		for (const ch of ['a', '7', 'ㅋ', 'ㅏ', '漢', ' ']) expect(jamo(ch)).toEqual([ch]);
	}, LONG);
	test('글자 조각이 벡터를 만들 때 쓴 조각과 같다', () => {
		for (const w of show) expect(ngrams(w).map((p) => p.text)).toEqual(ref.grams[w]);
		expect(ngrams('강아지').map((p) => p.text).join(' ')).toBe('<강 강아 아지 지> <강아 강아지 아지>');
		expect(ngrams('소', { unit: '자모' }).map((p) => p.text).join(' ')).toBe('<ㅅㅗ ㅅㅗ> <ㅅㅗ>');
		const c = cells('떡볶이', '자모');
		for (const p of ngrams('떡볶이', { unit: '자모' })) expect(c.slice(p.at, p.at + p.n).join('')).toBe(p.text);
		expect([shared('선생님', '선샌님').length, ngrams('선생님').length, shared('선생님', '선샌님', { unit: '자모' }).length, ngrams('선생님', { unit: '자모' }).length]).toEqual([2, 7, 12, 24]);
	});
	test('조각 벡터를 더하면 낱말 벡터가 된다', () => {
		const cos = WORDS.map((d) => { const b = build(d.w); expect(b.missing).toEqual([]); return cosine(b.vec, vec(d.w)); });
		console.log(`조각으로 만든 낱말 벡터 ${N}개와 원래 벡터의 코사인: 평균 ${mean(cos).toFixed(4)}, 최소 ${Math.min(...cos).toFixed(4)}`);
		expect(Math.min(...cos)).toBeGreaterThan(0.997);
	});
	test('목록에 없는 말도 조각으로 만들면 파이썬에서 셈한 것과 같은 낱말이 가깝다', () => {
		let gap = 0, order = 0;
		for (const { w } of UNSEEN) {
			const b = build(w), want = ref.unseen[w as keyof typeof ref.unseen] as Hit[], got = new Map(name(nearest(b.vec, 6)));
			expect(find(w)).toBe(-1); expect(b.missing).toEqual([]); expect(b.parts.some((p) => p.whole)).toBe(false);
			for (const [x, c] of want) { expect(got.has(x)).toBe(true); gap = Math.max(gap, Math.abs(got.get(x)! - c)); }
			order += +([...got.keys()][0] === want[0][0]);
		}
		console.log(`목록에 없는 말 ${UNSEEN.length}개: 코사인의 가장 큰 차이 ${gap.toFixed(4)}, 1위가 같은 말 ${order}개`);
		expect(gap).toBeLessThan(0.02); expect(order).toBeGreaterThanOrEqual(UNSEEN.length - 3);
	});
	test('조각마다 나눈 몫을 더하면 코사인이 된다. 끝 글자가 같은 낱말이 가까운 까닭은 끝 조각 하나다', () => {
		for (const [a, b, end] of [['떡뽁이', '거북이', '이>'], ['고양이', '원숭이', '이>'], ['강아지', '송아지', '지>'], ['바지', '진지', '지>'], ['뵙다', '밝다', '다>']]) {
			const x = build(a), y = why(x, b), all = cosine(x.vec, vec(b));
			expect(y.reduce((s, p) => s + p.amount, 0)).toBeCloseTo(all, 5);
			console.log(`${a} → ${b} ${all.toFixed(2)} =`, y.slice(0, 3).map((p) => `${p.text} ${p.amount.toFixed(2)}`).join(', '), '…');
			expect(y[0].text).toBe(end); expect(y[0].amount).toBeGreaterThan(all * 0.75);
		}
		expect(piece('없는조각')).toBeUndefined(); expect(build('쀍').missing.length).toBe(3); expect(build('쀍').vec.every((x) => x === 0)).toBe(true);
	});
});

describe('말뭉치', () => {
	test('문장 300개가 모두 다르고, 무리의 낱말은 저마다 일곱 번 넘게 나온다', () => {
		expect([CORPUS.length, new Set(CORPUS.map((s) => s.text)).size]).toEqual([300, 300]);
		const n = new Map<string, number>(), seen = new Set(CORPUS.flatMap((s) => s.words));
		for (const s of CORPUS) { expect(s.words.join(' ')).toBe(s.text); expect(s.base.length).toBe(s.words.length); expect(s.text).not.toContain('+'); for (const w of s.base) n.set(w, (n.get(w) ?? 0) + 1); }
		for (const w of Object.values(GROUPS).flat()) expect(n.get(w) ?? 0).toBeGreaterThanOrEqual(7);
		for (const f of BASE.keys()) expect(seen.has(f)).toBe(true);
		console.log(`마디 ${CORPUS.reduce((s, x) => s + x.words.length, 0)}개, 서로 다른 낱말 ${n.size}개, 7번 넘게 나온 낱말 ${[...n.values()].filter((c) => c >= 7).length}개`);
		expect(lines(['동물']).length).toBe(CORPUS.filter((s) => s.topic === '동물').length); expect(lines().length).toBe(300);
	});
});

describe('Word2Vec', () => {
	test('한 걸음의 손실과 고친 벡터가 PyTorch 의 자동 미분과 같다', () => {
		const { rate, V, U, steps, Vend, Uend } = ref.word2vec, m = new Word2Vec([V.map((_, i) => `w${i}`)], { dim: V[0].length, min: 1, rate });
		m.V.set(V.flat()); m.U.set(U.flat());
		let loss = 0, gap = 0;
		for (const [c, o, fake, want] of steps as unknown as [number, number, number[], number][]) loss = Math.max(loss, Math.abs(m.learn(c, o, fake) - want));
		Vend.flat().forEach((x, i) => (gap = Math.max(gap, Math.abs(m.V[i] - x)))); Uend.flat().forEach((x, i) => (gap = Math.max(gap, Math.abs(m.U[i] - x))));
		console.log(`여섯 걸음 뒤: 손실 차이 ${loss.toExponential(1)}, 가중치 차이 ${gap.toExponential(1)}`);
		expect(loss).toBeLessThan(1e-6); expect(gap).toBeLessThan(1e-6);
	});
	test('가짜 낱말은 나온 횟수의 0.75제곱에 비례해 뽑고, 진짜 짝은 뽑지 않는다', () => {
		const m = new Word2Vec(lines()), T = m.count.reduce((s, c) => s + c ** 0.75, 0), got = m.vocab.map(() => 0);
		for (let i = 0; i < 200_000; i++) got[m.fake()]++;
		got.forEach((g, i) => expect(Math.abs(g / 200_000 - m.count[i] ** 0.75 / T)).toBeLessThan(0.002));
		for (let i = 0; i < 200; i++) { const f = m.fakes(3); expect(f.length).toBe(5); expect(f).not.toContain(3); }
		for (const [c, o] of m.pairs) expect(m.guess(c, o)).toBe(0.5); /* 곁 벡터는 0에서 시작한다 */
	});
	const four: Topic[] = ['동물', '음식', '탈것', '옷'];
	test.each([['전체, 10차원', undefined, {}, 50, undefined, 0.8], ['네 이야기, 2차원', four, { dim: 2, min: 5, rate: 0.05 }, 200, four, 0.9], ['네 이야기, 3차원', four, { dim: 3, min: 5, rate: 0.05 }, 200, four, 0.95]] as const)('배우고 나면 쓰임이 비슷한 낱말끼리 모인다 (%s)', (title, topics, opt, epochs, only, want) => {
		const got = [1, 2, 3].map((seed) => {
			const m = new Word2Vec(lines(topics), { ...opt, seed }), before = grouped(m, GROUP_OF, only), first = m.train(1), t = performance.now(), loss = m.train(epochs - 1), ms = performance.now() - t, g = grouped(m, GROUP_OF, only);
			expect(loss).toBeLessThan(first); expect(before.share).toBeLessThan(0.45); expect(g.share).toBeGreaterThan(want); expect(g.first).toBeGreaterThan(0.85);
			return `씨앗 ${seed}: 손실 ${first.toFixed(2)} → ${loss.toFixed(2)}, 같은 무리 ${before.share.toFixed(2)} → ${g.share.toFixed(2)}, 1위가 같은 무리 ${g.first.toFixed(2)}, ${ms.toFixed(0)}ms`;
		});
		console.log(`${title} (낱말 ${new Word2Vec(lines(topics), opt).vocab.length}개)\n  ${got.join('\n  ')}`);
	}, LONG);
	test('씨앗이 같으면 결과가 같고, 배울 것이 없어도 멈추지 않는다', () => {
		const run = () => { const m = new Word2Vec(lines(), { seed: 5 }); m.train(3); return m; }, a = run(), b = run();
		expect(a.V).toEqual(b.V); expect(a.epochs).toBe(3);
		expect(new Word2Vec([], {}).train(2)).toBe(0); expect(new Word2Vec([['가', '가', '가']], { min: 1 }).train(2)).toBeGreaterThan(0);
	});
});
