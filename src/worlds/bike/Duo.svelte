<script lang="ts">
	/* 왼쪽에 기온과 대여 수의 그림, 오른쪽에 그 편에서 새로 볼 것. 좁은 화면에서는 위아래로 쌓는다.
	     <Duo>{#snippet main()}<Rides … />{/snippet}{#snippet side()}…{/snippet}</Duo> */
	import type { Snippet } from 'svelte';
	interface Props { main: Snippet; side: Snippet; /** 오른쪽 칸의 폭 (왼쪽을 1로) */ ratio?: number }
	let { main, side, ratio = 0.5 }: Props = $props();
</script>

<div class="duo" style:--ratio="{ratio}fr"><div>{@render main()}</div><div class="side">{@render side()}</div></div>

<style>
	.duo { display: grid; grid-template-columns: minmax(0, 1fr); gap: 18px; }
	.duo > div { min-width: 0; }
	@media (min-width: 700px) { .duo { grid-template-columns: minmax(0, 1fr) minmax(0, var(--ratio)); gap: 26px; } }
</style>
