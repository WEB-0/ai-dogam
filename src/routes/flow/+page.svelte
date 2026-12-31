<script lang="ts">
	import Head from '../Head.svelte';
	import { toSim } from '#kit/links.ts';
	import { byNumber, bySlug, ENTRIES, type Entry } from '#data/catalog.ts';
	import { ancestors, children, heirs, lane, LANES, LINKS, parents } from '#data/lineage.ts';
	import { isReady } from '#data/ready.ts';
	import { josa } from '#kit/format.ts';

	/* 가로는 해. 1950년 전은 왼쪽에 좁게 모으고, 알고리즘이 쏟아져 나온 2010년 뒤는 한 해를 다섯 배 넓게 편다.
	   같은 줄, 같은 해에 겹치면 위아래로 쌓는다. */
	const W = 1200, L = 128, OLD = 92, GAP = 13, R = 5, WIDE = 34, NARROW = (W - L - OLD - 24 - WIDE * 14.5) / 60;
	const X = (y: number) => (y < 1950 ? L + 14 + (OLD - 32) * ((y - 1760) / 190) ** 2 : L + OLD + (y < 2010 ? (y - 1950) * NARROW : 60 * NARROW + (y - 2010) * WIDE));
	const TICKS = [1950, 1960, 1970, 1980, 1990, 2000, 2010, 2012, 2014, 2016, 2018, 2020, 2022, 2024];
	const rows = LANES.map((_, i) => ENTRIES.filter((e) => lane(e) === i).sort((a, b) => a.year - b.year || a.n - b.n));
	const spot = new Map<number, { x: number; y: number }>();
	const bands: { name: string; top: number; mid: number; bottom: number }[] = [];
	let top = 26;
	rows.forEach((row, i) => {
		const at: { x: number; k: number; n: number }[] = [];
		for (const e of row) { const x = X(e.year); let k = 0; while (at.some((q) => q.k === k && Math.abs(q.x - x) < 2 * R + 2)) k++; at.push({ x, k, n: e.n }); }
		const deep = Math.max(...at.map((q) => q.k)) + 1, h = deep * GAP + 16, mid = top + h / 2;
		for (const q of at) { const size = at.filter((p) => Math.abs(p.x - q.x) < 2 * R + 2).length, off = q.k % 2 ? -(q.k + 1) / 2 : q.k / 2; spot.set(q.n, { x: q.x, y: mid + (size > 1 ? off * GAP : 0) }); }
		bands.push({ name: LANES[i], top, mid, bottom: top + h });
		top += h;
	});
	const H = top + 6;

	let pick = $state(158);
	let over = $state<number | null>(null);
	const e = $derived(byNumber.get(pick)!);
	const up = $derived(parents(pick));
	const down = $derived(children(pick));
	/* 그림에서는 몇 다리 건너 이어진 것까지 모두 색으로 보이고, 아래 글에서는 바로 이어진 것만 까닭과 함께 적는다 */
	const upSet = $derived(new Set([pick, ...ancestors(pick)]));
	const downSet = $derived(new Set([pick, ...heirs(pick)]));
	const near = $derived(over === null ? null : byNumber.get(over)!);
	const bend = (a: number, b: number) => { const p = spot.get(a)!, q = spot.get(b)!, m = (p.x + q.x) / 2; return `M${p.x} ${p.y}C${m} ${p.y} ${m} ${q.y} ${q.x} ${q.y}`; };
	const on = (a: number, b: number) => (upSet.has(a) && upSet.has(b)) || (downSet.has(a) && downSet.has(b));

	/* 그림 속 이름표: 고른 것과 바로 이어진 것. 자리가 겹치면 뺀다 */
	const dots = [...spot.values()];
	const wide = (s: string) => [...s].reduce((a, c) => a + (c >= '가' ? 11.4 : c === ' ' ? 3.6 : /[A-Z]/.test(c) ? 8.7 : 6.6), 0);
	const names = $derived.by(() => {
		const out: { n: number; x: number; y: number; text: string; end: boolean; w: number }[] = [], box: [number, number, number, number][] = [];
		const far = [...upSet, ...downSet].sort((a, b) => byNumber.get(b)!.year - byNumber.get(a)!.year);
		for (const n of [pick, ...(over !== null ? [over] : []), ...[...up, ...down].map((q) => q.e.n), ...far]) {
			if (out.some((q) => q.n === n)) continue;
			const { x, y } = spot.get(n)!, text = byNumber.get(n)!.name, w = wide(text) + 14, main = n === pick || n === over, end = x + w > W - 8, l = main ? x - w / 2 : end ? x - w : x, t = main ? y - 28 : y - 9;
			if (!main && (box.some(([a, b, c, d]) => l < c && l + w > a && t < d && t + 18 > b) || dots.some((q) => q !== spot.get(n) && Math.abs(q.y - y) < 10 && q.x > l + (end ? 0 : 8) && q.x < l + w - (end ? 8 : 0)))) continue;
			box.push([l, t, l + w, t + 18]); out.push({ n, x: main ? Math.max(w / 2, Math.min(W - w / 2, x)) : x, y, text, end, w });
		}
		return out;
	});

	/* 화면이 좁아 그림이 옆으로 넘칠 때는 고른 점이 보이게 옮기고, 줄 이름은 왼쪽 끝에 남겨 둔다 */
	const SIDE = 100;
	let box: HTMLElement;
	let left = $state(0);
	let first = true;
	$effect(() => { const x = spot.get(pick)!.x; box.scrollTo({ left: x - (box.clientWidth + SIDE) / 2, behavior: first ? 'instant' : 'smooth' }); first = false; });

	const link = (slug: string) => bySlug.get(slug)!;
	const ERAS = [
		{ years: '1950년대–1970년대', title: '사람이 규칙을 적어 주다', text: '1955년 매카시와 동료들이 연구 모임을 제안하는 글에서 ‘인공지능’이라는 이름을 처음 썼고, 이듬해 여름 미국 다트머스 대학에서 그 모임이 열렸습니다. 이 무렵의 AI는 사람이 규칙을 적고 컴퓨터가 그 규칙을 따라 빠르게 찾았습니다. 길 찾기와 체스가 대표입니다. 배우는 기계인 퍼셉트론도 1958년에 나왔지만, 한 층짜리로는 선 하나로 가를 수 없는 문제를 풀지 못했습니다. 그 한계가 1969년에 책으로 알려진 뒤 신경망 연구가 크게 줄었습니다.', items: ['a-star', 'minimax', 'logic', 'expert-system', 'perceptron'] },
		{ years: '1980년대–1990년대', title: '규칙 대신 자료에서 배우다', text: '세상의 규칙을 사람이 모두 적을 수는 없었습니다. 그래서 예를 많이 보여 주고 확률과 통계로 스스로 맞히게 하는 방법이 자리를 잡았습니다. 여러 층의 신경망을 가르치는 역전파도 1980년대에 널리 알려졌지만, 깊은 신경망을 제대로 가르치기에는 자료와 컴퓨터가 아직 모자랐습니다.', items: ['backprop', 'decision-tree', 'svm', 'hmm', 'q-learning', 'lstm'] },
		{ years: '2000년대', title: '여럿이 함께 맞히고, 추천하다', text: '1990년대 후반부터 인터넷에 자료가 쌓이면서 검색과 추천이 이런 알고리즘의 큰 쓰임새가 되었습니다. 결정나무 수백 그루의 답을 모으는 것처럼 여러 모델을 합치는 방법도 널리 쓰였습니다. 2009년 넷플릭스가 연 별점 맞히기 대회에서는 모델 수백 개를 섞은 팀이 우승했습니다.', items: ['pagerank', 'random-forest', 'gradient-boosting', 'matrix-factorization'] },
		{ years: '2012년–2016년', title: '신경망이 깊어지다', text: '2012년 사진 알아맞히기 대회에서 깊은 신경망이 큰 차이로 이겼습니다. 다섯 번 안에 맞히지 못한 비율이 15.3%로, 2위의 26.2%보다 훨씬 낮았습니다. 그 뒤로 그래픽 카드로 빠르게 계산하고 깊어도 배우게 하는 요령이 잇달아 나왔고, 없던 그림을 만드는 신경망도 이 무렵에 여럿 나왔습니다. 2016년 3월에는 알파고가 이세돌 9단을 4 대 1로 이겼습니다.', items: ['cnn', 'dropout', 'resnet', 'word2vec', 'dqn', 'gan'] },
		{ years: '2017년–지금', title: '한꺼번에 읽고, 만들어 내다', text: '2017년에 나온 트랜스포머는 문장을 앞에서부터 차례로 읽지 않고 한꺼번에 살펴보는 방식을 널리 퍼뜨렸습니다. 같은 구조가 글, 사진, 소리로 퍼졌고 크게 키울수록 잘했습니다. 2022년 말 챗GPT가 나온 뒤로는 사람의 뜻에 맞추기, 밖에서 찾아 쓰기, 작고 빠르게 만들기가 더 중요한 숙제가 되었습니다. 그 바탕이 되는 방법은 대부분 그 전에 나와 있었습니다.', items: ['transformer', 'bert', 'gpt', 'diffusion', 'rlhf', 'rag'] }
	];
</script>

<Head title="AI의 역사" text="AI가 어떻게 바뀌어 왔는지, 알고리즘 {ENTRIES.length}개가 서로 어떻게 이어지는지 보여 줍니다." />

{#snippet side(title: string, list: { e: Entry; why: string }[], all: number, none: string)}
	<div>
		<h3>{title}</h3>
		{#if list.length}
			<ol>{#each list as q (q.e.n)}<li><span class="num">{q.e.year}</span><p><button type="button" onclick={() => (pick = q.e.n)}>{q.e.name}</button>{q.why}</p></li>{/each}</ol>
			{#if all > list.length}<p class="none">몇 다리 건너까지 세면 {all}개입니다.</p>{/if}
		{:else}<p class="none">{none}</p>{/if}
	</div>
{/snippet}

<div class="wrap">
	<h1>AI의 역사</h1>
	<p class="lead">점 하나가 알고리즘 하나입니다. 누르면 어떤 생각을 이어받았고 어디로 이어졌는지 선으로 보입니다.</p>

	<div class="figure">
		<ul class="key"><li><i class="up"></i>이어받은 것</li><li><i class="me"></i>고른 것</li><li><i class="down"></i>여기서 이어진 것</li></ul>
		<div class="scroll" bind:this={box} onscroll={() => (left = box.scrollLeft)}>
			<svg viewBox="0 0 {W} {H}" width={W} height={H} role="group" aria-label="알고리즘이 나온 해와 이어진 관계">
				{#each bands as b, i (b.name)}
					{#if i % 2 === 0}<rect class="band" x="0" y={b.top} width={W} height={b.bottom - b.top} />{/if}
				{/each}
				{#each TICKS as y (y)}<line class="tick" x1={X(y)} x2={X(y)} y1="22" y2={H - 6} /><text class="year" x={X(y)} y="14" text-anchor="middle">{y}</text>{/each}
				<text class="year" x={L + 6} y="14">그 전</text>
				{#each LINKS as [a, b] (`${a}-${b}`)}<path class={{ on: on(a, b) }} d={bend(a, b)} />{/each}
				{#each ENTRIES as q (q.n)}
					{const p = $derived(spot.get(q.n)!)}
					<circle class={{ dot: true, up: q.n !== pick && upSet.has(q.n), down: q.n !== pick && downSet.has(q.n), me: q.n === pick, dim: !upSet.has(q.n) && !downSet.has(q.n) }} cx={p.x} cy={p.y} r={q.n === pick ? R + 2.5 : R} />
					<circle class="hit" cx={p.x} cy={p.y} r="7" role="button" tabindex="-1" aria-label="{q.year}년 {q.name}" onpointerenter={() => (over = q.n)} onpointerleave={() => (over = null)} onclick={() => (pick = q.n)} onkeydown={(k) => k.key === 'Enter' && (pick = q.n)} />
				{/each}
				{#each names as t (t.n)}
					{const main = $derived(t.n === pick || t.n === over)}
					{#if !main}<rect class={{ band: lane(byNumber.get(t.n)!) % 2 === 0, back: true }} x={t.end ? t.x - t.w + 1 : t.x + 9} y={t.y - 9} width={t.w - 10} height="18" />{/if}
					<text class={['name', { strong: main }]} x={main ? t.x : t.end ? t.x - 11 : t.x + 11} y={main ? t.y - 13 : t.y + 4.5} text-anchor={main ? 'middle' : t.end ? 'end' : 'start'}>{t.text}</text>
				{/each}
				<g transform="translate({left} 0)">
					{#each bands as b, i (b.name)}<rect class={{ back: true, band: i % 2 === 0 }} x="0" y={b.top} width={SIDE} height={b.bottom - b.top} /><text class="lane" x="0" y={b.mid + 5}>{b.name}</text>{/each}
				</g>
			</svg>
		</div>
		<div class="card">
			<div>
				<h2>{near && near.n !== pick ? near.name : e.name}</h2>
				<p class="y num">{(near ?? e).year}년</p>
				<p>{(near ?? e).question}</p>
				{#if isReady((near ?? e).slug)}<p><a href={toSim((near ?? e).slug)}>직접 해 보기</a></p>{/if}
			</div>
			{@render side(`${josa(e.name, '이')} 이어받은 것`, up, upSet.size - 1, '이 목록 안에서는 처음입니다.')}
			{@render side(`${e.name}에서 이어진 것`, down, downSet.size - 1, '이 목록 안에서는 아직 없습니다.')}
		</div>
	</div>

	<div class="eras">
		{#each ERAS as a (a.title)}
			<section>
				<p class="years">{a.years}</p>
				<div>
					<h2>{a.title}</h2>
					<p>{a.text}</p>
					<ul>{#each a.items as s (s)}<li>{#if isReady(s)}<a href={toSim(link(s).slug)}>{link(s).name}</a>{:else}{link(s).name}{/if}</li>{/each}</ul>
				</div>
			</section>
		{/each}
	</div>
</div>

<style>
	h1 { font-size: clamp(30px, 4vw, 42px); padding-top: 32px; }
	.lead { margin: 8px 0 0; color: var(--ink2); max-width: 42em; }
	.figure { margin-top: 20px; border-top: 2px solid var(--ink); padding-top: 14px; }
	.key { list-style: none; display: flex; gap: 18px; margin: 0 0 8px; padding: 0; font-size: 14px; color: var(--ink2); }
	.key li { display: flex; align-items: center; gap: 7px; }
	.key i { width: 11px; height: 11px; border-radius: 50%; background: var(--model); }
	.key .me { background: var(--hand); }
	.key .down { background: var(--good); }
	svg { max-width: none; }
	@media (min-width: 1280px) { svg { width: 100%; height: auto; } }
	.band { fill: var(--paper2); }
	.back { fill: var(--paper); pointer-events: none; }
	.back.band { fill: var(--paper2); }
	.lane { font-size: 13px; fill: var(--ink2); }
	.year { font-size: 13px; fill: var(--ink3); font-variant-numeric: tabular-nums; }
	.tick { stroke: var(--rule); }
	path { fill: none; stroke: var(--rule2); stroke-width: 1; opacity: 0.38; }
	path.on { stroke: var(--ink2); stroke-width: 1.5; opacity: 1; }
	.dot { fill: var(--ink); stroke: var(--paper); stroke-width: 1.5; }
	.dot.dim { fill: var(--rule2); }
	.dot.up { fill: var(--model); }
	.dot.down { fill: var(--good); }
	.dot.me { fill: var(--hand); }
	.hit { fill: transparent; cursor: pointer; outline: none; }
	.name { font-size: 13px; fill: var(--ink); paint-order: stroke; stroke: var(--paper); stroke-width: 4px; stroke-linejoin: round; pointer-events: none; }
	.strong { font-weight: 700; font-size: 14px; }

	.card { display: grid; gap: 22px 40px; padding: 20px 0 26px; border-top: 1px solid var(--rule); border-bottom: 1px solid var(--rule2); }
	.card h2 { font-size: 24px; }
	.card p { margin: 2px 0 6px; }
	.y { color: var(--ink3); font-size: 15px; }
	h3 { font: 600 15px/1.6 var(--sans); letter-spacing: 0; color: var(--ink2); }
	.card ol { list-style: none; margin: 6px 0 0; padding: 0; font-size: 15px; line-height: 1.5; }
	.card li { display: grid; grid-template-columns: 46px 1fr; padding: 5px 0; }
	.card li span { color: var(--ink3); }
	.card li p { margin: 0; color: var(--ink2); }
	.card button { display: block; border: 0; background: none; padding: 0; text-align: left; font-weight: 600; color: var(--ink); cursor: pointer; }
	.card button:hover { text-decoration: underline; text-underline-offset: 0.2em; }
	.none { color: var(--ink3); font-size: 15px; }
	@media (min-width: 900px) { .card { grid-template-columns: 280px 1fr 1fr; min-height: 340px; } }

	.eras { margin: 48px 0 72px; }
	.eras section { border-top: 1px solid var(--rule); padding: 26px 0 30px; display: grid; gap: 4px 40px; }
	.eras h2 { font-size: 23px; }
	.years { margin: 0; color: var(--ink2); }
	.eras div > p { margin: 10px 0 0; max-width: 42em; }
	.eras ul { list-style: none; margin: 12px 0 0; padding: 0; display: flex; flex-wrap: wrap; gap: 4px 18px; font-size: 16px; color: var(--ink2); }
	@media (min-width: 900px) { .eras section { grid-template-columns: 188px minmax(0, 1fr); } .years { padding-top: 3px; } }
</style>
