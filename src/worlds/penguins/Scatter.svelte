<script lang="ts">
	/* 펭귄 산점도. 가로와 세로에 놓을 특징을 고르면 종마다 다른 색과 모양으로 찍는다.
	     <Scatter x={BILL} y={DEPTH} {under} {over}>{#snippet children(s)}<Newcomer {s} … />{/snippet}</Scatter>
	   그리는 차례는 under(색칠한 바탕) → 점 → over(강조) → children(끌 수 있는 손잡이와 글자, SVG). */
	import type { Snippet } from 'svelte';
	import { mark, Plot, type Scale, type Tone } from '#kit';
	import { axisName, PENGUINS, SP_MARK, SP_TONE, type Feature, type PenguinRow } from './penguins.ts';

	type Draw = (g: CanvasRenderingContext2D, s: Scale) => void;
	/** 점 하나를 다르게 그리고 싶을 때. hide 는 아예 그리지 않는다 */
	interface Look { tone?: Tone; faint?: boolean; hide?: boolean; ring?: Tone; r?: number }
	interface Props {
		x: Feature; y: Feature;
		/** 찍을 펭귄. 없으면 342마리 모두 */
		rows?: readonly PenguinRow[];
		/** 점 반지름 */
		r?: number;
		under?: Draw; over?: Draw; children?: Snippet<[Scale]>;
		look?: (i: number, p: PenguinRow) => Look | undefined;
		label?: string;
		/** 그림의 범위. 없으면 특징마다 정해 둔 범위 */
		xr?: [number, number]; yr?: [number, number];
		aspect?: number; maxHeight?: number;
		/** 가로와 세로의 1을 같은 길이로 그린다. 거리나 직각이 뜻을 지닐 때 */
		square?: boolean;
		onpress?: (p: { x: number; y: number }, e: PointerEvent) => void;
		ondrag?: (p: { x: number; y: number }, e: PointerEvent) => void;
		onrelease?: (p: { x: number; y: number }, e: PointerEvent) => void;
		cursor?: string;
	}
	let { x, y, rows = PENGUINS, r = 4.5, under, over, children, look, label, xr, yr, aspect, maxHeight = 400, square, onpress, ondrag, onrelease, cursor }: Props = $props();

	function draw(g: CanvasRenderingContext2D, s: Scale) {
		under?.(g, s);
		const small = s.w < 460 ? 0.82 : 1;
		rows.forEach((p, i) => {
			const v = look?.(i, p);
			if (v?.hide) return;
			const px = s.x(p[x.at]), py = s.y(p[y.at]);
			if (px < s.l - 2 || px > s.r + 2 || py < s.t - 2 || py > s.b + 2) return;
			const q = (v?.r ?? r) * small;
			if (v?.faint) g.globalAlpha = 0.22;
			mark(g, px, py, q, s.c[v?.tone ?? SP_TONE[p[0]]], s.c.paper, SP_MARK[p[0]]);
			g.globalAlpha = 1;
			if (v?.ring) { g.strokeStyle = s.c[v.ring]; g.lineWidth = 2; g.beginPath(); g.arc(px, py, q + 3.5, 0, 7); g.stroke(); }
		});
		over?.(g, s);
	}
</script>

<Plot x={xr ?? x.range} y={yr ?? y.range} xlabel={axisName(x)} ylabel={axisName(y)} label={label ?? `펭귄의 ${x.name}와 ${y.name}를 찍은 그림`} {aspect} {maxHeight} {square} {draw} {children} {onpress} {ondrag} {onrelease} {cursor} />
