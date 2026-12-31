<script lang="ts">
	/* 작은 그림을 칸 그대로 크게 보여 준다. onpaint 를 주면 독자가 직접 그릴 수 있다. */
	import { theme, rgb, diverge } from './theme.svelte';
	interface Props {
		/** 0…1 값 w×h 개 (gray·ink), 0…1 값 w×h×3 개 (rgb), -1…1 (div) */
		data: ArrayLike<number>;
		w: number; h: number; label: string;
		/** ink: 1이 먹색·0이 종이색, gray: 1이 흰색, rgb, div: 음수 자홍·양수 파랑, model: 1이 파랑 */
		mode?: 'ink' | 'gray' | 'rgb' | 'div' | 'model';
		/** 화면에서의 가로 크기(px). 없으면 자리에 맞춘다 */
		size?: number;
		/** 값의 최댓값 (div 는 절댓값) */
		max?: number;
		/** 칸 좌표(소수)로 불린다. first 는 획의 시작 */
		onpaint?: (x: number, y: number, first: boolean) => void;
		onend?: () => void;
		smooth?: boolean;
		frame?: boolean;
		selected?: boolean;
		version?: number;
	}
	let { data, w, h, label, mode = 'ink', size, max = 1, onpaint, onend, smooth = false, frame = true, selected = false, version = 0 }: Props = $props();
	let cv = $state<HTMLCanvasElement>();
	let down = false;
	$effect(() => {
		void version;
		if (!cv) return;
		const g = cv.getContext('2d')!, im = g.createImageData(w, h), c = theme.c;
		const p = rgb(c.paper), k = rgb(mode === 'model' ? c.model : c.ink);
		for (let i = 0; i < w * h; i++) {
			const o = i * 4;
			im.data[o + 3] = 255;
			if (mode === 'rgb') { for (let j = 0; j < 3; j++) im.data[o + j] = Math.max(0, Math.min(1, data[i * 3 + j] / max)) * 255; continue; }
			const v = data[i] / max;
			if (mode === 'gray') { const q = Math.max(0, Math.min(1, v)) * 255; im.data[o] = im.data[o + 1] = im.data[o + 2] = q; }
			else if (mode === 'div') { const m = diverge(c, v).match(/\d+/g)!; for (let j = 0; j < 3; j++) im.data[o + j] = Number(m[j]); }
			else { const q = Math.max(0, Math.min(1, v)); for (let j = 0; j < 3; j++) im.data[o + j] = p[j] + (k[j] - p[j]) * q; }
		}
		g.putImageData(im, 0, 0);
	});
	function at(e: PointerEvent, first: boolean) {
		const b = (e.currentTarget as Element).getBoundingClientRect();
		onpaint?.(((e.clientX - b.left) / b.width) * w, ((e.clientY - b.top) / b.height) * h, first);
	}
</script>

<canvas bind:this={cv} width={w} height={h} class={{ frame, paint: !!onpaint, selected, smooth }} aria-label={label} style:width={size ? size + 'px' : '100%'} style:aspect-ratio="{w} / {h}"
	onpointerdown={(e) => { if (!onpaint) return; down = true; (e.currentTarget as Element).setPointerCapture(e.pointerId); at(e, true); }}
	onpointermove={(e) => { if (down) at(e, false); }}
	onpointerup={() => { if (down) { down = false; onend?.(); } }}
	onpointercancel={() => { down = false; }}></canvas>

<style>
	canvas { display: block; image-rendering: pixelated; max-width: 100%; }
	.smooth { image-rendering: auto; }
	.frame { outline: 1px solid var(--rule2); }
	.paint { cursor: crosshair; touch-action: none; outline: 2px solid var(--hand); }
	.selected { outline: 2.5px solid var(--hand); }
</style>
