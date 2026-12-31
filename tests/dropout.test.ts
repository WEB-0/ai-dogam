import { describe, expect, it } from 'vitest';
import { rng } from '../src/kit/rng.ts';
import { answer, DOTS, finish, grad, H, half, learn, make, newGap, scatter, seenGap, squash, toss, type Net } from '../src/sims/dropout/algo.ts';
import { FRESH, SEEN, TIMES, WINS } from '../src/sims/dropout/runs.ts';

/* 바깥 기준은 PyTorch 2.15(배정밀도). 같은 처음 값을 두 언어에서 만들려고 간단한 난수를 쓴다 */
const plain = (k: number, seed: number) => { let v = BigInt(seed); return Array.from({ length: k }, () => { v = (v * 1103515245n + 12345n) % 2147483648n; return Number(v) / 2147483648; }); };
function start() {
	const u = plain(4 * H + 40, 7), n: Net = make(1);
	for (let k = 0; k < H; k++) { n.w[2 * k] = 2.4 * u[k] - 1.2; n.w[2 * k + 1] = 4 * u[H + k] - 2; n.w[2 * H + k] = 0.4 * u[2 * H + k] - 0.2; }
	n.w[3 * H] = 0.1;
	return { n, pts: u.slice(3 * H, 3 * H + 16).map((a) => ({ x: 6 * a - 3, y: 1.3 * Math.sin(1.1 * (6 * a - 3)) })) };
}
const pick = [0, 1, 5, 40, 95, 96, 110, 143, 144];

describe('드롭아웃', () => {
	it('칸을 끄고 1.5배로 키운 기울기가 PyTorch 와 같다', () => {
		const { n, pts } = start(), on = Uint8Array.from({ length: H }, (_, k) => (k % 3 ? 1 : 0)), g = grad(n, pts, on, 1.5);
		const want = [0, 0, 0.04121686518099025, -0.2425451844526071, -0.13178047374582827, 0, 3.9086021970806684, 2.709586757309456, 0.9660532618752797];
		pick.forEach((i, j) => expect(g[i]).toBeCloseTo(want[j], 10));
	});
	it('걸음마다 다른 칸을 끄며 60걸음 배운 가중치가 PyTorch 의 Adam 과 같다', () => {
		const { n, pts } = start();
		for (let t = 0; t < 60; t++) learn(n, pts, Uint8Array.from({ length: H }, (_, k) => ((k * 7 + t * 5) % 4 < 2 ? 0 : 1)), 2, 0.03, 5000);
		const want = [0.3281939071560544, -1.2078007809814375, -0.762235870462568, -0.90059895788923, 1.3842040976508854, 0.13487466894187816, 0.0014686801287289277, 0.05804114982875954, 0.11182658069313992];
		pick.forEach((i, j) => expect(n.w[i]).toBeCloseTo(want[j], 9));
		[-2, 0, 1.5].forEach((x, i) => expect(answer(n, x)).toBeCloseTo([-0.9001409351167026, -0.08227987090019223, 1.1834738434605172][i], 9));
	});
	it('빠른 tanh 는 Math.tanh 와 같다', () => { for (let z = -30; z <= 30; z += 0.37) expect(squash(z)).toBeCloseTo(Math.tanh(z), 13); });
	it('끄는 비율대로 꺼지고, 하나도 안 남는 일은 없고, 절반 끄기는 꼭 절반이다', () => {
		const r = rng(1); let off = 0;
		for (let i = 0; i < 4000; i++) off += toss(r, 0.3).filter((v) => !v).length / H / 4000;
		expect(off).toBeCloseTo(0.3, 2);
		for (let i = 0; i < 4000; i++) expect(toss(r, 0.9).includes(1)).toBe(true);
		expect(half(r).filter((v) => !v).length).toBe(H / 2);
	});
	it('키워 배운 칸의 값은 평균 내면 모두 켠 값과 같다', () => {
		const n = make(3), r = rng(9); let a = 0; const N = 60000;
		for (let i = 0; i < N; i++) a += answer(n, 1.2, toss(r, 0.5), 2) / N;
		expect(a).toBeCloseTo(answer(n, 1.2), 1.5);
	});
	it('실어 둔 40번 평균은 같은 코드로 다시 돌린 값이고, 횟수도 맞다', () => {
		expect([TIMES, SEEN.length, FRESH.length, WINS.length]).toEqual([40, 10, 10, 10]);
		/* 씨앗 여섯 개만 다시 돌려 평균 둘레에 있는지 본다 */
		for (const i of [0, 5, 9]) {
			let a = 0; for (let s = 1; s <= 6; s++) a += newGap(finish(s, i / 10)) / 6;
			expect(Math.abs(a - FRESH[i])).toBeLessThan(0.06);
		}
		expect(WINS[5]).toBeGreaterThan(0.9 * TIMES); expect(WINS[5]).toBeLessThan(TIMES); expect(WINS[7]).toBeLessThan(WINS[5]); // 그래프 아래 글이 말하는 횟수
		expect(FRESH[2]).toBeLessThan(FRESH[0] / 1.8); expect(FRESH[9]).toBeGreaterThan(FRESH[0]);
		for (let i = 1; i < 10; i++) expect(SEEN[i]).toBeGreaterThan(SEEN[i - 1]);
	}, 60000);
	it('첫 화면의 점 묶음에서 해 보기의 글이 말하는 일이 그대로 일어난다', () => {
		const pts = scatter(1002), a = finish(2, 0), b = finish(2, 0.5), c = finish(2, 0.9);
		expect(pts.length).toBe(DOTS);
		expect(seenGap(a, pts)).toBeLessThan(0.01); expect(newGap(a)).toBeGreaterThan(1.5 * newGap(b)); expect(seenGap(b, pts)).toBeGreaterThan(0.2);
		expect(newGap(c)).toBeGreaterThan(newGap(a)); expect(seenGap(c, pts)).toBeGreaterThan(0.4);
		const on = half(rng(500)); expect(newGap(a, on, 2)).toBeGreaterThan(1.5); expect(newGap(b, on, 2)).toBeLessThan(0.4);
		const q = pts.map((v, i) => (i === 5 ? { x: v.x, y: 1.6 } : v)), qa = finish(2, 0, q), qb = finish(2, 0.5, q);
		expect(Math.abs(answer(qa, q[5].x) - 1.6)).toBeLessThan(0.05); expect(answer(qb, q[5].x)).toBeLessThan(0.3);
	}, 60000);
	it('점이 열 배면 모두 켠 쪽도 얌전하고, 절반을 끈 쪽이 조금 더 틀린다', () => {
		const pts = scatter(1002, 160), a = finish(2, 0, pts), b = finish(2, 0.5, pts);
		expect(newGap(a)).toBeLessThan(0.15); expect(newGap(b)).toBeGreaterThan(newGap(a));
	}, 60000);
});
