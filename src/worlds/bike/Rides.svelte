<script lang="ts">
	/* 기온(가로)과 하루 대여 수(세로)를 찍은 그림. 자전거 다섯 편이 함께 쓴다.
	     <Rides {days} {rest} {under} {over} label="…">{#snippet children(s)}<Handle {s} … />{/snippet}</Rides>
	   그리는 차례는 rest(옅은 점) → under(선, 어긋남) → days(또렷한 점) → over → children(끌 수 있는 점과 글자, SVG). */
	import type { Snippet } from 'svelte';
	import { alpha, mark, Plot, tickText, type Scale, type Tone } from '#kit';
	import { COUNT, TEMP, type Ride } from './days.ts';

	type Draw = (g: CanvasRenderingContext2D, s: Scale) => void;
	interface Props {
		/** 또렷하게 찍을 날들 */
		days?: readonly Ride[];
		/** 뒤에 옅게 깔 날들 */
		rest?: readonly Ride[];
		/** days 의 점 색. 날마다 다르게 하려면 look */
		tone?: Tone; r?: number;
		look?: (i: number) => { tone?: Tone; hide?: boolean; r?: number } | undefined;
		under?: Draw; over?: Draw; children?: Snippet<[Scale]>;
		label: string;
		xr?: [number, number]; yr?: [number, number]; xlabel?: string; ylabel?: string; yticks?: number[];
		/** 그림을 눌렀을 때. 그 자리의 기온과 대여 수를 준다 */
		onpress?: (p: { x: number; y: number }) => void;
		aspect?: number; maxHeight?: number;
	}
	let { days = [], rest = [], tone = 'ink', r = 5, look, under, over, children, label, xr = TEMP, yr = COUNT, xlabel = '하루 평균 기온 (℃)', ylabel = '하루 대여 수 (회)', yticks, onpress, aspect = 1.3, maxHeight = 390 }: Props = $props();

	function draw(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, small = s.w < 460 ? 0.86 : 1, seen = (d: Ride) => d.count >= s.yd[0] && d.count <= s.yd[1] && d.temp >= s.xd[0] && d.temp <= s.xd[1];
		g.strokeStyle = c.rule; g.lineWidth = 1;
		if (s.yd[0] < 0) { g.beginPath(); g.moveTo(s.l, s.y(0)); g.lineTo(s.r, s.y(0)); g.stroke(); }
		g.fillStyle = alpha(c.ink3, 0.34);
		for (const d of rest) if (seen(d)) { g.beginPath(); g.arc(s.x(d.temp), s.y(d.count), 2.6 * small, 0, 7); g.fill(); }
		under?.(g, s);
		days.forEach((d, i) => { const v = look?.(i); if (!v?.hide && seen(d)) mark(g, s.x(d.temp), s.y(d.count), (v?.r ?? r) * small, c[v?.tone ?? tone], c.paper); });
		over?.(g, s);
	}
</script>

<Plot x={xr} y={yr} {xlabel} {ylabel} {yticks} {onpress} fy={(v) => (Math.abs(v) >= 1000 ? tickText(v, 10000) : String(v).replace('-', '−'))} {label} {aspect} {maxHeight} {draw} {children} />
