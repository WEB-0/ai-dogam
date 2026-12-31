<script lang="ts">
	/*
	  넣은 그림 → 좁은 가운데 → 되살린 그림. 139·140·141번이 이 짜임을 함께 쓰고 가운데만 바꾼다.

	    <Flow {img} {out} onwrite={(v) => (img = v)} gate={0.3}>
	      {#snippet before()}<b>원래 글씨</b>{/snippet}
	      {#snippet name()}<b>가운데 숫자 2개</b>{/snippet}
	      {#snippet after()}<b>되살린 글씨</b>{/snippet}
	      {#snippet children({ w, h, upright })}<Dials … {w} {h} {upright} />{/snippet}
	    </Flow>

	  왼쪽 그림에는 독자가 바로 쓴다(onwrite). against 를 주면 그 그림과 짙기가 절반 넘게 다른 칸을 자홍색으로 칠한다.
	  gate 는 통로의 폭(0…1). 넓은 화면에서는 왼쪽에서 오른쪽으로 흐르고 통로의 높이가 줄어든다. 좁은 화면(560px 아래)에서는 두 그림을 나란히 놓고
	  통로를 그 밑에 두며 너비가 줄어든다. 그때 upright 가 참이고, 가운데에는 w×h(px) 안에 그린다. low 는 그 높이, least 는 그때 통로의 가장 좁은 너비(px).
	*/
	import type { Snippet } from 'svelte';
	import { clamp, Pixels, rgb, theme } from '#kit';
	import Pad from '../digits/Pad.svelte';
	import { SIDE } from '../digits/brush.ts';
	interface Props {
		img: Float32Array;
		out: ArrayLike<number>;
		onwrite: (v: Float32Array) => void;
		gate: number;
		against?: ArrayLike<number>;
		low?: number;
		least?: number;
		before: Snippet; name: Snippet; after: Snippet;
		children: Snippet<[{ w: number; h: number; upright: boolean }]>;
	}
	let { img, out, onwrite, gate, against, low = 104, least = 0, before, name, after, children }: Props = $props();

	let W = $state(828);
	const upright = $derived(W < 560);
	const P = $derived(upright ? Math.floor((W - 14) / 2) : Math.min(244, Math.round(W * 0.29)));
	/* 통로가 놓이는 자리. 좁은 화면에서는 위쪽 42px 에 이름표를 두고, 그 밑 16px 사이에 좁아진다 */
	const LIP = 42;
	const M = $derived(upright ? W : W - 2 * P), mouth = $derived(upright ? LIP + 16 : Math.round(M * 0.19)), H = $derived(upright ? low + mouth : P);
	const w = $derived(Math.round(upright ? Math.min(W * 0.97, Math.max(W * gate, least)) : M - 2 * mouth)), h = $derived(Math.round(upright ? low : P * gate));
	const x = $derived((M - w) / 2), y = $derived(upright ? mouth : (H - h) / 2);
	const walls = $derived(upright ? [`M0 0V${LIP}L${x} ${y}V${H}H${x + w}V${y}L${M} ${LIP}V0`] : [`M0 0L${x} ${y}H${x + w}L${M} 0`, `M0 ${H}L${x} ${y + h}H${x + w}L${M} ${H}`]);
	const inside = $derived(upright ? walls[0] + 'Z' : `M0 0L${x} ${y}H${x + w}L${M} 0V${H}L${x + w} ${y + h}H${x}L0 ${H}Z`);

	const paint = $derived.by(() => {
		const c = theme.c, paper = rgb(c.paper), blue = rgb(c.model), red = rgb(c.err), o = new Float32Array(SIDE * SIDE * 3);
		for (let i = 0; i < SIDE * SIDE; i++) {
			const far = against && Math.abs(against[i] - out[i]) > 0.5, t = far ? 1 : clamp(out[i], 0, 1), q = far ? red : blue;
			for (let j = 0; j < 3; j++) o[i * 3 + j] = (paper[j] + (q[j] - paper[j]) * t) / 255;
		}
		return o;
	});
</script>

<div class={['flow', { upright }]} style:--p="{P}px" bind:clientWidth={W}>
	<p class="a">{@render before()}</p>
	<div class="in"><Pad bind:value={() => img, onwrite} size={P} tools={false} label="원래 그림을 쓰는 칸" /></div>
	<div class="mid" style:height="{H}px">
		<svg width={M} height={H} aria-hidden="true"><path class="inside" d={inside} />{#each walls as d (d)}<path class="wall" {d} />{/each}</svg>
		<div class="name">{@render name()}</div>
		<div class="hold" style:left="{x}px" style:top="{y}px" style:width="{w}px" style:height="{h}px">{@render children({ w, h, upright })}</div>
	</div>
	<p class="b">{@render after()}</p>
	<div class="out"><Pixels data={paint} w={SIDE} h={SIDE} mode="rgb" label="되살린 그림" size={P} /></div>
</div>

<style>
	.flow { display: grid; grid-template: 'a . b' auto 'in mid out' auto / var(--p) minmax(0, 1fr) var(--p); row-gap: 6px; }
	.upright p { align-items: center; min-height: 34px; }
	.flow.upright { grid-template: 'a b' auto 'in out' auto 'mid mid' auto / var(--p) var(--p); justify-content: space-between; }
	p, .name { margin: 0; font-size: 14px; line-height: 1.5; color: var(--ink2); }
	p { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; min-width: 0; }
	.a { grid-area: a; } .b { grid-area: b; } .in { grid-area: in; } .out { grid-area: out; }
	.mid { grid-area: mid; position: relative; min-width: 0; }
	.upright .mid { margin-top: -6px; }
	.mid > svg { position: absolute; inset: 0; display: block; }
	.inside { fill: var(--paper2); }
	.wall { fill: none; stroke: var(--rule2); stroke-width: 1.5; stroke-linejoin: round; }
	.name { position: absolute; left: 0; right: 0; bottom: 100%; margin-bottom: 6px; text-align: center; }
	.upright .name { bottom: auto; top: 4px; margin: 0; display: flex; align-items: center; justify-content: center; gap: 6px; min-height: 34px; }
	.hold { position: absolute; }
</style>
