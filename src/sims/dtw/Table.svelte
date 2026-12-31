<script lang="ts">
	/* 두 소리의 모든 순간을 견준 표. 가로는 앞 소리(본보기), 세로는 뒤 소리(묻는 소리)의 시간. 진할수록 두 순간이 다르다.
	   띠 밖의 칸은 지나지 못한다. 띠의 가장자리를 끌면 허용할 시간 차이가 바뀌고, 칸을 누르면 그 칸이 견주는 두 순간이 보인다 */
	import { clamp, fit, openSvg, theme } from '#kit';
	import { frame, inks, shade } from '../../worlds/sound/picture.ts';
	import { N, STEP, UNIT, type Filled, type Pair } from './algo.ts';
	import { DEEP, strip } from './paint.ts';
	interface Props {
		a: readonly Uint8Array[]; b: readonly Uint8Array[]; c: Int32Array; band: number; F: Filled; path: readonly Pair[];
		/** 몇 세로줄까지 채웠나. 다 채웠으면 N */
		cols: number;
		/** 길을 끝에서부터 몇 칸 거슬러 왔나. 다 찾았으면 Infinity */
		back: number;
		/** 네모로 두르고 식에 넣은 칸 */
		spot: Pair; onspot: (p: Pair) => void;
		names: readonly [string, string]; at: Pair | null; onband: (r: number) => void;
	}
	let { a, b, c, band, F, path, cols, back, spot, onspot, names, at, onband }: Props = $props();
	let width = $state(0), cv = $state<HTMLCanvasElement>();
	const SIDE = 30, W = $derived(width || 400), H = $derived(W + 19);
	const s = $derived(frame(W, H, [0, N], [0, N], { l: SIDE + 4, r: 1, t: 1, b: SIDE + 4 + 19 }, theme.c));
	const from = $derived(back === Infinity ? 0 : Math.max(0, path.length - back)), live = $derived(cols < N || back < Infinity);
	const mid = (i: number, j: number) => [s.x(i + 0.5), s.y(j + 0.5)] as const;

	$effect(() => {
		if (!cv || !width) return;
		const g = fit(cv, W, H), k = s.c, ink = inks(k, 'err'), u = s.ux;
		strip(g, a, s.l, s.b + 4, s.r - s.l, SIDE, k); strip(g, b, 0, s.t, SIDE, s.b - s.t, k, true);
		g.fillStyle = k.paper2; g.fillRect(s.l, s.t, s.r - s.l, s.b - s.t);
		for (let i = 0; i < N; i++) for (let j = Math.max(0, i - band); j <= Math.min(N - 1, i + band); j++) {
			const q = ink[shade(c[i * N + j] / UNIT / DEEP)], x = Math.round(s.x(i)), y = Math.round(s.y(j + 1));
			g.globalAlpha = i < cols ? 1 : 0.28; g.fillStyle = `rgb(${q[0]},${q[1]},${q[2]})`; g.fillRect(x, y, Math.round(s.x(i + 1)) - x, Math.round(s.y(j)) - y);
		}
		g.globalAlpha = 1; g.lineCap = 'round'; g.lineJoin = 'round';
		if (live) {
			/* 칸마다 어느 쪽에서 왔는지 남긴 짧은 줄. 이어 보면 왼쪽 아래에서 갈라져 나온 길들이 된다 */
			g.strokeStyle = k.ink3; g.lineWidth = 1; g.beginPath();
			for (let i = 0; i < cols; i++) for (let j = Math.max(0, i - band); j <= Math.min(N - 1, i + band); j++) { const w = F.from[i * N + j]; if (w) { g.moveTo(...mid(i, j)); g.lineTo(...mid(i - Number(w < 3), j - Number(w !== 2))); } }
			g.stroke();
		}
		/* 띠의 두 가장자리. 가장 멀리 어긋난 칸들의 가운데를 잇는다 */
		g.strokeStyle = k.hand; g.lineWidth = 2.25; g.beginPath(); g.moveTo(s.l, s.y(band)); g.lineTo(s.x(N - band), s.t); g.moveTo(s.x(band), s.b); g.lineTo(s.r, s.y(N - band)); g.stroke();
		g.setLineDash([5, 4]); g.strokeStyle = k.ink2; g.lineWidth = 1.5; g.beginPath(); g.moveTo(s.l, s.b); g.lineTo(s.r, s.t); g.stroke(); g.setLineDash([]);
		if (cols === N) for (const [w, tone] of [[Math.max(5, u * 0.7), k.paper], [Math.max(3, u * 0.38), k.model]] as const) { g.lineWidth = w; g.strokeStyle = tone; g.beginPath(); path.slice(from).forEach(([i, j]) => g.lineTo(...mid(i, j))); g.stroke(); }
	});

	const place = (e: MouseEvent) => { const q = (e.currentTarget as SVGElement).ownerSVGElement!.getBoundingClientRect(); return [s.ix(((e.clientX - q.left) / q.width) * s.w), s.iy(((e.clientY - q.top) / q.height) * s.h)] as const; };
	/* 띠의 위쪽 가장자리 한가운데에 손잡이를 둔다. 잡은 자리와 띠 사이의 어긋남을 지켜, 누르기만 해서는 띠가 튀지 않게 한다 */
	const hx = $derived(s.x((N - band) / 2)), hy = $derived(s.y((N + band) / 2));
	let held = $state(false), off = 0;
	const set = (r: number) => onband(clamp(Math.round(r), 0, N)), read = (e: PointerEvent) => { const [i, j] = place(e); return j - i; };
	function down(e: PointerEvent) { held = true; off = band - read(e); (e.currentTarget as Element).setPointerCapture(e.pointerId); e.preventDefault(); (e.currentTarget as SVGElement).focus({ preventScroll: true }); }
	function move(e: PointerEvent) { if (held) set(read(e) + off); }
	const up = () => { held = false; };
	function key(e: KeyboardEvent) {
		const d: Record<string, number> = { ArrowUp: 1, ArrowLeft: 1, ArrowDown: -1, ArrowRight: -1, PageUp: 5, PageDown: -5, Home: -N, End: N };
		if (d[e.key]) { e.preventDefault(); set(band + d[e.key]); }
	}
	/* 칸 고르기. 띠 밖을 누르면 가장 가까운 띠 안의 칸으로 간다 */
	const choose = (i: number, j: number) => { i = clamp(Math.floor(i), 0, N - 1); onspot([i, clamp(Math.floor(j), Math.max(0, i - band), Math.min(N - 1, i + band))]); };
	const tap = (e: MouseEvent) => choose(...place(e));
	function walk(e: KeyboardEvent) {
		const d: Record<string, Pair> = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }, v = d[e.key];
		if (v) { e.preventDefault(); choose(spot[0] + v[0], spot[1] + v[1]); }
	}
	const sec = $derived((band * STEP).toFixed(2)), ticks = [0, 0.2, 0.4, 0.6, 0.8], box = $derived({ x: s.x(spot[0]), y: s.y(spot[1] + 1), mid: mid(...spot) });
</script>

<div bind:clientWidth={width} style:height="{H}px">
	<canvas bind:this={cv} style:width="{W}px" style:height="{H}px" aria-hidden="true"></canvas>
	<!-- 손잡이는 표보다 위에 놓이고, 자판으로 옮겨 다닐 때도 먼저 잡힌다 -->
	<svg class="hold" viewBox="0 0 {W} {H}" width={W} height={H}>
		<g {@attach openSvg} data-grab class={['knob', { held }]} role="slider" tabindex="0" aria-label="띠의 가장자리" aria-valuemin={0} aria-valuemax={N * STEP} aria-valuenow={Number(sec)} aria-valuetext="허용할 시간 차이 {sec}초" transform="translate({hx} {hy})" onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up} onkeydown={key}>
			<circle class="hit" r="24" /><circle class="halo" r="16" /><circle class="dot" r="9.5" />
			<path class="grip" d="M-4.5 -1V-4.5H-1M4.5 1V4.5H1M-4.2 -4.2 4.2 4.2" />
		</g>
	</svg>
	<svg viewBox="0 0 {W} {H}" width={W} height={H} role="img" aria-label="{names[0]}의 모든 순간과 {names[1]}의 모든 순간을 견준 표. 허용할 시간 차이 {sec}초 안에서 가장 싼 길이 지나간다">
		<rect class="edge" x={s.l} y={s.t} width={s.r - s.l} height={s.b - s.t} />
		{#each ticks as t (t)}<text class="tick" x={s.x(t / STEP)} y={H - 4} text-anchor={t === 0.8 ? 'end' : t ? 'middle' : 'start'}>{t || '0초'}</text>{/each}
		<text class="name" x={s.l + (band > 30 ? 22 : 8)} y={s.t + 19}>{names[1]} ↑</text>
		<text class="name" x={s.r - 8} y={s.b - 9} text-anchor="end">{names[0]} →</text>
		{#if live && cols && back === 0}<rect class="front" x={s.x(cols - 1)} y={s.y(Math.min(N, cols + band))} width={s.ux} height={s.y(Math.max(0, cols - 1 - band)) - s.y(Math.min(N, cols + band))} />{/if}
		<g {@attach openSvg} class="look" role="slider" tabindex="0" aria-label="들여다볼 칸" aria-valuemin={0} aria-valuemax={N - 1} aria-valuenow={spot[0]} aria-valuetext="{names[0]} {(spot[0] * STEP).toFixed(2)}초와 {names[1]} {(spot[1] * STEP).toFixed(2)}초를 견준 칸" onclick={tap} onkeydown={walk}>
			<rect class="floor" x={s.l} y={s.t} width={s.r - s.l} height={s.b - s.t} />
			<path class="guide" d="M{SIDE} {box.mid[1]}H{box.x - 2}M{box.mid[0]} {box.y + s.uy + 2}V{s.b + 4}" />
			<rect class="slice" x="0.75" y={box.y} width={SIDE - 1.5} height={s.uy} /><rect class="slice" x={box.x} y={s.b + 4.75} width={s.ux} height={SIDE - 1.5} />
			<rect class="spot" x={box.x - 2} y={box.y - 2} width={s.ux + 4} height={s.uy + 4} />
		</g>
		{#if at}<circle class="at" cx={s.x(at[0] + 0.5)} cy={s.y(at[1] + 0.5)} r="6" />{/if}
	</svg>
</div>

<style>
	div { position: relative; isolation: isolate; min-width: 0; user-select: none; -webkit-user-select: none; }
	canvas, svg { position: absolute; inset: 0; max-width: none; }
	svg { overflow: visible; } .hold { z-index: 1; pointer-events: none; }
	.edge { fill: none; stroke: var(--rule2); stroke-width: 1; }
	text { font-size: 13px; } .tick { fill: var(--ink3); font-variant-numeric: tabular-nums; }
	.name { font-weight: 600; fill: var(--ink); paint-order: stroke; stroke: var(--paper); stroke-width: 4px; }
	.front { fill: none; stroke: var(--model); stroke-width: 1.75; }
	.look { cursor: crosshair; touch-action: manipulation; outline: none; } .floor { fill: transparent; }
	.guide { fill: none; stroke: var(--ink); stroke-width: 1; } .slice { fill: none; stroke: var(--ink); stroke-width: 1.5; }
	.spot { fill: none; stroke: var(--ink); stroke-width: 2; } .look:focus-visible .spot { stroke: var(--hand); stroke-width: 3; }
	.at { fill: var(--ink); stroke: var(--paper); stroke-width: 2; }
	.knob { pointer-events: auto; cursor: nwse-resize; touch-action: none; outline: none; }
	.hit { fill: transparent; } .halo { fill: var(--hand); opacity: 0; } .knob:hover .halo, .knob:focus-visible .halo, .held .halo { opacity: 0.22; }
	.dot { fill: var(--hand); stroke: var(--paper); stroke-width: 2; }
	.grip { fill: none; stroke: var(--paper); stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
	@media (max-width: 640px) { text { font-size: 12px; } }
</style>
