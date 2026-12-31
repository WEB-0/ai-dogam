<script lang="ts">
	/* 화소를 그대로 보이는 작은 그림. data 는 화소마다 RGBA 네 칸(0…255)이고, null 이면 빈 칸으로 둔다.
	   <Picture {...photo(pose, 100, 80, 2)} label="실제 모습" /> */
	interface Props { data: Uint8ClampedArray<ArrayBuffer> | null; w: number; h: number; label: string }
	let { data, w, h, label }: Props = $props();
	let cv = $state<HTMLCanvasElement>();
	$effect(() => {
		if (!cv || !data) return;
		if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
		cv.getContext('2d')!.putImageData(new ImageData(data, w, h), 0, 0);
	});
</script>

<canvas bind:this={cv} width="5" height="4" aria-label={label}></canvas>

<style>
	canvas { display: block; width: 100%; aspect-ratio: 5 / 4; background: var(--paper2); }
</style>
