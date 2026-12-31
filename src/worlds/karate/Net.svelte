<script lang="ts" module>
	import type { Scale, Tone } from '#kit';
	export interface Dot {
		x: number; y: number;
		/** 반지름(px). 그림이 600×430 일 때의 크기이고, 좁은 화면에서는 함께 줄어든다 */
		r: number;
		/** 보이는 이름. 원이 크면 안에, 작으면 둘레의 빈 곳에 적는다 */
		name?: string;
		/** 화면 낭독기가 읽을 말. 보이는 이름이 들어 있어야 한다 */
		say: string;
		tone?: Tone;
		/** 속을 연하게 칠한다 */
		soft?: boolean;
		/** 속을 값(−1…1)으로 칠한다. 파랑 +, 자홍 − */
		value?: number;
		mark?: 'dot' | 'square';
	}
	export interface Tie {
		a: number; b: number; width?: number; tone?: Tone; soft?: boolean; dash?: boolean; arrow?: boolean;
		/** 한가운데에 가위표를 그린다 */
		cross?: boolean;
		/** oncut 이 있을 때 누를 수 있는 줄인지. 주지 않으면 점선이 아닌 줄은 모두 눌린다. true 이면 손을 뗄 때 불려, 그 위로 쪽을 넘겨도 눌리지 않는다 */
		tap?: boolean;
		/** 점만큼 굵은 줄에. 줄을 점 한가운데까지 넣어, 모난 끝이 점 옆으로 삐져나오지 않게 한다 */
		tuck?: boolean;
	}
	/** under·over 조각에 함께 넘기는 것: 사람의 화면 자리, 줄이 지나는 길, 크기 비율 */
	export interface Tool { at: (i: number) => { x: number; y: number; r: number }; arc: (t: Tie, bend?: number) => Arc | null; k: number }
	/** 줄의 길. s 에서 c 쪽으로 휘어 e 까지 (2차 곡선) */
	export interface Arc { s: [number, number]; c: [number, number]; e: [number, number]; d: string; head: string }
	export const along = (a: Arc, u: number): [number, number] => [0, 1].map((j) => (1 - u) ** 2 * a.s[j] + 2 * u * (1 - u) * a.c[j] + u * u * a.e[j]) as [number, number];
	/** 가라테 동아리의 자리(KARATE 의 x, y)가 넉넉히 들어가는 범위 */
	export const VIEW = { x: [-1.1, 1.1] as [number, number], y: [-0.79, 0.79] as [number, number] };
</script>

<script lang="ts">
	/* 사람과 줄을 그리는 그림. dots 의 차례가 곧 사람의 번호다.
	   drag='join' 이면 한 사람에서 다른 사람으로 끌어 줄을 긋고(onjoin), 'move' 이면 사람을 끌어 옮긴다(onmove, ondrop).
	   끌지 않고 누르기만 하면 onpick. 키보드로는 한 사람에서 엔터, 다른 사람에서 엔터를 누르면 onjoin 이 불린다.
	   줄이나 사람이 바뀌는 움직임은 부르는 쪽에서 Tween 으로 만들어 dots 와 ties 에 넣는다. */
	import type { Snippet } from 'svelte';
	import { diverge, mix, openSvg, Plot, theme } from '#kit';
	import { tags } from './tags';
	interface Props {
		dots: Dot[]; ties: Tie[]; label: string;
		x?: [number, number]; y?: [number, number]; aspect?: number; maxHeight?: number;
		picked?: number | null; onpick?: (i: number) => void;
		drag?: 'join' | 'move' | null;
		onjoin?: (a: number, b: number) => void;
		onmove?: (i: number, p: { x: number; y: number }) => void;
		ondrop?: (i: number, p: { x: number; y: number }) => void;
		/** 줄을 눌렀을 때. ties 의 몇째인지 */
		oncut?: (k: number) => void;
		/** 사람과 줄의 아래·위에 더 그릴 것 */
		under?: Snippet<[Scale, Tool]>; over?: Snippet<[Scale, Tool]>;
	}
	let { dots, ties, label, x = VIEW.x, y = VIEW.y, aspect = 1.39, maxHeight = 430, picked = null, onpick, drag = null, onjoin, onmove, ondrop, oncut, under, over }: Props = $props();

	let quiet = $state(false); // 손으로 누른 점에는 키보드 초점 테두리를 두르지 않는다
	let held = $state(-1), moved = $state(false), tip = $state.raw({ x: 0, y: 0 }), onto = $state(-1);
	let from = $state(-1), focus = $state(-1); // 키보드로 이을 때
	let press = { x: 0, y: 0 };

	const zoom = (s: Scale) => Math.min(1.12, s.w / 600, s.h / 430);
	function tool(s: Scale): Tool {
		const k = zoom(s), p = dots.map((d) => ({ x: s.x(d.x), y: s.y(d.y), r: d.r * k }));
		const both = new Set(ties.filter((t) => t.arrow).map((t) => t.a * 1000 + t.b));
		/* 마주 가는 화살표는 서로 비키고, 길에 다른 사람이 있으면 돌아간다 */
		const lean = (t: Tie, dx: number, dy: number, L: number) => {
			if (!t.arrow) return 0;
			if (both.has(t.b * 1000 + t.a)) return 0.15;
			let far = 0;
			p.forEach((o, i) => {
				if (i === t.a || i === t.b) return;
				const ox = o.x - p[t.a].x, oy = o.y - p[t.a].y, u = (ox * dx + oy * dy) / (L * L);
				if (u < 0.05 || u > 0.95) return;
				const side = (oy * dx - ox * dy) / L, need = Math.max(o.r, 12) + 9 - Math.abs(side);
				if (need > 0) { const v = ((side > 0 ? -1 : 1) * 2 * need) / L / (4 * u * (1 - u)); if (Math.abs(v) > Math.abs(far)) far = v; }
			});
			return Math.max(-0.7, Math.min(0.7, far));
		};
		const arc = (t: Tie, bend?: number): Arc | null => {
			const a = p[t.a], b = p[t.b], dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy);
			const start = t.tuck ? 0 : a.r + (t.arrow ? 3 : 0), end = t.tuck ? 0 : b.r + (t.arrow ? 4 : 0), room = L - start - end;
			if (room < 3) return null;
			const v = bend ?? lean(t, dx, dy, L), c: [number, number] = [(a.x + b.x) / 2 - dy * v, (a.y + b.y) / 2 + dx * v];
			const w = t.width ?? 1.5, hl = t.arrow ? Math.min((7 + 1.5 * w) * Math.max(0.8, k), room * 0.7) : 0, hw = hl * 0.62;
			const ua = Math.hypot(c[0] - a.x, c[1] - a.y) || 1, ub = Math.hypot(c[0] - b.x, c[1] - b.y) || 1, nx = (c[0] - b.x) / ub, ny = (c[1] - b.y) / ub;
			const s: [number, number] = [a.x + ((c[0] - a.x) / ua) * start, a.y + ((c[1] - a.y) / ua) * start], e: [number, number] = [b.x + nx * end, b.y + ny * end], q = [e[0] + nx * hl, e[1] + ny * hl];
			return { s, c, e, d: `M${s}Q${c} ${[e[0] + nx * hl * 0.8, e[1] + ny * hl * 0.8]}`, head: hl ? `M${e}L${[q[0] - ny * hw, q[1] + nx * hw]}L${[q[0] + ny * hw, q[1] - nx * hw]}Z` : '' };
		};
		return { at: (i) => p[i], arc, k };
	}

	const spot = (e: PointerEvent, s: Scale) => { const box = (e.currentTarget as SVGElement).ownerSVGElement!.getBoundingClientRect(); return { x: ((e.clientX - box.left) / box.width) * s.w, y: ((e.clientY - box.top) / box.height) * s.h }; };
	function down(e: PointerEvent, i: number, s: Scale) {
		held = i; moved = false; from = -1; press = tip = spot(e, s);
		const el = e.currentTarget as SVGElement;
		el.setPointerCapture(e.pointerId); el.focus({ preventScroll: true }); e.preventDefault();
		quiet = true; // 앞에 있던 점이 초점을 잃으며 quiet 을 끈 다음이라야 한다
	}
	function move(e: PointerEvent, s: Scale) {
		if (held < 0) return;
		const p = spot(e, s);
		if (!moved && Math.hypot(p.x - press.x, p.y - press.y) < 5) return;
		moved = true; tip = p;
		if (drag === 'join') { let best = 18; onto = -1; const t = tool(s); dots.forEach((_, i) => { const o = t.at(i), d = Math.hypot(o.x - p.x, o.y - p.y) - o.r; if (i !== held && d < best) { best = d; onto = i; } }); }
		else if (drag === 'move') onmove?.(held, { x: s.ix(p.x), y: s.iy(p.y) });
	}
	function up(s: Scale) {
		if (held < 0) return;
		const i = held, j = onto; held = -1; onto = -1;
		if (!moved) onpick?.(i);
		else if (drag === 'join') { if (j >= 0) onjoin?.(i, j); }
		else if (drag === 'move') ondrop?.(i, { x: s.ix(tip.x), y: s.iy(tip.y) });
	}
	function key(e: KeyboardEvent, i: number) {
		quiet = false;
		if (e.key === 'Escape') { from = -1; return; }
		if (e.key !== 'Enter' && e.key !== ' ') return;
		e.preventDefault();
		if (from < 0) { onpick?.(i); if (drag) from = i; }
		else { if (from !== i) onjoin?.(from, i); from = -1; }
	}
	/* 원 밖에 적는 이름. 다른 사람과 다른 이름을 피해 자리를 고르고, 사람이 움직여도 자리를 되도록 지킨다 */
	const seat = new Map<number, number>(), roomy = (d: Dot, r: number) => r > (d.name?.length ?? 0) * 7.5 + 4;
	const names = (s: Scale, t: Tool) => tags(dots.map((_, i) => t.at(i)), dots.flatMap((d, i) => (d.name && !roomy(d, t.at(i).r) ? [i] : [])), (i) => dots[i].name!, { w: s.w, h: s.h, size: 13, seat });
	/* 지금 긋고 있는 줄 */
	const pull = $derived(drag === 'join' && held >= 0 && moved ? { a: held, b: onto } : from >= 0 && focus >= 0 && focus !== from ? { a: from, b: focus } : null);
	const live = $derived(!!(onpick || drag));
	const fill = (d: Dot) => (d.value !== undefined ? diverge(theme.c, d.value) : mix(theme.c.paper, theme.c[d.tone ?? 'ink3'], d.soft ? 0.2 : 1));
	const stroke = (d: Dot) => (d.value !== undefined ? theme.c.ink3 : d.soft ? theme.c[d.tone ?? 'ink3'] : theme.c.paper);
	const hue = (t: Tie) => (t.soft ? mix(theme.c.paper, theme.c[t.tone ?? 'ink3'], 0.5) : theme.c[t.tone ?? 'ink3']);
</script>

{#snippet shape(d: Dot, r: number, cls: string)}
	{#if d.mark === 'square'}<rect class={cls} x={-r * 0.9} y={-r * 0.9} width={r * 1.8} height={r * 1.8} />{:else}<circle class={cls} {r} />{/if}
{/snippet}

<Plot {x} {y} axes={false} {aspect} {maxHeight} {label}>
	{#snippet children(s)}
		{const t = $derived(tool(s))}
		{@render under?.(s, t)}
		{#each ties as tie, k (k)}
			{const a = $derived(t.arc(tie))}
			{#if a}
				<path class="tie" d={a.d} stroke={hue(tie)} stroke-width={tie.width ?? 1.5} stroke-dasharray={tie.dash ? '6 5' : undefined} />
				{#if a.head}<path d={a.head} fill={hue(tie)} />{/if}
				{#if tie.cross}{const m = $derived(along(a, 0.5))}<path class="cross" d="M{m[0] - 6} {m[1] - 6}l12 12m0 -12l-12 12" />{/if}
				{#if oncut && tie.tap}<path class="cut" role="presentation" d={a.d} onclick={() => oncut(k)} />{:else if oncut && tie.tap === undefined && !tie.dash}<path class="cut" role="presentation" d={a.d} onpointerdown={(e) => { e.preventDefault(); oncut(k); }} />{/if}
			{/if}
		{/each}
		{#if pull}
			{const o = $derived(t.at(pull.a))}
			{#if pull.b >= 0}
				{const a = $derived(t.arc({ a: pull.a, b: pull.b, arrow: ties.some((v) => v.arrow), width: 3 }, 0))}
				{#if a}<path class="pull" d={a.d} />{#if a.head}<path class="tip" d={a.head} />{/if}{/if}
				<circle class="goal" cx={t.at(pull.b).x} cy={t.at(pull.b).y} r={t.at(pull.b).r + 5} />
			{:else}
				{const L = $derived(Math.hypot(tip.x - o.x, tip.y - o.y) || 1)}
				{#if L > o.r}<path class="pull" d="M{o.x + ((tip.x - o.x) / L) * o.r} {o.y + ((tip.y - o.y) / L) * o.r}L{tip.x} {tip.y}" /><circle class="tip" cx={tip.x} cy={tip.y} r="5" />{/if}
			{/if}
		{/if}
		{#each dots as d, i (i)}
			{const p = $derived(t.at(i))}
			{#if live}
				<g {@attach openSvg} data-grab={drag ? '' : undefined} class={['dot', { held: held === i, still: !drag, quiet }]} transform="translate({p.x} {p.y})" role="button" tabindex="0" aria-label={d.say} onpointerdown={(e) => down(e, i, s)} onpointermove={(e) => move(e, s)} onpointerup={() => up(s)} onpointercancel={() => { held = -1; onto = -1; }} onkeydown={(e) => key(e, i)} onfocus={() => (focus = i)} onblur={() => { focus = -1; quiet = false; }}>
					<circle class="hit" r={Math.max(p.r, 20)} />
					{@render body(d, i, p)}
				</g>
			{:else}
				<g transform="translate({p.x} {p.y})">{@render body(d, i, p)}</g>
			{/if}
		{/each}
		{#each names(s, t) as n (n.text)}{#if n.line}<line class="lead" x1={n.line[0]} y1={n.line[1]} x2={n.line[2]} y2={n.line[3]} />{/if}<text class="name out" text-anchor="middle" dy="0.36em" x={n.x} y={n.y}>{n.text}</text>{/each}
		{@render over?.(s, t)}
	{/snippet}
</Plot>

{#snippet body(d: Dot, i: number, p: { x: number; y: number; r: number })}
	<g fill={fill(d)} stroke={stroke(d)} stroke-width={d.soft ? 1.8 : 1.5}>{@render shape(d, p.r, 'body')}</g>
	{#if picked === i || from === i}<g class="picked">{@render shape(d, p.r + 4.5, '')}</g>{/if}
	<g class="seen">{@render shape(d, p.r + 7, '')}</g>
	{#if d.name && roomy(d, p.r)}<text class="name" text-anchor="middle" dy="0.36em">{d.name}</text>{/if}
{/snippet}

<style>
	.tie { fill: none; pointer-events: none; }
	.cross { fill: none; stroke: var(--ink); stroke-width: 2.4; stroke-linecap: round; pointer-events: none; }
	.cut { fill: none; stroke: transparent; stroke-width: 18px; cursor: pointer; }
	.cut:hover { stroke: var(--hand); stroke-opacity: 0.28; }
	.dot { cursor: grab; touch-action: none; outline: none; }
	.still { cursor: pointer; touch-action: manipulation; } /* 누르기만 하는 점 위에서는 손가락으로 쪽을 넘길 수 있다 */
	.held { cursor: grabbing; }
	.hit { fill: transparent; }
	.picked { fill: none; stroke: var(--hand); stroke-width: 2.5; }
	.seen { fill: none; stroke: none; }
	.dot:not(.quiet):focus-visible .seen { stroke: var(--ink); stroke-width: 2; }
	.pull { fill: none; stroke: var(--hand); stroke-width: 3; stroke-dasharray: 7 5; pointer-events: none; }
	.tip { fill: var(--hand); pointer-events: none; }
	.goal { fill: none; stroke: var(--hand); stroke-width: 3; pointer-events: none; }
	.name { font-size: 14px; font-weight: 650; fill: var(--ink); pointer-events: none; }
	.lead { stroke: var(--ink3); stroke-width: 1; pointer-events: none; }
	.out { font-size: 13px; paint-order: stroke; stroke: var(--paper); stroke-width: 4px; stroke-linejoin: round; }
</style>
