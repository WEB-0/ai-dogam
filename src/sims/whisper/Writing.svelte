<script lang="ts">
	/*
	  쓴 글 한 줄과, 글자를 쓸 때마다 소리의 어느 자리를 들었는지 잇는 선.
	  맨 앞의 주황 칸이 시킨 일이고 그 뒤가 모델이 쓴 글자다. 선은 굵을수록 많이 들은 자리이고, 고른 글자의 선만 진하다.
	  가로 자리는 바로 위에 놓는 Spectrogram 과 같다(left 를 같게 준다). shown 은 지금까지 보일 글자 수.
	*/
	import type { Task } from '../../worlds/sound/model';
	import { CELL, END, percent, type Letter } from './algo';
	interface Props { line: readonly Letter[]; shown: number; at: number; task: Task; left: number; big: boolean; onpick: (i: number) => void; ontask: () => void }
	let { line, shown, at, task, left, big, onpick, ontask }: Props = $props();

	let width = $state(0);
	const W = $derived(width || 610), GAP = $derived(big ? 66 : 42), TILE = $derived(big ? 54 : 44), FIRST = $derived(big ? 104 : 68), ROOM = 8;
	const n = $derived(line.length), U = $derived(Math.min(big ? 66 : 50, (W - left - FIRST - ROOM) / n));
	const x0 = $derived(left + (W - left - FIRST - ROOM - n * U) / 2);
	const tile = (i: number) => x0 + FIRST + ROOM + i * U, cell = (t: number) => left + t * CELL * (W - left - 1);
	const strands = $derived(line.slice(0, shown).map((q, i) => {
		const X = (tile(i) + U / 2).toFixed(1), out: { t: number; d: string; w: number }[] = [];
		q.cross.forEach((a, t) => { if (a >= 0.012) { const c = cell(t).toFixed(1); out.push({ t, d: `M${c} 0C${c} ${GAP * 0.55} ${X} ${GAP * 0.45} ${X} ${GAP}`, w: Math.max(0.8, a * (big ? 26 : 18)) }); } });
		return out;
	}));
	const name = (q: Letter) => (q.id === END ? '끝' : q.token);
</script>

<div class="sheet" bind:clientWidth={width} style:height="{GAP + TILE + (big ? 24 : 20)}px" style:--h="{TILE}px" style:--y="{GAP}px">
	<svg viewBox="0 0 {W} {GAP}" width={W} height={GAP} aria-hidden="true">
		{#each strands as s, i (i)}{#if i !== at}<g class="faint">{#each s as q (q.t)}<path d={q.d} stroke-width={q.w} />{/each}</g>{/if}{/each}
		<g>{#each strands[at] ?? [] as q (q.t)}<path d={q.d} stroke-width={q.w} />{/each}</g>
	</svg>
	{#if big}<p class="cap"><b>쓴 글</b><span>글자를 눌러 고르기</span></p>{/if}
	<button type="button" class="task" style:left="{x0}px" style:width="{FIRST}px" onclick={ontask} aria-label="시킨 일 {task}. 누르면 바뀝니다">{task}</button>
	<span class="foot" style:left="{x0}px" style:width="{FIRST}px">시킨 일</span>
	{#each line.slice(0, shown) as q, i (i)}
		<button type="button" class={{ on: i === at, own: q.own, deep: !q.own && q.p > 0.78, end: q.id === END }} style:left="{tile(i) + 2}px" style:width="{U - 4}px" aria-pressed={i === at} aria-label="{i + 1}번째 글자 {name(q)}, 확률 {percent(q.p)}" onclick={() => onpick(i)}><i style:opacity={q.own ? 0 : q.p}></i><b>{name(q)}</b></button>
		<span class="foot num" style:left="{tile(i) - 4}px" style:width="{U + 8}px" aria-hidden="true">{percent(q.p)}</span>
	{/each}
</div>

<style>
	.sheet { position: relative; min-width: 0; }
	svg { position: absolute; left: 0; top: 0; max-width: none; pointer-events: none; }
	path { fill: none; stroke: var(--model); }
	g { opacity: 0.85; } .faint { opacity: 0.16; }
	.cap { position: absolute; left: 0; top: calc(var(--y) + 6px); margin: 0; display: flex; flex-direction: column; gap: 2px; font-size: 15px; line-height: 1.35; }
	.cap b { font-weight: 600; } .cap span { font-size: 13px; color: var(--ink2); }
	button { position: absolute; top: var(--y); height: var(--h); padding: 0; border: 1px solid var(--rule2); border-radius: 3px; background: var(--paper); color: var(--ink); font-size: 27px; line-height: 1; cursor: pointer; overflow: hidden; }
	@media (hover: hover) { button:hover { border-color: var(--ink); } }
	button i { position: absolute; inset: 0; background: var(--model); }
	button b { position: relative; font-weight: 700; }
	button:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }
	.deep { color: var(--paper); }
	.end { font-size: 18px; }
	.own, .task { border-color: var(--hand); background: var(--hand-wash); color: var(--hand-ink); box-shadow: inset 0 0 0 1px var(--hand); }
	.task { font-size: 18px; font-weight: 700; }
	.on { outline: 2.5px solid var(--ink); outline-offset: 1px; z-index: 1; }
	.on:focus-visible { outline-width: 4px; }
	.foot { position: absolute; top: calc(var(--y) + var(--h) + 5px); font-size: 13px; line-height: 1.3; text-align: center; color: var(--ink2); white-space: nowrap; }
	@media (max-width: 699px) { button { font-size: 23px; } .end { font-size: 16px; } .task { font-size: 14px; } .foot { font-size: 12px; } }
</style>
