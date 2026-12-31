<script lang="ts">
	/* 시험하는 점의 간격(주황 막대)과 이웃들의 간격(가는 막대)를 같은 눈금에 놓고 견준다.
	   점선은 이웃들의 평균이고, 주황 막대는 그 길이마다 끊어 놓아서 몇 배인지 셀 수 있다. */
	import { fmt, ticks } from '#kit';
	interface Row { name: string; /** 내 간격 */ r: number; /** 이웃들의 간격. 가까운 차례 */ each: readonly number[] }
	interface Props { rows: readonly Row[]; /** 지금까지 견준 이웃의 수 */ shown: number; k: number; label: string }
	let { rows, shown, k, label }: Props = $props();
	let width = $state(0);
	const W = $derived(width || 290), BLOCK = 182, THIN = 92, H = $derived(BLOCK * rows.length + 40);
	const top = $derived(Math.max(8, ...rows.flatMap((q) => [q.r, ...q.each])) * 1.02), px = $derived((W - 34) / top);
	const marks = $derived(ticks(0, top, 4).filter((v) => v <= top));
	const th = $derived(THIN / k), gap = $derived(th > 5 ? 1.8 : th > 3 ? 1 : 0.5);
	/* 이웃마다 몇 배인지 구해 평균한 것. 내 간격을 이 값으로 나누면 이웃들의 평균 자리다 */
	const seen = $derived(rows.map((q) => { const o = q.each.slice(0, shown), times = o.reduce((s, v) => s + q.r / v, 0) / (o.length || 1); return { ...q, o, times, mid: times ? q.r / times : 0 }; }));
	const cuts = (q: { r: number; mid: number }) => { const v: number[] = []; if (q.mid) for (let m = q.mid; m < q.r - 0.02 * top; m += q.mid) v.push(m); return v; };
</script>

<div class="around" bind:clientWidth={width}>
	<svg width={W} height={H} viewBox="0 0 {W} {H}" role="img" aria-label={label}>
		{#each marks as v (v)}
			<line class="grid" x1={v * px} x2={v * px} y1="22" y2={H - 34} />
			<text class="tick" x={v * px} y={H - 18} text-anchor={v ? 'middle' : 'start'}>{v}</text>
		{/each}
		<text class="tick" x={W} y={H - 2} text-anchor="end">간격 (1℃나 1,000회가 1)</text>
		{#each seen as q, b (q.name)}
			{const y = $derived(b * BLOCK)}
			<text x="0" y={y + 15}><tspan class="who">{q.name}</tspan><tspan class="cap">의 간격</tspan></text>
			{#if shown}<text class="big" x={W} y={y + 16} text-anchor="end">이웃의 {fmt(q.times, 1)}배</text>{/if}
			<rect class="me" x="0" y={y + 24} width={q.r * px} height="20" />
			{#each cuts(q) as m (m)}<line class="cut" x1={m * px} x2={m * px} y1={y + 23} y2={y + 45} />{/each}
			<text class="val" x={q.r * px + 6} y={y + 39}>{fmt(q.r, 1)}</text>
			<text class="cap" x="0" y={y + 64}>이웃 {k}일의 간격</text>
			{#if !shown}<text class="tick" x="0" y={y + 88}>아직 재지 않았습니다</text>{/if}
			{#each q.o as v, j (j)}<rect class={{ day: true, now: j === shown - 1 && shown < k }} x="0" y={y + 72 + j * th} width={v * px} height={th - gap} />{/each}
			{#if shown}<line class="mid" x1={q.mid * px} x2={q.mid * px} y1={y + 70} y2={y + 73 + THIN} />{/if}
		{/each}
	</svg>
</div>

<style>
	.around { width: 100%; min-width: 0; }
	svg { display: block; overflow: visible; }
	.grid { stroke: var(--rule); stroke-width: 1; }
	.tick { font-size: 13px; fill: var(--ink3); }
	.cap { font-size: 14px; fill: var(--ink2); }
	.who { font-size: 17px; font-weight: 700; fill: var(--hand-ink); }
	.big { font-size: 17px; font-weight: 700; fill: var(--ink); font-variant-numeric: tabular-nums; }
	.val { font-size: 14px; font-weight: 650; fill: var(--ink); paint-order: stroke; stroke: var(--paper); stroke-width: 4px; stroke-linejoin: round; }
	.me { fill: var(--hand); }
	.cut { stroke: var(--paper); stroke-width: 2.5; }
	.day { fill: var(--ink2); }
	.day.now { fill: var(--ink); }
	.mid { stroke: var(--ink); stroke-width: 1.5; stroke-dasharray: 4 3; }
</style>
