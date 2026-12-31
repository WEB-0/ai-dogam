import { expect, test } from 'vitest';
import { after, bit, cellsOf, CELLS, ended, EMPTY, four, fourCells, H, moves, open, play, rest, W, type Pos } from '../src/worlds/boardgame/four';
import { rightMoves, solve, verdicts } from '../src/worlds/boardgame/solve';
import { Uct } from '../src/worlds/boardgame/uct';

/* 바깥 기준: 판을 글자로 두고 비트 연산도 가지치기도 쓰지 않은 파이썬 재귀에서 얻은 값.
   ‘둔 열들 열마다의 판정’이고 + 이김, 0 비김, - 짐, . 꽉 찬 열. 판정은 이제 둘 쪽에서 본 것 */
const TRUTH = [
	'4334411431031 -.-..', '04043341 -----', '4141230032340 0+0--', '2142004030 .---0', '3000110444 .00-0', '041220220401 .+.0+',
	'000331413 -+---', '11330331022010 ..0.-', '440011320422 ++00+', '000141033424 .00+0', '234324101134 00+0+', '402110023310123 ..000',
	'44140032200 .----', '030221004312331 .00.0', '0303404330411 .--.+', '0232343 -----', '3404402403013 .0+-.', '3432022 ---0-',
	'41412331 -+---', '32131131300 0.0.0', '32002103 +0++0', '2133432432002 -0..0', '024224013310211 0..-0', '030420 00-0-',
	'132103401 00++0', '224444131 -+00.', '3313310 --0.-', '2422020 -+.++', '324323 --00-', '103014 0+000',
	'13144334013 ---.-', '42414422312033 --.0.', '040434403031 .--+.', '4333213 0++.0', '210011 -0---', '022214303 -0+00',
	'044214303341113 0.0..', '444112124 0-00.', '11101220340 -.---', '341130014220 --00-', '24103000422211 .0.--', '12040130 00000',
	'2333423 0+0.0', '420011332 00000', '31410402034 0-+--', '110223002402 .+.00', '2213414034 --0--', '1034004023443 .--0.',
	'130022 ---0-', '2444340300 +++0.', '133134440341 ---..', '4342242323 --.0-', '0014013303 .++00', '042013321040 .0---',
	'2313342 --+--', '324121130424421 -..0.', '4441211120 -.+--', '022304 -0---', '014200 0000-', '41233212 -----'
];
/* 돌을 n개 놓아 나올 수 있는 판의 수. 모두 더하면 3,945,711 로 널리 알려진 값과 같다 */
const BOARDS = [1, 5, 25, 95, 345, 1070, 3230, 8325, 20088, 43505];
const sign = (v: (number | null)[]) => v.map((x) => (x === null ? '.' : x > 0 ? '+' : x < 0 ? '-' : '0')).join('');

test('규칙: 나올 수 있는 판의 수가 따로 짠 파이썬과 같다', () => {
	let layer = new Map<number, Pos>([[0, EMPTY]]); const got: number[] = [];
	for (const _ of BOARDS) {
		got.push(layer.size);
		const next = new Map<number, Pos>();
		for (const p of layer.values()) for (const c of moves(p)) { const q = play(p, c); next.set(q.me + (q.me | q.op), q); }
		layer = next;
	}
	expect(got).toEqual(BOARDS);
});
test('규칙: 네 칸을 잇는 방법은 17가지뿐이고, 판의 끝에서 옆 열로 이어지지 않는다', () => {
	let lines = 0;
	for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
		const cells = [0, 1, 2, 3].map((k) => [r + dr * k, c + dc * k]);
		if (!cells.every(([y, x]) => y < H && x >= 0 && x < W)) continue;
		const b = cells.reduce((s, [y, x]) => s | bit(y, x), 0); lines++;
		expect(four(b)).toBe(true); expect(fourCells(b)).toHaveLength(4);
		for (const [y, x] of cells) expect(four(b & ~bit(y, x))).toBe(false);
	}
	expect(lines).toBe(2 * 4 + 5 + 2 * 2);
	// 세 칸짜리 조각 둘을 어떻게 놓아도, 위 방법에 들지 않으면 four 가 참이 되지 않는다
	const all = Array.from({ length: CELLS }, (_, i) => bit(Math.floor(i / W), i % W));
	let bad = 0;
	for (let a = 0; a < CELLS; a++) for (let b = a + 1; b < CELLS; b++) for (let c = b + 1; c < CELLS; c++) for (let d = c + 1; d < CELLS; d++) { const m = all[a] | all[b] | all[c] | all[d]; if (four(m) !== fourCells(m).length > 0) bad++; }
	expect(bad).toBe(0);
});
test('규칙: 돌은 맨 아래 빈칸에 놓인다', () => {
	const p = after('2213'); // 먼저 둔 쪽 2, 1 / 나중 쪽 2, 3
	expect(cellsOf(p.me)).toEqual([[3, 1], [3, 2]]); expect(cellsOf(p.op)).toEqual([[2, 2], [3, 3]]);
	expect([0, 1, 2, 3, 4].map((c) => rest(p.me | p.op, c))).toEqual([3, 2, 1, 2, 3]);
	expect(open(after('0101').me | after('0101').op, 0)).toBe(true); expect(rest(after('0000').me | after('0000').op, 0)).toBe(-1);
	expect(ended(after('0101010'))).toBe(-1);
});
test('완전 탐색의 판정이 따로 짠 파이썬과 같다', () => {
	for (const row of TRUTH) { const [line, want] = row.split(' '); expect(sign(verdicts(after(line))), line).toBe(want); }
	expect(sign(verdicts(EMPTY))).toBe('-000-'); expect(solve(EMPTY) + 0).toBe(0); expect(rightMoves(EMPTY)).toEqual([1, 2, 3]);
});

/* 파이썬에서 모든 갈래의 평균을 그대로 셈한 값: 열마다, 거기에 두고 그 뒤로 둘 다 아무 데나 둘 때 이기는 비율 (비김은 반) */
const LOOSE = { '142440': [0.47774, 0.578883, 0.647758, 0.472173, 0.477934], '323340': [0.50884, 0.507571, 0.658336, 0.50582, 0.542002] };
test('아무렇게나 끝까지 두기: 잰 승률이 정확한 평균과 맞는다', () => {
	for (const [line, want] of Object.entries(LOOSE)) {
		const p = after(line), M = 12000;
		want.forEach((q, c) => {
			// c 열에 둔 판을 뿌리로 삼아 첫 모의 대국만 M번. 상대 차례가 되므로 1에서 뺀다
			const from = play(p, c); let s = 0;
			for (let seed = 1; seed <= M; seed++) { const u = new Uct(from, seed, 1); u.grow(); s += 1 - u.result; }
			expect(Math.abs(s / M - q), `${line} ${c + 1}열`).toBeLessThan(4 * Math.sqrt(0.25 / M)); // 표준오차의 네 배
		});
	}
});
test('나무의 살림: 횟수와 점수가 새지 않고, 고르기는 점수가 가장 높은 가지를 따른다', () => {
	const u = new Uct(after('142440'), 3, 2000); let wins = 0;
	for (let g = 0; g < 2000; g++) {
		u.grow();
		// 지나온 길의 마디마다, 새로 붙이거나 자식 가운데 점수가 가장 높은 것으로 갔는가
		const path = u.path(u.stop);
		for (let k = 1; k < path.length; k++) {
			const kids = Array.from({ length: W }, (_, c) => u.kid[path[k - 1] * W + c]).filter(Boolean), score = (j: number) => { const n = u.visits[j], N = u.visits[path[k - 1]], q = u.won[j] / n; return ((k & 1) === 1 ? q : 1 - q) + Math.SQRT2 * Math.sqrt(Math.log(N) / n); };
			if (g % 97 === 0) expect(score(path[k])).toBeCloseTo(Math.max(...kids.map(score)), 12);
		}
		wins += u.result; u.settle();
	}
	expect(u.visits[0]).toBe(2000); expect(u.won[0]).toBeCloseTo(wins, 9);
	let off = 0;
	for (let i = 0; i < u.size; i++) { let v = 0, w = 0; for (let c = 0; c < W; c++) { const j = u.kid[i * W + c]; v += u.visits[j] * (j ? 1 : 0); w += j ? u.won[j] : 0; } if (v && ended({ me: u.me[i], op: u.op[i], n: u.n[i] }) === null) { const own = u.visits[i] - v; if (own !== (i ? 1 : 0) || w > u.won[i] + 1e-9) off++; } }
	expect(off).toBe(0);
});
