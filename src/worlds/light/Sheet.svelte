<script lang="ts">
	/*
	  숫자 그림 시험지. 그림을 칸칸이 늘어놓고 틀린 그림은 자홍색으로 칠한다. 칸을 누르거나 화살표 키로 한 장을 고른다.
	    const grid = byDigit(d.labels, 10);          // light.ts. 왼쪽부터 0…9, 숫자마다 열 장
	    <Sheet {d} {grid} wrong={(i) => said[i] !== d.labels[i]} picked={at} onpick={(i) => (at = i)} label="학생의 시험지" />
	  d 는 src/worlds/digits 의 그림 묶음(8×8, 28×28 어느 것이나). 너비는 놓인 자리에 맞추고 높이는 저절로 정해진다.
	  폭은 180px 보다 넓은 것이 좋다(열 칸이면 그림 한 장이 18px).
	*/
	import { theme, rgb } from '#kit';
	import { one, type Digits } from '../digits/image.ts';

	interface Props {
		d: Digits;
		/** [줄][칸] 에 놓을 그림의 번호. −1 은 빈칸 */
		grid: readonly (readonly number[])[];
		label: string;
		wrong?: (i: number) => boolean;
		/** 빼 둔 그림인가. 옅게 그린다 */
		off?: (i: number) => boolean;
		/** 고른 그림의 번호. 이 판에 없으면 −1 */
		picked?: number;
		onpick?: (i: number) => void;
		/** 고른 그림을 읽어 주는 말 */
		say?: (i: number) => string;
	}
	let { d, grid, label, wrong = () => false, off = () => false, picked = -1, onpick, say = (i) => `숫자 ${d.labels[i]}` }: Props = $props();
	const C = $derived(grid[0].length), R = $derived(grid.length), flat = $derived(grid.flat()), at = $derived(flat.indexOf(picked));
	let cv = $state<HTMLCanvasElement>();

	/* 그림 한 칸을 점 하나로 작은 판에 그린 뒤 한꺼번에 늘려 옮긴다. 그림 사이에는 한 점씩 띄운다 */
	$effect(() => {
		if (!cv) return;
		const S = d.side, W = C * (S + 1), H = R * (S + 1), k = Math.max(1, Math.round(48 / (S + 1))), c = theme.c;
		const tiny = document.createElement('canvas'); tiny.width = W; tiny.height = H;
		const t = tiny.getContext('2d')!, im = t.createImageData(W, H), ink = rgb(c.ink), bad = rgb(c['err-ink']), dim = rgb(c.rule2);
		if (cv.width !== W * k || cv.height !== H * k) { cv.width = W * k; cv.height = H * k; }
		const g = cv.getContext('2d')!; g.clearRect(0, 0, cv.width, cv.height); g.fillStyle = c.err;
		for (let r = 0; r < R; r++) for (let q = 0; q < C; q++) {
			const i = grid[r][q]; if (i < 0) continue;
			const no = wrong(i), pen = off(i) ? dim : no ? bad : ink, px = one(d, i);
			if (no) { g.globalAlpha = 0.24; g.fillRect(q * (S + 1) * k, r * (S + 1) * k, (S + 1) * k - 1, (S + 1) * k - 1); g.globalAlpha = 1; }
			for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const v = px[y * S + x]; if (!v) continue; const o = ((r * (S + 1) + y) * W + q * (S + 1) + x) * 4; im.data[o] = pen[0]; im.data[o + 1] = pen[1]; im.data[o + 2] = pen[2]; im.data[o + 3] = 255 * v; }
		}
		t.putImageData(im, 0, 0);
		g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
		g.drawImage(tiny, k / 2 - 0.5, k / 2 - 0.5, W * k, H * k);
	});

	function press(e: MouseEvent) {
		const b = (e.currentTarget as HTMLElement).getBoundingClientRect(), q = Math.floor(((e.clientX - b.left) / b.width) * C), r = Math.floor(((e.clientY - b.top) / b.height) * R), i = grid[Math.max(0, Math.min(R - 1, r))][Math.max(0, Math.min(C - 1, q))];
		if (i >= 0) onpick?.(i);
	}
	const MOVE: Record<string, [number, number]> = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };
	function key(e: KeyboardEvent) {
		const m = MOVE[e.key]; if (!m) return; e.preventDefault();
		const r = at < 0 ? 0 : (Math.floor(at / C) + m[0] + R) % R, q = at < 0 ? 0 : ((at % C) + m[1] + C) % C;
		if (grid[r][q] >= 0) onpick?.(grid[r][q]);
	}
</script>

<div class="sheet" role="slider" tabindex="0" aria-label={label} aria-valuemin={0} aria-valuemax={flat.length - 1} aria-valuenow={Math.max(0, at)} aria-valuetext={at < 0 ? '고른 그림 없음' : say(picked)} onclick={press} onkeydown={key} style:aspect-ratio="{C} / {R}">
	<canvas bind:this={cv}></canvas>
	{#if at >= 0}<svg viewBox="0 0 {C} {R}" aria-hidden="true"><rect class="halo" x={at % C} y={Math.floor(at / C)} width="1" height="1" /><rect class="edge" x={at % C} y={Math.floor(at / C)} width="1" height="1" /></svg>{/if}
</div>

<style>
	.sheet { position: relative; width: 100%; cursor: pointer; touch-action: manipulation; }
	.sheet:focus-visible { outline: 2px solid var(--hand); outline-offset: 3px; }
	canvas { display: block; width: 100%; height: 100%; }
	svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; }
	rect { fill: none; vector-effect: non-scaling-stroke; }
	.halo { stroke: var(--paper); stroke-width: 6px; } .edge { stroke: var(--hand); stroke-width: 2.5px; }
</style>
