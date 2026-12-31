<script lang="ts">
	/* 원래 표 W 와, 그 옆에 덧붙인 좁은 표 A(왼쪽 띠)와 B(아래쪽 띠). 가운데 옅은 표는 A 와 B 를 곱한 것이다. 칸 하나가 숫자 하나이고, 띠의 폭도 같은 눈금으로 그린다 */
	import { fit, rgb, theme } from '#kit';
	import type { T } from '#kit/nn.ts';
	import { IN, OUT, RANKS, product, type Strip } from './algo';

	interface Props { w: T | null; strip: Strip | null; rank: number; on: boolean }
	let { w, strip, rank, on }: Props = $props();
	const MOST = RANKS[RANKS.length - 1];

	let width = $state(0), cv = $state<HTMLCanvasElement>();
	/** 그림의 자리(px). u 는 칸 하나의 크기 */
	const at = $derived.by(() => {
		const all = width || 826, wide = all >= 560, plus = wide ? 36 : 20, right = wide ? 18 : 15, top = wide ? 18 : 16, gap = 2, u = (all - plus - right - gap) / (OUT * 2 + MOST);
		const thick = Math.max(1.5, rank * u), x1 = OUT * u + plus + MOST * u, x2 = x1 + gap, y2 = top + IN * u + gap;
		return { all, wide, u, top, w: OUT * u, h: IN * u, thick, x1, x2, y2, right: x2 + OUT * u, mid: (OUT * u + x1 - thick) / 2, high: Math.ceil(y2 + MOST * u + 1) };
	});

	/** 표 하나를 칸마다 짙기를 달리해 칠한다. top 은 가장 짙게 칠할 값 */
	function tile(g: CanvasRenderingContext2D, a: Float32Array, rows: number, cols: number, top: number, color: string, [lo, hi]: [number, number], x: number, y: number, wd: number, h: number) {
		const o = document.createElement('canvas'), [r, gr, b] = rgb(color);
		o.width = cols; o.height = rows;
		const c = o.getContext('2d')!, im = c.createImageData(cols, rows);
		for (let i = 0; i < rows * cols; i++) { im.data[4 * i] = r; im.data[4 * i + 1] = gr; im.data[4 * i + 2] = b; im.data[4 * i + 3] = 255 * (lo + (hi - lo) * Math.min(1, Math.abs(a[i]) / top)); }
		c.putImageData(im, 0, 0);
		g.imageSmoothingEnabled = wd / cols < 1;
		g.drawImage(o, x, y, wd, h);
	}
	/** 크기 순으로 늘어놓았을 때 98% 자리의 값 */
	const high = (a: Float32Array) => { const s = Float32Array.from(a, Math.abs).sort(); return s[Math.floor(s.length * 0.98)] || 1; };
	const made = $derived(strip ? product(strip) : null), scale = $derived(w ? high(w.data) : 1);

	$effect(() => {
		if (!cv || !width) return;
		const g = fit(cv, at.all, at.high), c = theme.c;
		if (w) tile(g, w.data, IN, OUT, scale, c.ink, [0.04, 0.72], 0, at.top, at.w, at.h);
		else { g.fillStyle = c.rule; g.fillRect(0, at.top, at.w, at.h); }
		if (!on) return;
		if (strip && made) {
			tile(g, made, IN, OUT, scale, c.hand, [0.05, 0.62], at.x2, at.top, at.w, at.h);
			tile(g, strip.A.data, IN, rank, high(strip.A.data), c.hand, [0.55, 1], at.x1 - at.thick, at.top, at.thick, at.h);
			tile(g, strip.B.data, rank, OUT, high(strip.B.data), c.hand, [0.55, 1], at.x2, at.y2, at.w, at.thick);
		} else {
			g.fillStyle = c['hand-wash']; g.fillRect(at.x2, at.top, at.w, at.h);
			g.fillStyle = c.hand; g.fillRect(at.x1 - at.thick, at.top, at.thick, at.h); g.fillRect(at.x2, at.y2, at.w, at.thick);
		}
	});
</script>

<div class="tables" bind:clientWidth={width} style:height="{at.high}px">
	<canvas bind:this={cv} style:width="{at.all}px" style:height="{at.high}px" aria-hidden="true"></canvas>
	<svg viewBox="0 0 {at.all} {at.high}" width={at.all} height={at.high} role="img" aria-label={on ? `왼쪽은 고치지 않는 원래 표 W, 오른쪽은 폭 ${rank}칸짜리 좁은 표 A와 B, 그리고 둘을 곱한 표` : '왼쪽은 고치지 않는 원래 표 W, 오른쪽은 표를 떼어 낸 빈자리'}>
		<text class="plus" x={at.mid} y={at.top + at.h / 2} dy="0.35em" text-anchor="middle">+</text>
		{#if on}
			<text class="name" x={at.x1 - at.thick / 2} y={at.top - 5} text-anchor="middle">A</text>
			<text class="name" x={at.right + 4} y={at.y2 + at.thick / 2} dy="0.36em">B</text>
		{:else}
			<rect class="gone" x={at.x2 + 0.5} y={at.top + 0.5} width={at.w - 1} height={at.h - 1} />
			<rect class="gone" x={at.x1 - Math.max(4, at.thick)} y={at.top + 0.5} width={Math.max(4, at.thick) - 1} height={at.h - 1} />
			<rect class="gone" x={at.x2 + 0.5} y={at.y2 + 0.5} width={at.w - 1} height={Math.max(4, at.thick) - 1} />
			<text class="off" x={at.x2 + at.w / 2} y={at.top + at.h / 2} dy="0.35em" text-anchor="middle">떼어 둠</text>
		{/if}
	</svg>
</div>

<style>
	.tables { position: relative; }
	canvas, svg { position: absolute; left: 0; top: 0; display: block; }
	text { fill: var(--ink); font-size: 15px; }
	.name { font-weight: 650; font-size: 14px; }
	.plus { font-size: 24px; font-weight: 500; }
	.off { fill: var(--ink3); }
	.gone { fill: none; stroke: var(--rule2); stroke-dasharray: 4 4; }
</style>
