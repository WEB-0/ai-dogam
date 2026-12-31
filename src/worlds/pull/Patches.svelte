<script lang="ts">
	/*
	  조각으로 자른 그림. 조각을 끌어 다른 조각 위에 놓으면 둘의 자리가 바뀌고, 누르면 고르거나 뺀다. 조각의 수는 몇이든 된다(4×4, 7×7).
	    <Patches tiles={cut(img)} {order} {off} {picked} tint={자리마다 0…1} label="…" onswap={(a, b) => …} onpick={(k) => …} />
	  조각은 처음에 있던 자리의 번호 k 로 부른다. order[자리] 는 그 자리에 지금 놓인 조각이다. 주지 않으면 모두 제자리다.
	  onswap 을 주지 않으면 끌리지 않고 누르기만 되며, 그때는 그림 위에서도 손가락으로 쪽을 넘길 수 있다.
	  onpaint 를 주면 누른 채 지나가는 조각마다 불린다(여러 장을 한 번에 가릴 때). 화살표 글쇠로도 옮긴다.
	  사이에 넣은 것(children)은 조각 위에 겹쳐 그린다. 자리는 백분율로 잡는다.
	*/
	import type { Snippet } from 'svelte';
	import { Pixels } from '#kit';
	interface Props {
		/** tiles[k] 는 처음에 k번 자리에 있던 조각 */
		tiles: readonly ArrayLike<number>[];
		order?: readonly number[];
		/** 뺀 조각. 빗금으로 덮는다 */
		off?: ReadonlySet<number>;
		/** 고른 조각. 없으면 -1 */
		picked?: number;
		/** 자리마다 파랑으로 칠할 짙기 0…1 */
		tint?: readonly number[];
		label: string;
		/** 조각 사이의 틈 (px) */
		gap?: number;
		/** 그림마다 다른 이름표. 자리 번호는 1부터 */
		name?: (seat: number, k: number) => string;
		onswap?: (a: number, b: number) => void;
		onpick?: (k: number) => void;
		onpaint?: (k: number, first: boolean) => void;
		children?: Snippet;
	}
	let { tiles, order, off, picked = -1, tint, label, gap = 4, name, onswap, onpick, onpaint, children }: Props = $props();
	const n = $derived(tiles.length), g = $derived(Math.round(Math.sqrt(n))), side = $derived(Math.round(Math.sqrt(tiles[0].length)));
	/** 조각 → 지금 자리 */
	const seat = $derived.by(() => { const s = new Array<number>(n); for (let i = 0; i < n; i++) s[order?.[i] ?? i] = i; return s; });
	let box = $state<HTMLElement>();
	/** 끌고 있는 조각. go 는 손이 조금이라도 움직인 뒤 */
	let held = $state.raw<{ k: number; x0: number; y0: number; dx: number; dy: number; go: boolean; over: number } | null>(null);
	let skip = false, last = -1;

	function slot(e: PointerEvent): number {
		const b = box!.getBoundingClientRect(), c = Math.floor(((e.clientX - b.left) / b.width) * g), r = Math.floor(((e.clientY - b.top) / b.height) * g);
		return c < 0 || r < 0 || c >= g || r >= g ? -1 : r * g + c;
	}
	function down(e: PointerEvent, k: number) {
		skip = false;
		if (e.button || (!onswap && !onpaint)) return;
		(e.currentTarget as Element).setPointerCapture(e.pointerId);
		held = { k, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0, go: false, over: -1 };
		if (onpaint) { last = k; skip = true; onpaint(k, true); }
	}
	function move(e: PointerEvent) {
		if (!held) return;
		if (onpaint) { const s = slot(e), k = s < 0 ? -1 : (order?.[s] ?? s); if (k >= 0 && k !== last) { last = k; onpaint(k, false); } return; }
		const dx = e.clientX - held.x0, dy = e.clientY - held.y0, go = held.go || Math.hypot(dx, dy) > 5;
		held = { ...held, dx, dy, go, over: go ? slot(e) : -1 };
	}
	function up() {
		if (!held) return;
		const { k, go, over } = held; held = null;
		if (!go) return;
		skip = true;
		if (over >= 0 && over !== seat[k]) onswap?.(k, order?.[over] ?? over);
	}
	/* 끌거나 칠한 뒤에 따라오는 누름은 버린다. 글쇠로 누른 것(detail 0)은 늘 받는다 */
	function click(e: MouseEvent, k: number) { const drop = skip && e.detail > 0; skip = false; if (drop) return; if (onpaint) onpaint(k, true); else onpick?.(k); }
	const STEP: Record<string, [number, number]> = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };
	function key(e: KeyboardEvent, k: number) {
		const d = STEP[e.key]; if (!d || !onswap) return; e.preventDefault();
		const r = Math.floor(seat[k] / g) + d[0], c = (seat[k] % g) + d[1]; if (r >= 0 && c >= 0 && r < g && c < g) onswap(k, order?.[r * g + c] ?? r * g + c);
	}
</script>

<div class="patches" role="group" aria-label={label} bind:this={box} style:--g={g} style:--gap="{gap}px">
	{#each tiles as t, k (k)}
		{const s = $derived(seat[k])}{const mine = $derived(held?.k === k && held.go)}
		<button type="button" data-grab={onswap ? '' : undefined} class={{ on: k === picked, out: off?.has(k), held: mine, free: onswap || onpaint, over: held?.go && held.over === s && !mine }} style:--c={s % g} style:--r={Math.floor(s / g)} style:transform={mine ? `translate(${held!.dx}px, ${held!.dy}px)` : undefined}
			aria-label={name?.(s + 1, k) ?? `${s + 1}번 자리 조각${off?.has(k) ? ', 뺌' : ''}`} aria-pressed={onpaint ? off?.has(k) : k === picked}
			onpointerdown={(e) => down(e, k)} onpointermove={move} onpointerup={up} onpointercancel={() => (held = null)} onclick={(e) => click(e, k)} onkeydown={(e) => key(e, k)}>
			<Pixels data={t} w={side} h={side} label="" frame={false} />
			{#if tint}<i style:opacity={off?.has(k) ? 0 : tint[s]}></i>{/if}
		</button>
	{/each}
	{@render children?.()}
</div>

<style>
	.patches { position: relative; width: 100%; aspect-ratio: 1; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
	button { position: absolute; left: calc(var(--c) * (100% + var(--gap)) / var(--g)); top: calc(var(--r) * (100% + var(--gap)) / var(--g)); width: calc((100% - (var(--g) - 1) * var(--gap)) / var(--g)); height: calc((100% - (var(--g) - 1) * var(--gap)) / var(--g)); padding: 0; border: 0; border-radius: 0; background: var(--paper); outline: 1px solid var(--rule2); cursor: pointer; touch-action: manipulation; transition: left 0.28s, top 0.28s; }
	.free { touch-action: none; }
	button[data-grab] { cursor: grab; }
	button:hover { outline-color: var(--ink2); }
	i { position: absolute; inset: 0; background: var(--model); pointer-events: none; transition: opacity 0.25s; }
	.on, .on:hover { outline: 3px solid var(--hand); z-index: 1; }
	.over { outline: 3px dashed var(--hand); z-index: 1; }
	.held { z-index: 3; cursor: grabbing; transition: none; outline: 3px solid var(--hand); }
	button:focus-visible { outline: 3px solid var(--hand); outline-offset: 1px; z-index: 2; }
	.out::after { content: ''; position: absolute; inset: 0; background: repeating-linear-gradient(135deg, var(--rule2) 0 1.6px, var(--paper2) 1.6px 7px); }
</style>
