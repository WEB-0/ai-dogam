<script lang="ts">
	import type { Snippet } from 'svelte';
	interface Props { onclick: () => void; children: Snippet; disabled?: boolean; on?: boolean; main?: boolean; label?: string }
	let { onclick, children, disabled = false, on, main = false, label }: Props = $props();
</script>

<button type="button" {onclick} {disabled} class={{ on, main }} aria-pressed={on} aria-label={label}>{@render children()}</button>

<style>
	button { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 44px; padding: 6px 15px; border: 1px solid var(--rule2); border-radius: 3px; background: var(--paper); font-size: 16px; font-weight: 550; line-height: 1.35; cursor: pointer; }
	button:hover:not(:disabled) { border-color: var(--ink); }
	button:disabled { color: var(--ink3); border-color: var(--rule); cursor: default; }
	.on { border-color: var(--hand); box-shadow: inset 0 0 0 1px var(--hand); color: var(--hand-ink); background: var(--hand-wash); }
	.main { background: var(--hand-ink); border-color: var(--hand-ink); color: #fff; }
	:global([data-theme='dark']) .main { color: #17181a; }
	.main:hover:not(:disabled) { border-color: var(--hand-ink); filter: brightness(1.08); }
	.main:disabled { background: var(--paper2); color: var(--ink3); border-color: var(--rule); }
	@media (min-width: 1040px) { button { padding: 6px 13px; } }
</style>
