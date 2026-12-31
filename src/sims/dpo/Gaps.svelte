<script lang="ts">
	/* 고를 때마다 세로줄이 하나씩 는다. 채운 점은 고른 답, 빈 점은 버린 답이고, 높이는 확률이 처음의 몇 배가 되었는가이다 (로그 눈금).
	     picks   지금까지 고른 것. 마지막 열다섯 개만 그린다
	     times   답마다 지금 확률 ÷ 처음 확률
	     before  마지막으로 고르기 바로 전의 times. 새로 생긴 줄은 여기에서 벌어지기 시작한다 */
	import type { Pick } from '../../worlds/align/model';
	import { SHOW, frame, says, tick } from './algo';
	interface Props { picks: readonly Pick[]; times: readonly number[]; before: readonly number[] }
	let { picks, times, before }: Props = $props();
	const H = 140, PAD = 9;
	const first = $derived(Math.max(0, picks.length - SHOW)), list = $derived(picks.slice(first)), last = $derived(list[list.length - 1]);
	const view = $derived(frame(list.flatMap((q) => [times[q.win], times[q.lose]])));
	const y = $derived((v: number) => PAD + ((view.top - Math.log10(v)) / (view.top - view.low)) * (H - 2 * PAD));
	const x = (i: number) => ((i + 0.5) / SHOW) * 100;
	/* 두 이름표는 ‘처음 그대로’ 선에 걸치지 않게 비키고, 서로 18px 은 떨어뜨린다. 아래 숫자 줄로 넘치면 함께 올린다 */
	const tags = $derived.by(() => {
		if (!last) return null;
		const base = y(1), clear = (v: number) => (Math.abs(y(v) - base) < 10 ? base + (v < 1 ? 10 : -10) : y(v)), a = clear(times[last.win]), b = clear(times[last.lose]);
		let up = Math.min(a, b), down = Math.max(a, b);
		if (down - up < 18) { if (down < base) up = down - 18; else down = up + 18; }
		const over = Math.max(0, down - (H - 9));
		return a <= b ? { win: up - over, lose: down - over } : { win: down - over, lose: up - over };
	});
	/* 고른 답까지 모두 처음보다 내려가면 가장 높은 점은 ‘처음 그대로’ 선에 붙어 보인다. 선 위가 비는 이때만 몇 배인지 적어 준다 */
	const peak = $derived.by(() => {
		const v = Math.max(0, ...list.flatMap((q) => [times[q.win], times[q.lose]])), i = list.findIndex((q) => times[q.win] === v);
		return v < 0.995 && i >= 0 && list[i].win !== last.win ? { i, v } : null;
	});
	const say = $derived(last ? `고른 것마다 고른 답과 버린 답의 확률이 처음의 몇 배인지 견준 그림. 마지막으로 고른 답 ${says(times[last.win])}, 버린 답 ${says(times[last.lose])}${peak ? `. 가장 높은 점도 ${says(peak.v)}` : ''}` : '고른 것마다 고른 답과 버린 답의 확률이 처음의 몇 배인지 견줄 그림. 아직 고른 것이 없다');
</script>

<div class="gaps" role="img" aria-label={say} style:--h="{H}px">
	{#each view.ticks as k (k)}<div class={['line', { base: k === 0 }]} style:top="{y(10 ** k)}px"><span>{tick(k)}</span></div>{/each}
	<div class="field">
		{#each list as q, i (first + i)}
			{const a = $derived(y(times[q.win]))}{const b = $derived(y(times[q.lose]))}{const n = $derived(first + i + 1)}
			<div class={['pick', { odd: b < a }]} style:left="{x(i)}%" style:--a="{y(before[q.win])}px" style:--b="{y(before[q.lose])}px" style:--c="{Math.min(y(before[q.win]), y(before[q.lose]))}px" style:--d="{Math.abs(y(before[q.win]) - y(before[q.lose]))}px">
				<i style:top="{Math.min(a, b)}px" style:height="{Math.abs(b - a)}px"></i><b style:top="{a}px"></b><u style:top="{b}px"></u>
				<small class={{ few: n > 1 && n % 5 > 0 }}>{n}</small>
			</div>
		{/each}
		{#if tags && last}
			<span class="tag" style:left="{x(list.length - 1)}%" style:top="{tags.win}px"><b>고른 답 {says(times[last.win])}</b></span>
			<span class="tag" style:left="{x(list.length - 1)}%" style:top="{tags.lose}px">버린 답 {says(times[last.lose])}</span>
			{#if peak}<span class="tag" style:left="{Math.min(x(peak.i), 45)}%" style:top="{y(1) - 14}px">가장 높은 점도 <b>{says(peak.v)}</b></span>{/if}
			<small class="end" style:left="{x(list.length - 1)}%">번째 고르기</small>
		{:else}
			<div class="pick none" style:left="{x(0)}%"><b style:top="{y(1)}px"></b></div>
			<span class="tag" style:left="{x(0)}%" style:top="{y(1) - 15}px">답을 고르면 여기서 위아래로 갈라집니다</span>
		{/if}
	</div>
</div>

<style>
	.gaps { --left: 78px; --right: 116px; position: relative; height: calc(var(--h) + 19px); font-size: 14px; line-height: 18px; }
	.line { position: absolute; left: var(--left); right: 0; height: 1px; background: var(--rule); transition: top 0.45s ease; }
	.line span { position: absolute; right: calc(100% + 8px); top: -9px; font-size: 13px; color: var(--ink2); white-space: nowrap; }
	.base { height: 2px; margin-top: -0.5px; background: var(--ink); }
	.base span { color: var(--ink); }
	.field { position: absolute; left: var(--left); right: var(--right); top: 0; bottom: 0; }
	.pick { position: absolute; top: 0; bottom: 0; width: 0; transition: left 0.45s ease; }
	.pick i { position: absolute; left: -2px; width: 4px; background: color-mix(in srgb, var(--model) 45%, var(--paper)); transition: top 0.45s ease, height 0.45s ease; animation: open 0.55s ease-out; }
	.pick b, .pick u { position: absolute; left: -7px; width: 14px; height: 14px; margin-top: -7px; border-radius: 50%; transition: top 0.45s ease; }
	.pick b { border: 1.5px solid var(--paper); background: var(--model); animation: win 0.55s ease-out; }
	.pick u { left: -6px; width: 12px; height: 12px; margin-top: -6px; border: 2.5px solid var(--model); background: var(--paper); animation: lose 0.55s ease-out; }
	.odd i { background: color-mix(in srgb, var(--err) 45%, var(--paper)); }
	.none b { background: var(--ink3); animation: none; }
	@keyframes win { from { top: var(--a); } }
	@keyframes lose { from { top: var(--b); } }
	@keyframes open { from { top: var(--c); height: var(--d); } }
	small { position: absolute; bottom: 0; left: -15px; width: 30px; font-size: 13px; line-height: 16px; text-align: center; color: var(--ink2); }
	small.end { width: auto; margin-left: 11px; white-space: nowrap; transition: left 0.45s ease; }
	.tag { position: absolute; margin: -9px 0 0 10px; padding: 0 3px; background: var(--paper); white-space: nowrap; color: var(--ink2); transition: left 0.45s ease, top 0.45s ease; }
	.tag b { font-weight: 600; color: var(--ink); }
	@media (max-width: 640px) {
		.gaps { --left: 72px; --right: 96px; font-size: 13px; }
		.pick b { left: -6px; width: 12px; height: 12px; margin-top: -6px; }
		.pick u { left: -5px; width: 10px; height: 10px; margin-top: -5px; border-width: 2px; }
		.pick i { left: -1.5px; width: 3px; }
		.tag { margin-left: 7px; }
		.few { display: none; }
	}
</style>
