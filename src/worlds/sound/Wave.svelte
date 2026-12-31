<script lang="ts">
	/*
	  물결 그림. 가로는 시간(초), 위아래는 소리의 값. 함께 쓰는 법은 picture.ts 머리말에 있다.
	    <Wave {x} label="두 음이 섞인 물결" height={84} left={44} />
	  x          소리(-1…1). 1초에 rate 개
	  from, to   보일 구간(초). 짧게 주면 크게 본 물결이 된다. 없으면 처음부터 끝까지
	  amp        위아래 끝의 값 (기본 1)
	  tone       자료는 먹색(ink), 모델이 만든 소리는 파랑(model)
	  left       왼쪽 여백(px). 아래에 둘 Spectrogram 과 같게 주면 시간축이 맞는다
	  children(s) 위에 겹쳐 그릴 것 (s.x 초, s.y 값)
	*/
	import type { Snippet } from 'svelte';
	import { theme, type Scale, type Tone } from '#kit';
	import { RATE } from './dsp';
	import { frame, trace } from './picture';
	interface Props { x: ArrayLike<number>; label: string; rate?: number; from?: number; to?: number; amp?: number; height?: number; left?: number; right?: number; tone?: Tone; children?: Snippet<[Scale]> }
	let { x, label, rate = RATE, from = 0, to, amp = 1, height = 84, left = 0, right = 1, tone = 'ink', children }: Props = $props();
	let width = $state(0);
	const W = $derived(width || 600);
	const s = $derived(frame(W, height, [from, to ?? x.length / rate], [-amp, amp], { l: left, r: right, t: 1, b: 1 }, theme.c));
	const line = $derived(trace(x, rate, s));
</script>

<div bind:clientWidth={width} style:height="{height}px">
	<svg viewBox="0 0 {W} {height}" width={W} {height} role="img" aria-label={label}>
		<line x1={s.l} x2={s.r} y1={s.y(0)} y2={s.y(0)} />
		{#if width}<path class={{ solid: line.solid }} d={line.d} style:--k="var(--{tone})" />{/if}
		{@render children?.(s)}
	</svg>
</div>

<style>
	div { position: relative; min-width: 0; user-select: none; -webkit-user-select: none; }
	svg { position: absolute; inset: 0; max-width: none; overflow: visible; }
	line { stroke: var(--rule2); stroke-width: 1; }
	path { fill: none; stroke: var(--k); stroke-width: 1.75; stroke-linejoin: round; }
	/* 촘촘한 물결은 면이 되므로 조금 옅게 칠해 위에 겹친 것이 보이게 한다 */
	.solid { fill: var(--k); fill-opacity: 0.62; stroke-width: 0.8; stroke-opacity: 0.62; }
</style>
