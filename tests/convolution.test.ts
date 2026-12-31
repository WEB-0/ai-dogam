/* 합성곱 필터. SciPy 의 correlate2d 와 견주고(만드는 법 tools/train/convolution_ref.py), 글에 쓴 사실이 네 사진에서 정말 그런지 센다. */
import { describe, expect, test } from 'vitest';
import { FILTERS, M, N, SHOTS, shot, sweep, under, weigh, type FilterKey, type ShotKey } from '../src/sims/convolution/algo.ts';
import ref from './fixtures/convolution.json';

const mark = (a: ArrayLike<number>) => { let s = 0, q = 0, p = 0; for (let i = 0; i < a.length; i++) { s += a[i]; q += a[i] * a[i]; p += a[i] * (i + 1); } return [s, q, p]; };
const shots = Object.keys(SHOTS) as ShotKey[], keys = Object.keys(FILTERS) as FilterKey[];
const inside = (f: (r: number, c: number) => void) => { for (let r = 1; r <= M; r++) for (let c = 1; c <= M; c++) f(r, c); };

describe('SciPy 의 correlate2d 와 같은 값', () => {
	for (const s of shots) test(SHOTS[s].name, () => {
		const p = shot(s);
		expect(mark(p)).toEqual(ref.shots[s].photo);
		for (const k of keys) {
			const y = sweep(p, FILTERS[k].k);
			expect(mark(y)).toEqual(ref.shots[s][k].mark);
			expect(Array.from(y.slice(21 * N + 1, 21 * N + 47))).toEqual(ref.shots[s][k].row);
		}
	});
	test('아무 숫자로나 채운 필터 여섯', () => {
		for (const q of ref.random) expect(mark(sweep(Array.from({ length: N * N }, (_, i) => (q.seed[Math.floor(i / N)] * q.other[i % N]) % 101), q.w))).toEqual(q.mark);
	});
	test('창 하나의 셈과 그림의 점이 같다', () => {
		const p = shot('cat'), y = sweep(p, FILTERS.sharp.k);
		inside((r, c) => expect(weigh(under(p, r, c), FILTERS.sharp.k)).toBe(y[r * N + c]));
	});
});

describe('글에 쓴 사실', () => {
	test('합이 0인 필터는 고른 곳에서 0, 합이 S이면 밝기의 S배', () => {
		for (const c of [0, 13, 57, 100]) for (const k of keys) { const w = FILTERS[k].k, S = w.reduce((a, b) => a + b); expect(sweep(new Array(N * N).fill(c), w)[N * 9 + 9]).toBe(c * S + 0); }
		expect(FILTERS.v.k.reduce((a, b) => a + b)).toBe(0); expect(FILTERS.h.k.reduce((a, b) => a + b)).toBe(0);
	});
	test('가로 필터는 세로 필터의 줄과 칸을 맞바꾼 것', () => { for (let i = 0; i < 9; i++) expect(FILTERS.h.k[i]).toBe(FILTERS.v.k[(i % 3) * 3 + Math.floor(i / 3)]); });
	test('벽돌담: 세로 필터는 가로 줄눈을 거의 보지 못한다. 거꾸로도 그렇다', () => {
		const p = shot('brick'), v = sweep(p, FILTERS.v.k), h = sweep(p, FILTERS.h.k);
		const cross = (a: Int32Array, b: Int32Array) => { let s = 0, n = 0; inside((r, c) => { const i = r * N + c; if (Math.abs(a[i]) > 50) { s += Math.abs(b[i]); n++; } }); return [n, s / n]; };
		const [nh, vAtH] = cross(h, v), [nv, hAtV] = cross(v, h);
		console.log(`벽돌담: 가로 줄눈 ${nh}칸에서 세로 필터 평균 ${vAtH.toFixed(1)}, 세로 줄눈 ${nv}칸에서 가로 필터 평균 ${hAtV.toFixed(1)}`);
		expect(vAtH).toBeLessThan(12); expect(hAtV).toBeLessThan(30);
	});
	test('0에 가까운 칸의 몫과 처음 놓는 창', () => {
		for (const s of shots) {
			const p = shot(s), y = sweep(p, FILTERS.v.k); let n = 0, at = 0, best = 0;
			inside((r, c) => { if (Math.abs(y[r * N + c]) <= 20) n++; if (r > 14 && r < 34 && y[r * N + c] > best) { best = y[r * N + c]; at = r * N + c; } });
			const [r, c] = SHOTS[s].home;
			console.log(SHOTS[s].name, `±20 안쪽 ${((100 * n) / M / M).toFixed(0)}%`, `가장 큰 값 ${best} (${Math.floor(at / N)}줄 ${at % N}칸)`, `처음 창 ${under(p, r, c)} → 세로 ${y[r * N + c]}, 가로 ${sweep(p, FILTERS.h.k)[r * N + c]}`);
		}
		const sky = shot('rocket'); for (const [r, c] of [[8, 8], [12, 34], [10, 9]]) console.log('하늘', r, c, under(sky, r, c), weigh(under(sky, r, c), FILTERS.v.k), weigh(under(sky, r, c), FILTERS.h.k));
	});
});
