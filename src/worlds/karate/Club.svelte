<script lang="ts" module>
	import type { Tone } from '#kit';
	/** 동아리의 한 사람. 배열의 차례가 곧 번호다 */
	export interface Member {
		x: number; y: number;
		/** 보이는 이름 */
		name?: string;
		/** 화면 낭독기가 읽을 말. 보이는 이름이 들어 있어야 한다 */
		say: string;
		/** 답의 색과, 속을 칠하는 진하기 0…1. 0이면 빈칸이다 */
		tone: Tone; depth: number;
		mark?: 'dot' | 'square';
		/** 답이 틀린 사람. 자홍 테두리를 두른다 */
		miss?: boolean;
	}
	/** 사람에게 단 이름표. 이름과 알려 준 답을 나란히 적는다. 끌 수 있으면 주황, 붙박이면 먹색이다. tone 을 주면 좁은 화면에서 답을 글 대신 그 사람의 모양(mark)으로 줄여 그린다 */
	export interface Label { who: number; name: string; text: string; tone?: Tone }
	/** 줄을 따라 a 에서 b 로 가는 조각. r 은 반지름(그림이 600×430 일 때의 px). 몫이 다르면 크기로 보인다 */
	export interface Piece { a: number; b: number; r: number; tone?: Tone }
</script>

<script lang="ts">
	/* 모델이 저마다 어느 편이라고 답했는지 칠한 동아리. Net.svelte 위에 답의 진하기, 틀린 표시, 흐르는 조각, 끄는 이름표를 덧그린다.

	   쓰는 법 (본보기: src/sims/gcn/index.svelte)
	     <Club {people} {ties} {picked} onpick={(i) => …} labels={known.map((i) => ({ who: i, name: clubName(i), text: '사범 편', tone: 'c1' }))} ontag={(k, to) => …} {pieces} u={flow.current} label="…" />
	   people  KARATE 와 같은 차례. tone 은 답한 편(사범 c1, 회장 c2), depth 는 |확률 − 0.5| × 2, mark 는 실제 편(사범 dot, 회장 square), miss 는 틀린 사람.
	           배운 확률을 Tween 에 넣어 depth 로 주면 색이 서서히 번진다. name 은 고른 사람처럼 꼭 필요한 몇 명에게만 준다.
	   ties    보통 줄은 { width: 1.2, tone: 'rule2' }, 고른 사람의 줄은 { width: 2.4, tone: 'ink2' } 로 맨 뒤에 둔다.
	           이웃마다 몫이 다르면(src/sims/gat) width 를 몫에 맞춘다.
	   oncut   줄을 누르면 불린다(ties 의 몇째). 누를 수 있는 줄에만 tap: true 를, 나머지에는 tap: false 를 준다. 막힌 줄은 { dash: true, cross: true }.
	   pieces  이웃에게서 모여드는 숫자 조각. u 를 0에서 1로 올리는 동안 a 에서 b 로 간다. 몫이 다르면 넓이가 몫이 되게 r 을 몫의 제곱근에 맞춘다.
	   labels  편을 알려 준 사람의 주황 이름표. 이름표나 그 사람의 점을 끌거나 화살표를 눌러 다른 사람에게 옮기면 ontag(몇째 이름표, 새 사람)이 불린다.
	           ontag 을 주지 않으면 붙박이라, 이름표는 눌리지 않고 그 밑의 점과 줄이 눌린다.
	   x, y, aspect 를 주면 동아리가 아닌 그림(분자 따위)에도 쓴다. 한 사람에게 섞인 몫을 따로 보이는 작은 지도는 Blend.svelte,
	   맞힌 사람 세기(grade, tally)와 섞인 몫(blend, overlap)은 src/sims/gcn/algo.ts 에 있다. */
	import { openSvg, theme, type Scale } from '#kit';
	import Net, { along, type Dot, type Tie, type Tool } from './Net.svelte';
	import { tags, type Tag } from './tags';
	interface Props {
		people: Member[]; ties: Tie[]; label: string;
		labels?: Label[]; pieces?: Piece[];
		/** 조각이 간 만큼 0…1. 0과 1에서는 그리지 않는다 */
		u?: number;
		picked?: number | null; r?: number;
		/** Net.svelte 에 그대로 넘긴다. 주지 않으면 동아리가 들어가는 범위 */
		x?: [number, number]; y?: [number, number]; aspect?: number; maxHeight?: number;
		onpick?: (i: number) => void; ontag?: (k: number, to: number) => void; oncut?: (k: number) => void;
	}
	let { people, ties, label, labels = [], pieces = [], u = 1, picked = null, r = 10, x, y, aspect, maxHeight = 430, onpick, ontag, oncut }: Props = $props();

	/* 바탕에는 빈 점(value 0)을 깔고, 색은 over 에서 진하기만큼 덧칠한다 */
	const dots = $derived<Dot[]>(people.map((m) => ({ x: m.x, y: m.y, r, value: 0, mark: m.mark, say: m.say })));
	const tagged = $derived(new Set(labels.map((l) => l.who)));

	/* 이름표의 글자 크기, 높이의 절반, 글 옆의 여백. 글자 폭은 tags.ts 와 같은 어림을 쓴다 */
	const SIZE = 13, HALF = 11.5, wide = (t: string) => [...t].reduce((w, c) => w + (c >= '가' ? 0.94 : 0.62) * SIZE, 0);
	interface Badge { x: number; y: number; w: number; /** 이름과 답을 가르는 자리 */ cut: number; line: Tag['line']; /** 답을 모양으로 줄여 그린다 */ small: boolean }
	const badgeSeat = new Map<number, number>(), nameSeat = new Map<number, number>();
	let room = ''; // 자리를 고른 그림의 크기
	const pins = (t: Tool, more: number, near = 0) => people.map((m, i) => { const p = t.at(i); return { x: p.x, y: p.y, r: p.r + more + (i === picked || m.miss ? 6 : 0), near }; });
	/* tags 는 글자 높이만 안다. 이름표가 더 높은 만큼 점을 부풀려 자리를 비운다. 좁거나 낮은 화면에서는 그럴 틈이 없어 상자의 크기를 바로 넘긴다. 그러지 않으면 이름표가 멀리 밀려나 남의 점에 붙는다.
	   점을 세 번 넘겨 사람을 가리는 벌점을 세 배로 한다 */
	function badges(s: Scale, t: Tool): Badge[] {
		const now = `${s.w} ${s.h}`;
		if (room !== now) { room = now; badgeSeat.clear(); nameSeat.clear(); } // 크기가 바뀌면 앞에 고른 자리를 잊는다. 쪽이 열리며 크기가 자리 잡는 동안의 자리가 남지 않는다
		const tight = s.w < 480 || s.h < 300, PAD = tight ? 6 : 8, all = pins(t, tight ? 0 : HALF - SIZE / 2 - 0.5), roomy = tight ? pins(t, 0, 4) : all;
		const box = labels.map((l) => { const small = tight && !!l.tone, cut = wide(l.name) + 2 * PAD; return { small, cut, w: cut + (small ? 10 : wide(l.text)) + 2 * PAD }; });
		/* 폭만 같은 글을 넘겨 자리를 찾는다. 빈칸 하나는 0.62 × SIZE 로 친다 */
		const text = new Map(labels.map((l, k) => [l.who, ' '.repeat(Math.ceil(box[k].w / (0.62 * SIZE)))])), size = new Map(labels.map((l, k) => [l.who, [box[k].w + 2, 2 * HALF + 1] as const]));
		return tags([...roomy, ...all, ...all], labels.map((l) => l.who), (i) => text.get(i)!, { w: s.w, h: s.h, size: SIZE, seat: badgeSeat, box: tight ? (i) => size.get(i)! : undefined })
			.map((g, k) => ({ x: g.x, y: g.y, line: g.line, ...box[k] }));
	}
	/* 이름표가 없는 사람의 이름. 남의 점과는 7px 넘게 띄운다. 이름표가 차지한 자리는 점 다섯 개로, 굵은 줄은 줄지은 점으로 바꾸어 넘겨 피하게 한다 */
	function names(s: Scale, t: Tool, B: Badge[]) {
		const walls = B.flatMap((b) => [-2, -1, 0, 1, 2].map((k) => ({ x: b.x + (k * (b.w / 2 - HALF)) / 2, y: b.y, r: HALF })));
		for (const l of ties) if ((l.width ?? 0) >= 4 && !l.arrow) { const a = t.at(l.a), b = t.at(l.b), n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 12); for (let k = 1; k < n; k++) walls.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n, r: l.width! / 2 }); }
		return tags([...pins(t, 0, 7), ...walls], people.flatMap((m, i) => (m.name && !tagged.has(i) ? [i] : [])), (i) => people[i].name!, { w: s.w, h: s.h, size: SIZE, seat: nameSeat });
	}

	/* 이름표 끌기. 끄는 동안 이름표는 손가락에 가리지 않게 조금 위에 뜬다 */
	let held = $state(-1), moved = $state(false), onto = $state(-1), quiet = $state(false), tip = $state.raw({ x: 0, y: 0 }), press = { x: 0, y: 0 };
	const spot = (e: PointerEvent, s: Scale) => { const b = (e.currentTarget as SVGElement).ownerSVGElement!.getBoundingClientRect(); return { x: ((e.clientX - b.left) / b.width) * s.w, y: ((e.clientY - b.top) / b.height) * s.h }; };
	function down(e: PointerEvent, k: number, s: Scale) {
		const el = e.currentTarget as SVGElement;
		held = k; moved = false; onto = -1; press = tip = spot(e, s);
		el.setPointerCapture(e.pointerId); el.focus({ preventScroll: true }); e.preventDefault();
		quiet = true; // 손으로 잡았을 때는 키보드 초점 테두리를 두르지 않는다. 앞의 이름표가 초점을 잃으며 quiet 을 끈 다음이라야 한다
	}
	function move(e: PointerEvent, s: Scale, t: Tool) {
		if (held < 0 || !ontag) return;
		tip = spot(e, s);
		if (!moved && Math.hypot(tip.x - press.x, tip.y - press.y) < 5) return;
		moved = true; onto = -1;
		let best = 24; people.forEach((_, i) => { const p = t.at(i), d = Math.hypot(p.x - tip.x, p.y - tip.y) - p.r; if (!tagged.has(i) && d < best) { best = d; onto = i; } });
	}
	function up() {
		if (held < 0) return;
		const k = held, j = onto; held = -1; onto = -1;
		if (!moved) onpick?.(labels[k].who); else if (j >= 0) ontag?.(k, j);
	}
	const WAY: Record<string, readonly [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
	function key(e: KeyboardEvent, k: number, t: Tool) {
		const way = WAY[e.key], a = t.at(labels[k].who); quiet = false;
		if (e.key === 'Enter' || e.key === ' ') onpick?.(labels[k].who);
		else if (way && ontag) {
			let best = Infinity, to = -1;
			people.forEach((_, i) => { const p = t.at(i), x = p.x - a.x, y = p.y - a.y, go = x * way[0] + y * way[1], off = Math.abs(x * way[1] - y * way[0]); if (!tagged.has(i) && go > 0 && go >= 0.6 * off && go + 2 * off < best) { best = go + 2 * off; to = i; } });
			if (to >= 0) ontag(k, to);
		} else return;
		e.preventDefault();
	}
</script>

{#snippet badge(l: Label, b: Badge)}
	<rect class="back" x={-b.w / 2} y={-HALF} width={b.w} height={2 * HALF} />
	<rect class="wash" x={b.cut - b.w / 2} y={-HALF} width={b.w - b.cut} height={2 * HALF} />
	<rect class="edge" x={-b.w / 2} y={-HALF} width={b.w} height={2 * HALF} />
	<text class="name" text-anchor="middle" dy="0.36em" x={(b.cut - b.w) / 2}>{l.name}</text>{' '}
	{#if !b.small}<text class="name side" text-anchor="middle" dy="0.36em" x={b.cut / 2}>{l.text}</text>
	{:else if people[l.who].mark === 'square'}<rect x={b.cut / 2 - 4.5} y="-4.5" width="9" height="9" fill={theme.c[l.tone!]} />{:else}<circle cx={b.cut / 2} r="5" fill={theme.c[l.tone!]} />{/if}
{/snippet}

{#snippet over(s: Scale, t: Tool)}
	{const B = $derived(badges(s, t))}
	<g class="paint">
		{#each people as m, i (i)}
			{const p = $derived(t.at(i))}
			{#if m.depth > 0.005}
				<g transform="translate({p.x} {p.y})" fill={theme.c[m.tone]} stroke={theme.c[m.tone]} stroke-width="1.5" fill-opacity={m.depth} stroke-opacity={Math.min(1, 2 * m.depth)}>
					{#if m.mark === 'square'}<rect x={-0.9 * p.r} y={-0.9 * p.r} width={1.8 * p.r} height={1.8 * p.r} />{:else}<circle r={p.r} />{/if}
				</g>
			{/if}
			{#if m.miss}<circle class="miss" cx={p.x} cy={p.y} r={p.r + (i === picked ? 9 : 5)} />{/if}
		{/each}
		{#if u > 0 && u < 1}
			{#each pieces as c, k (k)}
				{const go = $derived(t.arc({ a: c.a, b: c.b }, 0))}
				{const p = $derived(go && along(go, u))}
				{#if p}<circle class="piece" cx={p[0]} cy={p[1]} r={c.r * t.k} fill={theme.c[c.tone ?? 'ink']} />{/if}
			{/each}
		{/if}
		{#if held >= 0 && onto >= 0}<circle class="goal" cx={t.at(onto).x} cy={t.at(onto).y} r={t.at(onto).r + 7} />{/if}
		{#each names(s, t, B) as n (n.text)}{#if n.line}<line class="lead" x1={n.line[0]} y1={n.line[1]} x2={n.line[2]} y2={n.line[3]} />{/if}<text class="name out" text-anchor="middle" dy="0.36em" x={n.x} y={n.y}>{n.text}</text>{/each}
	</g>
	{#each labels as l, k (k)}
		{const b = $derived(B[k])}
		{const go = $derived(held === k && moved)}
		{const bx = $derived(go ? Math.max(b.w / 2 + 2, Math.min(s.w - b.w / 2 - 2, tip.x)) : b.x)}
		{const by = $derived(go ? tip.y - 30 : b.y)}
		{#if go}<path class="pin" d="M{bx} {by}L{tip.x} {tip.y}" />{:else if b.line}<line class="lead" x1={b.line[0]} y1={b.line[1]} x2={b.line[2]} y2={b.line[3]} />{/if}
		{#if ontag}
			<g {@attach openSvg} data-grab class={['tag', { held: held === k, quiet }]} role="button" tabindex="0" aria-label="{l.name} {l.text} 이름표. 화살표로 옆 사람에게 옮깁니다" transform="translate({bx} {by})" onpointerdown={(e) => down(e, k, s)} onpointermove={(e) => move(e, s, t)} onpointerup={up} onpointercancel={() => { held = -1; onto = -1; }} onkeydown={(e) => key(e, k, t)} onblur={() => (quiet = false)}>
				<circle class="hit" cx={t.at(l.who).x - b.x} cy={t.at(l.who).y - b.y} r={Math.max(t.at(l.who).r + 4, 15)} />
				<rect class="hit" x={-b.w / 2 - 3} y="-15" width={b.w + 6} height="30" />
				{@render badge(l, b)}
			</g>
		{:else}<g class="fixed" transform="translate({b.x} {b.y})">{@render badge(l, b)}</g>{/if}
	{/each}
{/snippet}

<div class="club"><Net {dots} {ties} {label} {picked} {x} {y} {aspect} {maxHeight} {onpick} {oncut} {over} /></div>

<style>
	.paint { pointer-events: none; }
	.miss { fill: none; stroke: var(--err); stroke-width: 2.5; }
	.piece { stroke: var(--paper); stroke-width: 1; }
	.goal { fill: none; stroke: var(--hand); stroke-width: 3; }
	.lead { stroke: var(--ink3); stroke-width: 1; pointer-events: none; }
	.name { font-size: 13px; font-weight: 650; fill: var(--ink); pointer-events: none; }
	.out { paint-order: stroke; stroke: var(--paper); stroke-width: 4px; stroke-linejoin: round; }
	.tag { cursor: grab; touch-action: none; outline: none; }
	.held { cursor: grabbing; }
	.fixed { pointer-events: none; }
	.fixed .edge { stroke: var(--ink3); }
	.fixed .wash { fill: var(--paper2); }
	.fixed .side { fill: var(--ink2); }
	.hit { fill: transparent; }
	.back { fill: var(--paper); }
	.wash { fill: var(--hand-wash); }
	.edge { fill: none; stroke: var(--hand); stroke-width: 1.5; }
	.tag:focus-visible:not(.quiet) .edge { stroke: var(--ink); stroke-width: 2.5; }
	.side { fill: var(--hand-ink); }
	.pin { stroke: var(--hand); stroke-width: 2; pointer-events: none; }
</style>
