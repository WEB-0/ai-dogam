<script lang="ts">
	/* 잡음을 키우며 쓴 글을 넷으로 갈라 센 그래프. 쌓은 두께가 비율이고, 주황 선이 지금 잡음이다 */
	import { KINDS } from './algo';
	interface Props { loud: number; steps: readonly number[]; runs: readonly number[]; panels: readonly { name: string; counts: readonly (readonly number[])[] }[]; label: string }
	let { loud, steps, runs, panels, label }: Props = $props();
	let width = $state(0);
	const W = $derived(width || 380), L = 42, R = 12, H = 108, STEP = 142, TOP = 24, end = $derived(steps[steps.length - 1]);
	const x = (v: number) => L + (v / end) * (W - L - R), base = (j: number) => TOP + j * STEP + H, y = (j: number, v: number) => base(j) - v * H;
	const areas = $derived(panels.map((p, j) => KINDS.map((kind, k) => {
		const upto = (i: number, m: number) => p.counts[i].slice(0, m).reduce((a, b) => a + b, 0) / runs[i];
		const up = steps.map((v, i) => `${x(v).toFixed(1)} ${y(j, upto(i, k + 1)).toFixed(1)}`), down = steps.map((v, i) => `${x(v).toFixed(1)} ${y(j, upto(i, k)).toFixed(1)}`).reverse();
		return { kind, d: `M${up.join('L')}L${down.join('L')}Z` };
	})));
	const HEIGHT = $derived(TOP + (panels.length - 1) * STEP + H + 40);
	const NAMES = { right: '맞음', word: '다른 낱말', broken: '깨진 글', none: '빈 글' };
</script>

<ul>{#each KINDS as k (k)}<li><i class={k}></i>{NAMES[k]}</li>{/each}</ul>
<div bind:clientWidth={width} style:height="{HEIGHT}px">
	<svg viewBox="0 0 {W} {HEIGHT}" width={W} height={HEIGHT} role="img" aria-label={label}>
		{#each panels as p, j (p.name)}
			<text class="name" x={L} y={base(j) - H - 8}>{p.name}</text>
			{#each areas[j] as a (a.kind)}<path class={a.kind} d={a.d} />{/each}
			<rect x={L} y={base(j) - H} width={W - L - R} height={H} />
			{#each [0, 0.5, 1] as v (v)}<text x={L - 6} y={y(j, v) + 4.5} text-anchor="end">{100 * v}%</text>{/each}
			<line x1={x(loud)} x2={x(loud)} y1={base(j) - H} y2={base(j)} />
		{/each}
		{#each [0, 1, 2, 3] as v (v)}<text x={x(v)} y={base(panels.length - 1) + 17} text-anchor="middle">{v}</text>{/each}
		<text class="axis" x={W - R} y={base(panels.length - 1) + 35} text-anchor="end">잡음 (말소리의 몇 배)</text>
	</svg>
</div>

<style>
	div { position: relative; min-width: 0; }
	svg { position: absolute; inset: 0; max-width: none; overflow: visible; }
	ul { display: flex; flex-wrap: wrap; gap: 4px 14px; margin: 0 0 8px; padding: 0; list-style: none; font-size: 13px; line-height: 1.4; }
	li { display: flex; align-items: center; gap: 6px; margin: 0; }
	li i { width: 13px; height: 13px; border: 1px solid var(--rule2); }
	i.right { background: color-mix(in srgb, var(--good) 38%, var(--paper)); } path.right { fill: color-mix(in srgb, var(--good) 38%, var(--paper)); }
	i.word { background: var(--err); } path.word { fill: var(--err); }
	i.broken { background: var(--ink3); } path.broken { fill: var(--ink3); }
	i.none { background: var(--paper2); } path.none { fill: var(--paper2); }
	rect { fill: none; stroke: var(--rule2); stroke-width: 1; }
	line { stroke: var(--hand); stroke-width: 2.5; }
	text { font-size: 13px; fill: var(--ink3); font-variant-numeric: tabular-nums; }
	.name { font-size: 14px; font-weight: 600; fill: var(--ink); } .axis { font-weight: 500; fill: var(--ink2); }
</style>
