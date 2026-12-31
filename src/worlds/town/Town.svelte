<script lang="ts">
	/* 칸 지도. 벽과 진흙을 칠하고, 출발점과 도착점을 끌어 옮긴다. 찾는 과정은 snap 으로 받는다. */
	import { alpha, Board, Handle, theme } from '#kit';
	import { MUD, ROAD, WALL, type Snapshot, type Town } from './search';

	interface Props {
		town: Town;
		snap: Snapshot;
		/** 칸에 적을 숫자 */
		cellText?: (i: number) => string | undefined;
		brush: number;
		onedit: (t: Town) => void;
		label: string;
		/** 견주어 볼 다른 길 */
		ghost?: readonly number[];
	}
	let { town, snap, cellText, brush, onedit, label, ghost }: Props = $props();
	const at = (r: number, c: number) => r * town.cols + c;

	function fill(r: number, c: number) {
		const i = at(r, c), k = theme.c;
		if (town.cell[i] === WALL) return k.ink2;
		if (snap.mark[i] === 2) return alpha(k.model, 0.26);
		if (snap.mark[i] === 1) return alpha(k.model, 0.09);
		return undefined;
	}
	let tool = $state(0);
	function paint(r: number, c: number, first: boolean) {
		const i = at(r, c);
		if (i === town.start || i === town.goal) return;
		if (first) tool = town.cell[i] === brush ? ROAD : brush;
		if (town.cell[i] === tool) return;
		const cell = town.cell.slice(); cell[i] = tool;
		onedit({ ...town, cell });
	}
	function put(which: 'start' | 'goal', p: { x: number; y: number }) {
		const i = at(p.y, p.x);
		if (i === town.start || i === town.goal || town.cell[i] === WALL) return;
		onedit({ ...town, [which]: i });
	}
	const onpath = $derived(new Set(snap.path ?? []));
	const line = (p: readonly number[], s: { cx: (c: number) => number; cy: (r: number) => number }) => p.map((i, k) => `${k ? 'L' : 'M'}${s.cx(i % town.cols)} ${s.cy(Math.floor(i / town.cols))}`).join('');
	/* 휴대전화처럼 칸이 좁을 때 칸보다 넓은 숫자는 적지 않는다. 옆 칸과 겹쳐서 읽을 수 없다 */
	let wide = $state(0);
	const fits = (t?: string) => (t && wide && t.length * 6.4 > wide / town.cols ? undefined : t);
	const name = (i: number) => (town.cell[i] === WALL ? '벽' : town.cell[i] === MUD ? '진흙길' : '길');
</script>

<div bind:clientWidth={wide}>
<Board rows={town.rows} cols={town.cols} {label} {fill} text={(r, c) => (onpath.has(at(r, c)) ? undefined : fits(cellText?.(at(r, c))))} onpaint={paint} cellText={(r, c) => name(at(r, c))}>
	{#snippet children(s)}
		<defs><pattern id="mud" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" x2="0" y1="0" y2="7" /></pattern></defs>
		{#each town.cell as k, i (i)}{#if k === MUD}<rect class="mud" x={(i % town.cols) * s.cell} y={Math.floor(i / town.cols) * s.cell} width={s.cell} height={s.cell} />{/if}{/each}
		{#each snap.mark as m, i (i)}{#if m === 1}<rect class="open" x={(i % town.cols) * s.cell + 1.5} y={Math.floor(i / town.cols) * s.cell + 1.5} width={s.cell - 3} height={s.cell - 3} />{/if}{/each}
		{#if snap.now >= 0 && !snap.path}<rect class="now" x={(snap.now % town.cols) * s.cell + 1} y={Math.floor(snap.now / town.cols) * s.cell + 1} width={s.cell - 2} height={s.cell - 2} />{/if}
		{#if ghost}<path class="ghost" d={line(ghost, s)} />{/if}
		{#if snap.path}<path class="under" d={line(snap.path, s)} /><path class="path" d={line(snap.path, s)} />{/if}
		<Handle {s} x={town.goal % town.cols} y={Math.floor(town.goal / town.cols)} r={Math.max(8, s.cell * 0.34)} label="도착점" tone="good" onmove={(p) => put('goal', p)} />
		<Handle {s} x={town.start % town.cols} y={Math.floor(town.start / town.cols)} r={Math.max(8, s.cell * 0.34)} label="출발점" tone="ink" onmove={(p) => put('start', p)} />
	{/snippet}
</Board>
</div>

<style>
	.mud { fill: url(#mud); pointer-events: none; }
	pattern line { stroke: var(--ink3); stroke-width: 1.6; opacity: 0.55; }
	.open { fill: none; stroke: var(--model); stroke-width: 1.5; stroke-dasharray: 3 2; pointer-events: none; }
	.now { fill: none; stroke: var(--model); stroke-width: 3; pointer-events: none; }
	.path, .under, .ghost { fill: none; stroke-linejoin: round; stroke-linecap: round; pointer-events: none; }
	.path { stroke: var(--model); stroke-width: 5; }
	.under { stroke: var(--paper); stroke-width: 9; }
	.ghost { stroke: var(--ink); stroke-width: 2; stroke-dasharray: 2 6; }
</style>
