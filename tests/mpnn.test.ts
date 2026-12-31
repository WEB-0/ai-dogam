import { describe, expect, it } from 'vitest';
import { answer, batch, C, H, MOST, NETS, O, parse, read, RUNS, same, steps, temps, toSum, toTemp, WIDTH } from '../src/sims/mpnn/algo';
import { draw, isomers, raise, seats, start, written, type Plan } from '../src/sims/mpnn/chain';
import { TAUGHT, UNSEEN } from '../src/sims/mpnn/molecules';
/* tools/train/mpnn_ref.py 가 적은 값. 같은 가중치를 PyTorch Geometric 의 NNConv 에 넣고, 분자는 RDKit 이 읽었다 */
import ref from './mpnn.ref.json';

const ROUNDS = Array.from({ length: MOST + 1 }, (_, t) => t), ETHANOL = start(2), ETHER: Plan = { n: 2, ties: [1], o: { at: 0, way: 0, gap: true } };
const at = (p: Plan, T: number) => answer(draw(p).mol, T), of = (smiles: string, T: number) => answer(parse(smiles), T).temp, key = (s: string) => same(parse(s)), mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
/** 산소를 옮기고 결합을 눌러 손이 닿는 모든 모습 */
const ALL = (() => {
	const seen = new Map<string, Plan>(), go = [0, 1, 2, 3, 4, 5].map(start);
	while (go.length) {
		const p = go.pop()!, id = JSON.stringify(p); if (seen.has(id)) continue; seen.set(id, p);
		if (p.n) for (const o of seats({ ...p, o: null })) go.push({ ...p, o });
		for (const b of draw(p).bonds) if (b.tap !== null) go.push(raise(p, b.tap));
	}
	return [...seen.values()];
})();

describe('신경망', () => {
	it('PyTorch Geometric 의 NNConv 로 계산한 끓는점과 같다', () => {
		expect(ref.mols.length).toBeGreaterThan(100);
		const all = batch(ref.mols.map(parse));
		for (const T of ROUNDS) { const many = temps(NETS[T], all, T); ref.mols.forEach((s, i) => { expect(of(s, T), `${s} ${T}번`).toBeCloseTo(ref.temp[T][i], 6); expect(many[i]).toBeCloseTo(ref.temp[T][i], 6); }); }
	});
	it('숫자와 배운 수가 0 이상이라 점수도 0 이상이다', () => {
		for (const T of ROUNDS) { expect(NETS[T].r.length).toBe(WIDTH); expect(Math.min(...Array.from(NETS[T].r))).toBeGreaterThanOrEqual(0); for (const [s] of UNSEEN) expect(Math.min(...answer(parse(s), T).score)).toBeGreaterThanOrEqual(0); }
	});
	it('T번 주고받은 뒤의 숫자는 T칸 안의 일에만 달려 있다', () => {
		const a = draw(start(5)), b = draw(raise(start(5), 0)), id = (d: typeof a, v: string) => d.atoms.findIndex((x) => x.id === v), far = [steps(a.mol, id(a, 'c0')), steps(a.mol, id(a, 'c1'))]; // 사슬 끝의 결합 하나만 이중으로 바꾼다
		for (const T of ROUNDS) {
			const p = answer(a.mol, T).h[T], q = answer(b.mol, T).h[T]; let moved = 0;
			for (const x of b.atoms) { const i = id(a, x.id), j = id(b, x.id), gap = Math.max(...p[i].map((v, k) => Math.abs(v - q[j][k]))); if (Math.min(far[0][i], far[1][i]) >= T) expect(gap, `${x.id} ${T}번`).toBeLessThan(1e-12); else moved += +(gap > 1e-6); }
			if (T) expect(moved).toBeGreaterThan(0);
		}
		expect(Math.min(...far.map((d) => d[id(a, 'o')]))).toBe(4); // 산소는 세 번을 주고받아도 사슬 반대쪽 끝의 이중 결합을 모른다
	});
	it('원자를 어떤 차례로 적어도 답이 같다', () => {
		for (const [a, b] of [['CCO', 'OCC'], ['CC(C)=O', 'O=C(C)C'], ['CCOCCC', 'CCCOCC'], ['C=CCO', 'OCC=C']]) { expect(key(a)).toBe(key(b)); for (const T of ROUNDS) expect(of(a, T)).toBeCloseTo(of(b, T), 9); }
		expect(key('CCO')).not.toBe(key('COC')); expect(key('CC=CO')).not.toBe(key('C=CCO')); expect(toTemp(toSum(78.3))).toBeCloseTo(78.3, 9);
	});
});

describe('화면의 분자', () => {
	it('탄소 넷, 산소 둘, 수소 하나의 손이 모두 채워지고 원자가 겹치지 않는다', () => {
		expect(ALL.length).toBeGreaterThan(800);
		for (const p of ALL) {
			const { mol, atoms } = draw(p); expect(new Set(atoms.map((a) => a.id)).size).toBe(atoms.length); expect(mol.el.filter((e) => e === O)).toHaveLength(1);
			mol.near.forEach((nb, v) => expect(nb.reduce((s, [k]) => s + k + 1, 0), JSON.stringify(p)).toBe(mol.el[v] === C ? 4 : mol.el[v] === O ? 2 : 1));
			for (let i = 0; i < atoms.length; i++) for (let j = 0; j < i; j++) expect(Math.hypot(atoms[i].x - atoms[j].x, atoms[i].y - atoms[j].y), JSON.stringify(p)).toBeGreaterThan(0.75);
		}
	});
	it('학습에 쓴 분자는 화면에서 만들 수 없고, 처음 보는 분자는 모두 만들 수 있다', () => {
		const made = new Set(ALL.map((p) => same(draw(p).mol))); expect(TAUGHT).toHaveLength(545); expect(UNSEEN).toHaveLength(60);
		for (const [s] of TAUGHT) expect(made.has(key(s)), s).toBe(false); for (const [s] of UNSEEN) expect(made.has(key(s)), s).toBe(true);
	});
	it('산소의 자리만 다른 분자를 빠짐없이 한 번씩 늘어놓는다', () => {
		expect(isomers(ETHANOL).map(written)).toEqual(['CH₃CH₂OH', 'CH₃OCH₃']); expect(isomers(start(5)).map(written)).toHaveLength(5); expect(isomers(start(0)).map(written)).toEqual(['H₂O']);
		for (const p of ALL) { const keys = isomers(p).map((q) => same(draw(q).mol)); expect(new Set(keys).size).toBe(keys.length); expect(keys, JSON.stringify(p)).toContain(same(draw(p).mol)); }
	});
	it('결합을 누르면 겹이 늘고, 더 늘릴 수 없으면 한 겹으로 돌아온다', () => {
		const once = raise(ETHANOL, 'o'); expect(written(once)).toBe('CH₃CHO'); expect(written(raise(once, 'o'))).toBe('CH₃CH₂OH');
		const two = raise(start(3), 0), three = raise(two, 0); expect([two, three, raise(three, 0)].map(written)).toEqual(['CH₂=CHCH₂OH', 'CH≡CCH₂OH', 'CH₃CH₂CH₂OH']);
	});
});

describe('화면에 적은 것', () => {
	it('쪽지를 주고받기 전에는 원자가 똑같은 분자의 답이 모두 같고, 한 번이면 에탄올과 다이메틸 에테르가 갈린다', () => {
		for (const n of [2, 3, 4, 5]) for (const p of isomers(start(n))) expect(at(p, 0).temp).toBeCloseTo(at(start(n), 0).temp, 9);
		for (const T of ROUNDS.slice(1)) expect(at(ETHANOL, T).temp - at(ETHER, T).temp).toBeGreaterThan(50);
	});
	it('한 번으로는 2-펜탄올과 3-펜탄올을 구별하지 못하고 두 번이면 구별한다', () => {
		expect(of('CCCC(C)O', 1)).toBeCloseTo(of('CCC(O)CC', 1), 9); expect(Math.abs(of('CCCC(C)O', 2) - of('CCC(O)CC', 2))).toBeGreaterThan(0.5);
	});
	it('한 번 주고받으면 수소 가운데 산소에 붙은 것만 점수를 낸다', () => {
		const d = draw(ETHANOL), r = answer(d.mol, 1), h = d.atoms.flatMap((a, i) => (a.el === H ? [{ id: a.id, s: r.score[i] }] : [])), mine = h.find((v) => v.id === 'h11')!, rest = h.filter((v) => v !== mine);
		expect(rest).toHaveLength(5); for (const v of rest) expect(v.s).toBe(0); expect(mine.s).toBeGreaterThan(1);
		const s0 = answer(d.mol, 0).score; for (const v of h) expect(s0[d.atoms.findIndex((a) => a.id === v.id)]).toBeCloseTo(s0[d.atoms.findIndex((a) => a.id === 'h11')], 12);
	});
	it('탄소와 산소의 결합을 이중으로 바꾸면 답이 내려간다', () => { expect(at(raise(ETHANOL, 'o'), 2).temp).toBeLessThan(at(ETHANOL, 2).temp - 20); });
	it('싣는 신경망의 성적이 10번 학습한 평균과 비슷하고, 처음 보는 분자에서는 두 번을 넘기면 거의 나아지지 않는다', () => {
		for (const T of ROUNDS) for (const [list, want] of [[TAUGHT, RUNS.taught], [UNSEEN, RUNS.unseen]] as const) expect(Math.abs(mean(list.map(([s, t]) => Math.abs(of(s, T) - t))) - want[T]), `${T}번`).toBeLessThan(1.5);
		for (const T of ROUNDS.slice(1)) expect(RUNS.taught[T]).toBeLessThan(RUNS.taught[T - 1]); expect(RUNS.unseen[1]).toBeLessThan(0.5 * RUNS.unseen[0]); expect(RUNS.unseen[2]).toBeLessThan(0.7 * RUNS.unseen[1]); expect(Math.abs(RUNS.unseen[3] - RUNS.unseen[2])).toBeLessThan(0.3);
		expect(RUNS.few.unseen).toBeGreaterThan(3 * RUNS.few.taught); for (const T of ROUNDS) { const v = Math.round(of('O', T)); expect(v).toBeGreaterThanOrEqual(RUNS.water[T][0]); expect(v).toBeLessThanOrEqual(RUNS.water[T][1]); }
	});
	it('사슬 모양 탄화수소의 끓는점(절대온도)을 제곱하면 탄소 하나마다 거의 같은 만큼 는다', () => {
		const t = new Map(TAUGHT), S = [2, 3, 4, 5, 6, 7, 8].map((n) => toSum(t.get('C'.repeat(n))!)); for (let i = 1; i < S.length; i++) { expect(S[i] - S[i - 1]).toBeGreaterThan(1.9); expect(S[i] - S[i - 1]).toBeLessThan(2.25); }
	});
	it('원자 하나를 고르면 닿은 원자 수가 거리와 맞는다', () => { const d = draw(ETHANOL), k = steps(d.mol, d.atoms.findIndex((a) => a.id === 'o')); expect([0, 1, 2, 3].map((T) => k.filter((v) => v <= T).length)).toEqual([1, 3, 6, 9]); expect(read(NETS[2], d.mol, 2).h).toHaveLength(3); });
});
