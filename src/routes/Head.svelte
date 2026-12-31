<script lang="ts">
	/* 창 제목과 소개. 링크를 나눌 때 메신저가 보여 주는 제목, 글, 그림도 여기서 정한다 */
	import { page } from '$app/state';
	import { NAME } from '#data/site.ts';

	let { title, text }: { title?: string; text: string } = $props();
	const full = $derived(title ? `${title} | ${NAME}` : NAME);
	const here = $derived(__SITE_URL__ + (page.route.id ?? '/').replace('[slug]', page.params.slug ?? '').replace(/\/?$/, '/'));
</script>

<svelte:head>
	<title>{full}</title>
	<meta name="description" content={text} />
	<meta property="og:type" content="website" />
	<meta property="og:site_name" content={NAME} />
	<meta property="og:title" content={title ?? NAME} />
	<meta property="og:description" content={text} />
	<meta property="og:locale" content="ko_KR" />
	{#if __SITE_URL__}
		<link rel="canonical" href={here} />
		<meta property="og:url" content={here} />
		<meta property="og:image" content="{__SITE_URL__}/og.jpg" />
		<meta property="og:image:width" content="1200" />
		<meta property="og:image:height" content="630" />
		<meta name="twitter:card" content="summary_large_image" />
	{/if}
</svelte:head>
