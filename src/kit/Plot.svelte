<script lang="ts">
	/* 좌표평면. 많은 점·색칠은 draw(캔버스)로, 끌 수 있는 점·글자는 children(SVG)으로 그린다. */
	import type { Snippet } from 'svelte';
	import { fit } from './canvas';
	import { roughWidth, ticks, tickText, type Scale } from './scale';
	import { theme } from './theme.svelte';

	interface Props {
		x: [number, number];
		y: [number, number];
		/** 화면을 읽어 주는 사람에게 들려줄 설명 */
		label: string;
		/** 가로 ÷ 세로 */
		aspect?: number;
		/** 가로·세로 눈금 길이를 같게 */
		square?: boolean;
		axes?: boolean | 'x' | 'y';
		grid?: boolean;
		xlabel?: string;
		ylabel?: string;
		xticks?: number[];
		yticks?: number[];
		fx?: (v: number) => string;
		fy?: (v: number) => string;
		draw?: (g: CanvasRenderingContext2D, s: Scale) => void;
		children?: Snippet<[Scale]>;
		onpress?: (p: { x: number; y: number }, e: PointerEvent) => void;
		ondrag?: (p: { x: number; y: number }, e: PointerEvent) => void;
		onrelease?: (p: { x: number; y: number }, e: PointerEvent) => void;
		/** 'ew-resize' 를 주면 옆으로만 끄는 그림으로 보고, 손가락으로 위아래로 쓸 때는 쪽이 넘어가게 한다 */
		cursor?: string;
		/** 끄는 것이 훑어보기일 뿐인 그림. 손가락으로는 누르기만 되고 쪽을 넘길 수 있다 */
		browse?: boolean;
		maxHeight?: number;
	}
	let { x, y, label, aspect = 1.45, square = false, axes = true, grid = false, xlabel, ylabel, xticks, yticks, fx, fy, draw, children, onpress, ondrag, onrelease, cursor, browse = false, maxHeight = 420 }: Props = $props();

	let width = $state(0);
	let cv = $state<HTMLCanvasElement>();
	let pressed = false;
	const side = $derived(!!ondrag && cursor === 'ew-resize');
	/** 손가락을 댄 자리. 그 자리에서 떼거나 옆으로 끌기 시작해야 누른 것으로 친다. 쪽을 넘기려고 스친 것까지 누른 것으로 치지 않으려는 것 */
	let tap: [number, number] | null = null;

	const W = $derived(width || 720);
	const H = $derived(Math.min(maxHeight, Math.max(width && width < 460 ? W / Math.min(aspect, 1.12) : 0, W / aspect)));
	const showX = $derived(axes === true || axes === 'x');
	const showY = $derived(axes === true || axes === 'y');

	const s: Scale = $derived.by(() => {
		const l = showY ? 46 : 1, r = W - (axes ? 12 : 1), t = ylabel && showY ? 30 : axes ? 12 : 1, b = H - (showX ? (xlabel ? 46 : 28) : 1);
		let [x0, x1] = x, [y0, y1] = y;
		if (square) {
			const u = Math.min((r - l) / (x1 - x0), (b - t) / (y1 - y0));
			const ex = ((r - l) / u - (x1 - x0)) / 2, ey = ((b - t) / u - (y1 - y0)) / 2;
			x0 -= ex; x1 += ex; y0 -= ey; y1 += ey;
		}
		const ux = (r - l) / (x1 - x0), uy = (b - t) / (y1 - y0);
		return {
			w: W, h: H, l, r, t, b, ux, uy, c: theme.c, xd: [x0, x1], yd: [y0, y1],
			x: (v) => l + (v - x0) * ux, y: (v) => b - (v - y0) * uy,
			ix: (p) => x0 + (p - l) / ux, iy: (p) => y0 + (b - p) / uy
		};
	});
	const tx = $derived(xticks ?? ticks(s.xd[0], s.xd[1], Math.max(3, Math.round((s.r - s.l) / 95))));
	const ty = $derived(yticks ?? ticks(s.yd[0], s.yd[1], Math.max(3, Math.round((s.b - s.t) / 70))));
	const fmtX = $derived(fx ?? ((v: number) => tickText(v, tx.length > 1 ? Math.abs(tx[1] - tx[0]) : 1)));
	const fmtY = $derived(fy ?? ((v: number) => tickText(v, ty.length > 1 ? Math.abs(ty[1] - ty[0]) : 1)));

	$effect(() => {
		if (!cv || !width || !draw) return;
		const g = fit(cv, W, H);
		draw(g, s);
	});

	function at(e: PointerEvent) {
		const box = (e.currentTarget as Element).getBoundingClientRect();
		return { x: s.ix(((e.clientX - box.left) / box.width) * W), y: s.iy(((e.clientY - box.top) / box.height) * H) };
	}
	function down(e: PointerEvent) {
		if (!onpress && !ondrag) return;
		if ((e.target as Element).closest('[data-grab]')) return;
		if (e.pointerType === 'touch' && (!ondrag || side || browse)) { tap = [e.clientX, e.clientY]; return; }
		pressed = true;
		if (ondrag) (e.currentTarget as Element).setPointerCapture(e.pointerId);
		onpress?.(at(e), e);
	}
	function move(e: PointerEvent) {
		if (tap && side && Math.abs(e.clientX - tap[0]) > 5) { tap = null; pressed = true; onpress?.(at(e), e); }
		if (pressed) ondrag?.(at(e), e);
	}
	function up(e: PointerEvent) {
		if (tap) {
			const still = e.type === 'pointerup' && Math.hypot(e.clientX - tap[0], e.clientY - tap[1]) < 12;
			tap = null;
			if (still) { onpress?.(at(e), e); onrelease?.(at(e), e); }
		} else if (pressed) { pressed = false; onrelease?.(at(e), e); }
	}
	/* 키보드로 누르기: 화살표로 자리를 옮기고(Shift 는 크게) 엔터나 빈칸으로 누른다 */
	let cur = $state<{ x: number; y: number } | null>(null);
	const STEP: Record<string, [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
	function key(e: KeyboardEvent) {
		if (!onpress || e.target !== e.currentTarget) return;
		const c = cur ?? { x: (s.l + s.r) / 2, y: (s.t + s.b) / 2 }, d = STEP[e.key], k = e.shiftKey ? 48 : 12;
		if (d) cur = { x: Math.min(s.r, Math.max(s.l, c.x + d[0] * k)), y: Math.min(s.b, Math.max(s.t, c.y + d[1] * k)) };
		else if (e.key === 'Enter' || e.key === ' ') { const p = { x: s.ix(c.x), y: s.iy(c.y) }; cur = c; onpress(p, new PointerEvent('pointerdown')); onrelease?.(p, new PointerEvent('pointerup')); }
		else return;
		e.preventDefault();
	}
</script>

<div class="plot" bind:clientWidth={width} style:height="{H}px">
	{#if draw}<canvas bind:this={cv} style:width="{W}px" style:height="{H}px" aria-hidden="true"></canvas>{/if}
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions, a11y_no_noninteractive_tabindex -->
	<svg viewBox="0 0 {W} {H}" width={W} height={H} role={onpress ? 'application' : 'img'} aria-label={label} tabindex={onpress ? 0 : undefined} onkeydown={key} onblur={() => (cur = null)} style:cursor style:touch-action={side ? 'pan-y' : ondrag && !browse ? 'none' : 'manipulation'} onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up}>
		{#if onpress}<desc>화살표로 자리를 옮기고 엔터를 누르면 그 자리를 누른 것과 같습니다</desc>{/if}
		{#if grid}
			<g class="grid">
				{#each tx as v (v)}<line x1={s.x(v)} x2={s.x(v)} y1={s.t} y2={s.b} />{/each}
				{#each ty as v (v)}<line x1={s.l} x2={s.r} y1={s.y(v)} y2={s.y(v)} />{/each}
			</g>
		{/if}
		{#if showX}
			<line class="axis" x1={s.l} x2={s.r} y1={s.b} y2={s.b} />
			{#each tx as v (v)}{#if s.x(v) >= s.l - 1 && s.x(v) <= s.r + 1}<text class="tick" x={Math.min(s.x(v), s.w - roughWidth(fmtX(v)) / 2)} y={s.b + 18} text-anchor="middle">{fmtX(v)}</text>{/if}{/each}
			{#if xlabel}<text class="name" x={s.r} y={s.h - 6} text-anchor="end">{xlabel}</text>{/if}
		{/if}
		{#if showY}
			{#each ty as v (v)}{#if s.y(v) >= s.t - 1 && s.y(v) <= s.b + 1}<text class="tick" x={s.l - 8} y={s.y(v) + 4.5} text-anchor="end">{fmtY(v)}</text>{/if}{/each}
			{#if ylabel}<text class="name" x="0" y="15">{ylabel}</text>{/if}
		{/if}
		{@render children?.(s)}
		{#if cur}<path class="cur" d="M{cur.x - 13} {cur.y}h8m10 0h8M{cur.x} {cur.y - 13}v8m0 10v8" />{/if}
	</svg>
</div>

<style>
	.plot { position: relative; width: 100%; min-width: 0; user-select: none; -webkit-user-select: none; }
	canvas, svg { position: absolute; inset: 0; max-width: none; }
	svg { overflow: visible; }
	svg:focus:not(:focus-visible) { outline: none; }
	.cur { stroke: var(--hand); stroke-width: 2.5; fill: none; pointer-events: none; }
	.grid line { stroke: var(--rule); stroke-width: 1; }
	.axis { stroke: var(--rule2); stroke-width: 1; }
	.tick { font-size: 13px; fill: var(--ink3); font-variant-numeric: tabular-nums; }
	.name { font-size: 13px; font-weight: 500; fill: var(--ink2); }
</style>
