/* 시든 화분을 진단하는 작은 전문가 시스템. 아는 것이 규칙의 조건을 모두 채우면 규칙의 결론을 아는 것에 보탠다.
   더 보탤 것이 없을 때까지 되풀이한다(앞으로 잇기). */
export const SEEN = ['wet', 'tray', 'yellow', 'droop', 'dry', 'tip', 'spot', 'web'] as const;
export const DERIVED = ['air', 'root', 'thirst', 'over', 'under', 'mite'] as const;
export type Seen = (typeof SEEN)[number];
export type Id = Seen | (typeof DERIVED)[number];

export interface Rule { if: readonly Id[]; then: Id }
export const RULES: readonly Rule[] = [
	{ if: ['wet', 'tray'], then: 'air' },
	{ if: ['air', 'yellow'], then: 'root' },
	{ if: ['root', 'droop'], then: 'over' },
	{ if: ['dry', 'tip'], then: 'thirst' },
	{ if: ['thirst', 'droop'], then: 'under' },
	{ if: ['spot', 'web'], then: 'mite' },
	{ if: ['droop'], then: 'thirst' }
];

/** 켜진 규칙의 번호를 켜진 차례대로. 켤 수 있는 규칙이 여럿이면 번호가 앞선 것부터, 이미 아는 결론이면 켜지 않는다 */
export function infer(seen: readonly Id[], on: readonly number[]): number[] {
	const known = new Set<Id>(seen), fired: number[] = [];
	for (;;) {
		const r = on.filter((i) => !known.has(RULES[i].then) && RULES[i].if.every((c) => known.has(c))).sort((a, b) => a - b)[0];
		if (r === undefined) return fired;
		known.add(RULES[r].then);
		fired.push(r);
	}
}
export const knownBy = (seen: readonly Id[], fired: readonly number[]) => new Set<Id>([...seen, ...fired.map((r) => RULES[r].then)]);

/** 결론에서 거꾸로, 그 결론에 이르기까지 거친 규칙들 */
export function trace(goal: Id, fired: readonly number[]): number[] {
	const out: number[] = [], ask: Id[] = [goal];
	for (let i = 0; i < ask.length; i++) {
		const r = fired.find((k) => RULES[k].then === ask[i]);
		if (r === undefined || out.includes(r)) continue; // 직접 본 것
		out.push(r);
		ask.push(...RULES[r].if);
	}
	return out;
}

/** 조건 하나가 모자라 켜지지 못한 규칙. 아는 조건이 하나는 있어야 한다 */
export function stuck(known: ReadonlySet<Id>, on: readonly number[]): { rule: number; lack: Id } | undefined {
	for (const rule of [...on].sort((a, b) => a - b)) {
		const { if: need, then } = RULES[rule], lack = need.filter((c) => !known.has(c));
		if (!known.has(then) && lack.length === 1 && need.length > 1) return { rule, lack: lack[0] };
	}
}

/** 본 것 여덟 가지를 켜고 끄는 모든 조합. 흙이 젖은 채로 바싹 마를 수는 없으므로 192가지다 */
export const EVERY: readonly (readonly Seen[])[] = Array.from({ length: 256 }, (_, m) => SEEN.filter((_, i) => (m >> i) & 1)).filter((a) => !(a.includes('wet') && a.includes('dry')));
export interface Survey { /** 진단이 나온다 */ told: number; /** 흙이 젖었는데 물을 주라고 한다 */ harm: number; /** 진단이 없다 */ mute: number }
/** 192가지 화분을 모두 진단해 본다 */
export function survey(on: readonly number[]): Survey {
	const s = { told: 0, harm: 0, mute: 0 };
	for (const seen of EVERY) {
		const k = knownBy(seen, infer(seen, on));
		if (k.has('under') && k.has('wet')) s.harm++;
		else if (k.has('over') || k.has('under') || k.has('mite')) s.told++;
		else s.mute++;
	}
	return s;
}
