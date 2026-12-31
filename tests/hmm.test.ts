import { expect, test } from 'vitest';
import { allRight, alone, DAYS, draw, every, HOME, joint, lead, pathOf, rainy, sees, skill, START, trace, TRUE, turns, viterbi, type Model } from '../src/sims/hmm/algo';
import { rng } from '../src/kit/rng';

const best = (m: Model, obs: readonly number[]) => trace(viterbi(m, obs));
/* 완전 탐색: 날씨 2ⁿ가지를 하나도 버리지 않고 모두 곱해 본다 */
const brute = (m: Model, obs: readonly number[]) => { let top = 0; const go = (t: number, last: number, p: number) => { if (t === obs.length) { if (p > top) top = p; return; } for (const x of [0, 1]) go(t + 1, x, p * (t ? turns(m, last, x) : 0.5) * sees(m, x, obs[t])); }; go(0, 0, 1); return top; };
const hit = (a: readonly number[], b: readonly number[]) => a.filter((v, i) => v === b[i]).length;

test('우산 1,024가지 모두에서 비터비가 고른 길이 완전 탐색의 으뜸과 같다', () => {
	for (const stay of [0.5, 0.65, 0.8, 0.95]) for (let c = 0; c < 1024; c++) {
		const m = { ...HOME, stay }, obs = pathOf(c), p = best(m, obs), top = brute(m, obs);
		expect(joint(m, p, obs)).toBeCloseTo(top, 14); expect(Math.max(...viterbi(m, obs).v[DAYS - 1])).toBeCloseTo(top, 14);
	}
}, 60000);
test('NumPy 로 따로 짠 셈과 같다', () => {
	expect(best(HOME, START)).toEqual([0, 0, 0, 0, 0, 1, 1, 1, 1, 1]);
	expect(joint(HOME, best(HOME, START), START)).toBeCloseTo(9.01737e-5, 10);
	const e = every(HOME, START); expect(e[0].path).toEqual(best(HOME, START)); expect(e[0].p).toBeCloseTo(0.202672, 6); expect(e[1].p).toBeCloseTo(0.101336, 6);
	expect(e.reduce((s, a) => s + a.p, 0)).toBeCloseTo(1, 10);
	[0.04629, 0.05277, 0.29126, 0.07406, 0.11509, 0.69337, 0.75042, 0.46714, 0.83706, 0.87927].forEach((v, t) => expect(rainy(HOME, START)[t]).toBeCloseTo(v, 5));
	/* [이어질 확률, 하루 맞힘: 따로, 이어서, 열흘 모두 맞힘: 따로, 이어서] */
	for (const [stay, a, j, wa, wj] of [[0.5, 0.85, 0.85, 0.19687, 0.19687], [0.7, 0.85, 0.84325, 0.20068, 0.21436], [0.8, 0.85, 0.86264, 0.20462, 0.3187], [0.95, 0.85, 0.93739, 0.21857, 0.71599]]) {
		const k = skill({ ...HOME, stay }), w = allRight({ ...HOME, stay });
		expect(k.alone).toBeCloseTo(a, 5); expect(k.joined).toBeCloseTo(j, 5); expect(w.alone).toBeCloseTo(wa, 5); expect(w.joined).toBeCloseTo(wj, 5);
	}
}, 60000);
test('배수는 완전 탐색에서 그날만 다른 길 가운데 으뜸과 견준 값이다', () => {
	const e = every(HOME, START);
	for (let d = 0; d < DAYS; d++) expect(lead(HOME, START, d)).toBeCloseTo(e[0].p / e.find((q) => q.path[d] !== e[0].path[d])!.p, 8);
	expect(lead(HOME, START, 2)).toBeCloseTo(0.128 / 0.036, 8);
});
test('화면의 설명: 3일째 답은 4일째를 보고 나서 바뀐다', () => {
	const q = viterbi(HOME, START), share = (t: number) => q.v[t][1] / (q.v[t][0] + q.v[t][1]);
	expect(trace(q, 2)).toEqual([0, 0, 1]); expect(share(2)).toBeCloseTo(0.529, 3); expect(trace(q, 3)).toEqual([0, 0, 0, 0]);
	expect(alone(HOME, START)).toEqual(START); expect(hit(alone(HOME, START), TRUE)).toBe(8); expect(hit(best(HOME, START), TRUE)).toBe(10);
});
test('해 보기: 4일째 우산, 이어지지 않는 날씨, 하루걸러 바뀐 날씨', () => {
	const a = START.slice(); a[3] = 1;
	expect(best(HOME, a)).toEqual([0, 0, 1, 1, 1, 1, 1, 1, 1, 1]);
	for (let c = 0; c < 1024; c++) expect(best({ ...HOME, stay: 0.5 }, pathOf(c))).toEqual(alone(HOME, pathOf(c)));
	const z = [0, 1, 0, 1, 0, 1, 0, 1, 0, 1]; expect(hit(alone(HOME, z), z)).toBe(10); expect(hit(best(HOME, z), z)).toBe(6);
});
test('새로 뽑은 열흘은 정해 둔 확률을 따른다', () => {
	let same = 0, n = 0, wet = 0, w = 0, dry = 0, d = 0;
	for (let k = 1; k <= 3000; k++) { const q = draw(HOME, rng(k)); q.sky.forEach((x, t) => { if (t) { n++; if (x === q.sky[t - 1]) same++; } if (x) { wet++; w += q.obs[t]; } else { dry++; d += q.obs[t]; } }); }
	expect(same / n).toBeCloseTo(0.8, 1); expect(Math.abs(same / n - 0.8)).toBeLessThan(0.01); expect(Math.abs(w / wet - 0.9)).toBeLessThan(0.01); expect(Math.abs(d / dry - 0.2)).toBeLessThan(0.01);
});
