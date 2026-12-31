/* 배치·층 정규화. 고른 표는 PyTorch 의 BatchNorm1d, LayerNorm 과, 다 배운 뒤 맞힌 수는 PyTorch 로 따로 배운 값(tools/train/norm_facts.py → normalization.ref.json)과 견준다.
   신경망 전체의 값과 기울기는 depth.test.ts 가 PyTorch 와 견준다 */
import { expect, test } from 'vitest';
import * as nn from '../src/kit/nn.ts';
import { DEPTH, HOW, normalize, RATE, raw, SEEN, SMALL, spec, SPOTS } from '../src/sims/normalization/algo.ts';
import { N, X } from '../src/worlds/depth/digits.ts';
import { batchNorm, Deep, HE, type Norm } from '../src/worlds/depth/net.ts';
import { Lesson, look } from '../src/worlds/depth/train.ts';
import { columns } from '../src/worlds/depth/view.ts';
import ref from './normalization.ref.json';

/** norm_facts.py 의 sheet 와 똑같은 표 */
const sheet = (n: number, k: number) => Float32Array.from({ length: n * 64 }, (_, q) => { const i = Math.floor(q / 64), j = q % 64; return (1 + 0.3 * k) * Math.sin(1.7 * i + 0.9 * j) + Math.cos(0.4 * j) + 0.2 * k; });
const near = (a: ArrayLike<number>, b: ArrayLike<number>, d = 4) => { expect(a.length).toBe(b.length); for (let i = 0; i < a.length; i++) expect(a[i]).toBeCloseTo(b[i], d); };
const IDS = Array.from({ length: 40 }, (_, i) => i);
const finish = (m: Norm, sd: number, B = 20, seed = 1) => { const L = new Lesson(spec(m, sd, seed), RATE, B); while (L.seen < SEEN && !L.broken) L.step(); return L; };

test('표를 맞춘 값이 PyTorch 의 BatchNorm1d, LayerNorm 과 같다', () => {
	near(normalize(sheet(6, 0), 'batch').z, ref.batch);
	near(normalize(sheet(6, 0), 'layer').z, ref.layer);
	expect(normalize(sheet(6, 0), 'none').z).toEqual(sheet(6, 0));
});
test('모아 둔 평균과 폭으로 맞춘 값도 PyTorch 와 같다', () => {
	const stat = { mean: new Float32Array(64), var: new Float32Array(64).fill(1) }, one = nn.tensor(new Float32Array(64).fill(1), [64]), zero = nn.tensor(new Float32Array(64), [64]);
	for (const k of [0, 1, 2]) batchNorm(nn.tensor(sheet(6, k), [6, 64]), one, zero, stat);
	near(normalize(sheet(1, 3), 'batch', stat).z, ref.stored);
});
test('화면의 표는 신경망이 정말 지나간 값이다', () => {
	for (const m of HOW) for (const B of [20, 2]) {
		const net = new Deep(spec(m, SMALL)), v = look(net, IDS, { batch: B, back: false });
		for (const l of [0, 4, 9]) {
			const { z } = normalize(raw(net, v.h, IDS.slice(0, B), l), m);
			near(z.map((x) => Math.max(0, x)), v.h[l].subarray(0, B * 64), 4); // 배우기 전이라 γ=1, β=0
		}
	}
});
test('정규화를 하면 시작하는 숫자의 크기를 바꾸어도 층마다의 값이 그대로다', () => {
	const size = (m: Norm, sd: number) => columns(look(new Deep(spec(m, sd)), IDS, { batch: 20, back: false }), 'relu').map((c) => c.size);
	for (const m of ['batch', 'layer'] as const) for (const sd of [SMALL / 2, HE, 0.5]) near(size(m, sd), size(m, SMALL), 2);
	expect(size('none', SMALL)[DEPTH - 1] / size('none', SMALL / 2)[DEPTH - 1]).toBeCloseTo(1024, 0);
});
test('두 장씩 넣으면 배치 정규화를 거친 값은 거의 다 1 아니면 −1이다', () => {
	const net = new Deep(spec('batch', SMALL)), v = look(net, IDS, { batch: 2, back: false });
	for (let l = 0; l < DEPTH; l++) {
		const { z } = normalize(raw(net, v.h, [0, 1], l), 'batch');
		for (let j = 0; j < 64; j++) { expect(z[j]).toBeCloseTo(-z[j + 64], 3); expect(Math.abs(z[j])).toBeLessThanOrEqual(1); }
		expect(z.filter((q) => Math.abs(q) > 0.9).length, `${l + 1}층`).toBeGreaterThan(115); // 128개 가운데. 두 값이 아주 가까우면 폭에 더하는 작은 수 때문에 1보다 작다
	}
});
test('다 배운 뒤 맞힌 그림 수: 쪽에 적은 값, PyTorch 의 범위', () => {
	const range = (r: number[]) => [Math.min(...r) - 12, Math.max(...r) + 12];
	for (const [m, sd, B, want] of [['none', SMALL, 20, 41], ['batch', SMALL, 20, 199], ['layer', SMALL, 20, 200], ['batch', SMALL, 2, 24], ['layer', SMALL, 2, 200], ['none', HE, 20, 200]] as const) {
		const got = finish(m, sd, B).test().right, r = B === 20 ? ref.place[String(Math.log2(sd)) as '-3.5'] ?? ref.place['-2.5'] : ref.size['2'], [lo, hi] = range(r[m]);
		expect(got, `${m} ${sd} ${B}`).toBe(want);
		expect(got).toBeGreaterThanOrEqual(lo); expect(got).toBeLessThanOrEqual(hi);
	}
	const big = finish('none', 0.25);
	expect([big.broken, big.fixed]).toEqual([true, 3]);
}, 120000);
test('크게 시작하면 정규화 안 함은 정말 넘쳐서 멈춘다: 그래프의 오른쪽 끝, 글에 적은 187장', () => {
	const ends = (t: number) => [1, 2, 3, 4, 5].map((s) => { const L = finish('none', 2 ** t, 20, s); return L.broken ? 0 : L.test().right; });
	const at = { [-2]: ends(-2), [-1.5]: ends(-1.5), [-1]: ends(-1) };
	expect(at).toEqual({ [-2]: [0, 0, 0, 187, 0], [-1.5]: [0, 0, 0, 0, 0], [-1]: [0, 0, 0, 0, 0] });
	for (const [t, v] of SPOTS.none) if (t >= -2) expect(v).toBeCloseTo(at[t as -2].reduce((a, b) => a + b) / 5, 6);
	for (const m of ['batch', 'layer'] as const) expect(Math.min(...SPOTS[m].map(([, v]) => v))).toBeGreaterThan(166); // 글: 어디서 시작해도 평균 166장 넘게
});
test('식 옆의 그래프는 PyTorch 로 배운 평균과 가깝다', () => {
	for (const m of HOW) for (const [t, v] of SPOTS[m]) {
		const r = ref.place[t.toFixed(1) as '-3.5'][m], mean = r.reduce((a, b) => a + b, 0) / r.length;
		if (m === 'none' && t === -2) continue; // 넘치느냐 버티느냐가 씨앗에 달렸다(다섯 벌 가운데 한 벌이 버텼다)
		expect(Math.abs(v - mean), `${m} ${t}: ${v}, PyTorch ${mean}`).toBeLessThan(21);
	}
});
test('다 배운 배치 정규화 신경망은 한 장만 넣어도 답이 같다', () => {
	const L = finish('batch', SMALL), all = L.net.forward(nn.tensor(X, [N, 64]), 'stat').logits.data;
	for (const i of [0, 3, 57]) near(look(L.net, [i], { back: false, use: 'stat' }).logits, all.subarray(i * 10, i * 10 + 10), 3);
}, 30000);
