<script lang="ts">
	/* 머리 하나가 보는 곳을 작게 그린 것. 낱말은 점, 고른 낱말은 주황 점 */
	import { arc, strong, thick } from './arcs';
	interface Props { n: number; from: number; weights: readonly number[] }
	let { n, from, weights }: Props = $props();
	const x = $derived((i: number) => 9 + (i * 82) / Math.max(1, n - 1));
</script>

<svg viewBox="0 0 100 42" aria-hidden="true">
	{#each weights as w, i (i)}<path d={arc(x(from), x(i), 34, 30, 100)} style:stroke-width={thick(w, 6) * 0.9} style:opacity={strong(w)} />{/each}
	{#each weights as _, i (i)}<circle cx={x(i)} cy="37" r={i === from ? 2.9 : 2} class={{ on: i === from }} />{/each}
</svg>

<style>
	svg { display: block; width: 100%; height: auto; }
	path { fill: none; stroke: var(--model); transition: stroke-width 0.45s ease, opacity 0.45s ease; }
	circle { fill: var(--ink3); }
	.on { fill: var(--hand); }
</style>
