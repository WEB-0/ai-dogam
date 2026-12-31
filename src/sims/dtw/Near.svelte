<script lang="ts">
	/* 여덟 낱말과의 거리. 옅은 끝은 같은 시각끼리만 견주었을 때의 거리이고, 거기서 줄어든 만큼이 보인다. 누르면 그 낱말과 견준 표를 보인다 */
	import { int } from '#kit';
	import { least, UNIT } from './algo.ts';
	interface Props { names: readonly string[]; dist: readonly number[]; before: readonly number[]; top: number; same: number; picked: number; label: string; onpick: (i: number) => void }
	let { names, dist, before, top, same, picked, label, onpick }: Props = $props();
	const first = $derived(least(dist));
</script>

<ul aria-label={label}>
	{#each names as w, i (w)}
		<li><button type="button" class={{ on: picked === i, first: first === i }} aria-pressed={picked === i} onclick={() => onpick(i)}>
			<span class="w">{w}</span>
			<span class="t"><i class="ghost" style:width="{(before[i] / top) * 100}%"></i><i class="bar" style:width="{(dist[i] / top) * 100}%"></i></span>
			<span class="v num">{int(dist[i] / UNIT)}</span>
			<span class="n">{first === i ? '가장 가까움' : same === i ? '같은 낱말' : ''}</span>
		</button></li>
	{/each}
</ul>

<style>
	ul { list-style: none; margin: 0; padding: 0; }
	button { display: grid; grid-template-columns: 42px minmax(0, 1fr) 28px 68px; gap: 0 8px; align-items: center; width: 100%; height: 24px; padding: 0 2px 0 6px; border: 0; border-radius: 3px; background: none; font-size: 14px; line-height: 1; text-align: left; color: var(--ink); cursor: pointer; }
	button:hover .w { text-decoration: underline; text-underline-offset: 0.2em; }
	.on { background: var(--hand-wash); box-shadow: inset 3px 0 0 var(--hand); } .on .w { font-weight: 650; color: var(--hand-ink); }
	.t { position: relative; height: 12px; }
	i { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 0 2px 2px 0; }
	.ghost { background: var(--rule2); opacity: 0.55; } .bar { background: var(--ink3); } .first .bar { background: var(--model); }
	.v { text-align: right; font-size: 13.5px; color: var(--ink2); } .n { font-size: 12.5px; color: var(--ink2); white-space: nowrap; }
	.first .v, .first .n { color: var(--ink); font-weight: 650; }
	@media (max-width: 699px) { button { height: 34px; } }
</style>
