<script lang="ts" module>
	import type { Snippet } from 'svelte';
	import type { Tone } from './theme.svelte';
	import type { PredictProps } from './Predict.svelte';

	export interface LegendItem { tone: Tone; text: string; /** 기본은 점 */ mark?: 'dot' | 'ring' | 'line' | 'dash' | 'area' | 'tri' | 'square' | 'diamond' | 'hatch' }
	export interface Try { title: string; look: string; run?: () => void }
	export interface SimProps {
		/** 상황. 한두 문장 */
		intro: Snippet;
		stage: Snippet;
		controls?: Snippet;
		legend?: LegendItem[];
		predict: PredictProps;
		/** 지금 화면에서 일어난 일. 실제 숫자를 넣어 바뀌게 쓴다 */
		now: Snippet;
		/** 먼저 나온 방법과 달라진 점 한 문장. from 은 그 시뮬레이션의 slug */
		change?: { from: string; text: string };
		how: Snippet;
		formula?: Snippet;
		/** 식 옆에 놓을 그래프 */
		graph?: Snippet;
		tries: Try[];
		/** 이 방법이 못 하는 것 */
		limit: Snippet;
		/** 언제, 누가, 무슨 문제 때문에 */
		history: Snippet;
		/** 자료의 출처. 있으면 쓴다 */
		data?: string;
		/** 미리 계산해 두고 싣는 그래프나 숫자가 있으면 무엇인지 적는다. 예: '식 옆의 그래프(로봇 300대 평균)' */
		pre?: string;
	}
</script>

<script lang="ts">
	import { getContext } from 'svelte';
	import Predict from './Predict.svelte';
	import { bySlug, PARTS, type Entry } from '../data/catalog';
	import { READY, isReady } from '../data/ready';
	import { josa } from './format';
	import { toPage, toSim } from './links';

	let { intro, stage, controls, legend, predict, now, change, how, formula, graph, tries, limit, history, data, pre }: SimProps = $props();
	const ctx = getContext<{ entry: Entry; chapter: { n: number; part: number; title: string }; prev?: Entry; next?: Entry }>('sim');
	const e = $derived(ctx.entry);
	const from = $derived(change && bySlug.get(change.from));
	/* 같은 묶음은 같은 그림을 두고 방법만 바꾼다. 바로 건너갈 수 있게 늘 보여 준다 */
	const group = $derived(READY.filter((q) => q.ch === e.ch && q.sec === e.sec));
	let fig = $state<HTMLElement>();
	/* 그림이 길어 조작부가 화면 밖에 있으면 화면 아래에 붙여 둔다. 조작부가 너무 높으면 그림을 가리므로 붙이지 않는다 */
	let high = $state(0), tall = $state(0);

	const COMPUTE = {
		live: '화면의 숫자는 지금 이 브라우저가 계산합니다.',
		mini: '크기를 줄인 모델을 지금 이 브라우저가 실제로 계산합니다.',
		replay: '미리 계산해 둔 실제 결과를 골라서 보여 줍니다.'
	};
	function doTry(t: Try) {
		t.run?.();
		const top = fig?.getBoundingClientRect().top ?? 0;
		if (top < 0 || top > window.innerHeight * 0.4) fig?.scrollIntoView({ behavior: 'smooth', block: 'start' });
	}
</script>

<svelte:window bind:innerHeight={tall} />

{#snippet siblings()}
	{#if group.length > 1}
		<nav class="group" aria-label="같은 묶음">
			<h2>{e.sec}</h2>
			<ul>{#each group as g (g.slug)}<li>{#if g.slug === e.slug}<b aria-current="page">{g.name}</b>{:else}<a href={toSim(g.slug)}>{g.name}</a>{/if}<i class="num">{g.year}</i></li>{/each}</ul>
		</nav>
	{/if}
{/snippet}

<article class="wrap">
	<header>
		<div>
			<p class="crumb"><a href="{toPage('/')}#ch{ctx.chapter.n}">{PARTS[ctx.chapter.part]} › {ctx.chapter.title}</a></p>
			<div class="name"><h1>{e.name}</h1><p>{e.full[0] ? `${e.full[0]}, ` : ''}<span lang="en">{e.full[1]}</span></p></div>
			<p class="q">{e.question}</p>
			<div class="intro">{@render intro()}</div>
		</div>
		<div class="aside">{@render siblings()}</div>
	</header>

	<div class="figure" bind:this={fig}>
		<div class="predict"><Predict {...predict} /></div>
		<div class="work">
			<div class="stage">
				{#if legend?.length}
					<ul class="legend">{#each legend as l (l.text)}<li><i class={l.mark ?? 'dot'} style:--k="var(--{l.tone})"></i>{l.text}</li>{/each}</ul>
				{/if}
				{@render stage()}
			</div>
			{#if controls}<div class={['controls', { stick: high > 0 && high < tall * 0.32 }]} bind:clientHeight={high}>{@render controls()}</div>{/if}
		</div>
		<section class="now"><h2>지금 화면에서는</h2>{@render now()}</section>
	</div>
	<p class="credit">{COMPUTE[e.compute]}{#if pre}&ensp;미리 계산해 둔 것: {pre}.{/if}{#if data}&ensp;자료: {data}{/if}</p>

	<div class="text">
		<section><h2>작동 원리</h2><div class="body">{#if change && from}<p class="change">{#if isReady(from.slug)}<a href={toSim(from.slug)}>{from.name}</a>{:else}{from.name}{/if}{josa(from.name, '과').slice(from.name.length)} 다른 점: <b>{change.text}</b></p>{/if}{@render how()}</div></section>
		{#if formula || graph}
			<section><h2>{formula && graph ? '수식과 그래프' : formula ? '수식' : '그래프'}</h2><div class={['body math', { two: formula && graph }]}>{#if formula}<div>{@render formula()}</div>{/if}{#if graph}<div>{@render graph()}</div>{/if}</div></section>
		{/if}
		<section>
			<h2>해 보기</h2>
			<ol class="body tries">
				{#each tries as t (t.title)}
					<li>
						{#if t.run}<button type="button" onclick={() => doTry(t)}>{t.title}</button>{:else}<b>{t.title}</b>{/if}
						<p>{t.look}</p>
					</li>
				{/each}
			</ol>
		</section>
		<section><h2>한계</h2><div class="body">{@render limit()}</div></section>
		<section><h2>역사</h2><div class="body">{@render history()}</div></section>
	</div>

	<div class="below">{@render siblings()}</div>
	<nav class="turn" aria-label="앞뒤 시뮬레이션">
		{#if ctx.prev}<a class="prev" href={toSim(ctx.prev.slug)}><small>앞</small><b>{ctx.prev.name}</b><span>{ctx.prev.question}</span></a>{:else}<span></span>{/if}
		{#if ctx.next}<a class="next" href={toSim(ctx.next.slug)}><small>다음</small><b>{ctx.next.name}</b><span>{ctx.next.question}</span></a>{/if}
	</nav>
</article>

<style>
	header { padding-top: 20px; }
	header > div:first-child { max-width: 860px; }
	.aside { display: none; }
	.below { padding: 26px 0 30px; border-top: 1px solid var(--rule); }
	.group h2 { font-family: var(--sans); font-size: 15px; font-weight: 600; line-height: 1.5; margin: 0 0 4px; }
	.group ul { list-style: none; margin: 0; padding: 0; font-size: 15px; }
	.group li { display: flex; justify-content: space-between; gap: 16px; line-height: 1.6; }
	.group a { color: var(--ink2); text-decoration-color: transparent; }
	.group a:hover { color: var(--ink); text-decoration-color: currentColor; }
	.group i { all: unset; font-size: 14px; color: var(--ink3); font-variant-numeric: tabular-nums; }
	@media (max-width: 1039px) { .group li { padding: 5px 0; } }
	.crumb { margin: 0 0 2px; font-size: 15px; color: var(--ink2); }
	.crumb a { text-decoration-color: transparent; }
	.crumb a:hover { text-decoration-color: currentColor; }
	.name { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 14px; }
	.name p { margin: 0; font-size: clamp(14px, 1.2vw, 15px); line-height: 1.45; color: var(--ink2); }
	h1 { font-size: clamp(30px, 4vw, 42px); line-height: 1.15; }
	.q { margin: 6px 0 0; font-size: clamp(18px, 1.8vw, 20px); line-height: 1.5; font-weight: 600; }
	.intro { margin-top: 6px; color: var(--ink2); max-width: 44em; line-height: 1.7; }

	/* 좁은 화면: 그림 → 먼저 예상하기 → 조작 → 지금 화면에서는. 그림을 보고 예상한 다음 만져 보는 차례다.
	   조작부가 너무 높아 화면 아래에 붙이지 못하면 그림 바로 밑에 둔다. 그림과 조작이 떨어지면 안 된다 */
	.figure { display: flex; flex-direction: column; margin-top: 18px; border-top: 2px solid var(--ink); border-bottom: 1px solid var(--rule2); }
	.work { display: contents; }
	.predict { order: 1; padding: 16px 0 18px; border-top: 1px solid var(--rule); }
	.controls.stick { order: 2; }
	.now { order: 3; }
	.stage { padding: 16px 0 14px; min-width: 0; }
	.controls { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 16px 28px; padding: 14px 0 18px; border-top: 1px solid var(--rule); }
	.stick { position: sticky; bottom: 0; z-index: 4; background: var(--paper); box-shadow: -3px 0 var(--paper), 3px 0 var(--paper); }
	.now { padding: 16px 0 20px; border-top: 1px solid var(--rule); font-size: 16px; line-height: 1.7; }
	.now h2 { font-size: 18px; margin-bottom: 8px; }
	@media (min-width: 1040px) {
		header { display: grid; grid-template-columns: minmax(0, 1fr) 332px; column-gap: 40px; align-items: end; }
		.aside { display: block; }
		.below { display: none; }
		.figure { display: grid; grid-template-columns: minmax(0, 1fr) 332px; column-gap: 40px; grid-template-rows: auto 1fr; }
		.predict { grid-column: 2; grid-row: 1; padding: 18px 0 20px; border-top: 0; border-bottom: 1px solid var(--rule); }
		.now { grid-column: 2; grid-row: 2; border-top: 0; }
		.work { display: block; min-width: 0; grid-column: 1; grid-row: 1 / 3; }
		.controls { gap: 14px 20px; }
	}
	.legend { list-style: none; display: flex; flex-wrap: wrap; gap: 4px 18px; margin: 0 0 10px; padding: 0; font-size: 14px; line-height: 1.5; color: var(--ink2); }
	.legend li { display: flex; align-items: center; gap: 7px; }
	i { flex: none; width: 11px; height: 11px; background: var(--k); border-radius: 50%; }
	i.ring { background: none; border: 2.5px solid var(--k); }
	i.square { border-radius: 1px; }
	i.area { border-radius: 1px; width: 16px; opacity: 0.4; }
	i.line { height: 3px; width: 18px; border-radius: 2px; }
	i.dash { height: 0; width: 18px; background: none; border-radius: 0; border-top: 3px dashed var(--k); }
	i.tri { border-radius: 0; clip-path: polygon(50% 0, 100% 100%, 0 100%); width: 12px; }
	i.diamond { border-radius: 0; clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%); width: 13px; height: 13px; }
	i.hatch { border-radius: 1px; width: 18px; height: 12px; background: repeating-linear-gradient(135deg, transparent 0 3.5px, var(--k) 3.5px 5px); }
	.credit { margin: 10px 0 0; font-size: 14px; line-height: 1.6; color: var(--ink3); }

	.text { margin-top: 48px; }
	.text section { padding: 30px 0 34px; border-top: 1px solid var(--rule); display: grid; gap: 10px 40px; grid-template-columns: minmax(0, 1fr); }
	.text h2 { font-size: 22px; }
	.body { max-width: 42em; min-width: 0; }
	.change { padding-left: 14px; border-left: 3px solid var(--ink); }
	.math { max-width: none; }
	.math > div { min-width: 0; }
	.two { display: grid; gap: 28px 48px; }
	@media (min-width: 900px) {
		.text section { grid-template-columns: 188px minmax(0, 1fr); }
		.text h2 { padding-top: 2px; }
		.two { grid-template-columns: minmax(0, 1.08fr) minmax(0, 1fr); align-items: start; }
	}
	.tries { list-style: none; margin: 0; padding: 0; display: grid; gap: 18px; max-width: 46em; }
	.tries li { display: grid; gap: 6px; }
	.tries button { justify-self: start; min-height: 44px; padding: 8px 15px; border: 1px solid var(--hand); border-radius: 3px; background: none; font-size: 16px; font-weight: 600; line-height: 1.4; color: var(--hand-ink); cursor: pointer; text-align: left; }
	.tries button:hover { background: var(--hand-wash); }
	.tries p { margin: 0; color: var(--ink2); }
	@media (min-width: 900px) {
		.tries { max-width: none; gap: 14px; }
		.tries li { grid-template-columns: 300px minmax(0, 40em); gap: 28px; align-items: center; }
		.tries button { justify-self: stretch; }
	}

	.turn { display: grid; grid-template-columns: 1fr; border-top: 2px solid var(--ink); margin: 24px 0 72px; }
	.turn a { display: grid; gap: 1px; padding: 18px 0 20px; text-decoration: none; line-height: 1.5; border-bottom: 1px solid var(--rule); }
	.turn small { font-size: 14px; color: var(--ink3); }
	.turn b { font-family: var(--serif); font-size: 21px; font-weight: 600; }
	.turn a:hover b { text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 0.2em; }
	.turn span { font-size: 16px; color: var(--ink2); }
	@media (min-width: 720px) {
		.turn { grid-template-columns: 1fr 1fr; gap: 40px; }
		.turn a { border-bottom: 0; }
		.next { text-align: right; }
	}
</style>
