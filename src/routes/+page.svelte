<script lang="ts">
	import { NAME } from '#data/site.ts';
	import Head from './Head.svelte';
	import { onMount } from 'svelte';
	import { toPage, toSim } from '#kit/links.ts';
	import { CHAPTERS, ENTRIES, PARTS, STARTER, byNumber } from '#data/catalog.ts';
	import { isReady } from '#data/ready.ts';
	import First from './First.svelte';

	/* 지금 읽고 있는 장을 옆 목록에 표시한다 */
	let at = $state(0);
	onMount(() => {
		const secs = [...document.querySelectorAll<HTMLElement>('.chapter')];
		const see = () => { let n = 0; for (const s of secs) if (s.getBoundingClientRect().top < 180) n = Number(s.dataset.n); at = n; };
		see();
		addEventListener('scroll', see, { passive: true });
		return () => removeEventListener('scroll', see);
	});
	/* 창이 낮아 옆 목록이 다 보이지 않으면, 지금 읽는 장이 보이게 목록을 함께 넘긴다 */
	let side: HTMLElement;
	$effect(() => {
		const a = at ? side.querySelector<HTMLElement>(`[href$="#ch${at}"]`) : null;
		if (a && side.scrollHeight > side.clientHeight) side.scrollTop += a.getBoundingClientRect().top - side.getBoundingClientRect().top - side.clientHeight / 2;
	});
	/* 이 쪽 안의 자리. 한 파일짜리 판에서는 주소의 # 뒤가 쪽 이름이라 앞에 쪽 주소를 함께 적는다 */
	const spot = (id: string) => `${toPage('/')}#${id}`;
</script>

<Head text="길 찾기에서 챗봇까지, AI의 바탕이 되는 알고리즘 {ENTRIES.length}가지를 직접 움직여 보는 그림으로 모은 도감" />

<div class="wrap">
	<section class="hero">
		<div class="say">
			<h1>{NAME}</h1>
			<p>길 찾기에서 챗봇까지, AI의 바탕이 되는 알고리즘 {ENTRIES.length}가지를 그림으로 모았습니다. 그림은 모두 직접 움직여 볼 수 있습니다.</p>
			<p class="go"><a href={spot('start')}>처음이라면 여기부터</a><a href={spot('contents')}>목차</a></p>
		</div>
		<First />
	</section>

	<section class="start" id="start">
		<h2>처음이라면</h2>
		<div>
			<p class="note">{STARTER.length}편을 차례대로 보면 AI가 무엇을 하고 있는지 큰 그림이 잡힙니다. 수학을 몰라도 됩니다.</p>
			<ol>
				{#each STARTER as e (e.n)}
					<li>{#if isReady(e.slug)}<a href={toSim(e.slug)}><b>{e.name}</b><span>{e.question}</span></a>{:else}<b>{e.name}</b><span>{e.question}</span>{/if}</li>
				{/each}
			</ol>
		</div>
	</section>

	<div class="contents" id="contents">
		<nav aria-label="장" bind:this={side}>
			<h2>목차</h2>
			<ol>
				{#each CHAPTERS as c (c.n)}
					{#if c.n === 1 || CHAPTERS[c.n - 2].part !== c.part}<li class="part">{PARTS[c.part]}</li>{/if}
					<li><a href={spot(`ch${c.n}`)} aria-current={at === c.n ? 'true' : undefined}><span class="num">{c.n}</span>{c.title}</a></li>
				{/each}
			</ol>
		</nav>
		<div class="list">
			{#each CHAPTERS as c (c.n)}
				{#if c.n === 1 || CHAPTERS[c.n - 2].part !== c.part}<p class="field">{PARTS[c.part]}</p>{/if}
				<section class="chapter" id="ch{c.n}" data-n={c.n}>
					<header>
						<p>{c.n}장</p>
						<h3>{c.title}</h3>
						<p class="q">{c.question}</p>
					</header>
					{#each c.sections as s (s.title)}
						{#if s.title !== c.title}<h4>{s.title}</h4>{/if}
						<ul class={{ lone: s.title === c.title }}>
							{#each s.items as n (n)}
								{const e = byNumber.get(n)!}
								<li>
									{#if isReady(e.slug)}<a href={toSim(e.slug)}><b>{e.name}</b><span>{e.question}</span><i class="num">{e.year}</i></a>
									{:else}<div><b>{e.name}</b><span>{e.question}</span><i class="num">{e.year}</i></div>{/if}
								</li>
							{/each}
						</ul>
					{/each}
				</section>
			{/each}
		</div>
	</div>
	<p class="foot">오른쪽 숫자는 그 방법이 처음 나온 해입니다. 이름이나 분야로 찾으려면 <a href={toPage('/find')}>찾아보기</a>를 여세요.</p>
</div>

<style>
	.hero { padding: 40px 0 44px; display: grid; grid-template-columns: minmax(0, 1fr); gap: 28px 56px; }
	h1 { font-size: clamp(40px, 6vw, 60px); font-weight: 700; line-height: 1.12; }
	.say p { margin: 14px 0 0; font-size: clamp(17px, 1.5vw, 19px); line-height: 1.7; max-width: 24em; }
	.say .go { display: flex; gap: 22px; font-weight: 600; font-size: 17px; }
	.go a { text-decoration-color: var(--ink); text-decoration-thickness: 1.5px; padding: 6px 0; }
	@media (min-width: 1040px) { .hero { grid-template-columns: 340px minmax(0, 1fr); align-items: start; padding: 52px 0 56px; } }

	.start { border-top: 2px solid var(--ink); padding: 26px 0 44px; display: grid; gap: 10px 40px; }
	h2 { font-size: 24px; }
	.note { color: var(--ink2); margin: 0 0 10px; }
	.start ol { list-style: none; margin: 0; padding: 0; display: grid; column-gap: 48px; }
	.start li { border-top: 1px solid var(--rule); }
	.start li, .start a { display: grid; }
	.start a { padding: 11px 0 12px; text-decoration: none; }
	.start li > b { padding-top: 11px; }
	.start li > span { padding-bottom: 12px; }
	.start b { font-size: 17px; line-height: 1.5; }
	.start span { font-size: 15px; line-height: 1.55; color: var(--ink2); }
	.start a:hover b { text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 0.22em; }
	@media (min-width: 720px) { .start ol { grid-template-columns: 1fr 1fr; } }
	@media (min-width: 1040px) { .start { grid-template-columns: 240px minmax(0, 1fr); } }

	.contents { border-top: 2px solid var(--ink); display: grid; gap: 0 40px; padding-top: 26px; }
	.contents nav ol { list-style: none; margin: 12px 0 0; padding: 0; font-size: 15px; line-height: 1.5; }
	.contents nav a { display: grid; grid-template-columns: 28px 1fr; padding: 2.5px 0; text-decoration: none; color: var(--ink2); }
	.contents nav a:hover, .contents nav a[aria-current] { color: var(--ink); }
	.contents nav a[aria-current] { font-weight: 650; }
	.part { margin: 11px 0 2px; font-size: 14px; font-weight: 600; color: var(--ink); }
	@media (max-width: 1039px) { .contents nav { padding-bottom: 28px; } .contents nav ol { columns: 2 260px; column-gap: 32px; } .contents nav a { padding: 7px 0; break-inside: avoid; } }
	@media (min-width: 1040px) {
		.contents { grid-template-columns: 240px minmax(0, 1fr); }
		.contents nav { position: sticky; top: 72px; align-self: start; max-height: calc(100vh - 84px); overflow-y: auto; scrollbar-width: thin; }
	}
	.field { margin: 0 0 20px; font: 650 20px/1.5 var(--sans); }
	.chapter + .field { padding-top: 18px; border-top: 2px solid var(--ink); }
	.chapter { padding: 0 0 52px; }
	.chapter header p { margin: 0; color: var(--ink2); }
	.chapter header > p:first-child { font-size: 15px; }
	h3 { font-size: clamp(25px, 2.6vw, 31px); }
	.chapter .q { margin-top: 5px; font-size: 17px; }
	h4 { margin: 26px 0 0; padding-bottom: 7px; font: 600 15px/1.5 var(--sans); letter-spacing: 0; color: var(--ink2); border-bottom: 1px solid var(--rule2); }
	.chapter ul { list-style: none; margin: 0; padding: 0; }
	.chapter .lone { margin-top: 18px; border-top: 1px solid var(--rule2); }
	.chapter li { border-bottom: 1px solid var(--rule); }
	.chapter li > * { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0 14px; padding: 9px 0 10px; text-decoration: none; }
	.chapter b { font-size: 17px; line-height: 1.5; }
	.chapter span { grid-column: 1; font-size: 15px; line-height: 1.55; color: var(--ink2); }
	.chapter i { grid-area: 1 / 2; font-style: normal; font-size: 14px; line-height: 25px; color: var(--ink3); }
	.chapter a:hover b { text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 0.22em; }
	.chapter li > div { color: var(--ink3); }
	@media (min-width: 800px) {
		.chapter li > * { grid-template-columns: 232px minmax(0, 1fr) 44px; align-items: baseline; gap: 0 20px; }
		.chapter span { grid-column: 2; font-size: 16px; }
		.chapter i { grid-area: 1 / 3; text-align: right; line-height: inherit; }
	}
	.foot { margin: 0; padding: 18px 0 72px; font-size: 15px; color: var(--ink2); }
	@media (min-width: 1040px) { .foot { padding-left: 280px; } }
</style>
