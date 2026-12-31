<script lang="ts">
	import { NAME } from '#data/site.ts';
	import { toPage } from '#kit/links.ts';
	import { page } from '$app/state';
	const lost = $derived(page.status === 404);
</script>

<svelte:head><title>{lost ? '없는 쪽' : '문제가 생겼습니다'} | {NAME}</title></svelte:head>

<div class="wrap">
	<h1>{lost ? '없는 쪽입니다' : '문제가 생겼습니다'}</h1>
	<p>{lost ? '주소가 바뀌었거나 잘못 적혔습니다.' : '쪽을 여는 동안 오류가 났습니다. 새로 고쳐 보고, 그래도 안 되면 다른 쪽을 먼저 보세요.'}</p>
	<p><a href={toPage('/')}>목차로</a> <a href={toPage('/find')}>이름으로 찾기</a></p>
</div>

<style>
	.wrap { min-height: 60vh; }
	h1 { font-size: clamp(28px, 4vw, 38px); padding-top: 72px; }
	p { margin: 12px 0 0; }
	a { margin-right: 18px; }
</style>
