<script lang="ts" module>
	/** 이름을 붙인 줄 하나. 스무 편까지 놓인다 */
	export interface Line { label: string; note?: string; items: readonly number[] }
</script>

<script lang="ts">
	/* 이야기를 한 편에 한 칸씩 늘어놓은 지도. 칸을 누르면 그 글을 펼친다.
	   lines 를 주면 이름 붙인 줄로 나누어 놓는다. 자리가 바뀌면 칸이 미끄러져 옮겨 간다. */
	import { onMount } from 'svelte';
	interface Props {
		label: string;
		/** 늘어놓을 글의 번호, 놓을 차례대로 */
		order: readonly number[];
		/** 칸의 바탕 (CSS background). 없으면 빈 칸 */
		fill: (i: number) => string | undefined;
		lines?: readonly Line[] | null;
		picked?: number;
		onpick?: (i: number) => void;
		/** 칸에 붙일 말 */
		title?: (i: number) => string;
		/** 칸의 높이 (px) */
		tall?: number;
		/** 넓은 화면에서 한 줄에 놓을 칸 수. 좁은 화면에서는 반 */
		cols?: number;
	}
	let { label, order, fill, lines = null, picked, onpick, title, tall = 18, cols = 40 }: Props = $props();

	let width = $state(0), moving = $state(false);
	onMount(() => { const t = setTimeout(() => (moving = true), 80); return () => clearTimeout(t); });
	const W = $derived(width || 828), wide = $derived(W >= 600);
	const across = $derived(wide ? cols : cols / 2);
	const NAME = 128, GAP = 28;
	/* 칸마다 놓일 자리 */
	const spots = $derived.by(() => {
		const at = new Map<number, { x: number; y: number; w: number }>();
		if (!lines) { const w = W / across; order.forEach((i, k) => at.set(i, { x: (k % across) * w, y: Math.floor(k / across) * tall, w })); return at; }
		const half = Math.ceil(lines.length / 2), block = wide ? (W - GAP) / 2 : W, name = wide ? NAME : 112, w = (block - name) / 20;
		lines.forEach((l, r) => l.items.forEach((i, k) => at.set(i, { x: (wide && r >= half ? block + GAP : 0) + name + k * w, y: (wide ? r % half : r) * tall, w })));
		return at;
	});
	const names = $derived.by(() => {
		if (!lines) return [];
		const half = Math.ceil(lines.length / 2), block = (W - GAP) / 2;
		return lines.map((l, r) => ({ ...l, x: wide && r >= half ? block + GAP : 0, y: (wide ? r % half : r) * tall, w: wide ? NAME : 112 }));
	});
	const height = $derived((lines ? (wide ? Math.ceil(lines.length / 2) : lines.length) : Math.ceil(order.length / across)) * tall);

	const flat = $derived(lines ? lines.flatMap((l) => l.items) : order);
	function key(e: KeyboardEvent) {
		const d = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: lines ? 20 : across, ArrowUp: lines ? -20 : -across }[e.key];
		if (!d || !onpick) return;
		const k = flat.indexOf(picked ?? flat[0]) + d;
		if (k >= 0 && k < flat.length) onpick(flat[k]);
		e.preventDefault();
	}
	const uid = $props.id();
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div class={{ map: true, moving, pick: !!onpick }} bind:clientWidth={width} style:height="{height}px" role={onpick ? 'listbox' : 'img'} aria-label={label} tabindex={onpick ? 0 : undefined} aria-activedescendant={onpick && picked !== undefined ? `${uid}-${picked}` : undefined} onkeydown={key}>
	{#each names as l (l.label)}<span class="name" style:left="{l.x}px" style:top="{l.y}px" style:height="{tall}px" style:width="{l.w}px"><b>{l.label}</b>{#if l.note}<small class="num">{l.note}</small>{/if}</span>{/each}
	{#each order as i (i)}
		{const p = $derived(spots.get(i))}
		{#if p}
			<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
			<span class={['cell', { on: i === picked }]} id="{uid}-{i}" role={onpick ? 'option' : undefined} aria-selected={onpick ? i === picked : undefined} aria-label={onpick ? (title?.(i) ?? `${i + 1}번 글`) : undefined} title={title?.(i)} style:transform="translate({p.x.toFixed(1)}px,{p.y}px)" style:width="{p.w.toFixed(2)}px" style:height="{tall}px" onclick={() => onpick?.(i)}><i style:background={fill(i)}></i></span>
		{/if}
	{/each}
</div>

<style>
	.map { position: relative; width: 100%; }
	.cell { position: absolute; left: 0; top: 0; padding: 0 2px 2px 0; }
	.pick .cell { cursor: pointer; }
	.moving .cell { transition: transform 0.6s ease, width 0.6s ease; }
	.cell i { display: block; width: 100%; height: 100%; background: var(--paper2); box-shadow: inset 0 0 0 1px var(--rule2); }
	.pick .cell:hover i { outline: 2px solid var(--hand); }
	.on { z-index: 1; }
	.on i { outline: 3px solid var(--hand); }
	.name { position: absolute; display: flex; justify-content: space-between; align-items: center; gap: 6px; padding-right: 10px; font-size: 14px; line-height: 1.2; white-space: nowrap; }
	.name b { font-weight: 550; }
	.name small { font-size: 13px; color: var(--ink2); }
	.map:focus-visible { outline-offset: 5px; }
</style>
