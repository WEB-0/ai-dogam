<script lang="ts">
	/*
	  에너지 언덕을 옆에서 본 그림. levels 는 칸이 하나 바뀔 때마다의 에너지, t 는 지금까지 바뀐 횟수, low 는 맨 아래에 놓을 에너지다.
	  공이 지금 그림의 자리, 주황 점이 독자가 넣은 그림의 자리다. 바닥에 닿으면 골짜기에 이름(end)을 적는다.
	  votes 를 주면 칸 하나가 받은 표를 언덕 위 빈 곳에 막대로 보인다.
	*/
	import { int } from '#kit';
	interface Props { levels: readonly number[]; t: number; low: number; w: number; h: number; end: string; votes: { on: number; off: number } | null }
	let { levels, t, low, w, h, end, votes }: Props = $props();

	const BALL = 8, L = 16, T = 24;
	const n = $derived(levels.length - 1), R = $derived(w - 34), B = $derived(h - 30), high = $derived(Math.max(0, levels[0]));
	const x = (k: number) => (n ? L + ((R - L) * k) / n : R);
	const y = (e: number) => T + ((B - T) * (high - e)) / (high - low);
	const pts = $derived(levels.map((e, k) => `${x(k).toFixed(1)} ${y(e).toFixed(1)}`));
	const top = $derived(`M0 ${y(levels[0]).toFixed(1)}L${pts.join('L')}L${w} ${y(levels[n]).toFixed(1)}`);
	const bar = (v: number) => (votes ? (100 * v) / Math.max(1, votes.on + votes.off) : 0);
</script>

<div class="slope" style:height="{h}px">
	<svg width={w} height={h} role="img" aria-label="에너지 언덕. 넣은 그림은 {int(levels[0])}, 지금 그림은 {int(levels[t])}">
		<path class="hill" d="{top}V{h}H0Z" />
		<path class="edge" d={top} />
		{#if t > 0}<path class="trail" d="M{pts.slice(0, t + 1).join('L')}" /><circle class="from" cx={x(0)} cy={y(levels[0])} r="5" />{/if}
		<circle class="ball" r={BALL} style:transform="translate({x(t).toFixed(1)}px,{(y(levels[t]) - BALL).toFixed(1)}px)" />
		{#if t === n}<text x={w - 7} y={h - 9} text-anchor="end">{end}</text>{/if}
	</svg>
	{#if votes}
		<dl>
			<dt>켜라</dt><dd><span class="on" style:width="{bar(votes.on)}%"></span></dd><dd class="num">{votes.on}</dd>
			<dt>끄라</dt><dd><span class="off" style:width="{bar(votes.off)}%"></span></dd><dd class="num">{votes.off}</dd>
		</dl>
	{/if}
</div>

<style>
	.slope { position: relative; }
	svg { display: block; overflow: visible; }
	.hill { fill: var(--paper2); }
	.edge { fill: none; stroke: var(--rule2); stroke-width: 1.5; stroke-linejoin: round; }
	.trail { fill: none; stroke: var(--model); stroke-width: 2.5; stroke-linejoin: round; stroke-linecap: round; }
	.from { fill: var(--hand); stroke: var(--paper); stroke-width: 1.5; }
	.ball { fill: var(--model); stroke: var(--paper); stroke-width: 1.5; transition: transform 0.09s linear; }
	text { font-size: 15px; font-weight: 650; fill: var(--ink); }
	dl { position: absolute; top: 0; right: 0; width: min(190px, 74%); display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 2px 7px; margin: 0; padding: 2px 0 4px 8px; background: var(--paper); font-size: 13px; line-height: 1.5; }
	dt, dd { margin: 0; }
	dd { display: flex; }
	dd span { height: 11px; border-radius: 1px; }
	.on { background: var(--model); }
	.off { background: var(--err); }
	.num { justify-content: flex-end; min-width: 25px; font-weight: 650; }
</style>
