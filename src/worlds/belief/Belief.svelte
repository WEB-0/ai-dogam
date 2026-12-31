<script lang="ts" module>
	import type { Tone } from '#kit';
	export interface Hold { name: string; /** null 이면 답이 없다 */ p: number | null; /** 바로 앞의 믿음 */ was?: number; tone?: Tone; /** 막대 아래의 짧은 말 */ note?: string }
</script>

<script lang="ts">
	/* 믿음의 정도를 견주는 줄들. 이름, 0–100% 막대, 숫자. 네 편(베이즈 추정, 나이브 베이즈, 베이지안 네트워크, 베이지안 최적화)이 같은 막대를 쓴다. */
	import Track from './Track.svelte';
	import { sure } from './sure';
	interface Props { rows: Hold[]; /** 무엇을 믿는 정도인지 */ title?: string; label?: string; nameWidth?: string; h?: number }
	let { rows, title, label, nameWidth = '3.2em', h = 18 }: Props = $props();
</script>

<div class="belief" style:--nw={nameWidth}>
	{#if title}<p class="title">{title}</p>{/if}
	<ul aria-label={label ?? title}>
		{#each rows as r (r.name)}
			<li>
				<span class="name">{r.name}</span>
				{#if r.p === null}<span class="none">{r.note}</span>{:else}<Track p={r.p} was={r.was} tone={r.tone} {h} /><b class="num">{sure(r.p)}</b>{#if r.note}<span class="note">{r.note}</span>{/if}{/if}
			</li>
		{/each}
	</ul>
</div>

<style>
	.belief { margin-top: 12px; }
	.title { margin: 0 0 6px; font-size: 15px; font-weight: 600; line-height: 1.5; }
	ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; font-size: 15px; line-height: 1.4; }
	li { display: grid; grid-template-columns: var(--nw) minmax(60px, 1fr) 6.2em; column-gap: 12px; align-items: center; }
	b { font-size: 17px; white-space: nowrap; }
	.none, .note { font-size: 14px; color: var(--ink2); }
	.none { grid-column: 2 / -1; }
	.note { grid-column: 2 / -1; }
</style>
