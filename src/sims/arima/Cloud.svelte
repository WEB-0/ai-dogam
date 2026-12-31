<script lang="ts">
	/* 가로에 어제, 세로에 오늘을 놓은 점 그림. 파란 선의 기울기가 오늘까지 남는 몫이고, 점에서 선까지가 덜고 남은 만큼이다. */
	import { alpha, int, mark, Plot, type Scale } from '#kit';
	interface Props {
		/** 어제 것과 오늘 것 */ x: readonly number[]; y: readonly number[];
		slope: number;
		/** 가운데에서 끝까지의 값 */ lim: number;
		/** 마지막 날의 값. 여기서 선을 읽어 내일을 말한다 */ last: number;
		label: string; height: number;
	}
	let { x, y, slope, lim, last, label, height }: Props = $props();
	const next = $derived(slope * last);

	function draw(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c;
		g.save();
		g.beginPath(); g.rect(0, 0, s.w, s.h); g.clip();
		g.strokeStyle = c.rule2; g.lineWidth = 1;
		g.beginPath(); g.moveTo(0, s.y(0)); g.lineTo(s.w, s.y(0)); g.moveTo(s.x(0), 0); g.lineTo(s.x(0), s.h); g.stroke();
		g.strokeStyle = alpha(c.err, 0.45); g.lineWidth = 1.5; g.beginPath();
		x.forEach((v, i) => { g.moveTo(s.x(v), s.y(y[i])); g.lineTo(s.x(v), s.y(slope * v)); });
		g.stroke();
		g.strokeStyle = c.model; g.lineWidth = 2.2; g.beginPath(); g.moveTo(s.x(-lim), s.y(-lim * slope)); g.lineTo(s.x(lim), s.y(lim * slope)); g.stroke();
		x.forEach((v, i) => mark(g, s.x(v), s.y(y[i]), 3.6, c.ink, c.paper));
		g.strokeStyle = c.model; g.lineWidth = 1.5; g.setLineDash([3, 4]); g.beginPath(); g.moveTo(s.x(last), s.y(0)); g.lineTo(s.x(last), s.y(next)); g.stroke(); g.setLineDash([]);
		mark(g, s.x(last), s.y(next), 5.5, c.model, c.paper);
		g.restore();
	}
</script>

<Plot x={[-lim, lim]} y={[-lim, lim]} axes={false} aspect={0.01} maxHeight={height} {label} {draw}>
	{#snippet children(s)}
		<!-- 선이 글자를 지나가지 않게, 선이 내려가는 기울기면 가로줄 위에 적는다 -->
		<text x={s.w - 2} y={s.y(0) + (slope < 0 ? -6 : 15)} text-anchor="end">어제 +{int(lim)}</text>
		<text x={s.x(0) + 5} y="12">오늘 +{int(lim)}</text>
		<text class="next" x={s.x(last) + (last > lim * 0.55 ? -9 : 9)} y={s.y(next) + (next > 0 ? -7 : 16)} text-anchor={last > lim * 0.55 ? 'end' : 'start'}>예측</text>
	{/snippet}
</Plot>

<style>
	text { font-size: 12px; fill: var(--ink3); paint-order: stroke; stroke: var(--paper); stroke-width: 3px; font-variant-numeric: tabular-nums; }
	.next { font-size: 13px; font-weight: 600; fill: var(--model-ink); }
</style>
