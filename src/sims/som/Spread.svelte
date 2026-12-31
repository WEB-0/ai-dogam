<script lang="ts">
	/* 글씨 400장을 점으로 찍은 평면과 그 위에 놓인 그물. 아무 데나 누르면 그 자리를 알려 준다. */
	import { alpha, mark, Plot, screen, type Scale } from '#kit';
	import { APART, EDGES, NODES, together } from './algo.ts';
	import { INK, SHEETS } from './data.ts';

	interface Props {
		/** 그물코의 자리 [x0, y0, x1, y1, …] */
		W: Float64Array;
		/** 줄끼리 엇갈린 곳의 수. 많을수록 줄을 옅게 그려 밑의 점이 보이게 한다 */
		cross: number;
		label: string;
		/** 방금 본 글씨의 번호, 이긴 그물코, 그때의 범위 */
		last?: { seen: number; win: number; range: number };
		/** 누른 자리 */
		spot?: { x: number; y: number } | null;
		onpress: (p: { x: number; y: number }) => void;
	}
	let { W, cross, label, last, spot, onpress }: Props = $props();
	const BOX: [number, number] = [0.9, 13.9];

	function draw(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, X = (j: number) => s.x(W[2 * j]), Y = (j: number) => s.y(W[2 * j + 1]), r = s.h < 300 ? 2.5 : s.w < 380 ? 3 : 3.4, haze = Math.min(1, cross / 1500);
		for (let i = 0; i < SHEETS.n; i++) mark(g, s.x(INK[2 * i]), s.y(INK[2 * i + 1]), r - 0.4, c.ink3, c.paper);
		g.strokeStyle = alpha(c.model, 1 - 0.55 * haze); g.lineWidth = 1.7 - 0.5 * haze; g.lineJoin = 'round'; g.beginPath();
		for (const [a, b] of EDGES) { g.moveTo(X(a), Y(a)); g.lineTo(X(b), Y(b)); }
		g.stroke();
		for (let j = 0; j < NODES; j++) mark(g, X(j), Y(j), r + (last ? 3.4 * together(APART[last.win * NODES + j], last.range) : 0), c.model, c.paper);
		if (last) {
			const x = s.x(INK[2 * last.seen]), y = s.y(INK[2 * last.seen + 1]);
			g.strokeStyle = c.paper; g.lineWidth = 6; g.beginPath(); g.arc(x, y, 9, 0, 7); g.stroke();
			g.strokeStyle = c.ink; g.lineWidth = 2.5; g.stroke();
		}
		if (spot) {
			const x = s.x(spot.x), y = s.y(spot.y);
			g.strokeStyle = c.paper; g.lineWidth = 6; g.beginPath(); g.arc(x, y, 11, 0, 7); g.stroke();
			g.strokeStyle = c.hand; g.lineWidth = 3; g.stroke();
		}
	}
</script>

<!-- 손을 뗄 때 누른 것으로 친다. 휴대전화에서 그림 위를 쓸어 쪽을 넘겨도 그물이 끌려가지 않는다 -->
<Plot x={BOX} y={BOX} square axes={false} aspect={1} maxHeight={screen.wide ? 420 : 264} {label} {draw} onpress={() => {}} onrelease={(p, e) => { if (e.type === 'pointerup') onpress(p); }} cursor="pointer">
	{#snippet children(s)}
		<path class="axis" d="M{s.l} {s.t}V{s.b}H{s.r}" />
		<text class="name" x={s.l + 8} y={s.t + 14}>↑ 아래쪽 잉크</text>
		<text class="name" x={s.r - 2} y={s.b - 9} text-anchor="end">위쪽 잉크 →</text>
	{/snippet}
</Plot>

<style>
	.axis { fill: none; stroke: var(--rule2); stroke-width: 1.5; }
	.name { font-size: 13px; fill: var(--ink2); }
</style>
