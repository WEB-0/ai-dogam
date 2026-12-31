<script lang="ts">
	/* 펭귄 한 마리가 한 칸인 줄. 틀린 칸만 짙게 칠한다. 무리 사이는 조금 띄운다 */
	import { alpha, fit, theme } from '#kit';
	interface Props { bad: readonly boolean[]; order: readonly number[]; groups: readonly number[]; height?: number; dim?: boolean; label: string }
	let { bad, order, groups, height = 14, dim = false, label }: Props = $props();
	let width = $state(0);
	let cv = $state<HTMLCanvasElement>();
	const GAP = 8;
	$effect(() => {
		if (!cv || !width) return;
		const c = theme.c, g = fit(cv, width, height), full = groups.filter((n) => n > 0), cw = (width - GAP * (full.length - 1)) / order.length, slit = cw > 4 ? 1 : 0.4;
		let x = 0, k = 0;
		for (const n of full) {
			for (let i = 0; i < n; i++, k++, x += cw) { g.fillStyle = bad[order[k]] ? (dim ? alpha(c.err, 0.35) : c.err) : dim ? alpha(c.rule2, 0.35) : c.rule; g.fillRect(x, 0, Math.max(0.5, cw - slit), height); }
			x += GAP;
		}
	});
</script>

<div class="cells" role="img" aria-label={label} bind:clientWidth={width} style:height="{height}px"><canvas bind:this={cv} style:width="{width}px" style:height="{height}px"></canvas></div>

<style>
	.cells { position: relative; width: 100%; min-width: 0; }
	canvas { position: absolute; inset: 0; }
</style>
