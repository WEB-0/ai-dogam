<script lang="ts">
	/* 이름표가 붙은 가로 막대. 확률이나 점수를 견줄 때 쓴다. */
	import type { Tone } from './theme.svelte';
	import { fmt } from './format';
	interface Item { label: string; value: number; tone?: Tone; /** 흐리게 */ off?: boolean; note?: string }
	interface Props { items: Item[]; max?: number; f?: (v: number) => string; label: string; labelWidth?: string; tone?: Tone; onpick?: (i: number) => void; picked?: number }
	let { items, max, f = (v) => fmt(v, 2), label, labelWidth = '5.5em', tone = 'model', onpick, picked }: Props = $props();
	const M = $derived(max ?? Math.max(1e-9, ...items.map((d) => Math.abs(d.value))));
	const neg = $derived(items.some((d) => d.value < 0));
</script>

{#snippet row(d: Item)}
	<span class="l">{d.label}</span>
	<span class={['t', { neg }]}><span class={['b', { minus: d.value < 0 }]} style:width="{(Math.min(1, Math.abs(d.value) / M) * (neg ? 50 : 100)).toFixed(2)}%" style:background="var(--{d.value < 0 ? 'err' : (d.tone ?? tone)})"></span></span>
	<span class="v num">{f(d.value)}</span>
	{#if d.note}<span class="n">{d.note}</span>{/if}
{/snippet}

<ul class="bars" aria-label={label} style:--lw={labelWidth}>
	{#each items as d, i (d.label + i)}
		<li class={{ off: d.off, on: picked === i }}>
			{#if onpick}<button type="button" aria-pressed={picked === i} onclick={() => onpick(i)}>{@render row(d)}</button>{:else}<div>{@render row(d)}</div>{/if}
		</li>
	{/each}
</ul>

<style>
	.bars { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; font-size: 15px; line-height: 1.5; }
	li > * { display: grid; grid-template-columns: minmax(0, var(--lw)) minmax(40px, 1fr) 3.6em; column-gap: 10px; align-items: center; width: 100%; padding: 4px 0; background: none; border: 0; text-align: left; }
	button { cursor: pointer; min-height: 40px; }
	button:hover .l, .on .l { text-decoration: underline; text-underline-offset: 0.2em; }
	.on .l, .on .v { font-weight: 650; }
	.l { overflow-wrap: anywhere; }
	.t { position: relative; height: 14px; background: linear-gradient(var(--rule), var(--rule)) left / 1px 100% no-repeat; }
	.t.neg { background-position: center; }
	.b { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 0 3px 3px 0; min-width: 1px; }
	.neg .b { left: 50%; }
	.neg .b.minus { left: auto; right: 50%; border-radius: 3px 0 0 3px; }
	.v { text-align: right; color: var(--ink2); }
	.off .b { opacity: 0.38; }
	.off .l, .off .v { color: var(--ink3); }
	.n { grid-column: 2 / -1; font-size: 13px; color: var(--ink3); }
</style>
