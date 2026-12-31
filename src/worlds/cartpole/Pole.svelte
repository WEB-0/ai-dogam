<script lang="ts">
	/* 수레와 막대 그림. 독자가 미는 중이면 수레를 끌거나 화살표 키를 누르고, 배운 수레가 달리는 중이면 누른 쪽으로 막대를 툭 친다.
	   쓰는 법은 ride.svelte.ts 머리말에 있다. 수레 0.5 m, 막대 1 m, 눈금 0.5 m. 점선은 넘어진 것으로 치는 12도. */
	import { onDestroy } from 'svelte';
	import { fmt, openSvg } from '#kit';
	import { DEG, TIP } from './physics';
	import type { Ride } from './ride.svelte';
	interface Props { ride: Ride; label: string; /** 그림의 높이와, 휴대전화에서의 높이 */ height?: number; small?: number; /** 누가 미는지. 예: ‘신경망’ */ who?: string }
	let { ride, label, height = 262, small = 236, who = '배운 수레' }: Props = $props();
	let width = $state(0), tall = $state(0), pad = $state<SVGRectElement>();
	onDestroy(() => ride.run.pause());

	const W = $derived(width || 372), H = $derived(tall || height), K = $derived(Math.min(W / 3, (H - 92) / 1.36)), G = $derived(H - 40);
	/* 쓰러지는 막대의 끝이 그림 밖으로 나가면 그만큼 옆으로 따라간다 */
	const eye = $derived.by(() => { const half = W / 2 / K - 0.05, end = ride.s[0] + Math.sin(ride.s[2]); return Math.max(end - half, Math.min(end + half, ride.eye)); });
	const x = $derived(W / 2 + (ride.s[0] - eye) * K), top = $derived(G - 0.33 * K);
	const marks = $derived.by(() => { const half = W / 2 / K, a = Math.ceil((eye - half) * 2), b = Math.floor((eye + half) * 2); return Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => (a + i) / 2); });
	const tip = $derived({ x: x + Math.sin(ride.s[2]) * K, y: top - Math.cos(ride.s[2]) * K });
	const lean = $derived(Math.round(ride.calm[2] * DEG));
	const arrow = (x0: number, y: number, d: number) => { const s = Math.sign(d), x1 = x0 + d; return `M${x0} ${y}H${x1 - s * 7}M${x1} ${y}l${-s * 9} -6v12z`; };
	const waiting = $derived(ride.mine && !ride.run.playing);

	const at = (e: PointerEvent) => { const b = pad!.getBoundingClientRect(); return (((e.clientX - b.left) / b.width) * W - W / 2) / K; };
	let held = false, finger: { x: number; y: number } | null = null;
	function grab(e: PointerEvent) { held = true; pad!.setPointerCapture(e.pointerId); pad!.focus({ preventScroll: true }); ride.press(at(e)); }
	/* 그림을 위아래로 쓸어 쪽을 내리는 손가락은 치거나 미는 것으로 보지 않는다. 배운 수레는 같은 자리에서 뗄 때 치고, 내가 미는 수레는 옆으로 끌기 시작할 때 잡는다 */
	function down(e: PointerEvent) { if (e.button) return; if (e.pointerType === 'touch') finger = { x: e.clientX, y: e.clientY }; else grab(e); }
	function move(e: PointerEvent) { if (!held && finger && ride.mine && Math.abs(e.clientX - finger.x) > 5) grab(e); if (held) ride.drag(at(e)); }
	function up(e: PointerEvent) { if (!held && finger && !ride.mine && e.type === 'pointerup' && Math.hypot(e.clientX - finger.x, e.clientY - finger.y) < 10) grab(e); finger = null; held = false; ride.release(); }
	/* 다른 조작(슬라이더 따위)을 쓰는 중이 아니면 어디에 있든 화살표 키가 수레로 간다 */
	const side = (e: KeyboardEvent) => (e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0);
	const away = (t: EventTarget | null) => t !== pad && t instanceof Element && !!t.closest('input, select, textarea, [role="slider"], [contenteditable]');
	let pressed = 0;
	function key(e: KeyboardEvent) { const d = side(e); if (!d || e.ctrlKey || e.metaKey || e.altKey || away(e.target)) return; e.preventDefault(); if (e.repeat) return; pressed = d; ride.key(d); }
	function lift(e: KeyboardEvent) { if (side(e) === pressed && pressed) { pressed = 0; ride.key(0); } }
</script>

<svelte:window onkeydown={key} onkeyup={lift} onblur={() => { pressed = 0; ride.key(0); }} />

<div class="pole" bind:clientWidth={width} bind:clientHeight={tall} style:--tall="{height}px" style:--small="{small}px">
	<svg viewBox="0 0 {W} {H}" role="img" aria-label={label}>
		<path class="road" d="M0 {G}H{W}" />
		{#each marks as m (m)}<path class="road" d="M{W / 2 + (m - eye) * K} {G}v{Number.isInteger(m) ? 8 : 5}" />{/each}
		{#each [-1, 1] as d (d)}<path class="edge" d="M{x} {top}l{d * Math.sin(TIP) * 1.12 * K} {-Math.cos(TIP) * 1.12 * K}" />{/each}
		<text class="note" x={x + Math.sin(TIP) * 1.16 * K + 3} y={top - Math.cos(TIP) * 1.1 * K + 4}>12°</text>
		{#if Math.abs(ride.push) > 0.12}
			<path class={['push', ride.mine ? 'hand' : ride.push < 0 ? 'left' : 'right']} d={arrow(x + Math.sign(ride.push) * (0.25 * K + 4), G - 0.22 * K, ride.push * 46 + Math.sign(ride.push) * 8)} />
		{/if}
		<rect class="cart" x={x - 0.25 * K} y={G - 0.33 * K} width={0.5 * K} height={0.21 * K} rx="2" />
		{#each [-0.15, 0.15] as d (d)}
			<g transform="translate({x + d * K} {G - 0.07 * K}) rotate({(ride.s[0] / 0.07) * DEG})"><circle class="wheel" r={0.07 * K} /><path class="spoke" d="M{-0.045 * K} 0H{0.045 * K}" /></g>
		{/each}
		<path class={{ stick: true, down: ride.down }} d="M{x} {top}L{tip.x} {tip.y}" />
		<circle class="axis" cx={x} cy={top} r="3.5" />
		{#if ride.mine}<circle class="grip" cx={x} cy={G - 0.225 * K} r="8" />{/if}
		{#if ride.hit}
			{const d = $derived(Math.sign(ride.hit.dw))}
			<path class={['push', ride.hit.hand ? 'hand' : 'wind']} d={arrow(tip.x - d * 48, tip.y + 8, d * 40)} />
			<text class="note strong" x={tip.x - d * 54} y={tip.y + 13} text-anchor={d > 0 ? 'end' : 'start'}>{ride.hit.hand ? '툭' : '바람'}</text>
		{/if}
		<rect bind:this={pad} class={{ pad: true, grab: ride.mine }} width={W} height={H} role="slider" tabindex="0" {@attach openSvg}
			aria-label={ride.mine ? '수레 밀기. 왼쪽, 오른쪽 화살표 키' : '막대 툭 치기. 왼쪽, 오른쪽 화살표 키'} aria-valuenow={lean} aria-valuemin={-90} aria-valuemax={90} aria-valuetext={ride.down ? '넘어졌음' : `${lean < 0 ? '왼쪽으로' : '오른쪽으로'} ${Math.abs(lean)}도 기욺`}
			onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up} />
	</svg>
	<p class="hint">
		{#if ride.mine}{#if ride.down}<b>{fmt(ride.time, 1)}초</b> 만에 넘어졌습니다. 다시 밀면 새로 시작합니다.{:else if waiting}수레를 잡고 좌우로 <span class="keys">끌거나 ← → 키를 눌러</span><span class="bare">끌어</span> 막대를 세워 보세요.{/if}
		{:else if ride.replaying}{ride.quick > 1.5 ? '긴 판이라 빨리 감아 보여 줍니다.' : '한 판을 달립니다.'}
		{:else if ride.down}{who}: <b>{fmt(ride.time, 1)}초</b> 만에 넘어졌습니다.{:else}왼쪽이나 오른쪽을 누르면<span class="keys">(← → 키)</span> 막대를 그쪽으로 툭 칩니다.{/if}
	</p>
	<p class="time">버틴 시간 <b class="num">{fmt(ride.time, 1)}</b>초</p>
</div>

<style>
	.pole { position: relative; height: var(--tall); border: 1px solid var(--rule); }
	@media (max-width: 679px) { .pole { height: var(--small); } }
	svg { display: block; width: 100%; height: 100%; }
	.road { stroke: var(--ink3); stroke-width: 1.5; fill: none; }
	.edge { stroke: var(--ink3); stroke-width: 1.5; stroke-dasharray: 4 5; fill: none; }
	.note { font-size: 13px; fill: var(--ink2); }
	.strong { font-weight: 650; fill: var(--ink); }
	.cart { fill: var(--ink2); }
	.wheel { fill: var(--ink); stroke: var(--paper); stroke-width: 1.5; }
	.spoke { stroke: var(--paper); stroke-width: 1.5; }
	.stick { stroke: var(--ink); stroke-width: 8; stroke-linecap: round; fill: none; }
	.stick.down { stroke: var(--err); }
	.axis { fill: var(--paper); }
	.grip { fill: var(--paper); stroke: var(--hand); stroke-width: 3; }
	.push { stroke-width: 4; fill: none; }
	.left { stroke: var(--model); fill: var(--model); }
	.right { stroke: var(--err); fill: var(--err); }
	.hand { stroke: var(--hand); fill: var(--hand); }
	.wind { stroke: var(--ink2); fill: var(--ink2); }
	.pad { fill: transparent; outline: none; touch-action: pan-y; cursor: pointer; }
	.pad.grab { cursor: grab; }
	.pad:focus-visible { stroke: var(--hand); stroke-width: 3; }
	p { position: absolute; left: 0; right: 0; margin: 0; pointer-events: none; }
	.hint { top: 7px; padding: 0 10px; font-size: 14px; line-height: 1.45; color: var(--ink2); }
	/* 키보드가 없는 화면에서는 화살표 키 이야기를 하지 않는다 */
	.bare { display: none; }
	@media (hover: none) and (pointer: coarse) { .keys { display: none; } .bare { display: inline; } }
	.time { bottom: 4px; text-align: center; font-size: 15px; line-height: 1.4; }
	.time b { font-size: 18px; }
</style>
