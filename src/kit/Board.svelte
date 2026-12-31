<script lang="ts">
	/* 칸으로 나뉜 지도·게임판. 칸을 누르거나 끌어서 칠할 수 있다. 위에 덧그릴 것은 children(SVG)으로. */
	import type { Snippet } from 'svelte';
	import type { Scale } from './scale';
	import { theme } from './theme.svelte';
	/** x(열)·y(행)은 칸 한가운데의 화면 좌표. Handle 을 그대로 쓸 수 있다 (칸에 맞춰 움직인다) */
	export interface BoardScale extends Scale { cell: number; cx: (c: number) => number; cy: (r: number) => number }
	interface Props {
		rows: number; cols: number; label: string;
		/** 칸의 바탕색 (CSS 색). 없으면 종이색 */
		fill?: (r: number, c: number) => string | undefined;
		/** 칸 안의 글자 */
		text?: (r: number, c: number) => string | undefined;
		textColor?: (r: number, c: number) => string | undefined;
		lines?: boolean;
		onpaint?: (r: number, c: number, first: boolean) => void;
		/** 끌어서 칠하지 않고 한 칸씩 누르기만 할 때. 휴대전화에서 이 판 위를 쓸어 쪽을 넘길 수 있다 */
		tap?: boolean;
		children?: Snippet<[BoardScale]>;
		maxHeight?: number;
		cellText?: (r: number, c: number) => string;
	}
	let { rows, cols, label, fill, text, textColor, lines = true, onpaint, tap = false, children, maxHeight = 440, cellText }: Props = $props();
	let width = $state(0);
	const cell = $derived(Math.max(8, Math.floor(Math.min((width || 640) / cols, maxHeight / rows) * 100) / 100));
	const s: BoardScale = $derived.by(() => {
		const w = cell * cols, h = cell * rows, cx = (c: number) => (c + 0.5) * cell, cy = (r: number) => (r + 0.5) * cell;
		return { cell, w, h, cx, cy, x: cx, y: cy, ix: (p: number) => p / cell - 0.5, iy: (p: number) => p / cell - 0.5, l: 0, r: w, t: 0, b: h, ux: cell, uy: -cell, xd: [0, cols - 1], yd: [rows - 1, 0], c: theme.c, grid: 1 };
	});
	let last = -1;
	let cur = $state<[number, number] | null>(null);
	function hit(e: MouseEvent): [number, number] | null {
		const b = (e.currentTarget as Element).getBoundingClientRect();
		const c = Math.floor(((e.clientX - b.left) / b.width) * cols), r = Math.floor(((e.clientY - b.top) / b.height) * rows);
		return r >= 0 && c >= 0 && r < rows && c < cols ? [r, c] : null;
	}
	function down(e: PointerEvent) { if (!onpaint || tap || (e.target as Element).closest('[data-grab]')) return; const p = hit(e); if (!p) return; (e.currentTarget as Element).setPointerCapture(e.pointerId); last = p[0] * cols + p[1]; onpaint(p[0], p[1], true); }
	function move(e: PointerEvent) { if (last < 0) return; const p = hit(e); if (!p) return; const k = p[0] * cols + p[1]; if (k !== last) { last = k; onpaint?.(p[0], p[1], false); } }
	function click(e: MouseEvent) { if (!onpaint || !tap || (e.target as Element).closest('[data-grab]')) return; const p = hit(e); if (p) onpaint(p[0], p[1], true); }
	function key(e: KeyboardEvent) {
		if (!onpaint) return;
		const [r, c] = cur ?? [0, 0];
		const d: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
		if (d[e.key]) { cur = [Math.max(0, Math.min(rows - 1, r + d[e.key][0])), Math.max(0, Math.min(cols - 1, c + d[e.key][1]))]; e.preventDefault(); }
		else if (e.key === 'Enter' || e.key === ' ') { onpaint(r, c, true); e.preventDefault(); }
	}
</script>

<div class="board" bind:clientWidth={width}>
	<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
	<svg width={s.w} height={s.h} viewBox="0 0 {s.w} {s.h}" role={onpaint ? 'application' : 'img'} aria-label={label} tabindex={onpaint ? 0 : undefined} style:touch-action={onpaint ? (tap ? 'manipulation' : 'none') : undefined} style:cursor={onpaint ? 'pointer' : undefined}
		onpointerdown={down} onpointermove={move} onpointerup={() => (last = -1)} onpointercancel={() => (last = -1)} onclick={click} onkeydown={key} onblur={() => (cur = null)}>
		{#each { length: rows } as _, r (r)}{#each { length: cols } as _, c (c)}
			<rect x={c * cell} y={r * cell} width={cell} height={cell} fill={fill?.(r, c) ?? 'var(--paper)'} />
			{#if text?.(r, c)}<text x={(c + 0.5) * cell} y={(r + 0.5) * cell} dy="0.35em" text-anchor="middle" style:font-size="{Math.max(11, Math.min(16, cell * 0.36))}px" style:fill={textColor?.(r, c) ?? 'var(--ink2)'}>{text(r, c)}</text>{/if}
		{/each}{/each}
		{#if lines}
			<path class="lines" d="{Array.from({ length: rows + 1 }, (_, r) => `M0 ${r * cell}H${s.w}`).join('')}{Array.from({ length: cols + 1 }, (_, c) => `M${c * cell} 0V${s.h}`).join('')}" />
		{/if}
		{@render children?.(s)}
		{#if cur}<rect class="cur" x={cur[1] * cell + 1} y={cur[0] * cell + 1} width={cell - 2} height={cell - 2}><title>{cellText?.(cur[0], cur[1]) ?? `${cur[0] + 1}행 ${cur[1] + 1}열`}</title></rect>{/if}
	</svg>
</div>

<style>
	.board { width: 100%; min-width: 0; user-select: none; -webkit-user-select: none; }
	svg { overflow: visible; max-width: 100%; margin-inline: auto; }
	svg:focus:not(:focus-visible) { outline: none; }
	.lines { stroke: var(--rule); stroke-width: 1; fill: none; pointer-events: none; }
	text { font-variant-numeric: tabular-nums; pointer-events: none; font-weight: 500; }
	.cur { fill: none; stroke: var(--hand); stroke-width: 3; }
</style>
