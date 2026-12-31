<script lang="ts" generics="T extends { text: string; glue: boolean }">
	/* 이야기 한 편의 본문. 낱말 밑에 띠를 두를 자리를 남겨 두고, 띄어쓰기 한 덩어리는 줄 끝에서 갈라지지 않게 한다.
	   낱말을 누르거나 화살표 글쇠로 옮겨 다니며 고를 수 있다. */
	import type { Snippet } from 'svelte';
	interface Props {
		items: readonly T[];
		label: string;
		/** 낱말 밑에 그릴 것 (높이 --under 의 자리 안에) */
		under?: Snippet<[T, number]>;
		/** 낱말마다 덧붙일 모양 (글자색 등) */
		css?: (w: T, i: number) => string | undefined;
		picked?: (w: T, i: number) => boolean;
		/** 고를 수 있는 낱말인가 */
		can?: (w: T, i: number) => boolean;
		onpick?: (w: T, i: number) => void;
		/** 글자 크기와 밑자리 높이 (px) */
		size?: number; room?: number;
		/** 글 끝에 덧붙일 것 */
		tail?: Snippet;
	}
	let { items, label, under, css, picked, can = () => true, onpick, size = 25, room = 17, tail }: Props = $props();

	const lumps = $derived.by(() => {
		const out: { w: T; i: number }[][] = [];
		items.forEach((w, i) => { if (w.glue && out.length) out[out.length - 1].push({ w, i }); else out.push([{ w, i }]); });
		return out;
	});
	let box: HTMLElement;
	let at = $state(-1);
	/* 화살표로 옮겨 다닐 때 드나드는 낱말은 하나뿐이다 (탭 한 번에 본문을 지나갈 수 있게) */
	const door = $derived(at >= 0 && at < items.length ? at : Math.max(0, items.findIndex((w, i) => (picked ? picked(w, i) : false))));
	function key(e: KeyboardEvent, i: number) {
		if (e.key === 'Enter' || e.key === ' ') { onpick?.(items[i], i); e.preventDefault(); return; }
		const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
		if (!d) return;
		let k = i + d;
		while (k >= 0 && k < items.length && !can(items[k], k)) k += d;
		if (k >= 0 && k < items.length) { at = k; box.querySelector<HTMLElement>(`[data-i="${k}"]`)?.focus(); }
		e.preventDefault();
	}
</script>

<p class="passage" bind:this={box} role="group" aria-label={label} style:--size="{size}px" style:--under="{room}px">
	{#each lumps as lump (lump[0].i)}<span class="lump">{#each lump as { w, i } (i)}{const live = $derived(!!onpick && can(w, i))}{const on = $derived(picked?.(w, i) ?? false)}<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_static_element_interactions --><span class={['w', { live, on }]} data-i={i} style={css?.(w, i)} role={live ? 'button' : undefined} aria-pressed={live ? on : undefined} tabindex={live ? (i === door ? 0 : -1) : undefined} onclick={live ? () => { at = i; onpick?.(w, i); } : undefined} onkeydown={live ? (e) => key(e, i) : undefined}>{w.text}{@render under?.(w, i)}</span>{/each}</span>{' '}{/each}{@render tail?.()}
</p>

<style>
	.passage { margin: 0; min-height: calc((var(--size) * 1.32 + var(--under) + 5px) * var(--rows, 3)); font-size: var(--size); line-height: 1.32; font-weight: 500; word-break: normal; }
	.lump { display: inline-block; white-space: nowrap; margin-bottom: 5px; }
	.w { position: relative; display: inline-block; padding-bottom: var(--under); border-radius: 2px; transition: color 0.3s; }
	.live { cursor: pointer; }
	.live:hover { background: var(--hand-wash); }
	.on { background: var(--hand-wash); box-shadow: 0 0 0 2px var(--hand); z-index: 1; }
	.w:focus-visible { outline-offset: 4px; z-index: 2; }
	@media (max-width: 640px) { .passage { font-size: calc(var(--size) * 0.8); } }
</style>
