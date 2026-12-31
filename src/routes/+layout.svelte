<script lang="ts">
	import { NAME } from '#data/site.ts';
	import 'katex/dist/katex.min.css';
	import '../styles/app.css';
	import { onMount, type Snippet } from 'svelte';
	import { toPage } from '#kit/links.ts';
	import { page } from '$app/state';
	import { theme } from '#kit/theme.svelte.ts';

	let { children }: { children: Snippet } = $props();
	onMount(() => {
		theme.read();
		document.documentElement.dataset.ready = '1';
		const mq = matchMedia('(prefers-color-scheme: dark)');
		const follow = () => { try { if (localStorage.getItem('theme')) return; } catch { return; } document.documentElement.setAttribute('data-theme', mq.matches ? 'dark' : 'light'); theme.read(); };
		mq.addEventListener('change', follow);
		return () => mq.removeEventListener('change', follow);
	});
	const NAV = [{ to: '/', text: '목차' }, { to: '/flow', text: '흐름' }, { to: '/find', text: '찾아보기' }] as const;
	let main: HTMLElement;
</script>

<a class="skip" href="#main" onclick={(e) => { e.preventDefault(); main.focus(); main.scrollIntoView(); }}>본문으로 건너뛰기</a>
<header class="top">
	<div class="wrap bar">
		<a class="mark" href={toPage('/')}>{NAME}</a>
		<nav aria-label="전체">
			{#each NAV as n (n.to)}<a href={toPage(n.to)} aria-current={page.route.id === n.to ? 'page' : undefined}>{n.text}</a>{/each}
		</nav>
		<button type="button" class="lamp" onclick={() => theme.toggle()} aria-label={theme.dark ? '밝은 화면으로' : '어두운 화면으로'}>
			<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><circle cx="10" cy="10" r="7.25" fill="none" stroke="currentColor" stroke-width="1.5" /><path d="M10 2.75a7.25 7.25 0 0 1 0 14.5z" fill="currentColor" /></svg>
		</button>
	</div>
</header>
<main id="main" tabindex="-1" bind:this={main}>{@render children()}</main>
<footer><div class="wrap"><a href={toPage('/credits')}>자료와 출처</a></div></footer>

<style>
	.skip { position: absolute; left: -999px; top: 0; padding: 10px 16px; background: var(--ink); color: var(--paper); z-index: 20; }
	.skip:focus { left: 8px; top: 8px; }
	main:focus { outline: none; }
	footer { border-top: 1px solid var(--rule); padding: 18px 0 28px; font-size: 14px; }
	footer a { color: var(--ink2); text-decoration: none; }
	footer a:hover { text-decoration: underline; text-underline-offset: 0.2em; }
	.top { position: sticky; top: 0; z-index: 10; background: var(--paper); border-bottom: 1px solid var(--rule); }
	.bar { display: flex; align-items: center; gap: 28px; height: 56px; }
	.mark { font-family: var(--serif); font-weight: 700; font-size: 20px; letter-spacing: -0.02em; text-decoration: none; white-space: nowrap; }
	nav { display: flex; gap: 22px; margin-left: auto; font-size: 16px; }
	nav a { text-decoration: none; color: var(--ink2); padding: 8px 0; }
	nav a:hover, nav a[aria-current] { color: var(--ink); }
	nav a[aria-current] { box-shadow: 0 2px 0 var(--ink); }
	.lamp { display: grid; place-items: center; width: 44px; height: 44px; margin-right: -12px; border: 0; background: none; cursor: pointer; color: var(--ink2); }
	.lamp:hover { color: var(--ink); }
	/* 폭 360px 이하의 작은 휴대전화에서도 옆으로 밀리지 않게 */
	@media (max-width: 380px) { .bar { gap: 14px; } .mark { font-size: 18px; } nav { gap: 14px; font-size: 15px; white-space: nowrap; } .lamp { width: 40px; } }
</style>
