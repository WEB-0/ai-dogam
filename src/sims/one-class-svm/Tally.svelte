<script lang="ts">
	/* 점 하나가 하루다. 울타리 밖으로 나간 날은 파랑, 안에 든 날은 옅은 회색, 아직 시험하지 않은 날은 빈 고리.
	   날의 차례는 부르는 쪽이 정한다. */
	import { pct } from '#kit';
	export interface Group { name: string; /** 이름 옆의 짧은 설명 */ note?: string; /** 밖이면 true, 안이면 false, 아직이면 null */ days: readonly (boolean | null)[] }
	let { groups }: { groups: readonly Group[] } = $props();
	let width = $state(0);
	const P = 12.8, cols = $derived(Math.max(8, Math.floor((width || 288) / P)));
	const rows = $derived(groups.map((q) => { const seen = q.days.filter((d) => d !== null).length, out = q.days.filter(Boolean).length; return { ...q, seen, out, h: Math.ceil(q.days.length / cols) * P }; }));
</script>

<div class="tally" bind:clientWidth={width}>
	{#each rows as q (q.name)}
		<p class="name"><b>{q.name}</b>{#if q.note}<span>{q.note}</span>{/if}</p>
		<p class="count">{#if q.seen}{q.seen}일 가운데 <b class="num">{q.out}</b>일이 밖 <span class="num">({pct(q.out / q.seen)})</span>{:else}아직 시험하지 않음{/if}</p>
		<svg width={cols * P} height={q.h} viewBox="0 0 {cols * P} {q.h}" aria-hidden="true">
			{#each q.days as d, i (i)}<circle class={{ out: d, wait: d === null }} cx={(i % cols) * P + P / 2 - 0.6} cy={Math.floor(i / cols) * P + P / 2} r={d === null ? 3.6 : 4.4} />{/each}
		</svg>
	{/each}
</div>

<style>
	.tally { width: 100%; min-width: 0; }
	p { margin: 0; line-height: 1.5; }
	.name { font-size: 15px; }
	.name span { margin-left: 8px; font-size: 13px; color: var(--ink3); }
	.count { font-size: 14px; color: var(--ink2); }
	.count b { font-size: 16px; color: var(--model-ink, var(--ink)); }
	svg { display: block; margin: 4px 0 16px; }
	circle { fill: var(--rule2); }
	.out { fill: var(--model); }
	.wait { fill: none; stroke: var(--rule2); stroke-width: 1.2; }
</style>
