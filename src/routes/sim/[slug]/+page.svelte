<script lang="ts">
	import Head from '../../Head.svelte';
	import { setContext } from 'svelte';
	import { CHAPTERS } from '#data/catalog.ts';
	import { READY } from '#data/ready.ts';
	let { data } = $props();
	const i = $derived(READY.findIndex((e) => e.slug === data.entry.slug));
	setContext('sim', {
		get entry() { return data.entry; },
		get chapter() { return CHAPTERS.find((c) => c.n === data.entry.ch)!; },
		get prev() { return READY[i - 1]; },
		get next() { return READY[i + 1]; }
	});
	const Sim = $derived(data.component);
</script>

<Head title={data.entry.name} text={data.entry.question} />

{#key data.entry.slug}<Sim />{/key}
