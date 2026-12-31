<script lang="ts">
	/* 작은 세 칸 잇기 판 하나. 가운데가 (0, 0) 인 g 로 그린다. 좁으면 칸 없이 색만 칠한 네모가 된다. */
	import type { Board, Known } from './algo';
	interface Props { board: Board; /** 방금 둔 칸 */ at: number; size: number; know: Known; focus?: boolean }
	let { board, at, size, know, focus = false }: Props = $props();
	const u = $derived(size / 3);
	const cx = (i: number) => ((i % 3) - 1) * u, cy = (i: number) => (Math.floor(i / 3) - 1) * u;
	const cross = (i: number) => { const r = u * 0.25, x = cx(i), y = cy(i); return `M${x - r} ${y - r}L${x + r} ${y + r}M${x + r} ${y - r}L${x - r} ${y + r}`; };
	const ring = (i: number) => { const r = u * 0.27, x = cx(i), y = cy(i); return `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`; };
	const of = (bits: number, f: (i: number) => string) => [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((i) => bits & (1 << i) && i !== at).map(f).join('');
	const old = $derived({ x: of(board.x, cross), o: of(board.o, ring) });
	const mine = $derived(at >= 0 && !!(board.x & (1 << at)));
	const grid = $derived(`M${-u / 2} ${-size / 2}V${size / 2}M${u / 2} ${-size / 2}V${size / 2}M${-size / 2} ${-u / 2}H${size / 2}M${-size / 2} ${u / 2}H${size / 2}`);
	const tone = $derived(know.lo !== know.hi ? '' : know.lo > 0 ? 'win' : know.lo < 0 ? 'lose' : 'draw');
</script>

<rect class={['face', tone, { focus }]} x={-size / 2} y={-size / 2} width={size} height={size} />
{#if size >= 20}
	<path class="grid" d={grid} />
	<path class="mark x" d={old.x} /><path class="mark" d={old.o} />
	{#if at >= 0}<path class={['mark new', { x: mine }]} d={mine ? cross(at) : ring(at)} />{/if}
{/if}

<style>
	.face { fill: var(--paper); stroke: var(--rule2); stroke-width: 1.5; }
	.win { fill: var(--good-wash); stroke: var(--good); }
	.lose { fill: var(--err-wash); stroke: var(--err); }
	.draw { fill: var(--paper2); stroke: var(--ink3); }
	.face.focus { stroke: var(--ink); stroke-width: 3; }
	.grid { stroke: var(--rule2); stroke-width: 0.75; fill: none; }
	.mark { fill: none; stroke: var(--ink2); stroke-width: 1.3; stroke-linecap: round; }
	.x { stroke: var(--hand); }
	.new { stroke-width: 2.6; stroke: var(--ink); }
	.new.x { stroke: var(--hand); }
</style>
