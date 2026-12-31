<script lang="ts">
	/* 막대의 기울기(가로)와 쓰러지는 빠르기(세로)를 놓은 지도. 배운 것을 색으로 칠하고, 지금 막대를 점으로, 지나온 길을 선으로 얹는다.
	   가로와 세로 모두 지도의 끝(기울기 12도, 빠르기 초당 150도)을 1로 본 −1…1 로 셈한다. 오른쪽과 위쪽이 ‘오른쪽으로’다. */
	import type { Snippet } from 'svelte';
	import { Plot, paintField, rgba, type Scale } from '#kit';
	import { DEG, TIP } from './physics';
	import type { Ride } from './ride.svelte';
	type Color = readonly [number, number, number, number];
	interface Props {
		label: string;
		/** 자리마다 칠할 색 [빨강, 초록, 파랑, 진하기 0–255]. null 이면 빗금(모르는 자리) */
		paint: (u: number, v: number) => Color | null;
		/** 칸으로 나눈 지도면 한 줄의 칸 수. 없으면 이어서 칠한다 */
		cells?: number;
		/** 작게 찍을 점들: 가로, 세로를 번갈아 늘어놓은 것 */
		dots?: ArrayLike<number>;
		ride?: Ride;
		/** 세로의 끝(초당 도) */
		wide?: number;
		/** 수레를 미는 데 지금 쓰고 있는 지도면 테두리를 굵게 */
		on?: boolean;
		maxHeight?: number;
		children?: Snippet<[Scale]>;
	}
	let { label, paint, cells, dots, ride, wide = 150, on = false, maxHeight = 420, children: over }: Props = $props();
	const NONE: Color = [0, 0, 0, 0];

	function draw(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c;
		if (cells) {
			const w = (s.r - s.l) / cells, h = (s.b - s.t) / cells;
			g.strokeStyle = c.rule2; g.lineWidth = 1;
			for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
				const p = paint((2 * i + 1) / cells - 1, (2 * j + 1) / cells - 1), x = s.l + i * w, y = s.b - (j + 1) * h;
				if (p) { g.fillStyle = `rgba(${p[0]},${p[1]},${p[2]},${p[3] / 255})`; g.fillRect(x, y, w + 0.3, h + 0.3); }
			}
			if (cells <= 16) { g.strokeStyle = c.paper; g.beginPath(); for (let i = 1; i < cells; i++) { g.moveTo(s.l + i * w, s.t); g.lineTo(s.l + i * w, s.b); g.moveTo(s.l, s.t + i * h); g.lineTo(s.r, s.t + i * h); } g.stroke(); }
			g.strokeStyle = c.rule2; g.beginPath();
			for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) if (!paint((2 * i + 1) / cells - 1, (2 * j + 1) / cells - 1)) {
				/* 빗금은 지도 전체에서 이어지게: x + y 가 7의 배수인 곳만 */
				const x0 = s.l + i * w, x1 = x0 + w, y0 = s.b - (j + 1) * h, y1 = y0 + h;
				for (let k = Math.ceil((x0 + y0) / 7) * 7; k < x1 + y1; k += 7) { const a = Math.max(x0, k - y1), b = Math.min(x1, k - y0); if (b > a) { g.moveTo(a, k - a); g.lineTo(b, k - b); } }
			}
			g.stroke();
		} else paintField(g, s, (x, y) => paint(x, y) ?? NONE, 5, true);
		g.strokeStyle = c.ink3; g.lineWidth = 1; g.globalAlpha = 0.55;
		g.beginPath(); g.moveTo(s.x(0), s.t); g.lineTo(s.x(0), s.b); g.moveTo(s.l, s.y(0)); g.lineTo(s.r, s.y(0)); g.stroke();
		g.globalAlpha = 1;
		if (dots) {
			const [r, q, b] = rgba(c.ink, 1), size = dots.length > 240 ? 1.8 : 2.6;
			g.fillStyle = `rgba(${r},${q},${b},0.62)`;
			for (let i = 0; i + 1 < dots.length; i += 2) if (Math.abs(dots[i]) <= 1 && Math.abs(dots[i + 1]) <= 1) g.fillRect(s.x(dots[i]) - size / 2, s.y(dots[i + 1]) - size / 2, size, size);
		}
	}
	const inside = (v: number) => Math.max(-1, Math.min(1, v));
	const at = $derived(ride ? { u: inside(ride.s[2] / TIP), v: inside((ride.s[3] * DEG) / wide) } : null);
	const path = $derived((s: Scale) => (ride?.trail ?? []).map(([a, w]) => `${s.x(inside(a / TIP)).toFixed(1)},${s.y(inside((w * DEG) / wide)).toFixed(1)}`).join(' '));
</script>

<div class={{ plane: true, on }}>
	<Plot x={[-1, 1]} y={[-1, 1]} axes={false} aspect={1} {maxHeight} {label} {draw}>
		{#snippet children(s)}
			<text x={s.x(0)} y={s.t + 15} text-anchor="middle">↑ 오른쪽으로 빠르게</text>
			<text x={s.x(0)} y={s.b - 6} text-anchor="middle">↓ 왼쪽으로 빠르게</text>
			{#if ride && at}
				<polyline class="halo" points={path(s)} /><polyline class="trail" points={path(s)} />
				<circle class={{ now: true, down: ride.down }} cx={s.x(at.u)} cy={s.y(at.v)} r="6" />
			{/if}
			{@render over?.(s)}
		{/snippet}
	</Plot>
	<p aria-hidden="true"><span>← 왼쪽으로</span><span>기울기</span><span>오른쪽으로 →</span></p>
</div>

<style>
	.plane { min-width: 0; }
	.plane > :global(:first-child) { outline: 1px solid var(--rule2); outline-offset: 0; }
	.plane.on > :global(:first-child) { outline: 2px solid var(--ink); }
	text { font-size: 12px; fill: var(--ink); stroke: var(--paper); stroke-width: 3px; paint-order: stroke; }
	polyline { fill: none; stroke-linejoin: round; }
	.halo { stroke: var(--paper); stroke-width: 4; }
	.trail { stroke: var(--ink); stroke-width: 1.8; }
	.now { fill: var(--ink); stroke: var(--paper); stroke-width: 2; }
	.now.down { fill: var(--err); }
	p { display: flex; justify-content: space-between; gap: 4px; margin: 3px 0 0; font-size: 12px; line-height: 1.35; color: var(--ink2); white-space: nowrap; }
	@media (max-width: 345px) { p { font-size: 11.5px; } p span:nth-child(2) { display: none; } }
</style>
