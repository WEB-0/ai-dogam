<script lang="ts">
	/*
	  넣은 그림 → 네모난 가운데 → 되살린 그림. 가운데가 지도나 번호표처럼 큰 네모인 편이 Flow.svelte 대신 쓴다 (140번 VAE). 이름줄과 글쇠의 모양은 Flow 와 같다.

	    <Field {img} {out} onwrite={(v) => (img = v)}>
	      {#snippet before()}<b>넣은 그림</b>{/snippet}
	      {#snippet name()}<b>지도</b>{/snippet}
	      {#snippet after()}<b>되살린 그림</b>{/snippet}
	      {#snippet pick()}넣을 그림 고르기{/snippet}       넓은 화면에서는 왼쪽 그림 밑, 좁은 화면에서는 가운데 네모 밑
	      {#snippet more()}되살린 그림에 딸린 것{/snippet}   넓은 화면에서는 오른쪽 그림 밑, 좁은 화면에서는 맨 밑에 넓게
	      {#snippet children(size)}한 변이 size(px)인 네모{/snippet}
	    </Field>

	  왼쪽 그림에는 독자가 바로 쓴다(onwrite). 좁은 화면(560px 아래)에서는 네모를 왼쪽에 크게 두고, 되살린 그림과 넣은 그림을 오른쪽에 위아래로 쌓는다.
	*/
	import type { Snippet } from 'svelte';
	import { Pixels } from '#kit';
	import Pad from '../digits/Pad.svelte';
	import { SIDE } from '../digits/brush.ts';
	interface Props {
		img: Float32Array;
		out: ArrayLike<number>;
		onwrite: (v: Float32Array) => void;
		before: Snippet; name: Snippet; after: Snippet;
		pick?: Snippet; more?: Snippet;
		children: Snippet<[number]>;
	}
	let { img, out, onwrite, before, name, after, pick, more, children }: Props = $props();

	let W = $state(828);
	const narrow = $derived(W < 560);
	const S = $derived(narrow ? Math.round(W * 0.61) : Math.min(344, Math.round(W * 0.415)));
	const P = $derived(narrow ? W - S - 10 : Math.floor((W - S) / 2) - 44);
	const M = $derived(W - 2 * P), x = $derived((M - S) / 2);
</script>

<div class={['field', { narrow }]} style:--p="{P}px" style:--s="{S}px" bind:clientWidth={W}>
	<p class="a">{@render before()}</p>
	<div class="in"><Pad bind:value={() => img, onwrite} size={P} tools={false} label="넣은 그림을 쓰는 칸" /></div>
	<p class="n">{@render name()}</p>
	<div class="mid">
		{#if !narrow}<svg width={M} height={S} aria-hidden="true"><path d="M0 0H{M}V{P}L{x + S} {S}H{x}L0 {P}Z" /><path class="wall" d="M0 0H{M}M0 {P}L{x} {S}H{x + S}L{M} {P}" /></svg>{/if}
		<div class="hold" style:left="{narrow ? 0 : x}px">{@render children(S)}</div>
	</div>
	<p class="b">{@render after()}</p>
	<div class="out"><Pixels data={out} w={SIDE} h={SIDE} mode="model" label="되살린 그림" size={P} /></div>
	{#if pick}<div class="pick">{@render pick()}</div>{/if}
	{#if more}<div class="more">{@render more()}</div>{/if}
</div>

<style>
	.field { display: grid; grid-template: 'a n b' auto 'in mid out' var(--p) 'pick mid more' minmax(calc(var(--s) - var(--p)), auto) / var(--p) minmax(0, 1fr) var(--p); }
	.narrow { grid-template: 'n b' auto 'mid out' var(--p) 'mid a' 40px 'mid in' calc(var(--s) - var(--p) - 40px) 'pick in' minmax(calc(2 * var(--p) + 40px - var(--s)), auto) 'more more' auto / var(--s) var(--p); column-gap: 10px; }
	p { display: flex; align-items: center; justify-content: space-between; gap: 6px; min-width: 0; min-height: 26px; margin: 0 0 6px; font-size: 14px; line-height: 1.4; color: var(--ink2); }
	.narrow p { min-height: 34px; }
	.a { grid-area: a; } .b { grid-area: b; } .in { grid-area: in; } .out { grid-area: out; } .pick { grid-area: pick; padding-top: 12px; } .more { grid-area: more; padding-top: 12px; }
	.n { grid-area: n; justify-content: center; }
	.narrow .n { justify-content: space-between; }
	.narrow .pick { padding-top: 8px; }
	.mid { grid-area: mid; position: relative; min-width: 0; min-height: var(--s); }
	svg { position: absolute; inset: 0; display: block; }
	path { fill: var(--paper2); }
	.wall { fill: none; stroke: var(--rule2); stroke-width: 1.5; stroke-linejoin: round; }
	.hold { position: absolute; top: 0; width: var(--s); height: var(--s); }
</style>
