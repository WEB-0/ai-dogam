<script lang="ts" module>
	/** 모의 대국에서 둔 돌. k 는 몇 번째로 두었는지 */
	export interface Ghost { r: number; c: number; mine: boolean; k: number; kind: 'path' | 'new' | 'loose' }
</script>

<script lang="ts">
	/* 네 칸 잇기 판. 열 전체가 단추이고, 누르면 그 열의 맨 아래 빈칸에 돌이 놓인다.
	   독자의 돌은 주황, 기계의 돌은 먹색에 안쪽 고리. 색을 못 가려도 고리로 구별된다. */
	import { bit, H, rest, W, type Cell } from './four.ts';

	interface Props {
		/** 독자의 돌과 기계의 돌 (four.ts 의 비트판) */
		mine: number;
		theirs: number;
		label: string;
		ghosts?: readonly Ghost[];
		/** 이어진 네 칸 */
		win?: readonly Cell[];
		/** 기계가 방금 둔 칸 */
		last?: Cell | null;
		/** 계산이 고른 열. 돌이 놓일 칸에 파란 테를 두른다 */
		pick?: number;
		onpick?: (c: number) => void;
		/** 열마다 낭독기에 들려줄 말 */
		say?: (c: number) => string;
	}
	let { mine, theirs, label, ghosts = [], win = [], last = null, pick = -1, onpick, say }: Props = $props();
	let over = $state(-1);
	const all = $derived(mine | theirs);
	const spots = Array.from({ length: W * H }, (_, i) => ({ r: Math.floor(i / W), c: i % W }));
	const busy = $derived(new Set(ghosts.map((g) => g.r * W + g.c)));
	const line = $derived(new Set(win.map(([r, c]) => r * W + c)));
	const drop = $derived(over >= 0 && onpick ? rest(all, over) : -1), blue = $derived(pick >= 0 ? rest(all, pick) : -1);
</script>

<div class="four">
	<svg viewBox="0 0 {W} {H}" role="img" aria-label={label}>
		<rect class="frame" x="0.012" y="0.012" width={W - 0.024} height={H - 0.024} />
		{#each spots as q (q.r * W + q.c)}
			{const id = $derived(q.r * W + q.c)}
			{const me = $derived((mine & bit(q.r, q.c)) !== 0)}
			{const it = $derived((theirs & bit(q.r, q.c)) !== 0)}
			{#if me || it}
				<circle class={me ? 'me' : 'it'} cx={q.c + 0.5} cy={q.r + 0.5} r="0.41" />
				{#if it}<circle class="ring" cx={q.c + 0.5} cy={q.r + 0.5} r="0.24" />{/if}
				{#if line.has(id)}<circle class="four-in" cx={q.c + 0.5} cy={q.r + 0.5} r="0.1" />{/if}
				{#if last && last[0] === q.r && last[1] === q.c}<circle class="last" cx={q.c + 0.5} cy={q.r + 0.5} r="0.46" />{/if}
			{:else}
				<circle class="hole" cx={q.c + 0.5} cy={q.r + 0.5} r="0.41" />
			{/if}
		{/each}
		{#each ghosts as g (g.k)}
			<g class={['ghost', g.kind, g.mine ? 'gm' : 'gt', { on: line.has(g.r * W + g.c) }]}>
				<circle cx={g.c + 0.5} cy={g.r + 0.5} r="0.4" />
				<text x={g.c + 0.5} y={g.r + 0.5} dy="0.115" text-anchor="middle">{g.k}</text>
			</g>
		{/each}
		{#if blue >= 0 && !busy.has(blue * W + pick)}<circle class="pick" cx={pick + 0.5} cy={blue + 0.5} r="0.41" />{/if}
		{#if drop >= 0}<circle class="drop" cx={over + 0.5} cy={drop + 0.5} r="0.41" />{/if}
	</svg>
	{#if onpick}
		{#each { length: W }, c}
			<button type="button" style:left="{(c * 100) / W}%" style:width="{100 / W}%" disabled={rest(all, c) < 0} aria-label={say ? say(c) : `${c + 1}열에 두기`}
				onpointerenter={(e) => { if (e.pointerType === 'mouse') over = c; }} onpointerleave={() => (over = -1)} onfocus={(e) => { if (e.currentTarget.matches(':focus-visible')) over = c; }} onblur={() => (over = -1)}
				onclick={() => onpick(c)}></button>
		{/each}
	{/if}
</div>

<style>
	.four { position: relative; width: 100%; aspect-ratio: 5 / 4; }
	svg { position: absolute; inset: 0; width: 100%; height: 100%; }
	.frame { fill: var(--paper2); stroke: var(--rule2); stroke-width: 0.024; }
	.hole { fill: var(--paper); stroke: var(--rule); stroke-width: 0.02; }
	.me { fill: var(--hand); }
	.it { fill: var(--ink); }
	.ring { fill: none; stroke: var(--paper); stroke-width: 0.05; }
	.four-in { fill: var(--paper); }
	.last { fill: none; stroke: var(--ink); stroke-width: 0.035; }
	.pick { fill: var(--model-wash); stroke: var(--model); stroke-width: 0.06; }
	.drop { fill: var(--hand-wash); stroke: var(--hand); stroke-width: 0.06; }
	.ghost circle { stroke-width: 0.045; }
	.ghost text { font-size: 0.33px; font-weight: 600; font-variant-numeric: tabular-nums; fill: var(--ink); }
	.gm circle { fill: var(--hand-wash); stroke: var(--hand); }
	.gt circle { fill: var(--paper2); stroke: var(--ink); }
	.loose circle { stroke-dasharray: 0.09 0.07; }
	.new circle { stroke-width: 0.1; }
	.on circle { stroke-width: 0.12; stroke-dasharray: none; }
	button { position: absolute; top: 0; height: 100%; padding: 0; border: 0; background: none; cursor: pointer; }
	button:disabled { cursor: default; }
	button:focus-visible { outline: 3px solid var(--hand); outline-offset: -2px; }
</style>
