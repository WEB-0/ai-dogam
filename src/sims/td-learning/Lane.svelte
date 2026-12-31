<script lang="ts">
	/* 한 줄 길과 그 위의 그래프. 칸마다 지금 적힌 값(파랑), 진짜 값(초록), 방금 고친 일을 그린다. */
	import { fmt, Plot, type Tone } from '#kit';
	import Room from '../../worlds/room/Room.svelte';
	import { CELLS, LINE, off, type Fix } from './algo';
	interface Props {
		name: string; sub: string; tone: Tone; label: string;
		V: number[]; T: number[];
		/** 지난 여러 판의 값 */
		past: number[][];
		fixes: Fix[];
		robot: number;
		/** 고칠 때까지 기억해 둔 칸 */
		seen?: readonly number[];
		maxHeight: number;
	}
	let { name, sub, tone, label, V, T, past, fixes, robot, seen = [], maxHeight }: Props = $props();
	const all = [0, ...CELLS, LINE.cols - 1];
	const kind = (f: Fix) => (!f.real ? 'guess' : f.toward > 0 ? 'win' : 'lose');
</script>

<section>
	<h3><i style:background="var(--{tone})"></i>{name} <small>{sub}</small><span>평균 <b class="num k-err">{fmt(off(V, T), 1)}</b>점 틀림</span></h3>
	<Plot x={[-0.5, LINE.cols - 0.5]} y={[-112, 112]} axes="y" grid xticks={[]} yticks={[-100, -50, 0, 50, 100]} {label} {maxHeight}>
		{#snippet children(s)}
			{const w = $derived(Math.min(17, s.ux * 0.3))}
			{#each past as P, j (j)}{#each CELLS as i (i)}<line class="past" x1={s.x(i) - w} x2={s.x(i) + w} y1={s.y(P[i])} y2={s.y(P[i])} />{/each}{/each}
			<path class="true" d={all.map((i, k) => `${k ? 'L' : 'M'}${s.x(i)} ${s.y(T[i])}`).join('')} />
			{#each CELLS as i (i)}<line class="gap" x1={s.x(i)} x2={s.x(i)} y1={s.y(V[i])} y2={s.y(T[i])} />{/each}
			{#if fixes.length}
				<path class={['carry', kind(fixes[0])]} d="M{s.x(fixes[0].src)} {s.y(fixes[0].toward)}H{s.x(fixes.reduce((m, f) => (Math.abs(f.cell - f.src) > Math.abs(m - f.src) ? f.cell : m), fixes[0].cell))}" />
				{#each fixes as f (f.cell)}
					<path class={['pull', kind(f)]} d="M{s.x(f.cell)} {s.y(f.toward)}V{s.y(f.to)}" />
					<line class="move" x1={s.x(f.cell)} x2={s.x(f.cell)} y1={s.y(f.from)} y2={s.y(f.to)} />
					<circle class="old" cx={s.x(f.cell)} cy={s.y(f.from)} r="5" />
					<circle class={['aim', kind(f)]} cx={s.x(f.cell)} cy={s.y(f.toward)} r="6" />
				{/each}
			{/if}
			<circle class="win" cx={s.x(LINE.cols - 1)} cy={s.y(100)} r="6" /><circle class="lose" cx={s.x(0)} cy={s.y(-100)} r="6" />
			{#each CELLS as i (i)}<circle class="dot" cx={s.x(i)} cy={s.y(V[i])} r="7" />{/each}
		{/snippet}
	</Plot>
	<div class="strip">
		<Room room={LINE} {label} value={(i) => V[i]} {robot} hot={(i) => fixes.some((f) => f.cell === i)} maxHeight={64}>
			{#snippet children(s)}{#each seen as i (i)}{#if i !== robot}<circle class="foot" cx={s.cx(i)} cy={s.cell * 0.86} r="3" />{/if}{/each}{/snippet}
		</Room>
	</div>
</section>

<style>
	section { min-width: 0; }
	h3 { font-family: var(--sans); font-weight: 650; font-size: 17px; line-height: 1.4; display: flex; align-items: center; gap: 7px; }
	h3 i { width: 14px; height: 4px; border-radius: 2px; flex: none; }
	h3 small { font-size: 14px; font-weight: 500; color: var(--ink2); }
	h3 span { margin-left: auto; padding-right: 12px; font-size: 15px; font-weight: 500; letter-spacing: 0; color: var(--ink2); white-space: nowrap; }
	@media (max-width: 679px) { h3 { gap: 5px; } h3 span { padding-right: 0; font-size: 14px; } }
	.strip { padding: 4px 12px 0 46px; }
	line, path, circle { pointer-events: none; }
	.past { stroke: var(--model); stroke-width: 2; opacity: 0.2; }
	.true { fill: none; stroke: var(--good); stroke-width: 2.5; }
	.gap { stroke: var(--err); stroke-width: 2; }
	.dot { fill: var(--model); stroke: var(--paper); stroke-width: 2; }
	.old { fill: var(--paper); stroke: var(--model); stroke-width: 1.5; }
	.move { stroke: var(--model); stroke-width: 5; }
	.carry, .pull { fill: none; stroke-width: 1.5; stroke-dasharray: 4 4; }
	.carry.guess, .pull.guess, .aim.guess { stroke: var(--model); }
	.carry.win, .pull.win, .aim.win { stroke: var(--good); }
	.carry.lose, .pull.lose, .aim.lose { stroke: var(--err); }
	.aim { fill: var(--paper); stroke-width: 2.5; }
	circle.win { fill: var(--good); } circle.lose { fill: var(--err); }
	circle.aim { fill: var(--paper); }
	.foot { fill: var(--ink2); }
</style>
