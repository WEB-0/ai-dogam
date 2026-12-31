import { describe, expect, test } from 'vitest';
import { BOX, LANDS, LAP, RELATIONS, TOWNS, TransE, capital, factsOf, key, type Fact, type Land } from '../src/sims/transe/algo';
import { RELATIONS as KNOWN } from '../src/worlds/words/analogies';

const ALL = LANDS.map((l) => l[0]), LONG = 120_000;
const only = (l: Land, towns = false, more: (f: Fact) => boolean = () => false) => factsOf(towns).filter((f) => !(f[1] === '수도' && f[0] !== l) && !more(f));
const right = (m: TransE, side: readonly Land[]) => side.filter((l) => m.look().answer(l).name === capital(l));

describe('TransE', () => {
	test('사실이 겹치지 않고, 나라마다 말과 수도가 하나씩이다', () => {
		const a = factsOf(false), b = factsOf(true); expect([a.length, b.length]).toEqual([48, 83]); expect(new Set(b.map(key)).size).toBe(83);
		const names = LANDS.flatMap((l) => [...l]); expect(new Set([...names, ...Object.values(TOWNS).flat()]).size).toBe(48 + 15);
		/* 다른 자료의 나라와 수도 표에 함께 있는 나라는 서로 같아야 한다 */
		const pairs = new Map(KNOWN.find((r) => JSON.stringify(r).includes('서울') && JSON.stringify(r).includes('도쿄'))!.pairs.map((p) => [p[0], p[1]] as const)); let same = 0;
		for (const [l, c] of LANDS) if (pairs.has(l)) { expect(pairs.get(l)).toBe(c); same++; } expect(same).toBeGreaterThanOrEqual(11);
	});
	test('한 걸음이 PyTorch 의 자동 미분과 같다', () => {
		/* torch: relu(0.4 + ‖h+r−t‖ − ‖h+r−t′‖), 학습률 0.05 */
		const m = new TransE(1, factsOf(false)), i = (n: string) => m.index.get(n)!, set = (n: string, x: number, y: number) => { m.P[2 * i(n)] = x; m.P[2 * i(n) + 1] = y; };
		set('한국', 0.1, 0.2); set('서울', 0.7, 0.3); set('로마', 0.6, -0.2); const k = RELATIONS.indexOf('수도') * 2; m.R[k] = 0.4; m.R[k + 1] = -0.1;
		expect(m.learn(i('한국'), 0, i('서울'), i('한국'), i('로마'), 0.05)).toBeCloseTo(0.366615, 6);
		const at = (n: string) => m.look().at(n); const near = (a: readonly number[], b: readonly number[]) => a.forEach((v, d) => expect(v).toBeCloseTo(b[d], 5));
		near(at('한국'), [0.119544, 0.28279]); near(m.look().arrow('수도'), [0.419544, -0.01721]); near(at('서울'), [0.664645, 0.264645]); near(at('로마'), [0.615811, -0.247434]);
	});
	test('수도를 하나만 알려 줘도 가려 둔 열다섯 곳을 거의 다 맞히고, 선들이 나란하다', () => {
		/* 같은 사실과 손실로 따로 짠 PyTorch 판은 씨앗 100개에서 1,500곳 가운데 1,400곳(93%)을 맞혔다. 거의 다 틀리는 씨앗이 셋 섞여 있어 20개씩 끊으면 92–95%로 흔들린다 */
		let ok = 0, near = 0, off = 0, len = 0; const n = 60, side = ALL.filter((l) => l !== '한국');
		for (let s = 1; s <= n; s++) { const m = new TransE(s, only('한국')).train(), k = m.look(); ok += right(m, side).length; near += side.filter((l) => k.near(k.tip(l), l, '도시')[0].name === capital(l)).length; for (const l of side) off += k.miss(l) / side.length / n; len += Math.hypot(...k.arrow('수도')) / n; for (const e of k.P.keys()) expect(Math.abs(k.P[e])).toBeLessThanOrEqual(BOX[e % 2]); }
		expect(ok / (15 * n)).toBeGreaterThan(0.94); expect(near / (15 * n)).toBeGreaterThan(0.98); expect(off / len).toBeLessThan(0.12);
	}, LONG);
	test('이어 주는 사실까지 가리면 못 맞힌다', () => {
		let ok = 0; const n = 60; for (let s = 1; s <= n; s++) ok += right(new TransE(s, only('한국', false, (f) => f[0] === '도쿄')).train(), ['일본']).length; expect(ok / n).toBeLessThan(0.12);
	}, LONG);
	test('도시를 넷씩 가르치면 네 도시가 한 점에 겹치고, 가려 둔 수도는 찍은 만큼만 맞힌다', () => {
		let ok = 0, all = 0, together = 0, apart = 0; const n = 60, side = (Object.keys(TOWNS) as Land[]).filter((l) => l !== '한국');
		for (let s = 1; s <= n; s++) { const m = new TransE(s, only('한국', true), true).train(), k = m.look(); ok += right(m, side).length; all += side.length; together += k.apart(['서울', ...TOWNS['한국']!]) / n; apart += k.apart(ALL.map(capital)) / n; }
		/* 말에 관한 사실을 빼고 ‘에 있는 도시’만 가르쳐도 네 도시는 한 점에 모인다 */
		const town = new Set(Object.values(TOWNS).flat()); let a = 0, b = 0; for (let s = 1; s <= 30; s++) { const k = new TransE(s, only('한국', true, (f) => f[1] === '도시의 말' && town.has(f[0])), true).train().look(); a += k.apart(['도쿄', ...TOWNS['일본']!]); b += k.apart(ALL.map(capital)); } expect(a / b).toBeLessThan(0.05);
		expect(ok / all).toBeGreaterThan(0.15); expect(ok / all).toBeLessThan(0.36); expect(together / apart).toBeLessThan(0.03);
	}, LONG);
	test('화면에 쓰는 씨앗에서 글에 적은 대로 된다', () => {
		const go = (f: Fact[], towns = false) => new TransE(4044, f, towns).train(LAP), rest = ALL.filter((l) => l !== '한국');
		const start = new TransE(4044, only('한국')); expect(right(start, rest)).toEqual([]);
		expect(right(go(only('한국')), ALL)).toEqual(ALL);
		const cut = go(only('한국', false, (f) => f[0] === '도쿄')).look(); expect(cut.answer('일본').name).not.toBe('도쿄'); expect(cut.miss('일본')).toBeGreaterThan(0.7);
		expect(right(go(factsOf(false).filter((f) => f[1] !== '수도')), ALL)).toEqual([]);
		const four = go(only('한국', true), true); expect(right(four, ALL)).toEqual(ALL.filter((l) => l === '한국' || !TOWNS[l])); expect(four.look().answer('일본').name).toBe('오사카'); expect(four.look().apart(['도쿄', ...TOWNS['일본']!])).toBeLessThan(0.03);
	});
});
