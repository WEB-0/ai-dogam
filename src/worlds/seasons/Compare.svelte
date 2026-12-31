<script lang="ts">
	/* 예측 오차를 막대로 견준다. 묶음이 여럿이면 나란히 놓고 같은 눈금을 쓴다. */
	import { Bars, int, type Tone } from '#kit';
	interface Group { title: string; items: { label: string; value: number; tone?: Tone; off?: boolean }[] }
	let { groups, max = 400, labelWidth = '7.4em' }: { groups: Group[]; /** 막대가 가득 차는 값. 더 큰 값이 있으면 거기에 맞춘다 */ max?: number; labelWidth?: string } = $props();
	const top = $derived(Math.max(max, ...groups.flatMap((g) => g.items.map((d) => d.value))));
</script>

<div class={['errors', { many: groups.length > 1 }]}>
	{#each groups as g (g.title)}
		<div><p>{g.title}</p><Bars items={g.items} max={top} f={(v) => `${int(v)}회`} label={g.title} {labelWidth} tone="err" /></div>
	{/each}
</div>

<style>
	.errors { display: grid; gap: 10px 32px; margin-top: 12px; }
	p { margin: 0 0 2px; font-size: 14px; font-weight: 550; line-height: 1.5; color: var(--ink2); }
	@media (min-width: 620px) { .many { grid-template-columns: 1fr 1fr; } }
</style>
