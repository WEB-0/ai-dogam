import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, test, vi } from 'vitest';
import { rng } from '#kit/rng.ts';
import { Pen } from '../src/worlds/nextword/pen.ts';
import { EOS, begin, decode, loadGpt, piece, type Gpt } from '../src/worlds/story/model.ts';
import { STORIES } from '../src/worlds/story/corpus.ts';
import { beam, best, each, route, tree, type Next, type Path } from '../src/sims/beam-search/algo.ts';
import { HOME, HOME_NEXT, MISS, MISS_N } from '../src/sims/beam-search/first.ts';

let g: Gpt;
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });
beforeAll(async () => { g = await loadGpt(); });
const stop = (id: number) => id === EOS || piece(id) === '.';
function ask(text: string): Next {
	const pen = new Pen(g), head = begin(text), memo = new Map<string, readonly (readonly [number, number])[]>();
	return (ids) => { const k = ids.join(); let v = memo.get(k); if (!v) memo.set(k, (v = pen.next([...head, ...ids]).map((p, i) => [i, p] as const).sort((a, b) => b[1] - a[1]))); return v; };
}
const pick = (n: Next, w: number, byEach = false) => beam(n, stop, w, byEach).at(-1)!.keep[0], say = (h: Path) => decode(h.ids), pct = (v: number) => (v * 100).toFixed(v < 0.01 ? 2 : 1);
const GIFT = HOME, TURTLE = '숲에 거북이 한 마리가 살았다. 어느 날 거북이는', JIU = '지우는', DAY = '오늘은 할머니의 생신이었다.';

describe('찾는 법', () => {
	test('후보 1–8개로 찾은 문장과 확률이 모두 AllenNLP 2.10.1 의 빔 서치와 같다', () => {
		type Ref = { text: string; width: number; found: [number[], number][] };
		const ref: Ref[] = JSON.parse(readFileSync('tests/beam-search.ref.json', 'utf8')), by = new Map<string, Next>();
		expect(ref.length).toBe(48);
		for (const r of ref) {
			if (!by.has(r.text)) by.set(r.text, ask(r.text));
			const mine = beam(by.get(r.text)!, stop, r.width).at(-1)!.keep;
			expect(mine.map((h) => h.ids), `${r.text} ${r.width}`).toEqual(r.found.map((f) => f[0]));
			mine.forEach((h, i) => expect(Math.abs(Math.log(h.all) - r.found[i][1])).toBeLessThan(2e-5));
		}
	});
	test('전체 1등은 모든 문장을 하나하나 만들어 본 것과 같다 (조각 5가지, 길이 6까지인 언어 40개)', () => {
		let differ = 0;
		for (let s = 0; s < 40; s++) {
			const r = rng(s), V = 5, table = new Map<string, readonly (readonly [number, number])[]>();
			/* 길이 6에서는 반드시 끝난다. 조각 0이 마침표 */
			const next: Next = (ids) => { const k = ids.slice(-2).join() + '|' + ids.length; let v = table.get(k); if (!v) { const w = Array.from({ length: V }, () => r.next() ** 3), a = w.reduce((x, y) => x + y, 0); v = (ids.length === 5 ? [[0, 1] as const] : w.map((x, i) => [i, x / a] as const)).slice().sort((x, y) => y[1] - x[1]); table.set(k, v); } return v; };
			let top = 0, line = '', sum = 0;
			const go = (ids: number[], p: number) => { for (const [id, q] of next(ids)) if (id === 0) { sum += p * q; if (p * q > top) { top = p * q; line = [...ids, id].join(); } } else go([...ids, id], p * q); };
			go([], 1);
			const b = best(next, (id) => id === 0);
			expect(sum).toBeCloseTo(1, 10); expect(b.ids.join()).toBe(line); expect(b.all).toBeCloseTo(top, 12);
			expect(beam(next, (id) => id === 0, 700).at(-1)!.keep[0].ids.join()).toBe(line); // 후보를 다 들고 가면 완전 탐색과 같다
			if (beam(next, (id) => id === 0, 1).at(-1)!.keep[0].ids.join() !== line) differ++;
		}
		expect(differ).toBeGreaterThan(10); // 1등만 고르면 자주 놓친다
	});
	test('나무는 갈래를 빠짐없이 담고, 매번 1등만 고른 길은 맨 윗줄에 놓인다', () => {
		for (const text of [GIFT, TURTLE, JIU, DAY]) {
			const n = ask(text), all = [1, 2, 3, 4, 5].flatMap((w) => [false, true].flatMap((e) => beam(n, stop, w, e).flatMap((s) => s.keep))), t = tree(n, [...all, best(n, stop)]), at = new Map(t.nodes.map((x) => [x.key, x]));
			for (const h of all) expect(at.get(h.ids.join())!.all).toBeCloseTo(h.all, 12);
			for (const k of route(pick(n, 1))) expect(at.get(k)!.row).toBe(0);
			expect(t.rows).toBeLessThanOrEqual(10);
			expect(new Set(t.nodes.map((x) => `${x.row} ${x.depth}`)).size).toBe(t.nodes.length); // 두 마디가 한 자리에 놓이지 않는다
		}
	});
});

describe('화면에 적은 문장과 숫자', () => {
	test('생신 선물: 1등만 고르면 놓치는 문장을 후보 둘이면 찾는다', () => {
		const n = ask(GIFT), a = pick(n, 1), b = best(n, stop);
		expect([say(a), pct(a.p[0]), pct(a.all)]).toEqual(['새 우산을 준비했다.', '23.7', '3.8']);
		expect([say(b), pct(b.p[0]), pct(b.all)]).toEqual(['꽃을 준비했다.', '21.3', '15.0']);
		for (const w of [2, 3, 4, 5]) expect(pick(n, w).ids).toEqual(b.ids);
	});
	test('지우는: 후보 셋부터 짧은 문장이 이기고, 조각 하나의 평균으로 견주면 긴 문장이 이긴다', () => {
		const n = ask(JIU), long = '할머니와 함께 텃밭에 감자를 심었다.', short = '도서관에 갔다.';
		expect([1, 2, 3, 4, 5].map((w) => say(pick(n, w)))).toEqual(['할아버지와 함께 텃밭에 토마토를 심었다.', long, short, short, short]);
		expect([2, 3, 4, 5].map((w) => say(pick(n, w, true)))).toEqual([long, long, long, long]);
		expect([pct(pick(n, 2).all), pct(pick(n, 3).all), pct(each(pick(n, 2))), pct(each(pick(n, 3)))]).toEqual(['0.21', '5.6', '50.5', '48.7']);
		expect(say(best(n, stop))).toBe(short);
	});
	test('이름 열두 개로 시작하면 후보 1개는 모두 9조각, 5개는 모두 4조각짜리 문장을 고른다', () => {
		for (const [w, len] of [[1, 9], [2, 9], [5, 4]]) for (const name of ['민수', '지우', '유나', '서아', '은호', '태오', '보라', '하준이', '서연이', '지민이', '예은이', '도윤이']) expect(pick(ask(name + '는'), w).ids.length, name).toBe(len);
	});
	test('할머니의 생신: 후보 다섯이 비슷한 문장으로 차서 다섯째 조각에서 전체 1등을 버린다', () => {
		const n = ask(DAY), b = best(n, stop), S = beam(n, stop, 5), lost = S.findIndex((s) => !s.keep.some((h) => b.ids.slice(0, h.ids.length).join() === h.ids.join()));
		expect([say(b), pct(b.all), lost + 1]).toEqual(['서연이는 선물로 꽃을 준비했다.', '0.55', 5]);
		expect(S[lost].keep.map((h) => say(h).replace(/^\S+는 /, ''))).toEqual(Array(5).fill('선물로 새'));
		expect([say(pick(n, 5)), pct(pick(n, 5).all)]).toEqual(['서연이는 선물로 새 우산을 준비했다.', '0.18']);
	});
	test('거북이: 후보 둘이면 전체 1등을 찾는다', () => {
		const n = ask(TURTLE);
		expect([say(pick(n, 1)), pct(pick(n, 1).all), say(pick(n, 2)), pct(pick(n, 2).all), say(best(n, stop))]).toEqual(['커다란 사과를 찾았다.', '10.4', '밤을 많이 주웠다.', '24.9', '밤을 많이 주웠다.']);
	});
	test('빠짐없이 뒤지려면 문장이 늘 때마다 물을 것이 크게 는다', () => {
		/* 곱이 가장 큰 갈래부터 잇는다. 꺼낸 갈래가 이미 문장 S개라면 그것이 전체 1등이다. floor 보다 작은 갈래는 꺼낼 차례가 오지 않는다 */
		const asked = (n: Next, S: number, floor: number) => {
			const open = [{ ids: [] as number[], p: 1, left: S }];
			for (let k = 0; ; k++) {
				let b = 0;
				open.forEach((h, i) => { if (h.p > open[b].p) b = i; });
				const h = open[b];
				if (!h.left) return k;
				open[b] = open.at(-1)!; open.pop();
				for (const [id, p] of n(h.ids)) if (h.p * p > floor) open.push({ ids: [...h.ids, id], p: h.p * p, left: h.left - +(piece(id) === '.') });
			}
		};
		expect([asked(ask('지우는'), 1, 0.04), asked(ask('지우는'), 2, 0.008), asked(ask('지우는'), 3, 0.002)]).toEqual([8, 118, 879]);
	});
	test('첫 화면에 담아 둔 확률로 그린 나무가 모델이 그린 것과 같다', () => {
		const grow = (n: Next) => tree(n, [...[1, 2, 3, 4, 5].flatMap((w) => [false, true].flatMap((e) => beam(n, stop, w, e).flatMap((s) => s.keep))), best(n, stop)]), a = grow(ask(HOME)), b = grow((ids) => HOME_NEXT[ids.join()] ?? []);
		expect(b.nodes.map((x) => [x.key, x.row, x.rest.length])).toEqual(a.nodes.map((x) => [x.key, x.row, x.rest.length]));
		b.nodes.forEach((x, i) => expect(x.all).toBeCloseTo(a.nodes[i].all, 4));
	});
	test('후보를 둘만 들고 가도 놓치는 앞말이 크게 준다 (그래프의 앞말 가운데 열에 하나)', () => {
		const all = [...new Set(STORIES.flatMap((s) => { const q = s.text.split(/(?<=\.) /); return q.flatMap((x, i) => x.split(' ').slice(0, 3).map((_, k, w) => [...q.slice(0, i), ...w.slice(0, k)].join(' '))); }))].filter((c) => begin(c).length <= 46);
		expect(all.length).toBe(MISS_N);
		const some = all.filter((_, i) => i % 10 === 3), rate = [1, 2, 3, 5].map(() => 0);
		for (const c of some) { const n = ask(c), b = best(n, stop); [1, 2, 3, 5].forEach((w, i) => { if (pick(n, w).ids.join() !== b.ids.join()) rate[i] += 100 / some.length; }); }
		[1, 2, 3, 5].forEach((w, i) => expect(Math.abs(rate[i] - MISS.find((m) => m[0] === w)![1]), `후보 ${w}개`).toBeLessThan(4));
		expect(rate[1]).toBeLessThan(rate[0] / 2);
	});
});
