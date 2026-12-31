/*
  가까이서 본 운동장 그림과, 그 그림에 붙이는 문장. 도형은 운동장 그림(src/worlds/scene/)의 것을 그대로 쓰되, 작게 줄여도 알아보게 물체 한두 가지를 크게 놓는다.

    const spec = snap(7);                                    // 시드가 같으면 같은 그림. buildScene(spec) 으로 그린다
    const spec = compose([{ thing: '강아지', act: '앉은' }, { thing: '공' }], 7);   // 무엇을 놓을지 정해서
    const what = tell(spec);                                 // 정답: 무엇이 몇 개, 어디에, 무슨 색으로 있는가
    caption(what, rng(1))                                    // 그림에 맞는 문장 하나를 조각으로. ['공', '옆', '+에', '앉은', '강아지']
    join(['공', '+과', '가방'])                                // 조각 → 글. '+' 가 붙은 조각은 앞말에 붙여 쓴다
    words({ near: '공', how: '앉은', thing: '강아지' })          // 화면에서 낱말을 골라 지은 문장. fits(what, ask) 는 그림에 맞는지

  배우는 그림(snap)에는 빨간 가방이 없고, 강아지와 골대가 함께 있는 그림도 없다. 그런 말도 배우는 문장에 나오지 않는다. compose 로는 그릴 수 있다.
  CLIP 편이 쓰고, 그림을 보고 답하는 편이 이어 쓴다. 직접 만듦, CC0.
*/
import { rng, type Rng } from '../../kit/rng.ts';
import { drawPose, wear } from '../scene/people.ts';
import type { Cls, Item, SceneSpec } from '../scene/scene.ts';

/* ---------- 이름 ---------- */
export type Thing = '사람' | '강아지' | '공' | '가방' | '나무' | '골대';
export type Color = '빨간' | '파란' | '노란' | '초록';
export const COLORS: readonly Color[] = ['빨간', '파란', '노란', '초록'];
const CLS: Record<Thing, Cls> = { 사람: 'person', 강아지: 'dog', 공: 'ball', 가방: 'bag', 나무: 'tree', 골대: 'goal' };
const THING = Object.fromEntries(Object.entries(CLS).map(([t, c]) => [c, t])) as Record<Cls, Thing>;
/** 공의 종류. things.ts 의 차례이고, 고무공은 빨갛다 */
export const BALLS = ['축구', '농구', '배구', '고무'] as const;
const DOG = ['서 있는', '달리는', '앉은'];
const POSE: Record<string, string> = { '서 있는': 'stand', '달리는': 'run', '앉은': 'sit', '두 팔을 든': 'cheer', '공을 차는': 'kick' };
/** things.ts 의 bag 과 people.ts 의 wear 가 씨앗으로 고르는 색 가운데 이름을 붙인 넷 */
const BAG = ['파란', '빨간', '노란', '초록', '', ''], TOP: Record<string, string> = { '#c65f46': '빨간', '#3c6f9c': '파란', '#d6a23e': '노란', '#4f8d74': '초록' };
export const colorOf = (it: Item): Color | '' => (it.cls === 'bag' ? BAG[rng(it.look).int(6)] : it.cls === 'person' ? (TOP[wear(rng(it.look)).top] ?? '') : '') as Color | '';

/* ---------- 그림 짜기 ---------- */
/** 놓고 싶은 물체. how 는 사람·강아지의 자세나 공의 종류, color 는 가방이나 윗옷의 색. 적지 않은 것은 시드가 고른다 */
export interface Want { thing: Thing; n?: number; how?: string; color?: Color }
/** 학교 건물이 없고 단출한 배경들의 씨앗 */
const LOOKS = [3, 7, 9, 10, 11, 15, 16, 17, 18, 20, 22, 23, 24, 25, 33, 38, 39, 40, 41, 44, 46, 47, 50, 52, 53, 55, 57, 58, 59];
/** 물체의 반너비 (크기의 몇 배) */
const HALF: Record<string, number> = { 'stand': 0.15, 'run': 0.26, 'sit': 0.25, 'cheer': 0.2, 'kick': 0.27 };

export function compose(wants: readonly Want[], seed: number): SceneSpec {
	const r = rng(seed * 17 + 3), items: Item[] = [], look = (ok: (it: Item) => boolean, it: Omit<Item, 'look'>): Item => { for (;;) { const q = { ...it, look: 1 + r.int(1e6) }; if (ok(q)) return q; } };
	const bg = { horizon: Math.round(r.range(34, 41) * 100) / 100, ground: r.weighted([1, 1, 0.8, 0.6]), look: r.pick(LOOKS) };
	const front = r.shuffle(wants.filter((w) => w.thing !== '나무' && w.thing !== '골대')).flatMap((w) => Array.from({ length: w.n ?? 1 }, () => w));
	/* 사람이 없으면 더 가까이 다가간다 */
	const has = (t: Thing) => wants.some((w) => w.thing === t), zoom = [1.08, 1.08, 1, 0.86, 0.78, 0.72][Math.min(5, front.length)] * (has('사람') ? 1 : has('나무') || has('골대') ? 1.18 : 1.4);
	/* 크기를 먼저 정하고, 왼쪽부터 나란히 놓는다 */
	const put = front.map((w) => {
		const y = r.range(85, 92), how = w.how ?? '';
		if (w.thing === '사람') { const pose = POSE[how] ?? r.pick(['stand', 'run', 'sit', 'cheer']), size = zoom * r.range(55, 62); return { w, y, size, pose, half: size * HALF[pose] }; }
		if (w.thing === '강아지') { const size = zoom * r.range(33, 38); return { w, y, size, half: size * 0.6 }; }
		if (w.thing === '공') { const size = zoom * r.range(7.4, 9); return { w, y, size, half: size }; }
		const kind = r.int(2), size = zoom * (kind ? r.range(20, 23) : r.range(26, 30));
		return { w, y, size, kind, half: size * (kind ? 0.66 : 0.4) };
	});
	/* 너비가 넘치면 모두 같은 비율로 줄인다 */
	const over = Math.min(1, 90 / put.reduce((s, p) => s + 2 * p.half, 0));
	for (const p of put) { p.size *= over; p.half *= over; }
	/* 공을 차는 사람은 공을 바로 앞에 둔다 */
	const kick = put.find((p) => p.w.how === '공을 차는'), shot = kick && put.find((p) => p.w.thing === '공'), side = r.next() < 0.5 ? 1 : -1;
	const row = kick && shot ? put.filter((p) => p !== shot).flatMap((p) => (p === kick ? (side > 0 ? [p, shot] : [shot, p]) : [p])) : put;
	const wide = row.reduce((s, p) => s + 2 * p.half, 0), n = row.length, gap = n > 1 ? Math.min(12, (92 - wide) / (n - 1)) * r.range(0.3, 1) : 0, all = wide + gap * (n - 1);
	let x = 2 + r.next() * (92 - all);
	for (const p of row) {
		const { w, y, size } = p, face = p === kick ? side : r.next() < 0.5 ? 1 : -1, at = x + p.half;
		x += 2 * p.half + gap * (p === kick || p === shot ? 0.2 : 1);
		if (w.thing === '사람') items.push(look((q) => (w.color ? colorOf(q) === w.color : !!colorOf(q)), { cls: 'person', x: at, y, z: y, size, poseName: p.pose, pose: drawPose(r, p.pose!, face, 0.6) }));
		else if (w.thing === '강아지') items.push({ cls: 'dog', x: at, y, z: y, size, kind: w.how ? DOG.indexOf(w.how) : r.int(3), face: face as 1 | -1, look: 1 + r.int(1e6) });
		else if (w.thing === '공') items.push({ cls: 'ball', x: at, y: y - size, z: y + 0.02, floor: y, size, kind: w.how ? BALLS.indexOf(w.how as (typeof BALLS)[number]) : r.int(4), look: 1 + r.int(1e6) });
		else items.push(look((q) => (w.color ? colorOf(q) === w.color : !!colorOf(q)), { cls: 'bag', x: at, y, z: y, size, kind: p.kind, rot: r.range(-6, 6) }));
	}
	for (const w of wants) {
		if (w.thing === '나무') { const y = r.range(70, 78); items.push({ cls: 'tree', x: r.next() < 0.5 ? r.range(12, 26) : r.range(70, 84), y, z: y, size: r.range(68, 82), look: 1 + r.int(1e6) }); }
		if (w.thing === '골대') { const y = r.range(64, 71); items.push({ cls: 'goal', x: r.range(38, 58), y, z: y, size: r.range(62, 74), look: 1 + r.int(1e6) }); }
	}
	return { seed, bg, items, noise: 0.016 };
}

/** 배우는 그림에 넣지 않는 짝 */
const barred = (w: readonly Want[]) => w.some((a) => a.thing === '강아지') && w.some((a) => a.thing === '골대');
/** 시드로 고른 그림. 배우는 그림과 시험 그림이 모두 여기서 나온다 */
export function snap(seed: number): SceneSpec {
	const r = rng(seed * 31 + 11);
	for (;;) {
		const kinds = 1 + r.weighted([0.26, 0.6, 0.14]), left: Thing[] = ['사람', '강아지', '공', '가방', '나무', '골대'], wants: Want[] = [];
		while (wants.length < kinds) {
			const t = left[r.weighted(left.map((k) => ({ 사람: 1.35, 강아지: 1.25, 공: 1.25, 가방: 1.15, 나무: 0.62, 골대: 0.55 })[k]))];
			left.splice(left.indexOf(t), 1);
			const small = t !== '나무' && t !== '골대', n = small ? 1 + r.weighted(kinds > 2 ? [0.9, 0.1] : [0.76, 0.16, 0.08]) : 1;
			wants.push({ thing: t, n, how: t === '사람' ? r.pick(['서 있는', '달리는', '앉은', '두 팔을 든']) : t === '강아지' ? r.pick(DOG) : t === '공' ? r.pick(BALLS) : undefined, color: t === '사람' ? r.pick(COLORS) : t === '가방' ? r.pick(COLORS.slice(1)) : undefined });
		}
		/* 사람 하나와 공 하나가 있으면 절반은 차게 한다 */
		const man = wants.find((w) => w.thing === '사람'), ball = wants.find((w) => w.thing === '공');
		if (man?.n === 1 && ball?.n === 1 && r.next() < 0.5) man.how = '공을 차는';
		if (!barred(wants) && wants.some((w) => w.thing !== '나무' && w.thing !== '골대')) return compose(wants, seed);
	}
}

/* ---------- 정답 ---------- */
/** 그림 속의 같은 물체 한 무리. x 는 무리 한가운데의 가로 자리 0…96 */
export interface Group { thing: Thing; n: number; x: number; how: string; color: Color | '' }
export function tell(spec: SceneSpec): Group[] {
	const by = new Map<Thing, Item[]>();
	for (const it of spec.items) { const t = THING[it.cls]; by.set(t, [...(by.get(t) ?? []), it]); }
	return [...by].map(([thing, its]) => {
		const a = its[0], how = thing === '사람' ? (Object.keys(POSE).find((k) => POSE[k] === a.poseName) ?? '') : thing === '강아지' ? DOG[a.kind ?? 0] : thing === '공' ? BALLS[a.kind ?? 0] : '';
		return { thing, n: its.length, x: its.reduce((s, i) => s + i.x, 0) / its.length, how, color: colorOf(a) };
	});
}

/* ---------- 문장 ---------- */
/** 조각의 번호. 0 은 빈칸, 1 과 2 는 문장의 처음과 끝 */
export const PIECES = ['<빈칸>', '<시작>', '<끝>', '사람', '강아지', '공', '가방', '나무', '골대', '옆', '아래', '앞', '왼쪽', '오른쪽', '에', '와', '과', '이', '가', '을', '서', '있는', '달리는', '앉은', '두', '팔', '든', '차는', '빨간', '파란', '노란', '초록', '옷', '입은', '입고', '축구', '농구', '배구', '고무', '있다', '달린다', '앉아', '들고', '찬다', '한', '세', '개', '마리', '명'] as const;
export const pieceId = (p: string): number => { const i = PIECES.indexOf(p.replace('+', '') as (typeof PIECES)[number]); if (i < 3) throw new Error(`모르는 조각: ${p}`); return i; };
/** 모델에 넣을 번호들 */
export const encode = (ps: readonly string[]): number[] => [1, ...ps.map(pieceId), 2];
export const join = (ps: readonly string[]): string => ps.reduce((s, p) => s + (p[0] === '+' ? p.slice(1) : (s ? ' ' : '') + p), '');
const HOW: Record<string, string[]> = { '서 있는': ['서', '있는'], '달리는': ['달리는'], '앉은': ['앉은'], '두 팔을 든': ['두', '팔', '+을', '든'], '공을 차는': ['공', '+을', '차는'], ...Object.fromEntries(COLORS.flatMap((c) => [[c, [c]], [`${c} 옷을 입은`, [c, '옷', '+을', '입은']]])) };
const DOES: Record<string, string[]> = { '서 있는': ['서', '있다'], '달리는': ['달린다'], '앉은': ['앉아', '있다'], '두 팔을 든': ['두', '팔', '+을', '들고', '있다'], '공을 차는': ['공', '+을', '찬다'] };
const batchim = (w: string) => (w.charCodeAt(w.length - 1) - 0xac00) % 28 > 0;
const jo = (ps: readonly string[], a: string, b: string) => (batchim(ps[ps.length - 1]) ? a : b);
/** 무엇의 곁인지: ‘공 옆에’, ‘나무 아래’, ‘골대 앞에’ */
export const beside = (t: Thing): string[] => (t === '나무' ? ['나무', '아래'] : t === '골대' ? ['골대', '앞', '+에'] : [t, '옆', '+에']);
/** 꾸민 이름: ‘앉은 강아지’, ‘축구공’, ‘빨간 옷을 입은 사람’ */
export const named = (thing: Thing, how: string): string[] => ((BALLS as readonly string[]).includes(how) ? [how, '+공'] : [...(HOW[how] ?? []), thing]);

/** 화면에서 낱말을 골라 짓는 문장 */
export interface Ask { near: Thing | ''; how: string; thing: Thing }
export const words = (a: Ask): string[] => [...(a.near ? beside(a.near) : []), ...named(a.thing, a.how)];
/** 이 문장이 그림에 맞는가 */
export function fits(gs: readonly Group[], a: Ask): boolean {
	if (a.near && !gs.some((g) => g.thing === a.near)) return false;
	return gs.some((g) => g.thing === a.thing && (!a.how || a.how === g.how || a.how === g.color || a.how === `${g.color} 옷을 입은` || (a.how === '빨간' && g.how === '고무')));
}

const UNIT: Partial<Record<Thing, string>> = { 사람: '명', 강아지: '마리' };
export const counted = (thing: Thing, n: number): string[] => [thing, ['한', '두', '세'][n - 1], UNIT[thing] ?? '개'];
/** 그림에 맞는 문장 하나를 아무렇게나 고른다. 사람이 사진에 붙인 말처럼, 눈에 띄는 것 가운데 일부만 말한다 */
export function caption(gs: readonly Group[], r: Rng): string[] {
	const back = (g: Group) => g.thing === '나무' || g.thing === '골대', np = (g: Group, rich = 1): string[] => {
		const u = r.next() / rich;
		if (g.thing === '사람') return u < 0.3 ? named('사람', `${g.color} 옷을 입은`) : u < 0.62 ? named('사람', g.how) : u < 0.72 ? [g.color, '옷', '+을', '입고', ...named('사람', g.how)] : ['사람'];
		if (g.thing === '강아지') return u < 0.6 ? named('강아지', g.how) : ['강아지'];
		if (g.thing === '공') return u < 0.6 ? (g.how === '고무' && r.next() < 0.5 ? ['빨간', '공'] : named('공', g.how)) : ['공'];
		return g.thing === '가방' && u < 0.65 ? named('가방', g.color) : [g.thing];
	};
	const does = (g: Group): string[] => { if ((g.thing === '사람' || g.thing === '강아지') && r.next() < 0.7) { const s = g.thing === '사람' && r.next() < 0.4 ? named('사람', `${g.color} 옷을 입은`) : [g.thing]; return [...s, jo(s, '+이', '+가'), ...DOES[g.how]]; } const s = np(g); return [...s, jo(s, '+이', '+가'), '있다']; };
	const small = gs.filter((g) => !back(g)), b = r.pick(small), others = gs.filter((g) => g !== b), u = r.next();
	if (!others.length) return u < 0.64 ? np(b) : u < 0.92 ? does(b) : counted(b.thing, b.n);
	const a = r.pick(others), near = (g: Group): string[] => (back(g) ? (g.thing === '나무' && r.next() < 0.3 ? ['나무', '옆', '+에'] : beside(g.thing)) : [...np(g, 0.4), '옆', '+에']);
	if (u < 0.18) return np(b);
	if (u < 0.6) return [...near(a), ...np(b)];
	if (u < 0.7) { const s = np(a, 0.6); return [...s, jo(s, '+과', '+와'), ...np(b)]; }
	if (u < 0.84) { if (r.next() < 0.4) return does(b); const s = np(b); return [...s, jo(s, '+이', '+가'), ...near(a), '있다']; }
	const solo = gs.filter((g) => g.n === 1 && g.thing !== '골대');
	if (u < 0.92 && solo.length > 1) { const [p, q] = r.shuffle(solo); if (Math.abs(p.x - q.x) > 12) { const [l, m] = p.x < q.x ? [p, q] : [q, p]; return r.next() < 0.5 ? ['왼쪽', '+에', ...np(l, 0.5), '오른쪽', '+에', ...np(m, 0.5)] : [...np(p, 0.4), q.x < p.x ? '왼쪽' : '오른쪽', '+에', ...np(q, 0.5)]; } }
	return b.n > 1 || r.next() < 0.3 ? counted(b.thing, b.n) : np(b);
}
