/* 168 LoRA. 좁은 표를 더한 모델을 PyTorch 가 낸 점수, 기울기용 텐서로 적은 정의(x·W + b + x·A·B)와 견주고, 화면의 글에 쓴 사실을 씨앗 여러 개로 확인한다. lora.ref.json 은 tools/train/story_lora.py 가 만들었다 */
import { beforeAll, describe, expect, test, vi } from 'vitest';
import * as nn from '#kit/nn.ts';
import { softmax } from '#kit/math.ts';
import ref from './lora.ref.json';
import { IN, LAYERS, OUT, RANKS, attach, bits, draw, extra, listen, loadStrips, mark, product, tally, write, type Job, type Strips } from '../src/sims/lora/algo.ts';
import { FIRST, HOME } from '../src/sims/lora/first.ts';
import { COUNT, PAGES, SKILL } from '../src/sims/lora/measured.ts';
import { BOS, EOS, MEASURED, begin, decode, loadGpt, piece, type Gpt } from '../src/worlds/story/model.ts';
import { logitsOf, trainable } from '../src/worlds/story/grad.ts';

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 }); // 여러 시험이 함께 돌면 느려진다
const JOBS: Job[] = ['echo', 'zoo'], share = (j: Job, k: 0 | 'all' | (typeof RANKS)[number]) => COUNT[j][k][0] / COUNT[j][k][1];
const gap = (a: ArrayLike<number>, b: ArrayLike<number>) => { expect(a.length).toBe(b.length); let m = 0; for (let i = 0; i < b.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };
const sum = (g: Gpt) => Object.values(g.weights).reduce((s, w) => w.data.reduce((h, v, i) => (h * 31 + v * (i + 1)) % 1e9, s), 7);
let gpt: Gpt, strips: Strips, was: number;
beforeAll(async () => { [gpt, strips] = await Promise.all([loadGpt(), loadStrips()]); was = sum(gpt); });

describe('좁은 표 덧붙이기', () => {
	test('덧붙인 모델의 점수가 PyTorch 와 같다', () => {
		expect(ref.length).toBe(JOBS.length * RANKS.length);
		for (const { job, rank, ids, at, logits } of ref) {
			const want = new Float32Array(Uint8Array.from(atob(logits), (c) => c.charCodeAt(0)).buffer), got = attach(gpt, strips[job as Job][rank as 1]).forward(ids).logits, V = got[0].length;
			at.forEach((t, i) => expect(gap(got[t], want.subarray(i * V, (i + 1) * V))).toBeLessThan(1e-3));
		}
	});
	test('W + A·B 를 미리 더해 둔 것과 x·W + x·A·B 로 나누어 계산한 것이 같다', () => {
		const w = trainable(gpt, () => false), ids = begin('민수는 노란 우산을 잃어버렸다. 잃어버렸다. 방을');
		for (const job of JOBS) for (const r of [1, 4, 16] as const) {
			const s = strips[job][r], z = logitsOf(w, ids, 4, { lin: (name, x, base) => { const l = /^h\.(\d)\.qkv$/.exec(name); return l ? nn.add(base(), nn.matmul(nn.matmul(x, s[+l[1]].A), s[+l[1]].B)) : base(); } });
			expect(gap(attach(gpt, s).forward(ids).logits[ids.length - 1], z.data.slice(-gpt.config.vocab))).toBeLessThan(1e-3);
		}
	});
	test('원래 숫자는 하나도 바뀌지 않는다. 새 숫자의 수는 파일에 든 것과 같다', () => {
		for (const job of JOBS) for (const r of RANKS) { write(attach(gpt, strips[job][r]), 9); expect(strips[job][r].reduce((n, s) => n + s.A.n + s.B.n, 0)).toBe(extra(r)); }
		expect(sum(gpt)).toBe(was); expect(gpt.count).toBe(MEASURED.gpt.params); expect(extra(4)).toBe(3840); expect(LAYERS * IN * OUT).toBe(57600);
	});
	test('폭이 r 인 두 표를 곱한 표에는 서로 다른 무늬가 r 가지뿐이다', () => {
		/* 가우스 소거로 센 행렬의 계수 */
		const rank = (a: Float32Array) => {
			const m = Array.from({ length: IN }, (_, i) => Float64Array.from(a.subarray(i * OUT, (i + 1) * OUT))), eps = Math.max(...a.map(Math.abs)) * 1e-4; let n = 0;
			for (let c = 0; c < OUT && n < IN; c++) { let p = n; for (let i = n; i < IN; i++) if (Math.abs(m[i][c]) > Math.abs(m[p][c])) p = i; if (Math.abs(m[p][c]) < eps) continue; [m[n], m[p]] = [m[p], m[n]]; for (let i = n + 1; i < IN; i++) { const f = m[i][c] / m[n][c]; for (let j = c; j < OUT; j++) m[i][j] -= f * m[n][j]; } n++; }
			return n;
		};
		for (const job of JOBS) for (const r of RANKS) expect(rank(product(strips[job][r][0]))).toBe(r);
		expect(rank(gpt.weights['h.0.qkv.w'].data)).toBe(IN);
	});
});

describe('글쓰기와 세기', () => {
	test('잡음을 더해 고른 조각은 확률대로 나온다', () => {
		const z = gpt.forward([BOS], { last: true }).logits[0], q = softmax(z), N = 6000, n = new Map<number, number>();
		for (let s = 0; s < N; s++) { const k = draw(z, s, 0, 0); n.set(k, (n.get(k) ?? 0) + 1); }
		const top = q.map((_, k) => k).sort((a, b) => q[b] - q[a]).slice(0, 20);
		for (const k of top) expect(Math.abs((n.get(k) ?? 0) / N - q[k])).toBeLessThan(4.5 * Math.sqrt((q[k] * (1 - q[k])) / N) + 1e-3);
	});
	test('문장마다 끝말을 되풀이했는지 알아본다', () => {
		const see = (t: string, end = true) => listen([...begin(t), ...(end ? [EOS] : [])]).map((l) => l.echo);
		expect(see('비가 왔다. 왔다. 민수는 웃었다. 갔다. 해가 떴다. 새가 날았다.')).toEqual(['right', 'wrong', 'none', 'none']);
		expect(see('맑은 날이었다. 날이었다. 민수는 웃었다.', false)).toEqual(['right', 'cut']); expect(see('비가 왔다. 왔다. 민수는', false)).toEqual(['right', 'cut']);
		const ids = [...begin('비가 왔다. 왔다. 민수는 웃었다. 갔다. 해가 떴다.'), EOS];
		expect(bits(ids, 'echo').map((b) => [b.kind, b.text])).toEqual([['plain', '비가 왔다. '], ['right', '왔다.'], ['plain', ' 민수는 웃었다. '], ['wrong', '갔다.'], ['plain', ' 해가 떴다. '], ['none', '빠뜨림']]);
		expect(tally(ids, 'echo')).toEqual({ right: 1, all: 3 }); expect(mark(ids, 'echo')).toEqual([1, 3]); expect(mark(ids, 'zoo')).toEqual([0, 1]);
		const base = begin('민수는 강아지를 만났다.'), now = begin('토끼는 강아지를 만났다. 민수는 웃었다.');
		expect(bits(now, 'zoo', base).filter((b) => b.kind !== 'plain').map((b) => [b.kind, b.text])).toEqual([['right', '토끼'], ['wrong', '민수']]); expect(tally(now, 'zoo', base)).toEqual({ right: 1, all: 2 });
		const same = begin('강아지는 강아지를 만났다.'); // 아이 이름 자리에 원래 글에도 있던 동물이 들어갔다
		expect(bits(same, 'zoo', base).map((b) => [b.kind, b.text])).toEqual([['right', '강아지'], ['plain', '는 강아지를 만났다.']]);
		for (let s = 1; s <= 30; s++) { const a = write(gpt, s); expect(bits(a, null).map((b) => b.text).join('')).toBe(decode(a)); for (const job of JOBS) expect(bits(a, job).filter((b) => b.kind !== 'none').map((b) => b.text).join('').replace(/ +/g, ' ').trim()).toBe(decode(a)); }
	});
});

describe('화면의 글에 쓴 사실', () => {
	test('처음 화면의 글은 모델이 실제로 쓴 것이다', () => { expect(write(gpt, HOME)).toEqual([...FIRST.old]); expect(write(attach(gpt, strips.echo[4]), HOME)).toEqual([...FIRST.now]); });
	test('재어 둔 비율이 다른 씨앗 100편에서도 비슷하게 나온다', () => {
		for (const [job, r] of [['echo', 1], ['echo', 8], ['zoo', 1], ['zoo', 8]] as const) {
			const m = attach(gpt, strips[job][r]); let a = 0, b = 0;
			for (let s = 1; s <= 100; s++) { const [p, q] = mark(write(m, 900 + s), job); a += p; b += q; }
			expect(Math.abs(a / b - share(job, r)), `${job} ${r}`).toBeLessThan(0.09);
		}
		expect(PAGES).toBe(1000);
	});
	test('폭이 넓을수록 잘하고, 모두 고친 모델이 가장 낫다. 글에 적은 비율', () => {
		for (const job of JOBS) { const v = ([0, ...RANKS, 'all'] as const).map((k) => share(job, k)); for (let i = 1; i < v.length; i++) expect(v[i]).toBeGreaterThan(v[i - 1]); }
		expect(share('echo', 4)).toBeLessThan(0.75); expect(share('echo', 8)).toBeGreaterThan(0.8); expect(Math.round(share('echo', 'all') * 100)).toBe(99);
		expect((extra(8) / gpt.count) * 100).toBeCloseTo(2.6, 1); expect(Math.round(gpt.count / extra(8))).toBe(38);
		expect([SKILL.echo[0], SKILL.echo[8]].map((v) => v.toFixed(2))).toEqual(['0.41', '0.43']);
	});
	test('해 보기', () => {
		const go = (job: Job, r: (typeof RANKS)[number]) => write(attach(gpt, strips[job][r]), HOME), base = write(gpt, HOME), kinds = (ids: number[]) => bits(ids, 'echo').filter((b) => b.kind !== 'plain').map((b) => `${b.kind} ${b.text}`);
		expect(kinds(go('echo', 8))).toEqual(['right 있었다.', 'right 읽었다.', 'wrong 계셨다.', 'right 켰다.', 'right 잤다.']);
		expect(kinds(go('echo', 16)).map((k) => k.split(' ')[0])).toEqual(Array(5).fill('right'));
		expect(tally(go('echo', 1), 'echo')).toEqual({ right: 0, all: 4 }); expect(decode(go('echo', 1))).toContain('눈을 재미있었다.');
		const beast = go('zoo', 1), at = base.map((k, i) => [k, beast[i]]).filter(([a, b]) => a !== b); expect(beast.length).toBe(base.length);
		expect(at.length).toBe(4); expect(new Set(at.map(([a, b]) => `${piece(a)} ${piece(b)}`))).toEqual(new Set(['은호 강아지'])); expect(tally(beast, 'zoo', base)).toEqual({ right: 4, all: 4 });
	});
});
