<script lang="ts">
	/* 더한 나무 하나하나의 답. 네모 하나가 나무 한 그루고, 가운데 줄이 0이다. 열두 그루가 넘으면 마지막 열둘만 */
	import { alpha, fit, text, theme } from '#kit';
	import type { Stairs } from '../../worlds/trees/regress';
	import { fillStairs, strokeStairs } from '../../worlds/trees/steps';
	interface Props { trees: readonly Stairs[]; x: readonly [number, number]; top: number; label: string }
	let { trees, x, top, label }: Props = $props();
	let width = $state(0);
	let cv = $state<HTMLCanvasElement>();
	const COLS = 4, ROWS = 3, GAP = 8;
	const W = $derived(width || 310), cw = $derived((W - GAP * (COLS - 1)) / COLS), ch = $derived(cw * 0.72), H = $derived(ROWS * (ch + GAP) - GAP + 2);
	const skip = $derived(Math.max(0, trees.length - COLS * ROWS));
	$effect(() => {
		if (!cv || !width) return;
		const c = theme.c, g = fit(cv, W, H), room = { l: 0, r: cw, x: (v: number) => ((v - x[0]) / (x[1] - x[0])) * cw, y: (v: number) => ch / 2 - (v / top) * (ch / 2 - 2) };
		for (let k = 0; k < COLS * ROWS; k++) {
			const s = trees[skip + k];
			g.save(); g.translate((k % COLS) * (cw + GAP), Math.floor(k / COLS) * (ch + GAP) + 1);
			g.strokeStyle = c.rule; g.lineWidth = 1; g.strokeRect(0.5, 0.5, cw - 1, ch - 1);
			if (s) {
				g.save(); g.beginPath(); g.rect(0, 0, cw, ch); g.clip();
				fillStairs(g, room, s, alpha(c.model, 0.2)); strokeStairs(g, room, s, c.model, 1.75);
				g.restore();
				g.strokeStyle = c.ink3; g.lineWidth = 1; g.beginPath(); g.moveTo(0, ch / 2); g.lineTo(cw, ch / 2); g.stroke();
				if (skip + k === trees.length - 1) { g.strokeStyle = c.model; g.lineWidth = 2.5; g.strokeRect(0, 0, cw, ch); }
				text(g, String(skip + k + 1), 5, 10, c.ink, { size: 11.5, weight: 650, halo: c.paper });
			}
			g.restore();
		}
	});
</script>

<div class="trees" role="img" aria-label={label} bind:clientWidth={width} style:height="{H}px"><canvas bind:this={cv} style:width="{W}px" style:height="{H}px"></canvas></div>

<style>
	.trees { position: relative; width: 100%; min-width: 0; }
	canvas { position: absolute; inset: 0; }
</style>
