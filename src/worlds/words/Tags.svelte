<script lang="ts">
	/* 낱말 지도의 이름표. Plot 의 children 안에 놓는다. 겹치지 않는 자리는 labels.ts 가 찾는다. */
	import type { Scale } from '#kit';
	import { spread, type Tag } from './labels';
	/** dots 는 이름이 가리지 말아야 할 점들(px). 이름을 붙이지 않는 점도 넣는다. glide 는 이름이 미끄러지듯 움직이게 한다 */
	let { s, tags, dots, glide = false }: { s: Scale; tags: readonly Tag[]; dots: readonly { x: number; y: number; r?: number }[]; glide?: boolean } = $props();
	const last = new Map<string, number>();
	const spots = $derived(spread(tags, { l: s.l + 2, r: s.r - 2, t: s.t + 2, b: s.b - 2 }, dots, last));
</script>

<g class={{ glide }} aria-hidden="true">
	{#each spots as t (t.id)}
		{#if t.line}<line x1={t.x} y1={t.y} x2={t.line[0]} y2={t.line[1]} />{/if}
	{/each}
	{#each spots as t (t.id)}
		<text class={t.look ?? 'plain'} style:transform="translate({t.tx.toFixed(1)}px, {t.ty.toFixed(1)}px)" font-size={t.size ?? 14} text-anchor="middle" dominant-baseline="central">{t.text}</text>
	{/each}
</g>

<style>
	g { pointer-events: none; }
	line { stroke: var(--rule2); stroke-width: 1; }
	text { fill: var(--ink); stroke: var(--paper); stroke-width: 3.5px; stroke-linejoin: round; paint-order: stroke; font-weight: 500; }
	.glide text { transition: transform 0.16s linear; }
	.hand { fill: var(--hand-ink); font-weight: 700; }
	.main { font-weight: 700; }
	.soft { fill: var(--ink3); }
	.model { fill: var(--model-ink); font-weight: 600; }
</style>
