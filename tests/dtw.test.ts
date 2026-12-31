/* 동적 시간 워핑. 작은 표에서는 모든 길을 다 가 보고, 진짜 소리에서는 dtw-python 과 견준다(만드는 법 tools/train/dtw_ref.py). 글에 쓴 숫자도 여기서 센다. */
import { describe, expect, test } from 'vitest';
import { BANDS, compare, cut, distance, fill, least, N, SHUT, STEP, trace, UNIT, warp, type Pair } from '../src/sims/dtw/algo.ts';
import RATES from '../src/sims/dtw/rates.json';
import { load, WORDS, type ClipName } from '../src/worlds/sound/audio.ts';
import { speechSpan } from '../src/worlds/sound/dsp.ts';
import { rng } from '../src/kit/rng.ts';
import ref from './fixtures/dtw.json';

const PEOPLE = [1, 2, 3] as const, HOME = 15, f = (v: number) => (v / UNIT).toFixed(0);
const clip = Object.fromEntries(PEOPLE.flatMap((p) => WORDS.map((w) => [`${w}${p}`, cut(load(`${w}${p}` as ClipName))])));
const tables = (ask: number, book: number) => WORDS.map((w) => WORDS.map((v) => compare(clip[`${v}${book}`].S, clip[`${w}${ask}`].S)));
const home = tables(3, 1), high = tables(2, 3);
const near = (T: Int32Array[][], w: (typeof WORDS)[number], band: number) => WORDS[least(T[WORDS.indexOf(w)].map((c) => distance(c, N, band)))];
const hits = (T: Int32Array[][], band: number) => WORDS.filter((w) => near(T, w, band) === w).length;

/** 끝까지 가는 모든 길 */
function* ways(n: number, i = 0, j = 0, so: Pair[] = [[0, 0]]): Generator<Pair[]> {
	if (i === n - 1 && j === n - 1) { yield so; return; }
	for (const [a, b] of [[1, 0], [0, 1], [1, 1]]) if (i + a < n && j + b < n) yield* ways(n, i + a, j + b, [...so, [i + a, j + b]]);
}

describe('모든 길을 다 가 본 것과 같다', () => {
	for (const n of [2, 4, 6]) test(`${n}×${n} 표`, () => {
		const all = [...ways(n)], r = rng(n);
		for (let k = 0; k < 12; k++) {
			const c = Int32Array.from({ length: n * n }, () => r.int(9)), cost = (p: readonly Pair[]) => p.reduce((s, [i, j]) => s + c[i * n + j], 0);
			for (let band = 0; band <= n; band++) {
				const { D, from } = fill(c, n, band), inside = all.filter((p) => p.every(([i, j]) => Math.abs(i - j) <= band)), best = Math.min(...inside.map(cost)), path = trace(from, n);
				expect(D[n * n - 1]).toBe(best); expect(cost(path)).toBe(best);
				expect(path.every(([i, j]) => Math.abs(i - j) <= band)).toBe(true); expect([path[0], path.at(-1)]).toEqual([[0, 0], [n - 1, n - 1]]);
				path.slice(1).forEach(([i, j], q) => expect([[1, 0], [0, 1], [1, 1]]).toContainEqual([i - path[q][0], j - path[q][1]]));
				for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) expect(D[i * n + j] < SHUT).toBe(Math.abs(i - j) <= band);
			}
		}
	});
	test('글에 쓴 길의 수: 40×40 표를 건너는 길은 29자리 수만큼 있다', () => {
		const w = Array.from({ length: N }, () => new Array<bigint>(N).fill(1n));
		for (let i = 1; i < N; i++) for (let j = 1; j < N; j++) w[i][j] = w[i - 1][j] + w[i][j - 1] + w[i - 1][j - 1];
		expect(w[5][5]).toBe(BigInt([...ways(6)].length)); expect(String(w[N - 1][N - 1]).length).toBe(29);
	});
});

describe('dtw-python 과 같은 값', () => {
	test('말이 시작하는 때와 진하기', () => {
		for (const [k, at] of Object.entries(ref.start)) expect(speechSpan(load(k as ClipName))[0]).toBe(at);
		for (const k of ['yes1', 'yes3'] as const) expect(clip[k].S.map((r) => [...r])).toEqual(ref.shade[k]);
	});
	test('낱말 여덟과 여덟의 거리', () => {
		for (const [band, D] of Object.entries(ref.pairs['31'])) expect(home.map((row) => row.map((c) => distance(c, N, Number(band)))), band).toEqual(D);
		/* 녹음 24개의 진하기 19,200칸 가운데 하나(목소리가 높은 사람의 go)가 꼭 .5 에서 반올림되어 파이썬과 1만큼 다르다 */
		for (const [band, D] of Object.entries(ref.pairs['23'])) high.forEach((row, w) => row.forEach((c, v) => expect(Math.abs(distance(c, N, Number(band)) - D[w][v]), `${band} ${WORDS[w]}`).toBeLessThanOrEqual(WORDS[w] === 'go' ? 3 : 0)));
		expect(distance(home[0][0], N, HOME)).toBe(ref.path);
	});
	test('그래프에 실은 사람들 가운데 앞의 24명', () => {
		expect(RATES.few.people).toBe(24);
		for (const k of ['same', 'other'] as const) for (const [band, n] of Object.entries(ref.few[k])) expect(RATES.few[k][Number(band)], `${k} ${band}`).toBe(n);
	});
});

describe('글에 쓴 사실', () => {
	test('허용할 시간 차이를 넓히면 어느 두 소리든 가까워지거나 그대로다', () => {
		for (const ask of PEOPLE) for (const book of PEOPLE) for (const c of tables(ask, book).flat()) for (let r = 0, last = Infinity; r <= N; r++) { const d = distance(c, N, r); expect(d).toBeLessThanOrEqual(last); last = d; }
	});
	test('처음 화면과 해 보기의 숫자', () => {
		expect([0, HOME].map((r) => hits(home, r))).toEqual([2, 8]); expect(near(home, 'yes', 0)).toBe('stop');
		expect([7, 8, 9, 10, 11, N].map((r) => near(home, 'right', r))).toEqual(['left', 'left', 'left', 'right', 'right', 'right']);
		const left = home[0][WORDS.indexOf('left')]; expect([f(distance(left, N, 0)), f(distance(left, N, N)), f(distance(home[0][0], N, N))]).toEqual(['192', '103', '70']);
		expect(near(high, 'right', 20)).toBe('up'); expect(near(high, 'right', 4)).toBe('right'); expect([4, 20, N].map((r) => hits(high, r))).toEqual([7, 6, 6]);
	});
	test('길을 따라 늘이고 줄인 빠른 yes 는 같은 시각끼리 볼 때보다 느린 yes 와 훨씬 닮았다', () => {
		const a = clip.yes1.S, b = clip.yes3.S, bent = warp(a, trace(fill(home[0][0], N, HOME).from, N));
		const gap = (x: readonly ArrayLike<number>[]) => x.reduce((s, r, t) => s + b[t].reduce((q, v, k) => q + Math.abs(v - r[k]), 0), 0) / UNIT;
		expect(bent.length).toBe(N); expect(bent[0].length).toBe(BANDS); expect(gap(a) / gap(bent)).toBeGreaterThan(2.2);
	});
	test('그래프: 0.3초쯤에서 더 늘지 않고, 본인의 본보기라야 잘 맞힌다', () => {
		const at = Math.round(0.3 / STEP); expect(at).toBe(HOME);
		for (const r of [RATES.same, RATES.other]) { expect(r.length).toBe(N + 1); expect(r[at] - r[0]).toBeGreaterThan(0.1); expect(Math.abs(Math.max(...r) - r[at])).toBeLessThan(0.02); }
		/* 해 보기 4에 쓴 말: 넓혀서 새로 맞히는 낱말이 더 많지만, 맞던 것을 틀리기도 한다 */
		for (const [gain, lose] of [RATES.flip.same, RATES.flip.other]) { expect(gain).toBeGreaterThan(lose); expect(lose).toBeGreaterThan(0); }
		expect(RATES.same[at] - RATES.other[at]).toBeGreaterThan(0.3); expect(RATES.asked).toBe(RATES.people * 8);
	});
});
