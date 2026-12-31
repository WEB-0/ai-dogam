<script lang="ts">
	/* 수레 여러 대의 확률 곡선을 작게 늘어놓은 그림. 작은 그림 하나가 수레 한 대다(아래 자홍이 오른쪽, 위 파랑이 왼쪽으로 밀 확률). 밑의 초록 막대는 최근 열 판에 버틴 시간이고, 굳은 수레에는 ‘굳음’이라고 적는다.
	   <Carts items={crew.look(n)} picked={i} onpick={(i) => …} label="…" />   한 줄에 넓으면 cols 대(기본 20), 휴대전화에서는 그 절반 */
	import { fmt } from '#kit';
	import { chance } from './curve';
	import type { Look } from './crew';
	interface Props { items: readonly Look[]; picked?: number; onpick: (i: number) => void; label: string; cols?: number; /** 한 판의 끝(초) */ long?: number }
	let { items, picked, onpick, label, cols = 20, long = 10 }: Props = $props();
	const AT = Array.from({ length: 22 }, (_, i) => -14 + (28 * i) / 21);
	const area = (h: Look['h']) => `M0 1${AT.map((u, i) => `L${(i / 21).toFixed(3)} ${(1 - chance(h, u)).toFixed(3)}`).join('')}L1 1z`;
	const say = { up: '세움', stuck: '굳음', going: '배우는 중' };
</script>

<div class="carts" role="group" aria-label={label} style:--cols={cols} style:--half={Math.ceil(cols / 2)}>
	{#each items as c, i (i)}
		<button type="button" class={{ on: i === picked }} aria-pressed={i === picked} aria-label="{i + 1}번 수레, 최근 {fmt(c.time, 1)}초, {say[c.fate]}" title="{i + 1}번 수레" onclick={() => onpick(i)}>
			<svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true"><rect width="1" height="1" /><path d={area(c.h)} /></svg>
			<span class="bar"><i style:width="{Math.min(100, (100 * c.time) / long)}%"></i></span>
			<small>{c.fate === 'stuck' ? '굳음' : ''}</small>
		</button>
	{/each}
</div>

<style>
	.carts { display: grid; grid-template-columns: repeat(var(--half), minmax(0, 1fr)); gap: 4px 5px; }
	@media (min-width: 680px) { .carts { grid-template-columns: repeat(var(--cols), minmax(0, 1fr)); } }
	button { display: block; min-width: 0; padding: 2px 2px 0; border: 1px solid transparent; border-radius: 3px; background: none; cursor: pointer; }
	button:hover { border-color: var(--rule2); }
	button.on { border-color: var(--hand); box-shadow: 0 0 0 1px var(--hand); }
	svg { display: block; width: 100%; height: 30px; background: var(--paper); }
	rect { fill: var(--model); opacity: 0.5; }
	path { fill: color-mix(in srgb, var(--err) 55%, var(--paper)); stroke: var(--paper); stroke-width: 1.5; vector-effect: non-scaling-stroke; }
	.bar { display: block; height: 5px; margin-top: 2px; background: var(--rule); }
	.bar i { display: block; height: 100%; background: var(--good); }
	small { display: block; height: 15px; font-size: 11.5px; line-height: 15px; font-weight: 600; color: var(--ink); text-align: center; white-space: nowrap; letter-spacing: -0.02em; }
</style>
