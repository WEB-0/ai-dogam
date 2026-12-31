<script lang="ts">
	/* 문장 속 기호. <M t={itex`\mu_k`} say="뮤 케이" /> */
	let { t, say }: { t: string; say?: string } = $props();
</script>

<span class="m" role={say ? 'math' : undefined} aria-label={say}>{@html t}</span>

<style>
	.m { white-space: nowrap; }
	.m :global(.katex) { font-size: 1.04em; }
</style>
