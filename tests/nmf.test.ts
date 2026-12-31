import { describe, expect, it, vi } from 'vitest';
import { amounts, gap, improve, ink, miss, pieces, pile } from '../src/sims/nmf/algo.ts';
import { bar, crop, digitOf, full, heart, learned, M, N, noise, SAMPLES, sheets, startPieces, W } from '../src/sims/nmf/data.ts';
import { BOTH, PLUS } from '../src/sims/nmf/start.ts';
import { stroke } from '../src/worlds/digits/brush.ts';
/* scikit-learn 1.10 의 NMF(solver='cd'), numpy 의 svd, SciPy 의 nnls 로 같은 자료와 같은 처음 값을 돌린 결과 (tools/train/nmf_ref.py) */
import ref from './nmf.ref.json';
vi.setConfig({ testTimeout: 60_000 }); // 여러 시험이 함께 돌면 느려진다

const plus16 = learned(16, true), both16 = learned(16, false), P = pieces(plus16), B = pieces(both16);
const every = (P: readonly Float64Array[]) => P.map((_, k) => k), round = Math.round;
/** 글씨 한 장을 화면과 똑같이 나눈다 */
function made(x: Float64Array, P: readonly Float64Array[], plus: boolean) {
	const a = amounts(x, P, plus), y = pile(P, a, every(P), M), k = ink(P, a, every(P));
	return { a, used: [...a].filter((v) => Math.abs(v) >= 0.05).length, laid: round(k.laid), wiped: round(k.wiped), miss: round(gap(x, y) * 100) };
}

describe('바깥 기준과 견주기', () => {
	it('더하기만: 1·10·100번 고친 양과 조각이 scikit-learn 과 같다', () => {
		let s = noise(16);
		for (let t = 1; t <= 100; t++) {
			s = improve(sheets(), s, true);
			const R = ref.rounds[String(t) as '1'];
			if (!R) continue;
			expect(miss(sheets(), s)).toBeCloseTo(R.off, 8);
			[0, 24, 57, 199].forEach((i, q) => { for (let k = 0; k < 16; k++) expect(s.A[i * 16 + k]).toBeCloseTo(R.A[q][k], 6); });
			[150, 231, 252, 300].forEach((j, q) => { for (let k = 0; k < 16; k++) expect(s.Q[j * 16 + k]).toBeCloseTo(R.P[q][k], 6); });
		}
	});
	it('빼기도: 센 겹만 남긴 SVD 만큼 덜 어긋나고, 그보다 더 줄지는 않는다', () => {
		for (const [r, v] of BOTH) { const best = ref.svd[String(r) as '16'] * 100; expect(v).toBeGreaterThan(best - 0.006); expect(v).toBeLessThan(best + 0.02); }
		expect(miss(sheets(), both16)).toBeGreaterThanOrEqual(ref.svd['16'] - 1e-12);
	});
	it('글씨 한 장에 쓸 양이 SciPy 의 nnls, numpy 의 lstsq 와 같다', () => {
		for (const i of [24, 4, 182] as const) {
			const R = ref.amounts[String(i) as '24'], x = crop(full(i));
			amounts(x, P, true).forEach((v, k) => expect(v).toBeCloseTo(R.plus[k], 4));
			amounts(x, P, false).forEach((v, k) => expect(v).toBeCloseTo(R.both[k], 4));
		}
	});
	it('조각 둘로 만든 표는 조각 둘로 되돌아온다', () => {
		/* 겹치지 않는 두 획을 섞은 그림이면 답이 하나뿐이다 */
		const p = [Float64Array.of(1, 0.5, 0, 0), Float64Array.of(0, 0, 0.25, 1)], a = amounts(pile(p, [0.8, 0.3], [0, 1], 4), p, true);
		expect(a[0]).toBeCloseTo(0.8, 6); expect(a[1]).toBeCloseTo(0.3, 6);
		/* 지워야만 맞는 그림에는 더하기만으로 0을 쓴다 */
		expect(amounts([-1, -0.5, 0, 0], p, true)[0]).toBe(0); expect(amounts([-1, -0.5, 0, 0], p, false)[0]).toBeCloseTo(-1, 6);
	});
});

describe('화면에 싣는 것', () => {
	it('미리 셈한 처음 조각이 지금 셈한 것과 똑같다', () => startPieces().forEach((p, k) => expect([...p]).toEqual([...P[k]])));
	it('그래프: 화면의 값과 같고, 조각의 수가 같으면 빼기도 쓰는 쪽이 늘 덜 어긋난다', () => {
		PLUS.forEach(([r, v], i) => { expect(BOTH[i][0]).toBe(r); expect(BOTH[i][1]).toBeLessThan(v); if (i) expect(v).toBeLessThan(PLUS[i - 1][1]); });
		expect((miss(sheets(), plus16) * 100).toFixed(1)).toBe('22.6'); expect((miss(sheets(), both16) * 100).toFixed(1)).toBe('20.0');
		expect(PLUS.find((v) => v[0] === 16)![1]).toBeCloseTo(miss(sheets(), plus16) * 100, 2);
	});
	it('본보기는 숫자마다 스무 장이고 첫 장이 되풀이되지 않는다', () => SAMPLES.forEach((v, d) => { expect(v.length).toBe(20); expect(new Set(v).size).toBe(20); expect(v.every((i) => digitOf(i) === d)).toBe(true); }));
	it('잘라 낸 가장자리에는 잉크가 거의 없다', () => { let all = 0, kept = 0; for (let i = 0; i < N; i++) { const f = full(i); all += f.reduce((s, v) => s + v, 0); kept += crop(f).reduce((s, v) => s + v, 0); } expect(kept / all).toBeGreaterThan(0.985); });
});

describe('글에 쓴 사실', () => {
	const four = crop(full(SAMPLES[4][0]));
	it('처음 화면의 4: 조각 7개, 125칸을 칠하고 지우지 않는다. 18% 어긋난다', () => expect(made(four, P, true)).toMatchObject({ used: 7, laid: 125, wiped: 0, miss: 18 }));
	it('빼기도 쓰면 257칸을 칠했다가 142칸을 지우고, 원래에 더 가깝다', () => expect(made(four, B, false)).toMatchObject({ used: 10, laid: 257, wiped: 142, miss: 15 }));
	it('선 하나: 더하기만이면 조각 1개, 빼기도 쓰면 13개', () => { expect(made(crop(bar()), P, true).used).toBe(1); expect(made(crop(bar()), B, false).used).toBe(13); });
	it('선을 다른 자리에 그으면 더하기만도 평균 네댓 개를 쓴다. 어느 자리에서나 빼기도 쓰는 쪽이 더 많이 쓴다', () => {
		const line = (...p: [number, number, number, number]) => { const g = new Float32Array(784); stroke(g, ...p); return crop(g); }, at = Array.from({ length: 17 }, (_, i) => 6 + i);
		for (const all of [at.map((y) => line(8, y, 20, y)), at.map((x) => line(x, 8, x, 20))]) {
			const p = all.map((x) => made(x, P, true).used), mean = p.reduce((s, v) => s + v, 0) / p.length;
			expect(mean).toBeGreaterThan(4); expect(mean).toBeLessThan(5);
			all.forEach((x, i) => expect(made(x, B, false).used).toBeGreaterThan(p[i]));
		}
	});
	it('하트는 어느 쪽도 못 만든다', () => { for (const [Q, plus] of [[P, true], [B, false]] as const) expect(made(crop(heart()), Q, plus).miss).toBeGreaterThan(28); });
	it('조각 6개: 4·0·1을 닮은 글씨가 통째로 나오고, 처음 화면의 4는 잉크의 4분의 3을 4를 닮은 조각이 칠한다', () => {
		const Q = pieces(learned(6, true)), mean = Array.from({ length: 10 }, () => new Float64Array(M));
		for (let i = 0; i < N; i++) crop(full(i)).forEach((v, j) => { mean[digitOf(i)][j] += v / 20; });
		const like = (a: Float64Array, b: Float64Array) => { let s = 0, p = 0, q = 0; for (let j = 0; j < M; j++) { s += a[j] * b[j]; p += a[j] ** 2; q += b[j] ** 2; } return s / Math.sqrt(p * q); };
		const near = Q.map((p) => { const c = mean.map((m) => like(p, m)); return c.indexOf(Math.max(...c)); });
		for (const d of [4, 0, 1]) expect(near, String(near)).toContain(d);
		const a = amounts(four, Q, true), each = every(Q).map((k) => ink(Q, a, [k]).laid), top = Math.max(...each);
		expect(near[each.indexOf(top)]).toBe(4); expect(top / each.reduce((s, v) => s + v, 0)).toBeCloseTo(0.75, 1);
	});
	it('오른쪽 위와 왼쪽 아래가 한 조각에 붙은 것이 있다', () => {
		const share = P.map((p) => { const q = [0, 0, 0, 0]; p.forEach((v, j) => { q[(Math.floor(j / W) >= W / 2 ? 2 : 0) + (j % W >= W / 2 ? 1 : 0)] += v; }); const all = q.reduce((s, v) => s + v, 0); return q.map((v) => v / all); });
		expect(share.some((q) => q[1] > 0.3 && q[2] > 0.3 && q[0] < 0.2 && q[3] < 0.2), share.map((q) => q.map((v) => v.toFixed(2)).join(' ')).join(' | ')).toBe(true);
	});
	it('글씨를 네 칸 밀면 같은 조각으로는 22.6%가 30.5%로 커진다', () => {
		let t = 0;
		for (let i = 0; i < N; i++) { const x = crop(full(i)), y = Float64Array.from({ length: M }, (_, j) => (j % W >= 4 ? x[j - 4] : 0)); t += gap(y, pile(P, amounts(y, P, true), every(P), M)) ** 2 / N; }
		expect((Math.sqrt(t) * 100).toFixed(1)).toBe('30.5');
	});
	it('씨앗을 바꾸어도: 더하기만 쓰면 조각이 좁은 자리에 모이고 지운 잉크가 없다. 빼기도 쓰면 온 칸에 퍼지고 칠한 것의 절반을 지운다', () => {
		for (const seed of [1, 2, 3, 5, 7]) for (const plus of [true, false]) {
			const Q = pieces(learned(16, plus, seed)), half = Q.reduce((t, p) => { const v = [...p].map(Math.abs).sort((a, b) => b - a), all = v.reduce((s, q) => s + q, 0); let s = 0, i = 0; while (s < all / 2) s += v[i++]; return t + i / 16; }, 0);
			let used = 0, laid = 0, wiped = 0;
			for (let i = 0; i < N; i += 4) { const q = made(crop(full(i)), Q, plus); used += q.used / 50; laid += q.laid; wiped += q.wiped; }
			if (plus) { expect(half).toBeLessThan(35); expect(used).toBeLessThan(9); expect(wiped).toBe(0); } else { expect(half).toBeGreaterThan(75); expect(used).toBeGreaterThan(12); expect(wiped / laid).toBeGreaterThan(0.45); }
		}
	});
});
