<script lang="ts">
	/* 물결 한 줄. 이름을 누르면 들려주고, 띠는 그 물결에 두 소리와 잡음이 얼마나 들었는지 보인다 */
	import { type Tone } from '#kit';
	import Wave from '../../worlds/sound/Wave.svelte';
	import type { Pair } from './algo.ts';
	interface Props { name: string; x: Float32Array; tone?: Tone; mix?: readonly number[]; names: Pair<string>; head: number | null; height: number; onplay: () => void }
	let { name, x, tone = 'ink', mix, names, head, height, onplay }: Props = $props();
	/** 더해서 100 이 되는 백분율 */
	const parts = $derived.by(() => {
		if (!mix) return [];
		const v = mix.map((q) => q * 100), low = v.map(Math.floor), left = 100 - low.reduce((a, b) => a + b, 0);
		[0, 1, 2].sort((a, b) => v[b] - low[b] - (v[a] - low[a])).slice(0, left).forEach((k) => low[k]++);
		return [...names, '잡음'].map((n, k) => ({ n, v: low[k], w: mix[k], tone: ['c1', 'c2', 'ink3'][k] }));
	});
</script>

<div class="track">
	<div class="top">
		<button type="button" onclick={onplay} aria-label="{name} {head === null ? '들어 보기' : '멈추기'}"><svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true">{#if head === null}<path d="M3.5 1.8v12.4L14 8z" />{:else}<path d="M3 3h10v10H3z" />{/if}</svg>{name}</button>
		{#if mix}<span>{#each parts as p (p.n)}{#if p.tone !== 'ink3' || p.v}<i>{p.n} <b class="num">{p.v}%</b></i>{/if}{/each}</span>{/if}
	</div>
	<div class="bar" aria-hidden="true">{#each parts as p (p.n)}<i style:flex-grow={p.w} style:background="var(--{p.tone})"></i>{/each}</div>
	<Wave {x} {tone} {height} label="{name}의 물결">
		{#snippet children(s)}{#if head !== null}<line class="head" x1={s.x(head)} x2={s.x(head)} y1={s.t} y2={s.b} />{/if}{/snippet}
	</Wave>
</div>

<style>
	.track { min-width: 0; padding-top: 4px; }
	.top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 2px 5px; min-height: 38px; }
	button { display: inline-flex; align-items: center; gap: 5px; min-height: 34px; padding: 0 8px; border: 1px solid var(--rule2); border-radius: 3px; background: var(--paper); font-size: 13.5px; font-weight: 600; line-height: 1.2; white-space: nowrap; cursor: pointer; }
	button:hover { border-color: var(--ink); }
	button svg { fill: currentColor; flex: none; }
	.top span { display: flex; gap: 6px; font-size: 12.5px; color: var(--ink2); white-space: nowrap; }
	.top i { font-style: normal; }
	.top b { font-weight: 600; color: var(--ink); }
	.bar { display: flex; height: 7px; margin: 2px 0 3px; }
	.bar i { flex-basis: 0; min-width: 0; }
	.head { stroke: var(--ink); stroke-width: 1.5; }
	@media (max-width: 699px) {
		.top { flex-wrap: wrap; gap: 2px 6px; } button { font-size: 13px; padding: 0 8px; }
		.top span { font-size: 12px; gap: 6px; }
	}
</style>
