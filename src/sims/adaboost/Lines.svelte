<script lang="ts">
	/* 더한 선 하나하나의 답. 네모 하나가 선 하나짜리 모델이고, 아래 막대가 그 선의 발언권이다.
	   색이 짙을수록 합에 크게 들어간다. 열두 개가 넘으면 마지막 열두 개만 보인다 */
	import { alpha, fit, fmt, text, theme } from '#kit';
	import type { Line } from './algo';
	interface Props { lines: readonly Line[]; x: readonly [number, number]; y: readonly [number, number]; label: string }
	let { lines, x, y, label }: Props = $props();
	let width = $state(0);
	let cv = $state<HTMLCanvasElement>();
	const COLS = 4, ROWS = 3, GAP = 10, UNDER = 21;
	const W = $derived(width || 310), cw = $derived((W - GAP * (COLS - 1)) / COLS), ch = $derived(cw * 0.62), H = $derived(ROWS * (ch + UNDER) + 4);
	const skip = $derived(Math.max(0, lines.length - COLS * ROWS));
	$effect(() => {
		if (!cv || !width) return;
		const c = theme.c, g = fit(cv, W, H);
		for (let k = 0; k < COLS * ROWS; k++) {
			const l = lines[skip + k], last = skip + k === lines.length - 1;
			g.save();
			g.translate((k % COLS) * (cw + GAP), Math.floor(k / COLS) * (ch + UNDER) + 1.5);
			if (!l) { g.strokeStyle = c.rule; g.lineWidth = 1; g.strokeRect(0.5, 0.5, cw - 1, ch - 1); g.restore(); continue; }
			const deep = 0.16 + 0.6 * Math.min(1, l.a), low = l.s > 0 ? c.c1 : c.c2, high = l.s > 0 ? c.c2 : c.c1;
			if (l.f === 0) { const p = Math.max(0, Math.min(cw, ((l.t - x[0]) / (x[1] - x[0])) * cw)); g.fillStyle = alpha(low, deep); g.fillRect(0, 0, p, ch); g.fillStyle = alpha(high, deep); g.fillRect(p, 0, cw - p, ch); }
			else { const p = Math.max(0, Math.min(ch, (1 - (l.t - y[0]) / (y[1] - y[0])) * ch)); g.fillStyle = alpha(high, deep); g.fillRect(0, 0, cw, p); g.fillStyle = alpha(low, deep); g.fillRect(0, p, cw, ch - p); }
			if (last) { g.strokeStyle = c.model; g.lineWidth = 2.5; g.strokeRect(0, 0, cw, ch); }
			text(g, String(skip + k + 1), 5, 10, c.ink, { size: 11.5, weight: 650 });
			const long = cw - 32;
			g.fillStyle = c.rule; g.fillRect(0, ch + 7, long, 6);
			g.fillStyle = c.model; g.fillRect(0, ch + 7, long * Math.min(1, l.a / 1.4), 6);
			text(g, fmt(l.a, 2), cw, ch + 10.5, c.ink2, { size: 12, align: 'right' });
			g.restore();
		}
	});
</script>

<div class="lines" role="img" aria-label={label} bind:clientWidth={width} style:height="{H}px"><canvas bind:this={cv} style:width="{W}px" style:height="{H}px"></canvas></div>

<style>
	.lines { position: relative; width: 100%; min-width: 0; }
	canvas { position: absolute; inset: 0; }
</style>
