import { expect, test } from 'vitest';
import { HOME, meet, pass, put, settle, share, tomorrow, TRAP, traps, type Table } from '../src/sims/markov/algo';
import { rng } from '../src/kit/rng';

const close = (a: readonly number[], b: readonly number[], d = 6) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], d));

test('모이는 비율이 NumPy 의 고유벡터와 같다', () => {
	/* numpy.linalg.eig(P.T) 에서 고윳값 1 의 고유벡터를 합이 1이 되게 나눈 값 */
	const ref: [number, number[]][] = [
		[0, [0.714286, 0.214286, 0.071429]], [0.1, [0.5, 0.25, 0.25]], [0.3, [0.3125, 0.28125, 0.40625]],
		[0.6, [0.2, 0.3, 0.5]], [0.9, [0.147059, 0.308824, 0.544118]]
	];
	for (const [p, want] of ref) close(settle(put(HOME, 0, 2, p))!, want, 5);
});
test('아무 표에서나 천 번 곱한 결과가 연립방정식의 답과 같다', () => {
	const r = rng(1);
	for (let t = 0; t < 300; t++) {
		const P: Table = [0, 1, 2].map(() => { const a = [r.next(), r.next(), r.next()], s = a[0] + a[1] + a[2]; return a.map((v) => v / s); });
		let q = [1, 0, 0]; for (let i = 0; i < 1000; i++) q = tomorrow(q, P);
		close(q, settle(P)!, 9);
	}
});
test('확률 하나를 바꿔도 가로 합은 1이고 0과 1 사이에 머문다', () => {
	const r = rng(2); let P: Table = HOME;
	for (let t = 0; t < 2000; t++) {
		const i = r.int(3), j = r.int(3), v = r.int(21) / 20;
		P = put(P, i, j, v);
		expect(P[i][j]).toBe(v);
		for (const row of P) { expect(row.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9); for (const x of row) { expect(x).toBeGreaterThanOrEqual(-1e-9); expect(x).toBeLessThanOrEqual(1 + 1e-9); } }
	}
	close(put(HOME, 0, 2, 0.6)[0], [0.3, 0.1, 0.6]);
	close(put(HOME, 0, 2, 0.95)[0], [0, 0.05, 0.95]);
});
test('갇히는 표에서는 모이는 비율이 하나로 정해지지 않는다', () => {
	expect(traps(HOME)).toBe(1); expect(traps(TRAP)).toBe(2); expect(settle(TRAP)).toBeNull();
	expect(meet(TRAP, [1, 0, 0], [0, 0, 1])).toBeNull();
	expect(meet(HOME, [1, 0, 0], [0, 0, 1])).toBe(11); // NumPy 로 곱해 본 값: 10일째 0.0111, 11일째 0.0068
});
test('마을 백 곳씩 뽑아도 두 시작이 같은 비율로 모이고, 날씨는 계속 바뀐다', () => {
	const pi = settle(HOME)!; let gap = 0, changed = 0, n = 0; const sum = [0, 0, 0];
	for (let s = 1; s <= 200; s++) {
		const r = rng(s); let a: Uint8Array = new Uint8Array(100), b: Uint8Array = new Uint8Array(100).fill(2);
		for (let d = 0; d < 30; d++) { const x = pass(a, HOME, r); b = pass(b, HOME, r); if (d >= 14) { n++; changed += x.filter((v, i) => v !== a[i]).length; share(x).forEach((v, k) => (sum[k] += v)); } a = x; }
		gap += share(a)[0] - share(b)[0];
	}
	sum.forEach((v, k) => expect(v / n).toBeCloseTo(pi[k], 2));
	expect(Math.abs(gap / 200)).toBeLessThan(0.02);
	console.log('30일 뒤 두 쪽의 맑은 마을 차이(평균)', (gap / 2).toFixed(2), '곳, 비율이 모인 뒤에도 하루에 날씨가 바뀌는 마을', (changed / n).toFixed(1), '곳');
});
test('마을 한 곳을 오래 따라가도 같은 비율이 나온다', () => {
	const pi = settle(HOME)!; let worst = 0;
	for (let s = 1; s <= 50; s++) { const r = rng(s); let x: Uint8Array = new Uint8Array([2]); const c = [0, 0, 0]; for (let d = 0; d < 1000; d++) { x = pass(x, HOME, r); c[x[0]]++; } worst = Math.max(worst, Math.abs(c[0] / 1000 - pi[0])); }
	console.log('한 곳을 1000일 따라갔을 때 맑은 날 비율의 가장 큰 어긋남', worst.toFixed(3));
	expect(worst).toBeLessThan(0.12);
});
