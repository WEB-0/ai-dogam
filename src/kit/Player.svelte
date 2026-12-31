<script lang="ts">
	import { onDestroy } from 'svelte';
	import type { Runner } from './runner.svelte';
	interface Props { run: Runner; play?: string; step?: string | false; reset?: string; /** 처음으로 버튼을 count 가 0이어도 쓸 수 있게 */ always?: boolean }
	let { run, play = '실행', step = '한 단계', reset = '처음으로', always = false }: Props = $props();
	onDestroy(() => run.pause());
</script>

<div class="player" role="group" aria-label="실행">
	<button type="button" class="go" onclick={run.toggle} disabled={run.done}>
		<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">{#if run.playing}<path d="M3 2h3.5v12H3zM9.5 2H13v12H9.5z" />{:else}<path d="M3.5 1.8v12.4L14 8z" />{/if}</svg>
		{run.playing ? '멈추기' : run.count > 0 && !run.done ? '이어서' : play}
	</button>
	{#if step !== false}<button type="button" onclick={run.step} disabled={run.done}>{step}</button>{/if}
	<button type="button" onclick={run.reset} disabled={!always && run.count === 0}>{reset}</button>
</div>

<style>
	.player { display: flex; flex-wrap: wrap; gap: 8px; }
	button { display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 16px; border: 1px solid var(--rule2); border-radius: 3px; background: var(--paper); font-size: 16px; font-weight: 550; cursor: pointer; white-space: nowrap; }
	button:hover:not(:disabled) { border-color: var(--ink); }
	button:disabled { color: var(--ink3); border-color: var(--rule); cursor: default; }
	.go { background: var(--hand-ink); border-color: var(--hand-ink); color: #fff; min-width: 104px; justify-content: center; }
	:global([data-theme='dark']) .go { color: #17181a; }
	.go:hover:not(:disabled) { border-color: var(--hand-ink); filter: brightness(1.08); }
	.go:disabled { background: var(--paper2); color: var(--ink3); border-color: var(--rule); }
	/* 화면 너비가 320px인 휴대전화에서도 단추 셋이 한 줄에 놓이게 */
	@media (max-width: 359px) { button { padding: 0 12px; } }
	/* 작은 노트북에서 조작부가 되도록 한 줄에 들게 */
	@media (min-width: 1040px) { button { padding: 0 13px; } .go { min-width: 96px; } }
	svg { fill: currentColor; }
</style>
