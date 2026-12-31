<script lang="ts">
	/* 나무마다 그린 작은 지도. 한 줄에 열 장씩 백 장 */
	import { alpha, fit, theme } from '#kit';
	import type { Box } from '../../worlds/trees/tree';
	interface Props {
		tiles: { box: Box; v: number }[][];
		n: number;
		me: readonly [number, number];
		world: Box;
		picked: number | null;
		onpick: (k: number | null) => void;
		label: string;
	}
	let { tiles, n, me, world, picked, onpick, label }: Props = $props();
	let width = $state(0);
	let cv = $state<HTMLCanvasElement>();
	const COLS = 10, GAP = 3;
	const W = $derived(width || 300), cw = $derived((W - GAP * (COLS - 1)) / COLS), ch = $derived(cw * 0.76), H = $derived(COLS * ch + GAP * (COLS - 1));
	const X = $derived((v: number) => Math.max(0, Math.min(1, (v - world[0]) / (world[1] - world[0]))) * cw), Y = $derived((v: number) => (1 - Math.max(0, Math.min(1, (v - world[2]) / (world[3] - world[2])))) * ch);
	$effect(() => {
		if (!cv || !width) return;
		const c = theme.c, g = fit(cv, W, H), tint = [alpha(c.c1, 0.62), alpha(c.c2, 0.68)];
		for (let k = 0; k < COLS * COLS; k++) {
			g.save();
			g.translate((k % COLS) * (cw + GAP), Math.floor(k / COLS) * (ch + GAP));
			if (k < n) {
				g.fillStyle = tint[0]; g.fillRect(0, 0, cw, ch);
				for (const { box, v } of tiles[k]) if (v) { const x = X(box[0]), y = Y(box[3]); g.clearRect(x, y, X(box[1]) - x, Y(box[2]) - y); g.fillStyle = tint[1]; g.fillRect(x, y, X(box[1]) - x, Y(box[2]) - y); }
				g.fillStyle = c.hand; g.strokeStyle = c.paper; g.lineWidth = 1.5; g.beginPath(); g.arc(X(me[0]), Y(me[1]), 2.6, 0, 7); g.stroke(); g.fill();
				if (picked === k) { g.strokeStyle = c.ink; g.lineWidth = 2; g.strokeRect(0, 0, cw, ch); }
			} else { g.strokeStyle = c.rule; g.lineWidth = 1; g.strokeRect(0.5, 0.5, cw - 1, ch - 1); }
			g.restore();
		}
	});
	function at(e: PointerEvent) {
		const b = (e.currentTarget as Element).getBoundingClientRect(), i = Math.floor((e.clientX - b.left) / (cw + GAP)), j = Math.floor((e.clientY - b.top) / (ch + GAP)), k = j * COLS + i;
		return i >= 0 && i < COLS && j >= 0 && k < n ? k : null;
	}
</script>

<div class="maps" role="img" aria-label={label} bind:clientWidth={width} style:height="{H}px">
	<canvas bind:this={cv} style:width="{W}px" style:height="{H}px" onpointermove={(e) => { if (e.pointerType === 'mouse') onpick(at(e)); }} onpointerdown={(e) => { if (e.pointerType !== 'mouse') { const k = at(e); onpick(k === picked ? null : k); } }} onpointerleave={(e) => { if (e.pointerType === 'mouse') onpick(null); }}></canvas>
</div>

<style>
	.maps { position: relative; width: 100%; min-width: 0; }
	canvas { position: absolute; inset: 0; }
</style>
