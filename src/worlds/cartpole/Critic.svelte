<script lang="ts">
	/* 짝이 내다본 시간(critic.ts)의 그림. 가로는 확률 곡선(Chance.svelte)과 똑같은 ‘0.1초 뒤의 기울기’라 위아래로 놓으면 자리가 맞는다. 높이는 거기서 앞으로 버틸 시간의 예상(0초–1초)이다.
	   막대를 민 뒤 검은 점이 언덕을 오르면 칭찬, 내려가면 꾸중이다.

	   <Critic v={shot.v} was={앞 판까지의 v} {ride} label="…" />
	   was 를 주면 고치기 전의 예상을 점선으로 그린다
	   onbend 를 주면 매듭마다 주황 점이 붙어 독자가 위아래로 끌 수 있다. (매듭 번호, 초)를 돌려준다 */
	import { Handle, Plot, alpha, type Scale } from '#kit';
	import { foresee, FULL } from './critic';
	import { KNOTS } from './curve';
	import type { Ride } from './ride.svelte';
	interface Props { v: ArrayLike<number>; was?: ArrayLike<number>; ride?: Ride; onbend?: (k: number, sec: number) => void; label: string; /** 그림의 높이와, 휴대전화에서의 높이 */ height?: number; small?: number }
	let { v, was, ride, onbend, label, height = 220, small = 200 }: Props = $props();
	let width = $state(0);
	const R = 15, inside = (u: number) => Math.max(-R, Math.min(R, u));
	function draw(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, n = Math.ceil((s.r - s.l) / 3), at = Array.from({ length: n + 1 }, (_, i) => s.l + ((s.r - s.l) * i) / n);
		const line = (q: ArrayLike<number>) => { g.beginPath(); at.forEach((x, i) => { const y = Math.min(s.b - 1, s.y(foresee(q, s.ix(x)))); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); };
		line(v); g.lineTo(s.r, s.b); g.lineTo(s.l, s.b); g.closePath(); g.fillStyle = alpha(c.model, 0.12); g.fill();
		g.strokeStyle = c.ink3; g.lineWidth = 1; g.globalAlpha = 0.5; g.beginPath(); g.moveTo(s.x(0), s.t); g.lineTo(s.x(0), s.b); g.stroke(); g.globalAlpha = 1;
		if (was) { line(was); g.strokeStyle = c.ink2; g.lineWidth = 1.6; g.setLineDash([5, 4]); g.stroke(); g.setLineDash([]); }
		line(v); g.strokeStyle = c.model; g.lineWidth = 2.6; g.lineJoin = 'round'; g.stroke();
	}
	const now = $derived(ride ? { u: inside(ride.soon), v: foresee(v, ride.soon), down: ride.down } : null);
</script>

<div bind:clientWidth={width}>
	<Plot x={[-R, R]} y={[-0.08 * FULL, 1.15 * FULL]} xticks={[...KNOTS]} yticks={[0, FULL / 2, FULL]} fx={(u) => `${u < 0 ? '−' : ''}${Math.abs(u)}°`} fy={(q) => `${q}초`} grid ylabel="앞으로 버틸 시간의 예상 (끝없이 버티면 1초)" xlabel="0.1초 뒤의 기울기" aspect={1.2} maxHeight={width && width < 460 ? small : height} {label} {draw}>
		{#snippet children(s)}
			{#if now}
				<path class="wire" d="M{s.x(now.u)} {s.t}V{s.b}" />
				<circle class={{ now: true, down: now.down }} cx={s.x(now.u)} cy={s.y(now.v)} r="6.5" />
			{/if}
			{#if onbend}{#each KNOTS as u, k (u)}<Handle {s} x={u} y={v[k]} axis="y" by={[0, FULL]} label="{u < 0 ? '왼쪽' : u > 0 ? '오른쪽' : '똑바로'} {Math.abs(u)}도에서 앞으로 버틸 시간의 예상" onmove={(p) => onbend(k, p.y)} />{/each}{/if}
		{/snippet}
	</Plot>
</div>

<style>
	.wire { stroke: var(--ink); stroke-width: 1; stroke-dasharray: 2 3; }
	.now { fill: var(--ink); stroke: var(--paper); stroke-width: 2; }
	.now.down { fill: var(--err); }
</style>
