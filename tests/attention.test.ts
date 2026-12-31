/* 셀프 어텐션 쪽의 작은 모델. 견줄 값은 PyTorch 로 구한 것(tools/train/attention.py export). */
import { describe, expect, it } from 'vitest';
import { answer, BOAT, FIT, isHeld, LEAD, NETS, truth, type Piece } from '../src/sims/self-attention/algo.ts';
import ref from './attention.ref.json';

const BOX = ['가방', '상자', '서랍', '바구니', '주머니', '필통'], THING = ['책', '공', '우산', '인형', '모자', '연필', ...BOX];
const HELD = BOX.flatMap((b) => THING.filter((t) => isHeld(b, t)).map((t) => [b, t] as const));

describe('셀프 어텐션의 작은 모델', () => {
	it('PyTorch 와 같은 비율, 같은 숫자, 같은 확률을 낸다', () => {
		ref.forEach((rows, n) => rows.forEach((r) => {
			const words = r.words.map((w, i) => [w, r.parts[i]] as unknown as Piece), out = NETS[n].read(words);
			out.looks.forEach((l, a) => l.ratio.forEach((m, h) => m.forEach((row, t) => { row.forEach((v, j) => expect(Math.abs(v - r.attn[a][h][t][j])).toBeLessThan(2e-4)); expect(row.reduce((s, v) => s + v, 0)).toBeCloseTo(1, 9); })));
			out.after.forEach((x, t) => x.forEach((v, i) => expect(Math.abs(v - r.x[t][i])).toBeLessThan(2e-3)));
			out.sort.forEach((p, t) => p.forEach((v, i) => expect(Math.abs(v - r.sort[t][i])).toBeLessThan(2e-3)));
			out.it.forEach((p, t) => expect(Math.abs(Math.max(...p) - r.it[t])).toBeLessThan(2e-3));
		}));
	});
	it('배우지 않은 짝 16가지, 64문장에서 ‘그것’을 모두 맞힌다', () => {
		expect(HELD.length).toBe(16);
		for (const net of NETS) { let ok = 0; for (const [b, t] of HELD) for (const no of ['안', '잘']) for (const size of ['크다', '작다']) { const w = FIT(b, t, no, size), r = net.read(w); if (answer(r, w, 4)!.text === w[truth(no, size)][0]) ok++; } expect(ok).toBe(64); }
	});
	it('첫째 모델의 2층 3번 머리는 답이 바뀔 때마다 줄을 옮긴다', () => {
		expect(LEAD.map((l) => l.it)).toEqual([[1, 2], [1, 1], [1, 0]]);
		for (const no of ['안', '잘']) for (const size of ['크다', '작다']) { const a = NETS[0].read(FIT('가방', '책', no, size)).looks[1].ratio[2][4]; expect(a[truth(no, size)]).toBeGreaterThan(0.95); }
	});
	it('움직임말을 가장 많이 보는 머리는 세 모델에서 모두 다르다', () => { expect(new Set(LEAD.map((l) => l.verb.join())).size).toBe(3); });
	it('같은 ‘배’가 움직임말에 따라 다른 숫자가 되고, 처음 숫자는 같다', () => {
		for (const net of NETS) {
			const [a, b, c] = ['탔다', '먹었다', '문질렀다'].map((v) => net.read(BOAT(v)));
			expect(a.before[2]).toEqual(b.before[2]); expect([a, b, c].map((r, i) => answer(r, BOAT(['탔다', '먹었다', '문질렀다'][i]), 2)!.text)).toEqual(['타는 것', '먹는 것', '몸']);
			const far = (p: number[], q: number[]) => Math.sqrt(p.reduce((s, v, i) => s + (v - q[i]) ** 2, 0)); expect(Math.min(far(a.after[2], b.after[2]), far(a.after[2], c.after[2]), far(b.after[2], c.after[2]))).toBeGreaterThan(3);
		}
	});
	it('둘째 모델의 1층 2번 머리는 답이 가방이어도 책을 보고, 꺼도 답이 그대로다', () => {
		expect(NETS[1].read(FIT('가방', '책', '안', '작다')).looks[0].ratio[1][4][1]).toBeGreaterThan(0.98);
		for (const [b, t] of HELD) for (const no of ['안', '잘']) for (const size of ['크다', '작다']) { const w = FIT(b, t, no, size); expect(answer(NETS[1].read(w, [[0, 1]]), w, 4)!.text).toBe(w[truth(no, size)][0]); }
	});
	it('어느 모델에서 어느 머리 하나를 꺼도 64문장 가운데 적어도 61문장은 맞힌다', () => {
		const right = NETS.map((net) => [0, 1].flatMap((l) => [0, 1, 2, 3].map((h) => { let ok = 0; for (const [b, t] of HELD) for (const no of ['안', '잘']) for (const size of ['크다', '작다']) { const w = FIT(b, t, no, size); if (answer(net.read(w, [[l, h]]), w, 4)!.text === w[truth(no, size)][0]) ok++; } return ok; })));
		expect(right.map((r) => Math.min(...r))).toEqual([61, 64, 62]);
	});
	it('동사는 머리 여럿이 나누어 보기도 한다', () => {
		for (const net of NETS) { const r = net.read(BOAT('탔다')); expect(r.looks.flatMap((l) => l.ratio.map((m) => m[2][3])).filter((v) => v > 0.5).length).toBeGreaterThan(1); }
	});
	it('순서를 섞어도 낱말마다의 결과가 똑같다 (자리를 모른다)', () => {
		const w = FIT('가방', '책', '안', '크다'), o = [6, 2, 4, 0, 5, 1, 3], a = NETS[0].read(w), b = NETS[0].read(o.map((i) => w[i]));
		o.forEach((i, j) => a.after[i].forEach((v, k) => expect(b.after[j][k]).toBeCloseTo(v, 9)));
	});
});
