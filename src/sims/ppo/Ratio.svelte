<script lang="ts">
	/* 방금 판의 걸음마다, 민 쪽의 확률이 그 판을 달릴 때의 몇 배가 되었는지 찍은 그림. 가로는 확률 곡선(Chance.svelte)과 똑같은 ‘0.1초 뒤의 기울기’라 위아래로 놓으면 자리가 맞는다.
	   점은 모두 1배에서 시작해 그 판을 되풀이해 배울 때마다 벌어진다. 초록 점이 칭찬, 먹색 빈 점이 꾸중이고 클수록 크게 받은 것이다(Chance 와 같다). 아직 판을 달리는 중이라 칭찬도 꾸중도 없으면(d 없음) 회색 점이다. 위로 벗어난 점은 위 끝에 세모로 찍는다.
	   rival 을 주면 같은 판을 다르게 배웠을 때의 배수를 그 색의 작은 점으로 함께 찍는다.
	   두 주황 선 사이가 묶는 폭 1−ε…1+ε 이고, 그 밖의 회색 자리에서는 더 밀지 않는다. 주황 점을 위아래로 끌거나 화살표 키로 폭을 고른다. 맨 위는 ‘묶지 않음’이다 */
	import { Handle, Plot, alpha, fmt, type Scale, type Tone } from '#kit';
	import { KNOTS } from '../../worlds/cartpole/curve';
	import type { Ride } from '../../worlds/cartpole/ride.svelte';
	import { WIDTHS } from './algo';
	interface Props { u?: ArrayLike<number>; /** 걸음마다의 배수 */ r?: ArrayLike<number>; /** 칭찬(+)과 꾸중(−) */ d?: ArrayLike<number>; rival?: { r: ArrayLike<number>; tone: Tone }; shown?: number; /** 고른 폭의 번호 */ wide: number; onpick: (k: number) => void; ride: Ride; label: string; height?: number; small?: number }
	let { u, r, d, rival, shown = Infinity, wide, onpick, ride, label, height = 262, small = 190 }: Props = $props();
	let width = $state(0);
	const R = 15, TOP = 2.4, AT = 13.7, inside = (v: number) => Math.max(-R, Math.min(R, v)), edge = (k: number) => Math.min(TOP, 1 + WIDTHS[k]);
	const eps = $derived(WIDTHS[wide]), free = $derived(eps === Infinity);
	const most = $derived.by(() => { let m = 1e-9; if (d) for (let k = 0; k < d.length; k++) m = Math.max(m, Math.abs(d[k])); return m; });

	const over = $derived.by(() => { if (r) for (let k = 0; k < r.length; k++) if (r[k] > TOP) return true; return false; });

	function draw(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, flat = (y: number, tone: string, w: number) => { g.strokeStyle = tone; g.lineWidth = w; g.beginPath(); g.moveTo(s.l, s.y(y)); g.lineTo(s.r, s.y(y)); g.stroke(); };
		if (!free) { g.fillStyle = c.paper2; g.fillRect(s.l, s.t, s.r - s.l, s.y(1 + eps) - s.t); g.fillRect(s.l, s.y(1 - eps), s.r - s.l, s.b - s.y(1 - eps)); }
		flat(1, c.ink3, 1);
		if (!free) { flat(1 + eps, c.hand, 1.6); if (eps < 1) flat(1 - eps, c.hand, 1.6); }
		if (!u || !r) return;
		if (rival) { g.fillStyle = alpha(c[rival.tone], 0.8); for (let k = 0; k < u.length; k++) { const x = s.x(inside(u[k])), q = rival.r[k]; g.beginPath(); if (q > TOP) { g.moveTo(x, s.t + 1); g.lineTo(x + 2.6, s.t + 6); g.lineTo(x - 2.6, s.t + 6); } else g.arc(x, s.y(q), u.length > 160 ? 1.4 : 2.4, 0, 7); g.fill(); } }
		const m = Math.min(u.length, shown), base = u.length > 160 ? 2.3 : 3.6;
		g.lineWidth = u.length > 160 ? 1.2 : 1.6;
		for (let k = 0; k < m; k++) {
			const x = s.x(inside(u[k])), out = r[k] > TOP, y = out ? s.t + 6 : s.y(r[k]), a = d ? base * (0.6 + 0.8 * Math.sqrt(Math.abs(d[k]) / most)) : base * 0.8;
			g.beginPath();
			if (out) { g.moveTo(x, y - 1.5 * a); g.lineTo(x + 1.3 * a, y + a); g.lineTo(x - 1.3 * a, y + a); g.closePath(); } else g.arc(x, y, a, 0, 7);
			if (d && d[k] < 0) { g.fillStyle = c.paper; g.fill(); g.strokeStyle = c.ink; g.stroke(); } else { g.fillStyle = d ? c.good : c.ink3; g.fill(); }
		}
	}
	function pick(y: number) { let k = 0; WIDTHS.forEach((_, i) => { if (Math.abs(edge(i) - y) < Math.abs(edge(k) - y)) k = i; }); if (k !== wide) onpick(k); }
	/* 폭은 정해 둔 것 가운데서 고르므로, 화살표 키는 다음 폭으로 한 칸씩 옮긴다 */
	function key(e: KeyboardEvent) {
		const go = e.key === 'ArrowUp' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowDown' || e.key === 'ArrowLeft' ? -1 : 0;
		if (!go) return;
		e.preventDefault(); e.stopPropagation();
		const k = Math.max(0, Math.min(WIDTHS.length - 1, wide + go)); if (k !== wide) onpick(k);
	}
</script>

<div bind:clientWidth={width}>
	<Plot x={[-R, R]} y={[-0.08, TOP]} xticks={[...KNOTS]} yticks={[0, 1, 2]} fx={(v) => `${v < 0 ? '−' : ''}${Math.abs(v)}°`} fy={(v) => `${v}배`} ylabel="민 쪽의 확률이 이 판을 달릴 때의 몇 배인가{over ? ` (▲ ${TOP}배 넘음)` : ''}" xlabel="0.1초 뒤의 기울기" aspect={1.2} maxHeight={width && width < 460 ? small : height} {label} {draw}>
		{#snippet children(s)}
			<path class="wire" d="M{s.x(inside(ride.soon))} {s.t}V{s.b}" />
			<g aria-hidden="true">
				{#if s.y(1 + eps) - s.t > 44}<text class="zone" x={s.r - 6} y={s.t + 17}>여기서는 칭찬해도 더 올리지 않음</text>{/if}
				{#if s.b - s.y(1 - eps) > 38}<text class="zone" x={s.r - 6} y={s.b - 7}>여기서는 꾸중해도 더 내리지 않음</text>{/if}
				{#if eps > 0.12 && eps < 1}<text class="edge" x={s.r - 6} y={s.y(1 - eps) + 17}>{fmt(1 - eps, 1)}배</text>{/if}
				<text class="edge" x={s.x(AT) - 14} y={free ? s.t + 17 : s.y(1 + eps) - 7}>{free ? '묶지 않음' : `${fmt(1 + eps, eps < 0.1 ? 2 : 1)}배`}</text>
			</g>
			<g role="presentation" onkeydowncapture={key}><Handle {s} x={AT} y={edge(wide)} axis="y" by={[1, TOP]} label="묶는 폭의 위쪽 끝" onmove={(p) => pick(p.y)} /></g>
		{/snippet}
	</Plot>
</div>

<style>
	.wire { stroke: var(--ink); stroke-width: 1; stroke-dasharray: 2 3; }
	/* 점과 겹쳐도 읽히도록 글자 둘레를 바탕색으로 두른다 */
	text { text-anchor: end; paint-order: stroke; stroke: var(--paper2); stroke-width: 4px; stroke-linejoin: round; }
	.zone { font-size: 13px; fill: var(--ink2); }
	.edge { font-size: 14px; font-weight: 600; fill: var(--hand-ink); stroke: var(--paper); }
</style>
