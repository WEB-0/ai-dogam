<script lang="ts">
	/* 손글씨 여러 장을 평면에 찍은 지도. 점 하나가 손글씨 한 장이고, 점마다 그 숫자를 글자로 찍는다. 누르면 가장 가까운 한 장이 골라진다. */
	import type { Snippet } from 'svelte';
	import Plot from '#kit/Plot.svelte';
	import type { Scale } from '#kit/scale.ts';
	import { alpha } from '#kit/theme.svelte.ts';
	import { ready, stamp } from './stamp.ts';

	interface Props {
		/** [x0, y0, x1, y1, …] */
		at: ArrayLike<number>;
		/** 점마다의 숫자 0…9 */
		y: readonly number[];
		label: string;
		picked?: number;
		onpick?: (i: number) => void;
		/** 고른 점에서 선으로 이을 점들 */
		links?: readonly number[];
		/** 이 숫자만 또렷하게 */
		focus?: number | null;
		size?: number;
		aspect?: number;
		maxHeight?: number;
		/** 보이는 범위. 없으면 점에 맞춘다 */
		reach?: { x: [number, number]; y: [number, number] };
		children?: Snippet<[Scale]>;
	}
	let { at, y, label, picked = -1, onpick, links, focus = null, size = 14, aspect = 1.2, maxHeight = 430, reach, children: extra }: Props = $props();

	/* 글꼴이 늦게 오면 한 번 더 그린다 */
	let fonts = $state(0);
	$effect(() => { if (!ready()) document.fonts.ready.then(() => fonts++); });

	const box = $derived.by(() => {
		if (reach) return reach;
		let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
		for (let i = 0; i < y.length; i++) { x0 = Math.min(x0, at[2 * i]); x1 = Math.max(x1, at[2 * i]); y0 = Math.min(y0, at[2 * i + 1]); y1 = Math.max(y1, at[2 * i + 1]); }
		const p = 0.05 * Math.max(x1 - x0, y1 - y0, 1e-9);
		return { x: [x0 - p, x1 + p] as [number, number], y: [y0 - p, y1 + p] as [number, number] };
	});
	function draw(g: CanvasRenderingContext2D, s: Scale) {
		void fonts;
		const X = (i: number) => s.x(at[2 * i]), Y = (i: number) => s.y(at[2 * i + 1]), near = new Set(links), lit = near.size > 0;
		for (let i = 0; i < y.length; i++) if (i !== picked && !near.has(i)) stamp(g, s.c, y[i], X(i), Y(i), size, focus !== null && y[i] !== focus ? 0.16 : lit ? 0.5 : 1);
		if (picked < 0) return;
		if (lit) {
			g.strokeStyle = s.c.ink; g.lineWidth = 1.6; g.beginPath();
			for (const i of near) { g.moveTo(X(picked), Y(picked)); g.lineTo(X(i), Y(i)); }
			g.stroke();
			for (const i of near) { g.fillStyle = s.c.paper; g.beginPath(); g.arc(X(i), Y(i), size * 0.66, 0, 7); g.fill(); g.lineWidth = 1.5; g.stroke(); stamp(g, s.c, y[i], X(i), Y(i), size); }
		}
		g.fillStyle = s.c.paper; g.strokeStyle = s.c.hand; g.lineWidth = 3;
		g.beginPath(); g.arc(X(picked), Y(picked), size * 0.86, 0, 7); g.fill(); g.fillStyle = alpha(s.c.hand, 0.12); g.fill(); g.stroke();
		stamp(g, s.c, y[picked], X(picked), Y(picked), size + 1);
	}
	function choose(p: { x: number; y: number }) {
		if (!onpick) return;
		let b = 0, bd = Infinity;
		for (let i = 0; i < y.length; i++) { const d = (at[2 * i] - p.x) ** 2 + (at[2 * i + 1] - p.y) ** 2; if (d < bd) { bd = d; b = i; } }
		if (b !== picked) onpick(b);
	}
</script>

<Plot x={box.x} y={box.y} square axes={false} {aspect} {maxHeight} {label} {draw} onpress={onpick ? choose : undefined} cursor={onpick ? 'pointer' : undefined}>
	{#snippet children(s)}{@render extra?.(s)}{/snippet}
</Plot>
