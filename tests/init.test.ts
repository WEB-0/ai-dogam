/* 가중치 초기화. 식, 층마다의 크기, 300번 고친 결과를 PyTorch 로 따로 돌린 값(tools/train/init_facts.py → init.ref.json)과 견준다.
   난수가 서로 달라 똑같지는 않으므로 씨앗 여러 개의 평균과 범위로 본다. 한 걸음씩 똑같은지는 depth.test.ts 가 본다 */
import { expect, test } from 'vitest';
import { finish, gain, PLACES, SAME, spec, teach } from '../src/sims/init/algo.ts';
import { Deep, HE, XAVIER, type Act } from '../src/worlds/depth/net.ts';
import { Lesson, look } from '../src/worlds/depth/train.ts';
import { columns, sizeText } from '../src/worlds/depth/view.ts';
import ref from './init.ref.json';

const REF = ref as Record<string, { size: number[]; right: number[] }>, IDS = Array.from({ length: 40 }, (_, i) => i);
const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
const see = (act: Act, sd: number, seed: number) => columns(look(new Deep(spec(act, sd, seed)), IDS), act);
const name = (act: Act, sd: number) => `${act} ${Math.log2(sd).toFixed(1)}`;

test('자비에는 tanh 에서, 허는 ReLU 에서 퍼짐을 한 층에 1배로 만든다', () => {
	expect(gain('tanh', XAVIER)).toBeCloseTo(1, 12);
	expect(gain('relu', HE)).toBeCloseTo(1, 12);
	expect(PLACES[2]).toBeCloseTo(XAVIER, 12);
	expect(PLACES[3]).toBeCloseTo(HE, 12);
});
test('값을 센 것을 모두 더하면 1이다', () => {
	for (const act of ['relu', 'tanh'] as const) for (const sd of PLACES) for (const c of see(act, sd, 1)) expect(c.bins.reduce((s, v) => s + v, 0) + c.off + c.over).toBeCloseTo(1, 4);
});
test('ReLU 는 시작하는 숫자를 절반으로 줄이면 10층의 값이 1024분의 1이 된다', () => {
	for (const seed of [1, 2, 3]) expect(see('relu', HE, seed)[9].size / see('relu', HE / 2, seed)[9].size).toBeCloseTo(1024, 1);
});
test('층마다 크기가 식과 PyTorch 에 맞는다', () => {
	const seeds = Array.from({ length: 24 }, (_, i) => i + 1);
	for (const act of ['relu', 'tanh'] as const) for (const sd of PLACES) {
		const all = seeds.map((s) => see(act, sd, s).map((c) => Math.log(c.size))), size = all[0].map((_, l) => mean(all.map((a) => a[l]))), want = REF[name(act, sd)].size;
		size.forEach((v, l) => expect(Math.abs(v - want[l]), `${name(act, sd)} ${l + 1}층 ${v} ${want[l]}`).toBeLessThan(0.06 + 0.045 * (l + 1)));
		if (act === 'relu') expect((size[9] - size[0]) / 9 / Math.LN2).toBeCloseTo(Math.log2(gain(act, sd)) / 2, 0.9);
	}
}, 60000);
test('300번 고친 뒤 맞힌 그림 수가 PyTorch 의 범위에 든다', () => {
	const at = (act: Act, t: number) => { const s = 2 ** t, r = REF[name(act, s)].right; return { got: finish(spec(act, s)), lo: Math.min(...r), hi: Math.max(...r) }; };
	for (const [act, t] of [['relu', -4], ['relu', -3], ['relu', -2.5], ['tanh', -4], ['tanh', -3], ['tanh', -2]] as const) {
		const { got, lo, hi } = at(act, t);
		expect(got, `${act} ${t} ${lo}–${hi}`).toBeGreaterThanOrEqual(lo - 20);
		expect(got, `${act} ${t} ${lo}–${hi}`).toBeLessThanOrEqual(hi + 20);
	}
	expect(finish(spec('tanh', 0.5))!).toBeLessThan(170);
}, 120000);
test('너무 크게 시작한 ReLU 는 꺼지는 것이 아니라 숫자가 넘쳐 멈춘다', () => {
	/* PyTorch 로 같은 가중치, 같은 차례를 돌리면 손실이 NaN 이 되기까지 허의 √2배는 3번, 2배와 2√2배는 2번 고친다 (씨앗 1–3 모두) */
	for (const [t, times] of [[-2, 3], [-1.5, 2], [-1, 2]] as const) for (const seed of [1, 2, 3]) {
		const L = teach(spec('relu', 2 ** t, seed));
		while (!L.broken && L.fixed < 20) L.step();
		expect([L.broken, L.fixed], `2^${t} 씨앗 ${seed}`).toEqual([true, times]);
		expect(Math.max(...REF[name('relu', 2 ** t)].right)).toBeLessThanOrEqual(30);
	}
});
test('모두 같은 숫자로 시작하면 칸 64개가 끝까지 똑같다', () => {
	const L = new Lesson(spec('relu', SAME, 1, true), 0.03);
	for (let i = 0; i < 300; i++) L.step();
	for (const h of look(L.net, IDS).h) for (let i = 0; i < 40; i++) expect(new Set(h.subarray(i * 64, i * 64 + 64)).size).toBe(1);
	expect(L.test().right).toBeLessThan(60);
}, 60000);
test('모두 0이면 값도 탓도 0이라 하나도 고쳐지지 않는다', () => {
	const L = new Lesson(spec('relu', 0, 1, true), 0.03);
	for (let i = 0; i < 20; i++) L.step();
	const c = columns(look(L.net, IDS), 'relu');
	expect(c.every((q) => q.size === 0 && q.back === 0)).toBe(true);
	expect(L.right).toBe(20);
});
test('크기를 짧게 적는다', () => {
	expect([0.00086, 0.0000021, 0.027, 0.94, 1.049, 28.4, 903, 28123, 905000, 5.3e7, 3.4e9, 2.4e28, Infinity, NaN, 0].map(sizeText)).toEqual(['0.00086', '0.0000021', '0.027', '0.94', '1.05', '28', '903', '2.8만', '91만', '5300만', '34억', '10²⁸', '∞', '∞', '0']);
});
