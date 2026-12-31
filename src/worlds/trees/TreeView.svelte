<script lang="ts" module>
	import type { Tone } from '#kit';
	/** 나무 그림에 필요한 것만 적은 마디 */
	export interface Twig<N> { id: string; depth: number; q: number; L: N | null; R: N | null }
	export interface Part { n: number; tone?: Tone; color?: string }
</script>

<script lang="ts" generics="N extends Twig<N>">
	/* 층층이 갈라지는 나무. 막대의 폭은 그 마디에 온 자료의 수이고, 색은 그 안에 무엇이 섞였는지 보여 준다.
	   아이는 언제나 부모의 폭을 나누어 갖는다. 그래서 가지가 늘어도 먼저 있던 마디는 움직이지 않는다. */
	interface Props {
		root: N;
		/** 이 번호까지의 질문만 보인다 */
		upto?: number;
		parts: (a: N) => Part[];
		/** 질문의 짧은 글 */
		ask: (a: N) => string;
		/** 뿌리의 질문은 길게 쓴다 */
		title?: string;
		label: string;
		/** 잎 밑에 적을 답의 모양과 색. text 는 자리가 있을 때만 모양 옆에 적는다 */
		leaf?: (a: N) => { tone: Tone; tri?: boolean; text?: string } | null;
		/** 잎 밑에 적을 글 */
		note?: (a: N) => string | undefined;
		picked?: string | null;
		onpick?: (id: string | null) => void;
		height?: number;
		/** 첫 질문을 독자가 고르면 주황으로 */
		hand?: boolean;
		sides?: [string, string];
		/** 층의 간격을 정할 때 쓸 깊이. 없으면 지금 나무의 깊이 */
		levels?: number;
	}
	let { root, upto = Infinity, parts, ask, title, label, leaf, note, picked = null, onpick, height = 400, hand = false, sides = ['아니요', '예'], levels }: Props = $props();
	let width = $state(0);
	const W = $derived(width || 280);
	const size = (a: N) => parts(a).reduce((s, p) => s + p.n, 0);
	const wide = (t: string) => [...t].reduce((s, c) => s + (c.charCodeAt(0) > 0x2e80 ? 12.2 : c === ' ' ? 3.6 : 7.4), 0);

	interface Spot { a: N; x0: number; x1: number; open: boolean; parts: Part[] }
	const spots = $derived.by(() => {
		const all = size(root) || 1, out: Spot[] = [];
		const go = (a: N, x0: number, x1: number) => {
			const open = !!a.L && a.q > 0 && a.q <= upto, p = parts(a);
			out.push({ a, x0, x1, open, parts: p });
			if (!open) return;
			const m = x0 + (size(a.L!) / all) * W;
			go(a.L!, x0, m); go(a.R!, m, x1);
		};
		go(root, 0, W);
		return out;
	});
	const deep = $derived(Math.max(1, levels ?? 0, ...spots.map((s) => s.a.depth)));
	const real = $derived(Math.max(1, ...spots.map((s) => s.a.depth)));
	const TOP = $derived(title ? 28 : 4), BAR = $derived([0, 34, 26, 18, 15, 13, 13, 11][real] ?? 9);
	const gap = $derived(Math.min(104, (height - TOP - BAR - 34) / deep));
	const y = (d: number) => TOP + d * gap;
	const inset = (s: Spot) => Math.min(1.5, (s.x1 - s.x0) / 4);
	const at = $derived(new Map(spots.map((s) => [s.a.id, s])));
	const mid = (s: Spot) => (s.x0 + s.x1) / 2;
	const sum = (p: Part[]) => p.reduce((s, v) => s + v.n, 0) || 1;
</script>

<div class="tree" bind:clientWidth={width} style:height="{height}px">
	<svg width={W} {height} viewBox="0 0 {W} {height}" role="img" aria-label={label} onpointerleave={() => onpick?.(null)}>
		{#if title}<text class={['title', { hand }]} x="0" y="15">{title}</text>{/if}
		{#each spots as s (s.a.id)}
			{#if s.open}
				{const l = $derived(at.get(s.a.L!.id)!)}{const r = $derived(at.get(s.a.R!.id)!)}
				<path class="limb" d="M{mid(s)} {y(s.a.depth) + BAR}L{mid(l)} {y(s.a.depth + 1)}M{mid(s)} {y(s.a.depth) + BAR}L{mid(r)} {y(s.a.depth + 1)}" />
			{/if}
		{/each}
		{#each spots as s (s.a.id)}
			{const i = $derived(inset(s))}{const w = $derived(Math.max(1, s.x1 - s.x0 - 2 * i))}{const total = $derived(sum(s.parts))}
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<g class={{ pick: onpick }} onpointerenter={() => onpick?.(s.a.id)} onpointerdown={() => onpick?.(s.a.id)}>
				{#if onpick}<rect x={s.x0} y={y(s.a.depth) - 4} width={Math.max(3, s.x1 - s.x0)} height={BAR + 12} fill="transparent" />{/if}
				{#each s.parts as p, k (k)}
					{const before = $derived(s.parts.slice(0, k).reduce((v, q) => v + q.n, 0))}
					{#if p.n}<rect x={s.x0 + i + (before / total) * w} y={y(s.a.depth)} width={(p.n / total) * w} height={BAR} fill={p.color ?? `var(--${p.tone})`} />{/if}
				{/each}
				{#if picked === s.a.id}<rect class="on" x={s.x0 + i - 1.5} y={y(s.a.depth) - 1.5} width={w + 3} height={BAR + 3} />{/if}
				{#if s.open && !(title && s.a.depth === 0) && gap > 34}
					{const t = $derived(ask(s.a))}
					{#if wide(t) < s.x1 - s.x0 + 26}<text class="ask" x={Math.min(W - wide(t) / 2, Math.max(wide(t) / 2, mid(s)))} y={y(s.a.depth) + BAR + 14} text-anchor="middle">{t}</text>{/if}
				{:else if !s.open}
					{const m = $derived(leaf?.(s.a))}
					{#if m && w > 7}
						{const long = $derived(m.text && wide(m.text) + 14 < s.x1 - s.x0 + 10 ? m.text : '')}
						{const cx = $derived(long ? Math.min(W - wide(long) - 6, mid(s) - wide(long) / 2 - 2) : mid(s))}
						{#if m.tri}<path d="M{cx} {y(s.a.depth) + BAR + 5}l5 8.5h-10z" fill="var(--{m.tone})" />{:else}<circle {cx} cy={y(s.a.depth) + BAR + 10} r="4.4" fill="var(--{m.tone})" />{/if}
						{#if long}<text class="note" x={cx + 9} y={y(s.a.depth) + BAR + 14.5}>{long}</text>{/if}
					{/if}
					{const n = $derived(note?.(s.a))}
					{#if n && wide(n) < s.x1 - s.x0 + 4}<text class="note" x={mid(s)} y={y(s.a.depth) + BAR + (m ? 30 : 15)} text-anchor="middle">{n}</text>{/if}
				{/if}
			</g>
		{/each}
		{#if spots[0].open && gap > 34}
			{const l = $derived(at.get(root.L!.id)!)}{const r = $derived(at.get(root.R!.id)!)}
			<text class="side" x={(mid(spots[0]) + mid(l)) / 2 - 8} y={y(0) + BAR + gap * 0.42} text-anchor="end">{sides[0]}</text>
			<text class="side" x={(mid(spots[0]) + mid(r)) / 2 + 8} y={y(0) + BAR + gap * 0.42}>{sides[1]}</text>
		{/if}
	</svg>
</div>

<style>
	.tree { width: 100%; min-width: 0; position: relative; }
	svg { position: absolute; inset: 0; overflow: visible; }
	.limb { fill: none; stroke: var(--rule2); stroke-width: 1.5; }
	.title { font-size: 14px; font-weight: 600; fill: var(--ink); }
	.title.hand { fill: var(--hand-ink); }
	.ask, .side, .note { font-size: 13px; paint-order: stroke; stroke: var(--paper); stroke-width: 4px; stroke-linejoin: round; font-variant-numeric: tabular-nums; pointer-events: none; }
	.ask { fill: var(--ink); font-weight: 500; }
	.side { fill: var(--ink3); }
	.on { fill: none; stroke: var(--ink); stroke-width: 2; }
	.pick { cursor: default; }
</style>
