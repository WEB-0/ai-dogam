<script lang="ts">
	/* 조각이나 더한 글씨 한 장. 잉크를 칠하는 칸은 파랑, 지우는 칸은 자홍이다. 배우는 동안 한꺼번에 여러 장을 다시 그리므로 가볍게 칠한다. */
	import { rgb, theme } from '#kit';
	import { W } from './data.ts';
	interface Props { data: ArrayLike<number>; label: string }
	let { data, label }: Props = $props();
	let cv = $state<HTMLCanvasElement>();
	$effect(() => {
		if (!cv) return;
		const g = cv.getContext('2d')!, im = g.createImageData(W, W), c = theme.c, paper = rgb(c.paper), plus = rgb(c.model), minus = rgb(c.err);
		for (let j = 0; j < W * W; j++) {
			const v = data[j], t = Math.min(1, Math.abs(v)), k = v < 0 ? minus : plus;
			for (let q = 0; q < 3; q++) im.data[j * 4 + q] = paper[q] + (k[q] - paper[q]) * t;
			im.data[j * 4 + 3] = 255;
		}
		g.putImageData(im, 0, 0);
	});
</script>

<canvas bind:this={cv} width={W} height={W} aria-label={label}></canvas>

<style>
	canvas { display: block; width: 100%; aspect-ratio: 1; image-rendering: pixelated; }
</style>
