<script lang="ts">
	/*
	  스펙트로그램. 가로는 시간(초), 세로는 높낮이(Hz), 진할수록 센 소리. 함께 쓰는 법은 picture.ts 머리말에 있다.
	    <Spectrogram {...picture(x, { win: 512, top: 4000 })} sec={1} label="‘yes’의 스펙트로그램" height={300} left={44} />
	  S          S[세로줄][칸], 0…1. 칸은 아래에서 위로. picture 의 결과나 logMel 처럼 0…1 인 표
	  step       세로줄 사이의 간격(초). t번째 줄의 가운데가 t·step 초에 놓인다
	  sec        가로축의 끝(초). 없으면 step × 줄 수
	  top        세로축의 끝(Hz). 세로가 Hz 로 고르지 않은 표(멜)는 yticks 에 [자리 0…top, 글자]를 준다
	  smooth     false 면 칸의 모서리를 그대로 보인다
	  bottom     시간 눈금을 적을 아래 여백(px). 옆에 놓는 Spectrum 과 같게 준다
	  children(s) 위에 겹쳐 그릴 것 (s.x 초, s.y Hz)
	*/
	import type { Snippet } from 'svelte';
	import { fit, theme, ticks, tickText, type Scale, type Tone } from '#kit';
	import type { Frames } from './dsp';
	import { frame, inks, shade } from './picture';
	interface Props { S: Frames; step: number; top: number; label: string; ref?: number; sec?: number; yticks?: [number, string][]; height?: number; left?: number; right?: number; bottom?: number; tone?: Tone; smooth?: boolean; children?: Snippet<[Scale]> }
	let { S, step, top, label, sec, yticks, height = 300, left = 44, right = 1, bottom = 42, tone = 'model', smooth = true, children }: Props = $props();
	let width = $state(0), cv = $state<HTMLCanvasElement>();
	const W = $derived(width || 600), end = $derived(sec ?? S.length * step);
	const s = $derived(frame(W, height, [0, end], [0, top], { l: left, r: right, t: 1, b: bottom }, theme.c));
	const tx = $derived(ticks(0, end, s.r - s.l < 260 ? 2 : 5)), ty = $derived(ticks(0, top, 4));
	const ys = $derived(yticks ?? ty.map((v): [number, string] => [v, tickText(v, ty[1] - ty[0])]));

	$effect(() => {
		if (!cv || !width || !S.length) return;
		const g = fit(cv, W, height), n = S.length, rows = S[0].length, img = new ImageData(n, rows), px = img.data, ink = inks(s.c, tone);
		for (let t = 0; t < n; t++) for (let r = 0; r < rows; r++) { const c = ink[shade(S[t][r])], p = ((rows - 1 - r) * n + t) * 4; px[p] = c[0]; px[p + 1] = c[1]; px[p + 2] = c[2]; px[p + 3] = 255; }
		const sheet = document.createElement('canvas');
		sheet.width = n; sheet.height = rows; sheet.getContext('2d')!.putImageData(img, 0, 0);
		g.beginPath(); g.rect(s.l, s.t, s.r - s.l, s.b - s.t); g.clip();
		g.imageSmoothingEnabled = smooth;
		g.drawImage(sheet, s.x(-step / 2), s.t, n * step * s.ux, s.b - s.t);
	});
</script>

<div bind:clientWidth={width} style:height="{height}px">
	<canvas bind:this={cv} style:width="{W}px" style:height="{height}px" aria-hidden="true"></canvas>
	<svg viewBox="0 0 {W} {height}" width={W} {height} role="img" aria-label={label}>
		<rect class="edge" x={s.l} y={s.t} width={s.r - s.l} height={s.b - s.t} />
		{#if left}{#each ys as [v, name] (v)}<text x={s.l - 6} y={Math.min(s.b, s.y(v) + 4.5)} text-anchor="end">{name}</text>{/each}{/if}
		{#if bottom >= 18}{#each tx as v (v)}<text x={s.x(v)} y={s.b + 17} text-anchor={v === tx[tx.length - 1] && s.x(v) > W - 12 ? 'end' : v === 0 && !left ? 'start' : 'middle'}>{tickText(v, tx.length > 1 ? tx[1] - tx[0] : 1)}</text>{/each}{/if}
		{#if bottom >= 36}<text class="name" x={s.r} y={s.b + 36} text-anchor="end">시간 (초)</text>{/if}
		{@render children?.(s)}
	</svg>
</div>

<style>
	div { position: relative; min-width: 0; user-select: none; -webkit-user-select: none; }
	canvas, svg { position: absolute; inset: 0; max-width: none; }
	svg { overflow: visible; }
	.edge { fill: none; stroke: var(--rule2); stroke-width: 1; }
	text { font-size: 13px; fill: var(--ink3); font-variant-numeric: tabular-nums; }
	.name { font-weight: 500; fill: var(--ink2); }
	@media (max-width: 640px) { text { font-size: 12px; } }
</style>
