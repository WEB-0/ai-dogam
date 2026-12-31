<script lang="ts">
	/*
	  한 순간의 높낮이. 위로 갈수록 높은 소리, 오른쪽으로 길수록 센 소리. 색의 진하기는 Spectrogram 과 같다.
	  함께 쓰는 법은 picture.ts 머리말에 있다. Spectrogram 의 오른쪽에 height 와 bottom 을 같게 두면 세로축이 맞는다.
	    <Spectrum v={levels} top={4000} label="창 안의 높낮이" height={300} />
	  v        0…top Hz 를 고르게 나눈 자리의 level. 첫 값이 0 Hz, 마지막 값이 top
	  max      오른쪽 끝의 값. level 이 1을 넘는 소리는 크게 준다 (기본 1.06)
	  children(s) 위에 겹쳐 그릴 것 (s.x level, s.y Hz). Handle 을 넣을 수 있다
	*/
	import type { Snippet } from 'svelte';
	import { fit, theme, ticks, type Scale, type Tone } from '#kit';
	import { frame, inks, shade } from './picture';
	interface Props { v: ArrayLike<number>; top: number; label: string; max?: number; height?: number; bottom?: number; tone?: Tone; children?: Snippet<[Scale]> }
	let { v, top, label, max = 1.06, height = 300, bottom = 42, tone = 'model', children }: Props = $props();
	let width = $state(0), cv = $state<HTMLCanvasElement>();
	const W = $derived(width || 200);
	const s = $derived(frame(W, height, [0, max], [0, top], { l: 1, r: 1, t: 1, b: bottom }, theme.c));

	$effect(() => {
		if (!cv || !width) return;
		const g = fit(cv, W, height), n = v.length - 1, ink = inks(s.c, tone), H = s.b - s.t, d = 0.5, per = (n * d) / H;
		g.fillStyle = s.c.rule;
		for (const t of ticks(0, top, 4)) if (t && t < top) g.fillRect(s.l, Math.round(s.y(t)) - 0.5, s.r - s.l, 1);
		g.beginPath(); g.moveTo(s.l, s.b);
		for (let y = 0; y < H; y += d) {
			const c = ((H - y - d / 2) / H) * n, i = Math.min(n - 1, Math.floor(c));
			let q = v[i] + (v[i + 1] - v[i]) * (c - i);
			for (let k = Math.ceil(c - per / 2); k <= c + per / 2 && k <= n; k++) if (v[k] > q) q = v[k];
			const w = Math.min(max, q) * s.ux, [r, e, b] = ink[shade(q)];
			g.fillStyle = `rgb(${r},${e},${b})`; g.fillRect(s.l, s.t + y, w, d + 0.1);
		}
	});
</script>

<div bind:clientWidth={width} style:height="{height}px">
	<canvas bind:this={cv} style:width="{W}px" style:height="{height}px" aria-hidden="true"></canvas>
	<svg viewBox="0 0 {W} {height}" width={W} {height} role="img" aria-label={label}>
		<rect class="edge" x={s.l} y={s.t} width={s.r - s.l} height={s.b - s.t} />
		{#if bottom >= 18}<text x={s.r} y={s.b + 17} text-anchor="end">셀수록 길다</text>{/if}
		{@render children?.(s)}
	</svg>
</div>

<style>
	div { position: relative; min-width: 0; user-select: none; -webkit-user-select: none; }
	canvas, svg { position: absolute; inset: 0; max-width: none; }
	svg { overflow: visible; }
	.edge { fill: none; stroke: var(--rule2); stroke-width: 1; }
	text { font-size: 13px; fill: var(--ink3); }
	@media (max-width: 640px) { text { font-size: 12px; } }
</style>
