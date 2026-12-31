<script lang="ts">
	/* 고른 날의 기록 한 줄. 왜 유난한지 독자가 짐작할 실마리다.
	     <DayNote i={번호} mark="hand" /> 앞에 붙는 점의 색은 그림에서 그날을 나타낸 색과 같게 한다. */
	import type { Snippet } from 'svelte';
	import type { Tone } from '#kit';
	import { DAYS, facts, long } from './days.ts';
	let { i, mark = 'hand', children }: { i: number; mark?: Tone; /** 뒤에 덧붙일 말 */ children?: Snippet } = $props();
	const q = $derived(DAYS[i]);
</script>

<p class="note"><i style:--k="var(--{mark})"></i><b>{long(q)}</b>{#each facts(q) as f, k (k)}<span>{f}</span>{/each}{@render children?.()}</p>

<style>
	.note { display: flex; flex-wrap: wrap; align-items: center; gap: 0 12px; margin: 0; font-size: 15px; line-height: 1.6; color: var(--ink2); }
	b { color: var(--ink); }
	i { flex: none; width: 12px; height: 12px; margin-right: -4px; border-radius: 50%; background: var(--k); }
</style>
