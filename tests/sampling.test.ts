import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, test, vi } from 'vitest';
import { rng } from '#kit/rng.ts';
import { Pen } from '../src/worlds/nextword/pen.ts';
import { Writer, draw, ended, kept, rank, soften, type How, type Line } from '../src/sims/sampling/algo.ts';
import { HOME, HOME_CURVE, HOME_LINES, HOME_SCORES, HOME_SEED } from '../src/sims/sampling/first.ts';
import { begin, decode, encode, loadGpt, piece, type Gpt } from '../src/worlds/story/model.ts';

const APPLES = '바구니에 사과가 다섯 개 있었다. 유나는 동생에게 두 개를 주었다. 이제 사과는', UMBRELLA = '민수는 노란 우산을 잃어버렸다. 방을 찾아보았지만', ALL = [HOME, UMBRELLA, APPLES, ''];
const free = (T: number): How => ({ T, k: 0, p: 1 });
let g: Gpt;
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 }); // 여러 시험이 함께 돌면 느려진다
beforeAll(async () => { g = await loadGpt(); });
const writer = (c: string) => new Writer([new Pen(g)], begin(c)), ten = (w: Writer, seed: number, how: How) => Array.from({ length: 10 }, (_, i) => w.line(rng(seed * 10 + i), how));
const kinds = (L: Line[]) => new Set(L.map((l) => decode(l.ids))).size, odd = (L: Line[]) => L.filter((l) => l.p.some((v) => v < 0.01)).length;

describe('거르개', () => {
	test('온도, 위에서 k개, 더해서 p까지가 transformers 4.51.3 의 확률과 같다', () => {
		type Ref = { z: number; T: number; k: number; p: number; n: number; q: number[]; scores?: number[] };
		const ref: Ref[] = JSON.parse(readFileSync('tests/sampling.ref.json', 'utf8')), z = ref.flatMap((r) => (r.scores ? [r.scores] : []));
		expect(ref.length).toBe(135);
		let worst = 0;
		for (const r of ref) {
			const s = Float64Array.from(z[r.z]).sort().reverse(), q = soften(s.map((v) => v - s[0]), r.T), n = kept(q, r), all = q.subarray(0, n).reduce((a, b) => a + b, 0);
			expect(n, JSON.stringify([r.T, r.k, r.p])).toBe(r.n);
			r.q.forEach((v, i) => { worst = Math.max(worst, Math.abs(v - (i < n ? q[i] / all : 0))); });
		}
		expect(worst).toBeLessThan(2e-9);
	});
	test('확률에서 되찾은 점수로 셈해도 온도를 건 확률이 같다', () => {
		const r = rng(5), z = Array.from({ length: 50 }, () => r.normal() * 2), e = (T: number) => { const w = z.map((v) => Math.exp(v / T)), s = w.reduce((a, b) => a + b, 0); return w.map((v) => v / s); };
		const s = rank(e(1));
		for (const T of [0.3, 1, 1.7]) { const want = e(T), q = soften(s.z, T); s.order.forEach((id, i) => expect(q[i]).toBeCloseTo(want[id], 10)); }
	});
	test('뽑힌 비율이 남은 것끼리 다시 나눈 확률과 같다', () => {
		const r = rng(11), s = rank([0.02, 0.4, 0.05, 0.25, 0.18, 0.1]);
		for (const how of [free(1), free(0.5), free(2), { T: 1, k: 3, p: 1 }, { T: 1.5, k: 0, p: 0.8 }]) {
			const q = soften(s.z, how.T), n = kept(q, how), all = q.subarray(0, n).reduce((a, b) => a + b, 0), hit = new Array(6).fill(0), N = 40000;
			for (let i = 0; i < N; i++) hit[draw(s, how, r)]++;
			hit.forEach((h, i) => expect(Math.abs(h / N - (i < n ? q[i] / all : 0))).toBeLessThan(0.012));
		}
		expect(Array.from({ length: 50 }, () => draw(s, { T: 0, k: 5, p: 0.9 }, r)).every((j) => j === 0)).toBe(true);
	});
});

describe('열 줄', () => {
	test('첫 화면에 담아 둔 점수와 열 줄, 그래프가 모델이 낸 것과 같다', () => {
		const w = writer(HOME), { s } = w.at(w.prompt), L = ten(w, HOME_SEED, free(1));
		expect([...HOME_SCORES.order.slice(0, 100)]).toEqual([...s.order.slice(0, 100)]);
		s.z.forEach((v, i) => { if (v > -Infinity) expect(Math.abs(v - HOME_SCORES.z[i])).toBeLessThan(1e-3); else expect(HOME_SCORES.z[i]).toBe(-Infinity); });
		expect(HOME_LINES.map((l) => l.ids)).toEqual(L.map((l) => l.ids));
		HOME_LINES.forEach((l, i) => l.p.forEach((v, j) => expect(v).toBeCloseTo(L[i].p[j], 3)));
		expect(HOME_CURVE.map((c) => [...c])).toEqual(Array.from({ length: 11 }, (_, i) => { const x = ten(w, HOME_SEED, free(i / 5)); return [kinds(x), odd(x)]; }));
		expect(L.every(ended)).toBe(true);
	});
	test('여러 연필로 나누어 써도 하나로 쓴 것과 같다', () => {
		const a = new Writer(Array.from({ length: 10 }, () => new Pen(g)), begin(HOME)), b = writer(HOME);
		for (const T of [2, 0.7]) expect(Array.from({ length: 10 }, (_, i) => a.line(rng(i), free(T), 16, i).ids)).toEqual(Array.from({ length: 10 }, (_, i) => b.line(rng(i), free(T)).ids));
	});
	test('온도 0이면 씨앗이 달라도 언제나 똑같다', () => {
		for (const c of ALL) { const w = writer(c); expect(kinds(Array.from({ length: 6 }, (_, z) => ten(w, z, { T: 0, k: z % 3, p: 1 })).flat())).toBe(1); }
	});
	test('온도를 높일수록 서로 다른 줄과 드문 조각이 든 줄이 는다 (씨앗 30개 평균)', () => {
		const w = writer(HOME), N = 30, at = (how: How) => { const L = Array.from({ length: N }, (_, z) => ten(w, z, how)); return [L.reduce((s, l) => s + kinds(l), 0) / N, L.reduce((s, l) => s + odd(l), 0) / N]; };
		const m = [0, 0.5, 1, 1.5, 2].map((T) => at(free(T)));
		for (let i = 1; i < m.length; i++) { expect(m[i][0]).toBeGreaterThan(m[i - 1][0]); expect(m[i][1]).toBeGreaterThanOrEqual(m[i - 1][1]); }
		expect(m[0]).toEqual([1, 0]); expect(m[1][1]).toBeLessThan(0.1); expect(m[4][0]).toBeGreaterThan(9); expect(m[4][1]).toBeGreaterThan(6);
		expect(at({ T: 2, k: 5, p: 1 })[1]).toBeLessThan(2); // 온도 2에서도 위에서 5개만 남기면 드문 조각이 거의 사라진다
	});
});

describe('화면에 적은 숫자', () => {
	const pct = (v: number) => (v * 100).toFixed(1), sum = (a: Float64Array, i = 0, j = a.length) => a.subarray(i, j).reduce((x, y) => x + y, 0);
	test('해 보기 2: 1등은 줄고 드문 조각 669개는 는다', () => {
		const w = writer(HOME), { s, q } = w.at(w.prompt), hot = soften(s.z, 2), r = q.findIndex((v) => v < 0.01), count = s.z.filter((v) => v > -Infinity).length;
		expect([piece(s.order[0]), pct(q[0]), pct(hot[0]), count, count - r, pct(sum(q, r)), pct(sum(hot, r))]).toEqual(['재미있는', '18.8', '8.2', 685, 669, '2.7', '28.9']);
		expect(odd(ten(w, HOME_SEED, free(2)))).toBe(7);
	});
	test('해 보기 3: p는 자리마다 남기는 개수가 다르고 k는 같다', () => {
		const at = (c: string, how: How) => { const w = writer(c); return kept(soften(w.at(w.prompt).s.z, how.T), how); };
		expect([at('', { T: 1, k: 0, p: 0.9 }), at(UMBRELLA, { T: 1, k: 0, p: 0.9 })]).toEqual([36, 1]);
		expect([at('', { T: 1, k: 5, p: 1 }), at(UMBRELLA, { T: 1, k: 5, p: 1 })]).toEqual([5, 5]);
		const w = writer(UMBRELLA); expect(pct(w.at(w.prompt).q[0])).toBe('99.9');
	});
	test('해 보기 4: 온도 0은 틀린 답을 되풀이하고, 온도 1은 가끔 맞힌다', () => {
		const w = writer(APPLES), { s, q } = w.at(w.prompt), right = encode('세')[0];
		expect(new Set(ten(w, 1, free(0)).map((l) => decode(l.ids)))).toEqual(new Set(['네 개 남았다.']));
		expect(pct(q[s.order.indexOf(right)])).toBe('29.2');
		const hit = ten(w, HOME_SEED, free(1)).filter((l) => l.ids[0] === right).length; expect(hit).toBe(3);
	});
	test('덜어 내는 셈 180문제: 1등이 맞은 비율과 온도 1에서 맞힐 확률', () => {
		const N = ['', '한', '두', '세', '네', '다섯', '여섯'], pen = new Pen(g); let n = 0, best = 0, one = 0;
		for (const x of ['사과', '딸기', '토마토', '귤', '배', '밤', '떡', '빵', '쿠키', '감자', '고구마', '옥수수']) for (let a = 2; a <= 6; a++) for (let b = 1; b < a; b++) {
			const last = (x.charCodeAt(x.length - 1) - 0xac00) % 28, ids = begin(`바구니에 ${x}${last ? '이' : '가'} ${N[a]} 개 있었다. 유나는 동생에게 ${N[b]} 개를 주었다. 이제 ${x}${last ? '은' : '는'}`);
			expect(ids).not.toContain(1);
			const q = pen.next(ids), right = encode(N[a - b])[0]; n++; one += q[right]; if (q.indexOf(Math.max(...q)) === right) best++;
		}
		expect([n, Math.round((best / n) * 100), Math.round((one / n) * 100)]).toEqual([180, 59, 43]);
	});
});
