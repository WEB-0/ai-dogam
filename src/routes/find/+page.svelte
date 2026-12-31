<script lang="ts">
	import Head from '../Head.svelte';
	import { toSim } from '#kit/links.ts';
	import { ENTRIES, FIELDS } from '#data/catalog.ts';
	import { isReady } from '#data/ready.ts';
	let q = $state('');
	let field = $state('');
	const flat = (s: string) => s.toLowerCase().replace(/[\s·\-–()*‘’“”\u2060]/g, '');
	const all = [...ENTRIES].sort((a, b) => a.n - b.n).map((e) => ({ ...e, key: flat([e.n, e.name, e.en, ...e.full, e.slug, e.question, e.group, e.field].join('|')) }));
	const hits = $derived(all.filter((e) => (!field || e.field === field) && (!q.trim() || (/^\d+$/.test(q.trim()) ? String(e.n) === q.trim() || String(e.year) === q.trim() : e.key.includes(flat(q))))));
	const groups = $derived.by(() => { const m = new Map<string, typeof hits>(); for (const e of hits) { const k = `${e.field}|${e.group}`; m.set(k, [...(m.get(k) ?? []), e]); } return [...m]; });
</script>

<Head title="찾아보기" text="알고리즘 {ENTRIES.length}개를 이름, 영어 이름, 번호, 분야로 찾습니다." />

<div class="wrap">
	<h1>찾아보기</h1>
	<p class="lead">이름, 영어 이름, 번호로 찾습니다. 여기서는 읽는 순서가 아니라 알고리즘의 분야대로 늘어놓았습니다.</p>
	<div class="tools">
		<label><span class="vh">찾을 말</span><input type="search" bind:value={q} placeholder="예: 트랜스포머, SVM, 35" autocomplete="off" /></label>
		<fieldset>
			<legend class="vh">분야</legend>
			{#each ['', ...FIELDS] as f (f)}<label class={{ on: field === f }}><input type="radio" name="field" value={f} bind:group={field} />{f || '모두'}</label>{/each}
		</fieldset>
	</div>
	<p class="count" aria-live="polite">{hits.length ? `${hits.length}편` : '찾는 말이 들어간 시뮬레이션이 없습니다. 짧은 말로 다시 찾아 보세요.'}</p>
	{#each groups as [k, list] (k)}
		<section>
			<h2>{k.split('|')[1]}<small>{k.split('|')[0]}</small></h2>
			<ul>
				{#each list as e (e.n)}
					<li>
						<svelte:element this={isReady(e.slug) ? 'a' : 'div'} class="row" href={isReady(e.slug) ? toSim(e.slug) : undefined}>
							<i class="num">{e.n}</i><b>{e.name}{#if flat(e.en) !== flat(e.name)}<em>{e.en}</em>{/if}</b><span>{e.question}</span><small>{e.ch}장</small>
						</svelte:element>
					</li>
				{/each}
			</ul>
		</section>
	{/each}
</div>

<style>
	h1 { font-size: clamp(30px, 4vw, 42px); padding-top: 32px; }
	.lead { margin: 8px 0 0; color: var(--ink2); max-width: 40em; }
	.tools { display: grid; gap: 14px; margin-top: 20px; }
	input[type='search'] { width: min(100%, 460px); height: 48px; padding: 0 14px; font-size: 17px; border: 1.5px solid var(--ink); border-radius: 3px; background: var(--paper); }
	fieldset { border: 0; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 6px; }
	fieldset label { position: relative; display: grid; place-items: center; min-height: 40px; padding: 0 13px; border: 1px solid var(--rule2); border-radius: 3px; font-size: 15px; cursor: pointer; }
	fieldset .on { border-color: var(--hand); color: var(--hand-ink); background: var(--hand-wash); font-weight: 600; }
	fieldset label:has(:focus-visible) { outline: 2px solid var(--hand); outline-offset: 2px; }
	fieldset input { position: absolute; opacity: 0; inset: 0; margin: 0; cursor: pointer; }
	.count { margin: 18px 0 0; font-size: 15px; color: var(--ink2); }
	section { margin-top: 34px; }
	section:last-child { padding-bottom: 72px; }
	h2 { font-size: 21px; padding-bottom: 8px; border-bottom: 2px solid var(--ink); }
	h2 small { margin-left: 10px; font: 400 15px var(--sans); letter-spacing: 0; color: var(--ink3); }
	ul { list-style: none; margin: 0; padding: 0; }
	li { border-bottom: 1px solid var(--rule); }
	.row { display: grid; grid-template-columns: 36px minmax(0, 1fr) auto; gap: 0 10px; padding: 10px 0 11px; text-decoration: none; align-items: baseline; }
	i { font-style: normal; font-size: 14px; color: var(--ink3); }
	b { font-size: 17px; line-height: 1.5; }
	em { margin-left: 8px; font-style: normal; font-weight: 400; font-size: 14px; color: var(--ink3); }
	li span { grid-column: 2; font-size: 15px; line-height: 1.55; color: var(--ink2); }
	li small { grid-area: 1 / 3; font-size: 14px; color: var(--ink3); }
	a.row:hover b { text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 0.22em; }
	@media (min-width: 900px) {
		.row { grid-template-columns: 36px 340px minmax(0, 1fr) 44px; gap: 0 14px; }
		li span { grid-column: 3; font-size: 16px; }
		li small { grid-area: 1 / 4; text-align: right; }
	}
</style>
