<script lang="ts">
	/* 되살린 그림을 바둑판으로 늘어놓은 지도. 주황 틀을 끌면 그 자리에서 되살린 그림이 틀 안에 바로 나온다. 한가운데 칸(먹색 테두리)이 넣은 그림의 자리고, 변의 한가운데가 ±1 이다. */
	import { alpha, clamp, openSvg, Plot, rgb, type Colors, type Scale } from '#kit';
	import { SIDE } from '../../worlds/digits/brush.ts';
	export interface Spot { x: number; y: number }
	interface Props {
		/** 왼쪽 위부터 n×n 장 */
		tiles: readonly Float32Array[];
		n: number; size: number;
		at: Spot;
		/** 짚은 자리에서 되살린 그림 */
		lens: Float32Array;
		/** 구름이 덮은 자리의 둘레. 없으면 점 하나 */
		rim: readonly (readonly [number, number])[] | null;
		onmove: (p: Spot) => void;
	}
	let { tiles, n, size, at, lens, rim, onmove }: Props = $props();

	/** 끝 칸의 한가운데가 ±1 에 오도록 반 칸 넓힌다 */
	const reach = $derived(n / (n - 1)), cell = $derived(size / n), r = $derived(Math.max(cell, 34) / 2 + 2);

	/** 그림 n×n 장을 한 장으로 */
	function bake(list: readonly Float32Array[], n: number, c: Colors): HTMLCanvasElement {
		const cv = document.createElement('canvas'), W = (cv.width = cv.height = n * SIDE), g = cv.getContext('2d')!, im = g.createImageData(W, W), paper = rgb(c.paper), blue = rgb(c.model);
		list.forEach((img, i) => {
			const x0 = (i % n) * SIDE, y0 = Math.floor(i / n) * SIDE;
			for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) { const o = ((y0 + y) * W + x0 + x) * 4, v = img[y * SIDE + x]; for (let k = 0; k < 3; k++) im.data[o + k] = paper[k] + (blue[k] - paper[k]) * v; im.data[o + 3] = 255; }
		});
		g.putImageData(im, 0, 0);
		return cv;
	}
	let kept: { tiles: unknown; c: unknown; cv: HTMLCanvasElement } | undefined;
	function draw(g: CanvasRenderingContext2D, s: Scale) {
		if (kept?.tiles !== tiles || kept.c !== s.c) kept = { tiles, c: s.c, cv: bake(tiles, n, s.c) };
		g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
		g.drawImage(kept.cv, 0, 0, s.w, s.h);
		if (rim) {
			g.beginPath(); rim.forEach(([x, y], i) => (i ? g.lineTo(s.x(x), s.y(y)) : g.moveTo(s.x(x), s.y(y)))); g.closePath();
			g.fillStyle = alpha(s.c.model, 0.1); g.fill(); g.strokeStyle = s.c.model; g.lineWidth = 1.5; g.setLineDash([5, 4]); g.stroke(); g.setLineDash([]);
		}
		g.strokeStyle = s.c.ink; g.lineWidth = 1.5; g.strokeRect(s.x(0) - cell / 2, s.y(0) - cell / 2, cell, cell);
		const x = s.x(at.x) - r, y = s.y(at.y) - r;
		g.fillStyle = s.c.paper; g.fillRect(x, y, 2 * r, 2 * r); g.drawImage(bake([lens], 1, s.c), x + 2, y + 2, 2 * r - 4, 2 * r - 4);
	}

	const lim = (p: Spot) => ({ x: clamp(p.x, -1, 1), y: clamp(p.y, -1, 1) });
	const go = (p: Spot) => onmove(lim(p));
	let held = $state(false);
	function down(e: PointerEvent) { const el = e.currentTarget as SVGGElement; held = true; el.setPointerCapture(e.pointerId); e.preventDefault(); el.focus({ preventScroll: true }); }
	function move(e: PointerEvent, s: Scale) {
		if (!held) return;
		const b = (e.currentTarget as SVGGElement).ownerSVGElement!.getBoundingClientRect();
		go({ x: s.ix(((e.clientX - b.left) / b.width) * s.w), y: s.iy(((e.clientY - b.top) / b.height) * s.h) });
	}
	const up = () => (held = false);
	const WAY: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
	function key(e: KeyboardEvent) { const d = WAY[e.key], k = e.shiftKey ? 0.25 : 0.05; if (!d) return; e.preventDefault(); go({ x: at.x + d[0] * k, y: at.y + d[1] * k }); }
</script>

<div class="atlas">
	<Plot x={[-reach, reach]} y={[-reach, reach]} axes={false} aspect={1} maxHeight={size} label="넣은 그림의 자리를 한가운데 두고 펼친 지도" cursor="crosshair" {draw} onpress={go} ondrag={go}>
		{#snippet children(s)}
			<g {@attach openSvg} data-grab class={['lens', { held }]} transform="translate({s.x(at.x)} {s.y(at.y)})" tabindex="0" role="slider" aria-label="짚은 자리" aria-valuemin={-1} aria-valuemax={1} aria-valuenow={Number(at.x.toFixed(2))} aria-valuetext="가로 {at.x.toFixed(2)}, 세로 {at.y.toFixed(2)}"
				onpointerdown={down} onpointermove={(e) => move(e, s)} onpointerup={up} onpointercancel={up} onkeydown={key}>
				<rect class="edge" x={-r} y={-r} width={2 * r} height={2 * r} rx="2" />
				<rect class="hit" x="-24" y="-24" width="48" height="48" />
			</g>
		{/snippet}
	</Plot>
</div>

<style>
	.atlas { outline: 1px solid var(--rule2); outline-offset: -1px; background: var(--paper); }
	.lens { cursor: grab; touch-action: none; outline: none; }
	.held { cursor: grabbing; }
	.hit { fill: transparent; }
	.edge { fill: none; stroke: var(--hand); stroke-width: 3.5; }
	.lens:hover .edge, .held .edge { stroke: var(--hand-ink); }
	.lens:focus-visible .edge { stroke-width: 5.5; }
</style>
