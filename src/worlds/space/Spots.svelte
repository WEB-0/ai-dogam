<script lang="ts">
	/* 위에서 내려다본 지도. 가운데는 모형(아래쪽이 집 앞), 둘레의 점은 사진을 찍은 자리, 주황 점은 지금 보는 자리다. 가운데에 가까운 점일수록 높은 데서 찍었다.
	   주황 점을 끌면 카메라가 둘레를 돈다. to 를 주면 거기까지 빛줄기를 긋는다 (모형의 x, y).
	     <Spots bind:pose spots={spots(8)} to={{ x: 0.1, y: -0.3 }} /> */
	import { openSvg } from '#kit';
	import { side, wrap, type Pose } from './camera.ts';
	import { photo } from './scene.ts';
	import Picture from './Picture.svelte';
	interface Props { pose: Pose; spots: readonly Pose[]; to?: { x: number; y: number } | null; onmove?: () => void }
	let { pose = $bindable(), spots, to = null, onmove }: Props = $props();

	const M = 66, DISC = 27, far = (el: number) => 58 - 0.36 * (el - 10);
	const at = (p: Pose): [number, number] => { const a = (p.az * Math.PI) / 180; return [M + far(p.el) * Math.sin(a), M + far(p.el) * Math.cos(a)]; };
	const me = $derived(at(pose));
	/* 카메라가 보는 폭: 모형의 양옆에 닿는 두 선 */
	const cone = $derived.by(() => { const dx = M - me[0], dy = M - me[1], d = Math.hypot(dx, dy), a = Math.atan2(dy, dx), b = Math.asin(DISC / d), l = Math.sqrt(d * d - DISC * DISC); return `M${me[0]} ${me[1]}L${me[0] + l * Math.cos(a - b)} ${me[1] + l * Math.sin(a - b)}L${me[0] + l * Math.cos(a + b)} ${me[1] + l * Math.sin(a + b)}Z`; });
	let top = $state.raw<ReturnType<typeof photo> | null>(null);
	$effect(() => { top = photo({ az: 0, el: 90 }, 80, 64, 2); });

	let held = $state(false);
	function turn(az: number) { onmove?.(); pose = { az: wrap(az), el: pose.el }; }
	function move(e: PointerEvent) { if (!held) return; const b = (e.currentTarget as SVGElement).ownerSVGElement!.getBoundingClientRect(); turn((Math.atan2(e.clientX - b.left - b.width / 2, e.clientY - b.top - b.height / 2) * 180) / Math.PI); }
	function key(e: KeyboardEvent) { const d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key]; if (!d) return; e.preventDefault(); turn(pose.az + d * (e.shiftKey ? 15 : 5)); }
</script>

<div class="map">
	<div class="top"><Picture data={top?.data ?? null} w={80} h={64} label="위에서 내려다본 모형" /></div>
	<svg viewBox="0 0 132 132" role="img" aria-label="사진을 찍은 자리 {spots.length}곳과 지금 보는 자리">
		<circle class="orbit" cx={M} cy={M} r={far(pose.el)} />
		<path class="cone" d={cone} />
		{#if to}<line class="ray" x1={me[0]} y1={me[1]} x2={M + to.x * DISC} y2={M - to.y * DISC} />{/if}
		{#each spots as p, i (i)}{const q = $derived(at(p))}<circle class="shot" cx={q[0]} cy={q[1]} r="3.4" />{/each}
		<g {@attach openSvg} class={{ held }} data-grab role="slider" tabindex="0" aria-label="지금 보는 자리" aria-valuemin="0" aria-valuemax="360" aria-valuenow={Math.round(pose.az)} aria-valuetext="{side(pose.az)} {Math.round(pose.az)}°" transform="translate({me[0]} {me[1]})"
			onpointerdown={(e) => { held = true; e.currentTarget.setPointerCapture(e.pointerId); e.preventDefault(); e.currentTarget.focus({ preventScroll: true }); }} onpointermove={move} onpointerup={() => (held = false)} onpointercancel={() => (held = false)} onkeydown={key}>
			<circle class="hit" r="20" /><circle class="me" r="7" />
		</g>
	</svg>
</div>

<style>
	.map { position: relative; aspect-ratio: 1; }
	.top { position: absolute; left: 20.8%; top: 26.6%; width: 58.4%; clip-path: circle(38.6% at 50% 50%); }
	svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
	.orbit { fill: none; stroke: var(--rule2); }
	.cone { fill: var(--hand); opacity: 0.16; }
	.ray { stroke: var(--hand); stroke-width: 2; }
	.shot { fill: var(--ink); stroke: var(--paper); stroke-width: 1.5; }
	.me { fill: var(--hand); stroke: var(--paper); stroke-width: 2; }
	.hit { fill: transparent; }
	g { cursor: grab; touch-action: none; outline: none; }
	.held { cursor: grabbing; }
	g:focus-visible .me { stroke: var(--ink); stroke-width: 3; }
</style>
