<script lang="ts">
	/* 모델 하나가 그린 지도. 가로세로는 그 모델이 보는 특징 두 가지 */
	import { fit, rgba, theme } from '#kit';
	interface Props { ask: (u: number, v: number) => number; w?: number; h?: number; dim?: boolean; label: string }
	let { ask, w = 58, h = 42, dim = false, label }: Props = $props();
	let cv = $state<HTMLCanvasElement>();
	const NX = 40, NY = 30;
	const grid = $derived.by(() => { const a = new Float32Array(NX * NY); for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) a[j * NX + i] = ask((i + 0.5) / NX, 1 - (j + 0.5) / NY); return a; });
	$effect(() => {
		if (!cv) return;
		const g = fit(cv, w, h), off = document.createElement('canvas'), t = [theme.c.c1, theme.c.c2].map((v) => rgba(v, 1));
		off.width = NX; off.height = NY;
		const q = off.getContext('2d')!, im = q.createImageData(NX, NY);
		grid.forEach((p, k) => { const c = t[p > 0.5 ? 1 : 0]; im.data.set([c[0], c[1], c[2], (dim ? 0.4 : 1) * (70 + 150 * Math.abs(2 * p - 1))], 4 * k); });
		q.putImageData(im, 0, 0);
		g.imageSmoothingEnabled = true; g.drawImage(off, 0, 0, w, h);
	});
</script>

<div role="img" aria-label={label} style:width="{w}px" style:height="{h}px"><canvas bind:this={cv} style:width="{w}px" style:height="{h}px"></canvas></div>
