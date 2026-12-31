<script lang="ts">
	/*
	  끌어서 돌려 보는 큰 그림. 가로로 끌면 카메라가 둘레를 돌고, 세로로 끌면 오르내린다. 초점을 두고 화살표 키로도 움직인다.
	    <View bind:pose paint={(cam, w, h, out, y0, y1) => march(volume, cam, w, h, out, y0, y1)} label="모델이 그린 모습" />

	  paint  카메라에서 본 그림의 y0…y1 줄을 out(화소마다 RGBA, 0…255)에 적는 함수. 움직이는 동안에는 작은 그림을 한 번에,
	         멈추면 400×320 그림을 네 줄씩 나누어 부른다. 처음 부를 때 읽은 $state 가 바뀌면 저절로 다시 그린다. 아직 그릴 수 없으면 null.
	  pick   그림에서 고른 점 (가로 0…1, 세로 0…1). 주면 주황 고리가 나온다. 고리를 끌거나 그림을 눌러 옮긴다.
	  mask   그림 위에 자홍으로 덮을 화소 (compare.ts 의 differ 가 돌려주는 것). 그림과 크기가 달라도 된다
	  onmove 독자가 손으로 돌릴 때 불린다. 저절로 도는 중이면 여기서 멈춘다
	*/
	import { clamp, rgb, theme } from '#kit';
	import { ASPECT, LOW, orbit, side, TOP, wrap, type Cam, type Pose } from './camera.ts';
	export type Paint = (cam: Cam, w: number, h: number, out: Uint8ClampedArray, y0: number, y1: number) => void;
	interface Props { pose: Pose; paint: Paint | null; label: string; pick?: { x: number; y: number } | null; mask?: { data: Uint8Array; w: number; h: number } | null; onmove?: () => void }
	let { pose = $bindable(), paint, label, pick = $bindable(null), mask = null, onmove }: Props = $props();

	let cv = $state<HTMLCanvasElement>(), over = $state<HTMLCanvasElement>(), box: HTMLDivElement;
	/* 움직이는 동안의 그림 너비. 한 장을 십 ms 안팎에 그리도록 빠르기를 보며 바꾼다 */
	const WIDE = [96, 120, 160, 200, 240], FINE = 400, sheets = new Map<number, Uint8ClampedArray<ArrayBuffer>>();
	let step = 2;
	const sheet = (w: number, h: number) => { let s = sheets.get(w); if (!s) sheets.set(w, (s = new Uint8ClampedArray(w * h * 4))); return s; };
	function put(c: HTMLCanvasElement, data: Uint8ClampedArray<ArrayBuffer>, w: number, h: number) { if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } c.getContext('2d')!.putImageData(new ImageData(data, w, h), 0, 0); }
	$effect(() => {
		if (!cv || !paint) return;
		const c = cv, f = paint, cam = orbit(pose), w = WIDE[step], h = Math.round(w / ASPECT), t = performance.now(), quick = sheet(w, h);
		f(cam, w, h, quick, 0, h);
		put(c, quick, w, h);
		const ms = performance.now() - t;
		if (ms > 12 && step > 0) step--; else if (ms < 4.5 && step < WIDE.length - 1) step++;
		const H = FINE / ASPECT, fine = sheet(FINE, H);
		let y = 0;
		const more = () => {
			for (const t = performance.now(); y < H && performance.now() - t < 8; y += 4) f(cam, FINE, H, fine, y, y + 4);
			if (y < H) id = setTimeout(more, 0); else put(c, fine, FINE, H);
		};
		let id = setTimeout(more, 150);
		return () => clearTimeout(id);
	});
	$effect(() => {
		if (!over || !mask) return;
		const { data, w, h } = mask, p = new Uint8ClampedArray(w * h * 4), [r, g, b] = rgb(theme.c.err);
		for (let i = 0; i < w * h; i++) { p[4 * i] = r; p[4 * i + 1] = g; p[4 * i + 2] = b; p[4 * i + 3] = data[i] ? 175 : 0; }
		put(over, p, w, h);
	});

	let held: { x: number; y: number; pose: Pose; far: boolean } | null = null, turning = $state(false), gripped = $state(false);
	const spot = (e: PointerEvent) => { const b = box.getBoundingClientRect(); return { x: clamp((e.clientX - b.left) / b.width, 0.01, 0.99), y: clamp((e.clientY - b.top) / b.height, 0.01, 0.99) }; };
	function turn(az: number, el: number) { onmove?.(); pose = { az: wrap(az), el: clamp(el, LOW, TOP) }; }
	function down(e: PointerEvent) { if (e.button) return; held = { x: e.clientX, y: e.clientY, pose, far: false }; box.setPointerCapture(e.pointerId); }
	function move(e: PointerEvent) {
		if (!held) return;
		const dx = e.clientX - held.x, dy = e.clientY - held.y, k = 190 / box.clientWidth;
		if (!held.far && Math.hypot(dx, dy) < 5) return;
		held.far = turning = true;
		turn(held.pose.az - dx * k, held.pose.el + dy * k * 0.7);
	}
	/* 손가락이 쪽을 미는 것으로 바뀌면(pointercancel) 돌리기 전으로 되돌린다 */
	function up(e: PointerEvent) { if (held && e.type === 'pointercancel') pose = held.pose; else if (held && !held.far && pick) pick = spot(e); held = null; turning = false; }
	const WAY: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
	function key(e: KeyboardEvent) { const d = WAY[e.key], k = e.shiftKey ? 15 : 5; if (!d || e.target !== box) return; e.preventDefault(); turn(pose.az + d[0] * k, pose.el + d[1] * k); }
	/* 고리 */
	function grip(e: PointerEvent) { e.stopPropagation(); e.preventDefault(); gripped = true; const r = e.currentTarget as HTMLElement; r.setPointerCapture(e.pointerId); r.focus({ preventScroll: true }); }
	function nudge(e: KeyboardEvent) { const d = WAY[e.key], k = e.shiftKey ? 0.05 : 0.01; if (!d || !pick) return; e.preventDefault(); e.stopPropagation(); pick = { x: clamp(pick.x + d[0] * k, 0.01, 0.99), y: clamp(pick.y - d[1] * k, 0.01, 0.99) }; }
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div class={['view', { turning }]} bind:this={box} role="application" aria-label="{label}. {side(pose.az)} {Math.round(pose.az)}°, 높이 {Math.round(pose.el)}°에서 본 모습. 화살표 키로 돌립니다" tabindex="0" onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up} onkeydown={key}>
	<canvas bind:this={cv} width="5" height="4" aria-hidden="true"></canvas>
	{#if mask}<canvas class="over" bind:this={over} width="5" height="4" aria-hidden="true"></canvas>{/if}
	{#if pick}
		<span class={['ring', { gripped }]} data-grab role="slider" tabindex="0" aria-label="고른 점" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(pick.x * 100)} aria-valuetext="가로 {Math.round(pick.x * 100)}%, 세로 {Math.round(pick.y * 100)}%"
			style:left="{pick.x * 100}%" style:top="{pick.y * 100}%" onpointerdown={grip} onpointermove={(e) => { if (gripped) { e.stopPropagation(); pick = spot(e); } }} onpointerup={(e) => { e.stopPropagation(); gripped = false; }} onpointercancel={() => (gripped = false)} onkeydown={nudge}></span>
	{/if}
</div>

<style>
	.view { position: relative; aspect-ratio: 5 / 4; background: var(--paper2); cursor: grab; touch-action: pan-y; user-select: none; -webkit-user-select: none; overflow: hidden; }
	.turning { cursor: grabbing; }
	.view:focus-visible { outline: 3px solid var(--ink); outline-offset: 2px; }
	canvas { display: block; width: 100%; height: 100%; }
	.over { position: absolute; inset: 0; pointer-events: none; }
	.ring { position: absolute; display: grid; place-items: center; width: 44px; height: 44px; margin: -22px; border-radius: 50%; touch-action: none; cursor: grab; outline: none; }
	.ring::before { content: ''; width: 20px; height: 20px; border: 3px solid var(--hand); border-radius: 50%; box-shadow: 0 0 0 2px var(--paper), inset 0 0 0 1.5px var(--paper); }
	.ring.gripped { cursor: grabbing; }
	.ring:focus-visible::before { outline: 3px solid var(--ink); outline-offset: 3px; }
</style>
