/* 90번 RNN 쪽의 그래프 아래와 ‘어떻게 움직이나’에 적은 말. 계산이 torch.nn 과 같은지는 memory.test.ts 가 본다 */
import { expect, it } from 'vitest';
import type { Packed } from '../src/kit/nn';
import { rng } from '../src/kit/rng';
import { best, Machine, trace } from '../src/worlds/memory/cells';
import { PEOPLE, quiz, since, tale, truth } from '../src/worlds/memory/tale';
import measured from '../src/worlds/memory/measured.json';
import usual from '../src/worlds/memory/rnn.json';
import lucky from '../src/worlds/memory/lucky.json';

const R = new Machine('rnn', usual as Packed), L = new Machine('rnn', lucky as Packed), Q = quiz(rng(11), 1500);
/** 처음 보는 이야기에서 사람마다, 움직인 뒤 지나간 문장 수마다 맞힌 비율 */
const each = (m: Machine) => {
	const ok = PEOPLE.map(() => new Array<number>(12).fill(0)), num = PEOPLE.map(() => new Array<number>(12).fill(0));
	for (const l of Q) { const s = m.read(l); for (let t = 0; t < 12; t++) { const at = truth(l, t), ago = since(l, t), p = m.answer(s[3 * t + 2]); at.forEach((to, i) => { if (to >= 0) { num[i][ago[i]]++; if (best(p[i]) === to) ok[i][ago[i]]++; } }); } }
	return ok.map((v, i) => v.map((x, k) => x / num[i][k]));
};

it('열 대의 평균은 94%, 47%, 36%이고 네 문장 뒤에 다섯 대와 다섯 대로 갈린다', () => {
	const at = (k: number) => Math.round(measured.rnn.reduce((s, c) => s + c[k], 0) * 10), four = measured.rnn.map((c) => Math.round(c[4] * 100)).sort((a, b) => a - b);
	expect([at(0), at(4), at(11)]).toEqual([94, 47, 36]); expect([four[0], four[4], four[5], four[9]]).toEqual([22, 25, 64, 80]);
});
it('화면의 기계는 민수를 가장 빨리 잊고, 운 좋게 배운 기계는 민수를 가장 오래 기억한다', () => {
	const r = each(R), l = each(L), mid = (m: number[][], k: number) => (m[0][k] + m[1][k] + m[2][k]) / 3;
	for (let k = 1; k < 12; k++) { expect(r[0][k]).toBeLessThan(Math.min(r[1][k], r[2][k])); expect(r[0][k]).toBeLessThan(mid(r, k)); }
	for (let k = 2; k < 12; k++) { expect(l[0][k]).toBeGreaterThan(Math.max(l[1][k], l[2][k])); expect(l[0][k]).toBeGreaterThan(mid(l, k)); }
});
it('‘버스가’의 흔적은 ‘시장에’의 4분의 1쯤이고, 흔적은 잠깐 다시 길어지기도 한다', () => {
	const a = trace(R, tale(16), 0, 1), b = trace(R, tale(16), 1, 0);
	expect(b[1] / a[0]).toBeGreaterThan(0.22); expect(b[1] / a[0]).toBeLessThan(0.28); expect(a[3]).toBeGreaterThan(a[2]); expect(a[11]).toBeLessThan(a[0] * 0.3);
});
