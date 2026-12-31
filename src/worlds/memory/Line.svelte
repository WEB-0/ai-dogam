<script lang="ts">
	/*
	  기억 한 줄. 칸 하나가 숫자 하나(−1부터 1까지)다. 파랑은 0보다 큰 수, 자홍은 작은 수.
	    <Line cells={h} />                                            지나간 기억 한 줄 (높이는 감싼 칸을 따른다)
	    <Line cells={h} h={46} digits off={지운 칸들} onpick={(i) => …} />   누르면 지워지는 큰 줄
	*/
	import { fmt, theme } from '#kit';
	import { ink, tint } from './tint';
	interface Props { cells: readonly number[] | null; n?: number; h?: number; gap?: number; digits?: boolean; off?: ReadonlySet<number>; onpick?: (i: number) => void; frame?: 'ink' | 'hand' }
	let { cells, n = cells?.length ?? 16, h, gap = 2, digits = false, off, onpick, frame }: Props = $props();
	const list = $derived((cells ?? new Array<null>(n).fill(null)).map((v, i) => { const gone = off?.has(i) ?? false, bg = v === null || gone ? null : tint(theme.c, v); return { v, gone, bg, fg: bg ? ink(bg) : null }; }));
</script>

<span class={['line', frame]} style:height={h ? h + 'px' : '100%'} style:gap="{gap}px" style:--n={list.length}>
	{#each list as c, i (i)}
		{#if onpick}
			<button type="button" class={{ gone: c.gone }} style:background={c.bg} style:color={c.fg} aria-pressed={c.gone} onclick={() => onpick(i)}><span class="vh">{i + 1}번째 숫자 {c.v === null ? '' : digits ? '' : fmt(c.v, 1)} {c.gone ? '되살리기' : '지우기'} </span>{digits && c.v !== null && !c.gone ? fmt(c.v, 1) : ''}</button>
		{:else}
			<i class={{ none: !c.bg }} style:background={c.bg} style:color={c.fg}>{digits && c.v !== null ? fmt(c.v, 1) : ''}</i>
		{/if}
	{/each}
</span>

<style>
	.line { display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); min-width: 0; }
	i, button { display: flex; align-items: center; justify-content: center; min-width: 0; padding: 0; border: 0; border-radius: 1px; font: inherit; font-style: normal; font-size: 13px; font-variant-numeric: tabular-nums; box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--rule2) 45%, transparent); transition: background 0.25s; }
	button { cursor: pointer; background: var(--paper); }
	button:hover { box-shadow: inset 0 0 0 2px var(--hand); }
	.none { box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--rule) 80%, transparent); }
	.gone { box-shadow: none; outline: 1.5px dashed var(--hand); outline-offset: -2px; }
	.ink { outline: 2px solid var(--ink); outline-offset: 2px; }
	.hand { outline: 2px solid var(--hand); outline-offset: 2px; }
</style>
