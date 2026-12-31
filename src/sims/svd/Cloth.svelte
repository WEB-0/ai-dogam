<script lang="ts">
	/* 부호 있는 값을 파랑(+)과 자홍(−)으로 칠한 무늬. 세로줄(col)과 가로줄(row)을 주면 무늬의 왼쪽과 위쪽에 함께 그린다. */
	import { rgb, theme } from '#kit';
	interface Props { data: ArrayLike<number>; w: number; h: number; max: number; col?: ArrayLike<number>; row?: ArrayLike<number>; label: string }
	let { data, w, h, max, col, row, label }: Props = $props();
	const RIB = 9, GAP = 3; // 줄의 두께와 무늬까지의 사이 (칸)
	const pad = $derived(col && row ? RIB + GAP : 0);
	let cv = $state<HTMLCanvasElement>();
	$effect(() => {
		if (!cv) return;
		const g = cv.getContext('2d')!, W = w + pad, H = h + pad, im = g.createImageData(W, H), c = theme.c;
		const paper = rgb(c.paper), plus = rgb(c.model), minus = rgb(c.err);
		const put = (x: number, y: number, v: number) => {
			const o = (y * W + x) * 4, t = Math.min(1, Math.abs(v)), k = v >= 0 ? plus : minus;
			for (let q = 0; q < 3; q++) im.data[o + q] = paper[q] + (k[q] - paper[q]) * t;
			im.data[o + 3] = 255;
		};
		for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) put(pad + j, pad + i, data[i * w + j] / max);
		if (col && row) {
			const a = Math.max(...Array.from(col, Math.abs)), b = Math.max(...Array.from(row, Math.abs));
			for (let i = 0; i < h; i++) for (let q = 0; q < RIB; q++) put(q, pad + i, col[i] / a);
			for (let j = 0; j < w; j++) for (let q = 0; q < RIB; q++) put(pad + j, q, row[j] / b);
		}
		g.putImageData(im, 0, 0);
	});
</script>

<canvas bind:this={cv} width={w + pad} height={h + pad} aria-label={label} style:aspect-ratio="{w + pad} / {h + pad}"></canvas>

<style>
	canvas { display: block; width: 100%; image-rendering: pixelated; }
</style>
