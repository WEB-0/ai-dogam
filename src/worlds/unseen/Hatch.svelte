<svelte:options namespace="svg" />
<script lang="ts">
	/* AI가 겪지 않은 곳에 칠하는 빗금. svg 안의 <defs> 에 넣고 fill="url(#id)" 로 쓴다.
	   바탕을 비워 두려면 bare 를 준다 (아래에 있는 그림이 비친다). */
	interface Props { id: string; gap?: number; bare?: boolean }
	let { id, gap = 7, bare = false }: Props = $props();
</script>

<pattern {id} width={gap} height={gap} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
	{#if !bare}<rect width={gap} height={gap} fill="var(--paper2)" />{/if}
	<line x1="0" y1="0" x2="0" y2={gap} stroke="var(--rule2)" stroke-width="1.6" />
</pattern>
