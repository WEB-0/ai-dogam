/*
  셈 문제를 만들고, 작은 모델이 이어 쓴 풀이를 읽고 따지는 규칙. 문장의 틀과 조각 번호는 tools/train/chain.py 와 같다.
  걸음 수는 셈을 몇 번 해야 하는가이다. 상자 3개에 4개씩(한 걸음), 친구 2명에게 3개씩 주고 남은 것(두 걸음).
*/
import { rng, type Rng } from '#kit/rng.ts';
import type { Gpt } from '../../worlds/story/model.ts';

/* ---------- 조각 ---------- */
/** 낱말마다 [이/가, 을/를, 은/는] */
const THINGS = { 사과: '가를는', 귤: '이을은', 딸기: '가를는', 밤: '이을은', 감자: '가를는', 토마토: '가를는' } as const;
export type Thing = keyof typeof THINGS;
type Kind = 'have' | 'boxes' | 'less' | 'more' | 'share' | 'bags' | 'big' | 'own' | 'ask';
/* {} 는 숫자 자리, @ 는 세는 것. 뒤의 글자는 숫자를 넣는 차례 */
const FORMS: Record<Kind, readonly (readonly [form: string, order: string])[]> = {
	have: [['바구니에 @가 {} 개 들어 있다 .', 'a'], ['@를 {} 개 샀다 .', 'a']],
	boxes: [['상자 {} 개에 @가 {} 개씩 들어 있다 .', 'ab'], ['@를 {} 개씩 상자 {} 개에 담았다 .', 'ba']],
	less: [['{} 개를 먹었다 .', 'a'], ['동생에게 {} 개를 주었다 .', 'a'], ['{} 개는 썩어서 버렸다 .', 'a']],
	more: [['{} 개를 더 샀다 .', 'a'], ['친구가 {} 개를 더 주었다 .', 'a']],
	share: [['친구 {} 명에게 {} 개씩 주었다 .', 'ab']],
	bags: [['{} 개씩 든 봉지를 {} 개 더 샀다 .', 'ba']],
	big: [['그중 {} 개는 아주 크다 .', 'a']],
	own: [['친구는 따로 {} 개를 더 샀다 .', 'a']],
	ask: [['이제 @는 몇 개일까 ?', '']]
};
const GLUED = ['썩어서 버렸다', '들어 있다', '몇 개일까', '더 샀다', '더 주었다', '든 봉지를', '아주 크다'];
const cut = (form: string) => GLUED.reduce((f, g) => f.replace(g, g.replace(' ', '_')), form).split(' ').map((w) => w.replace('_', ' '));
const fill = (w: string, x: Thing) => (w[0] === '@' ? x + THINGS[x]['가를는'.indexOf(w[1])] : w);

export const [PAD, BOS, EOS, ANS, MUL, ADD, SUB, EQ] = [0, 1, 2, 3, 4, 5, 6, 7];
export const VOCAB: readonly string[] = [
	'<빈칸>', '<시작>', '<끝>', '답', '×', '+', '−', '=',
	...new Set(Object.values(FORMS).flat().flatMap(([f]) => cut(f)).filter((w) => w !== '{}').flatMap((w) => (Object.keys(THINGS) as Thing[]).map((x) => fill(w, x)))),
	...Array.from({ length: 100 }, (_, i) => String(i))
];
const ID = new Map(VOCAB.map((w, i) => [w, i]));
/** 숫자 0 의 번호. 숫자는 99까지 한 조각이다 */
export const NUM = ID.get('0')!;
/** 조각이 숫자면 그 값, 아니면 null */
export const value = (id: number | undefined): number | null => (id !== undefined && id >= NUM ? id - NUM : null);

/* ---------- 문제 ---------- */
export type Say = readonly [kind: Kind, form: number, v: readonly number[]];
export interface Step { a: number; op: number; b: number; c: number }
export interface Problem { says: readonly Say[]; thing: Thing; ids: number[]; /** 맞는 풀이 모두 */ right: Step[][]; answer: number }

const run = (a: number, op: number, b: number) => (op === MUL ? a * b : op === ADD ? a + b : a - b);
/** 맞는 풀이 모두. 곱셈은 곱해도 되고, 앞 수가 3 이하면 여러 번 더하거나 빼도 된다 */
function solutions(says: readonly Say[]): { steps: Step[]; total: number }[] {
	const chain = (total: number, ops: (readonly [op: number, b: number])[]) => ops.map(([op, b]) => { const s = { a: total, op, b, c: run(total, op, b) }; total = s.c; return s; });
	return says.reduce((all, [kind, , [a, b]]) => all.flatMap(({ steps, total }) => {
		const op = kind === 'share' || kind === 'less' ? SUB : ADD, times = { a, op: MUL, b, c: a * b }, few = a <= 3;
		const ways: Step[][] =
			kind === 'boxes' ? [[times], ...(few ? [chain(b, Array.from({ length: a - 1 }, () => [ADD, b] as const))] : [])]
			: kind === 'share' || kind === 'bags' ? [[times, ...chain(total, [[op, a * b]])], ...(few ? [chain(total, Array.from({ length: a }, () => [op, b] as const))] : [])]
			: kind === 'less' || kind === 'more' ? [chain(total, [[op, a]])] : [[]];
		return ways.map((w) => ({ steps: [...steps, ...w], total: kind === 'have' ? a : (w.at(-1)?.c ?? total) }));
	}), [{ steps: [] as Step[], total: 0 }]);
}
export function make(says: readonly Say[], thing: Thing): Problem {
	const ids = [BOS], all = solutions(says);
	for (const [kind, form, v] of [...says, ['ask', 0, []] as Say]) {
		const [f, order] = FORMS[kind][form];
		let k = 0;
		for (const w of cut(f)) ids.push(w === '{}' ? NUM + v['ab'.indexOf(order[k++])] : ID.get(fill(w, thing))!);
	}
	return { says, thing, ids, right: all.map((s) => s.steps), answer: all[0].total };
}
/** 학습에 쓰지 않고 시험용으로 남겨 둔 문제인가 (스무 문제 가운데 하나). 파이썬의 zlib.crc32(str(ids)) % 20 == 0 과 같다 */
export function held(ids: readonly number[]): boolean {
	let c = -1;
	for (const ch of `[${ids.join(', ')}]`) { c ^= ch.charCodeAt(0); for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0); }
	return (~c >>> 0) % 20 === 0;
}
/** 배우지 않은 문제 하나 */
export function problem(r: Rng, steps: number): Problem {
	const from = (lo: number, hi: number) => lo + r.int(hi - lo + 1);
	for (;;) {
		const says: Say[] = [];
		let n = 0, total = 0;
		const add = (kind: Kind, ...v: number[]) => { says.push([kind, r.int(FORMS[kind].length), v]); };
		if (r.next() < (steps === 1 ? 0.5 : 0.6)) { const a = from(2, 6), b = from(2, 9); add('boxes', a, b); n = 1; total = a * b; } else add('have', (total = from(4, 30)));
		while (n < steps && total > 0 && total <= 80) {
			const k = r.pick<Kind>(steps - n >= 2 ? ['less', 'more', 'share', 'bags'] : ['less', 'more']);
			if (k === 'less' || k === 'more') { const a = from(1, 9); add(k, a); total += k === 'more' ? a : -a; n += 1; }
			else { const a = from(2, 4), b = from(2, 6); add(k, a, b); total += k === 'bags' ? a * b : -a * b; n += 2; }
		}
		if (n !== steps || total <= 0 || total > 80) continue;
		const p = make(says, r.pick(Object.keys(THINGS) as Thing[]));
		if (held(p.ids) && twists(p).length) return p;
	}
}
/* 셈과 상관없는 숫자가 든 문장을 하나 끼운 문제들. 두 모델은 이런 문장을 배운 적이 없다 */
const twists = (p: Problem): Problem[] => p.says.flatMap((_, i) => (['big', 'own'] as const).flatMap((kind) => [2, 3, 4, 5, 6, 7, 8, 9].flatMap((v) => {
	const before = p.says.slice(0, i + 1);
	if (kind === 'big' && make(before, p.thing).answer <= v) return []; // ‘그중 9개’라고 하려면 그보다 많이 있어야 한다
	const q = make([...before, [kind, 0, [v]], ...p.says.slice(i + 1)], p.thing);
	return held(q.ids) ? [q] : [];
})));
/** 같은 문제에 셈과 상관없는 숫자가 든 문장을 하나 끼운다 */
export const distract = (p: Problem, r: Rng): Problem => r.pick(twists(p));
/** 화면에 쓸 문장. 숫자마다 나누어 [글, 숫자인가] 로 돌려준다 */
export function sentence(ids: readonly number[]): [text: string, number: boolean][] {
	const out: [string, boolean][] = [];
	ids.slice(1).forEach((id, i, all) => {
		const w = VOCAB[id], n = value(id) !== null, tight = !i || /^[.?]/.test(w) || (value(all[i - 1]) !== null && /^[개명]/.test(w));
		if (!tight) out.push([' ', false]);
		out.push([w, n]);
	});
	return out.reduce<[string, boolean][]>((all, [w, n]) => { const last = all.at(-1); if (last && !last[1] && !n) last[0] += w; else all.push([w, n]); return all; }, []);
}

/* ---------- 풀이 쓰기 ---------- */
const LONG = 52;
/** 문제를 한 번 읽혀 두고 몇 번이고 이어 쓰게 한다. r 을 주면 확률대로 뽑고, null 이면 언제나 1등 조각을 쓴다. start 는 이미 적어 둔 글 */
export function writer(gpt: Gpt, ids: readonly number[]): (r: Rng | null, start?: readonly number[]) => number[] {
	const base = gpt.cache(), first = gpt.forward(ids, { cache: base, last: true, attn: false }).logits[0];
	return (r, start = []) => {
		const c = base.copy(), out = [...start], on = (x: readonly number[]) => gpt.forward(x, { cache: c, last: true, attn: false }).logits[0];
		for (let z = start.length ? on(start) : first; out.length < LONG; z = on(out.slice(-1))) {
			let top = -Infinity;
			for (const v of z) if (v > top) top = v;
			out.push(r ? r.weighted(z.map((v) => Math.exp(v - top))) : z.indexOf(top));
			if (out.at(-1) === EOS) break;
		}
		return out;
	};
}
/** k번째로 뽑는 풀이의 난수. 뽑는 횟수를 늘려도 앞서 뽑은 풀이는 그대로다 */
export const luck = (seed: number, k: number): Rng => rng(seed * 1009 + k * 7919 + 17);

/* ---------- 읽고 따지기 ---------- */
export interface Work { steps: Step[]; /** 답을 적지 못했으면 null */ answer: number | null }
export function read(ids: readonly number[]): Work {
	const steps: Step[] = [];
	let i = 0;
	for (; ; i += 5) {
		const [a, op, b, eq, c] = [value(ids[i]), ids[i + 1], value(ids[i + 2]), ids[i + 3], value(ids[i + 4])];
		if (a === null || b === null || c === null || op < MUL || op > SUB || eq !== EQ) break;
		steps.push({ a, op, b, c });
	}
	return { steps, answer: ids[i] === ANS ? value(ids[i + 1]) : null };
}
const same = (s: Step, t: Step) => s.op === t.op && s.c === t.c && ((s.a === t.a && s.b === t.b) || (s.op !== SUB && s.a === t.b && s.b === t.a));
/** 맞는 풀이에서 처음 벗어난 걸음의 번호. 걸음을 빼먹었으면 그 자리의 번호. 끝까지 맞으면 -1 */
export function slip(p: Problem, steps: readonly Step[]): number {
	let far = 0;
	for (const right of p.right) {
		let i = 0;
		while (i < steps.length && i < right.length && same(steps[i], right[i])) i++;
		if (i === right.length && i === steps.length) return -1;
		far = Math.max(far, i);
	}
	return far;
}
/** 처음 틀린 줄에서 어긋난 숫자가 그 줄의 몇째 조각인가 (0 과 2 는 셈하는 두 수, 4 는 결과). 맞는 풀이의 같은 줄과 견주고, 더하기인지 빼기인지부터 다르면 셋 모두다 */
export function amiss(p: Problem, steps: readonly Step[]): number[] {
	const i = slip(p, steps), s = steps[i];
	if (!s) return [];
	const like = p.right.filter((r) => r[i]?.op === s.op && r.slice(0, i).every((t, j) => same(steps[j], t))).flatMap((r) => (s.op === SUB ? [r[i]] : [r[i], { ...r[i], a: r[i].b, b: r[i].a }]));
	return like.map((t) => [...(t.a === s.a ? [] : [0]), ...(t.b === s.b ? [] : [2]), ...(t.c === s.c ? [] : [4])]).sort((x, y) => x.length - y.length)[0] ?? [0, 2, 4];
}
/** 그 줄의 셈을 맞게 하면 나오는 값 */
export const sum = (s: Step): number => run(s.a, s.op, s.b);
/** 셈 자체가 틀렸는가 (문제를 잘못 읽은 것이 아니라) */
export const miscount = (s: Step): boolean => sum(s) !== s.c;
/** 답마다 얻은 표. 많은 차례로, 같으면 먼저 나온 답이 앞이다. 맨 앞이 투표로 고른 답이다 */
export function votes(answers: readonly (number | null)[]): [answer: number | null, count: number][] {
	const m = new Map<number | null, number>();
	for (const a of answers) m.set(a, (m.get(a) ?? 0) + 1);
	return [...m].sort((a, b) => b[1] - a[1]);
}
