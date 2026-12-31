<script lang="ts">
	/*
	  숫자 0…9 마다의 확률을 세운 막대로. 답이 처음과 달라지면 자홍으로 칠한다. CNN 편의 막대와 같은 모양이다.
	    <Ten name="모델 이름" {probs} was={처음 답}>막대 아래 한 줄</Ten>      probs 를 null 로 주면 빈 막대
	*/
	import type { Snippet } from 'svelte';
	import { argmax, pct } from '#kit';
	interface Props { name: string; probs: readonly number[] | null; was?: number; children?: Snippet }
	let { name, probs, was, children }: Props = $props();
	const now = $derived(probs ? argmax(probs) : -1), off = $derived(was !== undefined && now !== was);
</script>

<div class="ten">
	<p class="cap">{name} {#if probs}<b class={['num', { off }]}>{now}</b><span class="num">{pct(probs[now])}</span>{/if}</p>
	<div class="bars" role="img" aria-label="{name}의 답. {probs ? probs.map((p, d) => `${d} ${pct(p)}`).join(', ') : '아직 읽은 숫자가 없음'}">
		{#each { length: 10 }, d (d)}<i><b style:height="{(probs?.[d] ?? 0) * 100}%" class={{ off: off && d === now }}></b></i>{/each}
		{#each { length: 10 }, d (d)}<span class={{ top: d === now }}>{d}</span>{/each}
	</div>
	{#if children}<p class="note">{@render children()}</p>{/if}
</div>

<style>
	.cap { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 8px; margin: 0 0 6px; min-height: 22px; font-size: 15px; line-height: 22px; font-weight: 600; }
	.cap b { font-size: 24px; line-height: 22px; color: var(--model-ink); } .cap b.off { color: var(--err-ink); }
	.cap span { font-weight: 400; color: var(--ink2); }
	.bars { display: grid; grid-template-columns: repeat(10, 1fr); gap: 0 4px; }
	i { display: flex; align-items: flex-end; height: 74px; border-bottom: 1px solid var(--rule2); }
	i b { width: 100%; min-height: 1px; background: var(--model); border-radius: 2px 2px 0 0; transition: height 0.25s; } i b.off { background: var(--err); }
	.bars span { text-align: center; font-size: 14px; line-height: 22px; color: var(--ink3); font-variant-numeric: tabular-nums; } .bars .top { color: var(--ink); font-weight: 700; }
	.note { margin: 2px 0 0; font-size: 13px; line-height: 1.5; color: var(--ink3); } .note :global(b) { color: var(--ink2); }
	@media (max-width: 640px) { .cap { font-size: 14px; gap: 0 6px; } .cap span { font-size: 13px; } .bars { gap: 0 2px; } i { height: 58px; } .bars span { font-size: 13px; line-height: 20px; } .note { font-size: 12px; } }
</style>
