<script lang="ts">
	/* 빈칸이 많아 가지를 다 그릴 수 없을 때: 첫 수마다 그 아래에 있는 판의 수를 세모의 넓이로 보인다 */
	import { int } from '#kit';
	import Mini from './Mini.svelte';
	import { word } from './words';
	import type { First } from './algo';
	interface Props { kids: readonly First[]; /** 여기까지 살펴보았다 */ upto: number; pick: number; reveal: boolean; now: boolean; width: number; inset: number }
	let { kids, upto, pick, reveal, now, width, inset }: Props = $props();
	const u = $derived(Math.min(112, (width - inset) / kids.length)), left = $derived(inset + (width - inset - u * kids.length) / 2);
	const size = $derived(Math.min(50, u - 6)), most = $derived(Math.max(...kids.map((f) => f.size)));
	const Y = $derived(46 + size + 24), H = 118, W = $derived(Math.min(92, u - 6));
	/* 넓이가 판의 수에 비례하도록 가로세로를 제곱근으로 줄인다 */
	const cone = (n: number, all: number) => { const k = Math.sqrt(n / all); return `M0 0L${(-W / 2) * k} ${H * k}H${(W / 2) * k}Z`; };
</script>

<svg {width} height={Y + H + 44} viewBox="0 0 {width} {Y + H + 44}" role="img" aria-label="첫 수 {kids.length}가지와 그 아래에 있는 판의 수">
	{#each kids as f, i (f.at)}
		{const x = $derived(left + (i + 0.5) * u)}
		{const off = $derived(i >= upto || !f.seen)}
		{const k = $derived(off ? (reveal ? { lo: f.truth, hi: f.truth } : { lo: -1, hi: 1 }) : f.known)}
		<line class={['edge', { off, way: now ? i === upto - 1 : f.at === pick }]} x1={inset + (width - inset) / 2} y1="0" x2={x} y2="46" />
		<g class={{ off, show: off && reveal }} transform="translate({x} {46 + size / 2})">
			<Mini board={f.board} at={f.at} {size} know={k} focus={now && i === upto - 1} />
			<text class="v" y={size / 2 + 14} text-anchor="middle">{word(k)}</text>
		</g>
		<g transform="translate({x} {Y})">
			{#if off || f.seen < f.size}<path class="all" d={cone(f.size, most)} />{/if}
			{#if !off}<path class="saw" d={cone(f.seen, most)} />{/if}
			<text class={{ small: u < 60 }} y={H + 18} text-anchor="middle">{off ? '안 봄' : int(f.seen)}</text>
			{#if !off && f.seen < f.size}<text class={['of', { small: u < 60 }]} y={H + 35} text-anchor="middle">/{int(f.size)}</text>{/if}
		</g>
	{/each}
	{#if inset}
		<text class="turn" x="0" y={46 + size / 2 - 2}>상대 차례</text><text x="0" y={46 + size / 2 + 15}>가장 작은 값</text>
		<text class="turn" x="0" y={Y + H + 18}>살펴본 판</text>
	{/if}
</svg>

<style>
	svg { overflow: visible; margin-inline: auto; }
	.edge { stroke: var(--rule2); stroke-width: 1.5; }
	.edge.off { stroke-dasharray: 3 4; opacity: 0.7; }
	.way { stroke: var(--model); stroke-width: 3; }
	.off { opacity: 0.26; }
	.off.show { opacity: 0.62; }
	.all { fill: none; stroke: var(--rule2); stroke-width: 1.5; stroke-dasharray: 3 4; }
	.saw { fill: var(--model); opacity: 0.55; }
	text { font-size: 13px; font-variant-numeric: tabular-nums; }
	.small { font-size: 11px; letter-spacing: -0.04em; }
	.v { fill: var(--ink); font-weight: 550; }
	.of { fill: var(--ink3); }
	.turn { font-weight: 650; fill: var(--ink); }
</style>
