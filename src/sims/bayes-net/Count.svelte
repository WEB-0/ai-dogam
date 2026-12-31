<script lang="ts">
	/* 모든 경우를 1,000번 가운데 몇 번인지로 적은 표. 아는 사실과 맞지 않는 줄은 금을 그어 지우고, 남은 줄만 모아 다시 100%로 친다. */
	import { int, pct } from '#kit';
	import { fits, type Case, type Facts } from './algo';
	import type { Story } from './stories';

	interface Props { story: Story; all: readonly Case[]; facts: Facts }
	let { story, all, facts }: Props = $props();
	/* 결과가 나타난 줄에 막대 길이를 맞춘다. 그보다 긴 막대는 끝을 끊어 그린다 */
	const top = $derived(Math.max(0.001, ...all.map((c) => (c.v[story.seen] ? c.p : 0))) * (all.length > 8 ? 1 : 2.2));
	const rows = $derived(all.map((c) => ({ c, live: fits(c.v, facts), yes: c.v[story.want] === 1 })));
	const left = $derived(rows.reduce((s, r) => s + (r.live ? r.c.p : 0), 0)), hit = $derived(rows.reduce((s, r) => s + (r.live && r.yes ? r.c.p : 0), 0));
	const n = (p: number) => int(p * 1000);
</script>

<div class="count" style:--h="{all.length > 8 ? 22 : 44}px" style:--col={all.length > 8 ? '2.9em' : '4.4em'}>
	<p class="cap">1,000{story.unit}이 {all.length}가지로 갈리는 모습 <span>● 그렇다 ○ 아니다</span></p>
	<table>
		<thead><tr>{#each story.order as i (i)}<th scope="col">{story.spots[i].short}</th>{/each}<th scope="col" colspan="2"><span class="vh">1,000{story.unit} 가운데</span></th></tr></thead>
		<tbody>
			{#each rows as r (r.c.v.join(''))}
				<tr class={{ gone: !r.live }}>
					{#each story.order as i (i)}<td class="dot">{r.c.v[i] ? '●' : '○'}</td>{/each}
					<td class="bar"><i class={{ yes: r.yes, cut: r.c.p > top * 1.001 }} style:width="{Math.min(1, r.c.p / top) * 100}%"></i></td>
					<td class="num">{n(r.c.p)}</td>
				</tr>
			{/each}
		</tbody>
	</table>
	<div class="foot">
		{#if left > 0}
			<p class="sum">남은 <b class="num">{n(left)}{story.unit}</b>만 모아 다시 100%로 치면</p>
			<div class="whole" aria-hidden="true"><i class="yes" style:width="{(hit / left) * 100}%"></i><i style:width="{(1 - hit / left) * 100}%"></i></div>
			<p class="parts"><span><b>{story.yes}</b> {n(hit)}{story.unit} <b class="num">{pct(hit / left)}</b></span><span>{story.no} {n(left - hit)}{story.unit}</span></p>
		{:else}
			<p class="sum">남은 줄이 모두 0{story.unit}입니다. 이 규칙에서는 일어날 수 없는 일입니다.</p>
		{/if}
	</div>
</div>

<style>
	.count { font-size: 14px; line-height: 1.4; }
	.cap { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 10px; margin: 0 0 4px; font-size: 15px; font-weight: 600; }
	.cap span { font-size: 13px; font-weight: 400; color: var(--ink2); }
	table { width: 100%; border-collapse: collapse; table-layout: fixed; }
	th { width: var(--col); padding: 0 0 2px; font-size: 13px; font-weight: 500; color: var(--ink2); text-align: center; border-bottom: 1px solid var(--rule2); white-space: nowrap; }
	th:last-child { width: auto; }
	td { height: var(--h); padding: 0; }
	.dot { transition: opacity 0.3s; }
	.gone .dot, .gone i { opacity: 0.2; }
	.gone .num { color: var(--ink3); text-decoration: line-through; }
	.dot { text-align: center; font-size: 13px; line-height: 1; }
	.bar { padding-left: 8px; }
	i { display: block; height: 12px; background: var(--rule2); transition: width 0.25s, opacity 0.3s; }
	i.yes { background: var(--model); }
	i.cut { position: relative; }
	i.cut::after { content: ''; position: absolute; right: 16px; top: -1px; bottom: -1px; width: 9px; background: var(--paper); transform: skewX(-22deg); }
	.foot { min-height: 88px; }
	td.num { width: 2.8em; text-align: right; font-size: 14px; }
	.sum { margin: 8px 0 5px; padding-top: 7px; border-top: 1px solid var(--rule2); font-size: 15px; }
	.whole { display: flex; }
	.whole i { height: 18px; }
	.parts { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 12px; margin: 4px 0 0; }
	.parts b { font-size: 15px; }
</style>
