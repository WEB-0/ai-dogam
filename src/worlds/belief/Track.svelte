<script lang="ts">
	/* 믿음의 정도 하나를 0–100% 막대로. 두껍고 옅은 막대가 앞의 믿음, 가늘고 진한 막대가 새 믿음이다. */
	import type { Tone } from '#kit';
	interface Props { p: number; /** 바로 앞의 믿음 */ was?: number; tone?: Tone; /** 막대 두께 px */ h?: number }
	let { p, was, tone = 'model', h = 18 }: Props = $props();
</script>

<span class="track" style:--h="{h}px" style:--k="var(--{tone})" aria-hidden="true">
	{#if was !== undefined}<span class="was" style:width="{was * 100}%"></span>{/if}
	<span class="now" style:width="{p * 100}%"></span>
</span>

<style>
	.track { position: relative; display: block; height: var(--h); background: linear-gradient(var(--rule2), var(--rule2)) left / 1px 100% no-repeat, linear-gradient(var(--rule), var(--rule)) center / 1px 100% no-repeat, linear-gradient(var(--rule2), var(--rule2)) right / 1px 100% no-repeat, var(--paper2); }
	.was, .now { position: absolute; left: 0; background: var(--k); }
	.was { top: 0; bottom: 0; opacity: 0.3; }
	.now { top: 28%; bottom: 28%; transition: width 0.25s; }
</style>
