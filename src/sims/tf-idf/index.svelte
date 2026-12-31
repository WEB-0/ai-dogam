<script lang="ts">
	import { flip } from 'svelte/animate';
	import { Sim, Choice, Toggle, Btn, Chart, Formula, tex, fmt, pct, josa } from '#kit';
	import { STORIES, STORY_SOURCE } from '../../worlds/story/corpus';
	import { PASSAGES, chunks, keysOf, nameOf, words } from '../../worlds/counts/texts';
	import Passage from '../../worlds/counts/Passage.svelte';
	import StoryMap from '../../worlds/counts/StoryMap.svelte';
	import { count, flat, rare, replace, search, weigh } from './algo';

	/* 조사를 뗀 셈과 떼지 않은 셈을 미리 해 둔다 */
	const WHOLE = STORIES.map((s) => chunks(s.text));
	const FINE = count(PASSAGES.map(keysOf)), ROUGH = count(WHOLE.map(keysOf)), N = STORIES.length;
	const ORDER = STORIES.map((_, i) => i), BAND = 15, ASK = '달리기에서 누가 이겼을까';

	let at = $state(0), mode = $state<'count' | 'shave'>('count'), split = $state(true), pick = $state('우산'), query = $state(ASK);
	/** 한 글자를 일부러 틀리게 쓴 본문 */
	let typo = $state<string | null>(null);

	const shave = $derived(mode === 'shave');
	const cut = (t: string) => (split ? words(t) : chunks(t));
	const items = $derived(typo ? cut(typo) : split ? PASSAGES[at] : WHOLE[at]);
	const base = $derived(split ? FINE : ROUGH);
	const c = $derived(typo ? replace(base, at, keysOf(items)) : base);
	const tf = $derived(c.docs[at]), rule = $derived(shave ? rare : flat);
	const score = $derived(weigh(c, tf, rule));
	const top = $derived(Math.max(...score.values(), 1e-9));
	const share = (k: string) => (score.get(k) ?? 0) / top;

	/* 점수 차례. 고른 낱말이 앞자리에 없으면 맨 아래에 붙여 보인다 */
	const ranks = $derived([...score].map(([key, s]) => ({ key, s, n: tf.get(key)!, df: c.df.get(key)! })).sort((a, b) => b.s - a.s).map((r, i) => ({ ...r, rank: i + 1 })));
	const LIST = 6;
	const shown = $derived.by(() => { const own = ranks.find((r) => r.key === pick); return !own || own.rank <= LIST ? ranks.slice(0, LIST) : [...ranks.slice(0, LIST - 1), own]; });
	const sel = $derived(ranks.find((r) => r.key === pick) ?? ranks[0]);
	const idf = $derived(rare(N, sel.df));

	const asked = $derived(keysOf(cut(query)));
	const found = $derived(search(c, asked, rule).slice(0, 3));
	const first = $derived(found[0]);
	/* 찾은 글이 없는 까닭. 겹친 말이 있어도 200편 모두에 나오는 말뿐이면 점수가 0이다 */
	const why = $derived(!asked.length ? '찾을 말을 적으면 비슷한 이야기가 나옵니다.' : asked.some((k) => c.df.has(k)) ? '겹치는 말이 200편 모두에 나오는 말뿐이라 어느 이야기나 0점입니다.' : '겹치는 낱말이 있는 이야기가 한 편도 없습니다.');
	/** 첫째 글의 점수 가운데 가장 크게 보탠 낱말의 몫 */
	const lead = $derived(first ? first.hits[0].part / first.score : 0);
	/* 어느 글에도 없는 말. 한 글자짜리는 낱말을 잘못 자른 것일 수 있어 빼고 보인다 */
	const unknown = $derived([...new Set(asked.filter((k) => !c.df.has(k)).map(nameOf))].filter((w) => w.length > 1));

	const best = (i: number, s = split) => { const k = s ? FINE : ROUGH; return [...weigh(k, k.docs[i], rare)].sort((a, b) => b[1] - a[1])[0][0]; };
	/** 사람 이름의 점수가 가장 높은 글의 수 */
	const NAMED = ORDER.filter((i) => { const k = best(i, true); return PASSAGES[i].find((w) => w.key === k)?.kind === '이름'; }).length;
	function open(i: number, key?: string) { at = i; typo = null; pick = key ?? best(i); }
	/* 조사를 떼거나 붙이면 낱말이 달라지므로 고른 낱말도 맞춰 바꾼다 */
	function resplit() { if (typo) typo = null; const same = (split ? words(pick)[0]?.key : [...ROUGH.docs[at].keys()].find((k) => words(k)[0]?.key === pick)) ?? ''; pick = c.docs[at].has(same) ? same : best(at); }
	function set(o: { at?: number; shave: boolean; split?: boolean; pick: string; query?: string; typo?: string | null }) { at = o.at ?? 0; mode = o.shave ? 'shave' : 'count'; split = o.split ?? true; typo = o.typo ?? null; pick = o.pick; query = o.query ?? ASK; }

	const curve: [number, number][] = Array.from({ length: N }, (_, i) => [i + 1, rare(N, i + 1)]);
	const jo = (w: string, j: Parameters<typeof josa>[1]) => josa(w, j).slice(w.length);
</script>

<Sim
	legend={[{ tone: 'model', text: '낱말의 점수 (밑줄이 굵을수록 높음)', mark: 'line' }, { tone: 'ink2', text: '고른 낱말이 나온 글', mark: 'square' }, { tone: 'hand', text: '고른 낱말, 펼친 글', mark: 'ring' }]}
	predict={{
		ask: '1번 글에는 ‘우산’도 네 번, ‘은·는’도 네 번 나옵니다. 흔한 말을 깎으면 ‘은·는’의 점수는 얼마가 될까요?',
		options: ['‘우산’의 절반쯤', '‘우산’의 10분의 1쯤', '0점'],
		answer: 2,
		because: '‘은·는’은 200편 모두에 나옵니다. 어느 글에나 있는 말은 이 글을 다른 글과 구별해 주지 못하므로 0을 곱합니다. 백 번 나와도 0점입니다.',
		check: '‘흔한 말 깎기’를 고르고 본문의 ‘는’을 눌러 보세요.'
	}}
	tries={[
		{ title: '‘은·는’이 나온 글 보기', look: '네 번이나 나왔지만 200칸이 모두 켜집니다. 어느 글에나 있는 말로는 이 글이 무슨 이야기인지 알 수 없습니다.', run: () => set({ shave: false, pick: '##는' }) },
		{ title: '글자 하나 틀리게 쓰기', look: '‘가방’을 ‘가빵’으로 잘못 썼습니다. 한 번 나왔을 뿐인데 ‘우산’ 다음으로 점수가 높습니다. 이 계산은 뜻을 모르고, 200편에 하나뿐인 말을 가장 드문 말로 칩니다.', run: () => set({ shave: true, pick: '가빵', typo: STORIES[0].text.replace('가방에서', '가빵에서') }) },
		{ title: '조사를 붙인 채 세기', look: '‘우산’ 네 번이 ‘우산을’ 두 번, ‘우산이’ 한 번, ‘우산’ 한 번으로 갈라집니다. ‘달리기에서’라고 적힌 글이 없어 달리기 이야기도 찾지 못합니다.', run: () => set({ shave: true, split: false, pick: '우산을' }) },
		{ title: '‘개’로 강아지 찾기', look: '낮잠 자는 강아지 이야기가 있는데도 사과를 다섯 ‘개’ 딴 이야기가 먼저 나옵니다. 글자가 같은지만 볼 뿐 뜻은 보지 않습니다. 뜻으로 찾는 방법은 뒤에 나올 문장 임베딩에서 봅니다.', run: () => set({ at: 33, shave: true, pick: '개', query: '개가 낮잠을 잔다' }) }
	]}
	data="{STORY_SOURCE}. 200편."
>
	{#snippet intro()}
		<p>글 한 편을 낱말 몇 개로 나타내려고 합니다. 많이 나온 말부터 고르면 ‘는’, ‘가’, ‘를’이 앞자리를 차지합니다. 다른 글에도 얼마나 나오는지 함께 세면 이런 말을 걸러 낼 수 있습니다.</p>
	{/snippet}

	{#snippet stage()}
		<p class="cap">{at + 1}번 글 ‘{STORIES[at].plot}’<small>낱말을 누르면 그 낱말이 나온 글이 아래 200칸에 켜집니다</small></p>
		<Passage {items} label="펼친 이야기. 낱말을 고르면 그 낱말이 나온 글이 아래 200칸에 켜집니다" can={(w) => !w.mark} picked={(w) => !w.mark && w.key === pick} onpick={(w) => (pick = w.key)} css={(w) => (w.mark ? 'color:var(--ink3)' : `color:color-mix(in oklab, var(--ink) ${Math.round(Math.min(1, share(w.key) * 1.6) * 100)}%, var(--ink3));font-weight:${share(w.key) > 0.3 ? 650 : 450}`)}>
			{#snippet under(w)}{#if !w.mark}<i class="band" style:height="{(share(w.key) * BAND).toFixed(1)}px"></i>{/if}{/snippet}
		</Passage>

		<div class="two">
			<div>
				<p class="cap">‘{nameOf(sel.key)}’{jo(nameOf(sel.key), '이')} 나온 글 <b class="num">{sel.df}편</b><small>한 칸이 이야기 한 편, 누르면 펼칩니다</small></p>
				<StoryMap label="이야기 200편. 진한 칸은 고른 낱말이 나온 글" order={ORDER} fill={(i) => (c.docs[i].has(sel.key) ? 'var(--ink2)' : undefined)} picked={at} onpick={(i) => open(i)} title={(i) => `${i + 1}번 ${STORIES[i].plot}`} tall={15} />
			</div>
			<div>
				<p class="cap">이 글의 낱말 점수<small>{shave ? '이 글에 나온 횟수 × 드문 정도' : '이 글에 나온 횟수'}</small></p>
				<ol class="ranks">
					{#each shown as r (r.key)}
						<li class={{ on: r.key === pick, far: r.rank > LIST }} title="{r.rank}번째로 높은 점수" animate:flip={{ duration: 450 }}>
							<span class="word">{nameOf(r.key)}</span>
							<span class="sum num">{r.n}번{#if shave}&nbsp;× {fmt(rare(N, r.df), 2)}{/if}</span>
							<span class="lane"><i style:width="{(share(r.key) * 100).toFixed(1)}%"></i></span>
							<b class="num">{shave ? fmt(r.s, 1) : r.s}</b>
						</li>
					{/each}
				</ol>
			</div>
		</div>

		<div class="find">
			<label><span>이 점수로 비슷한 이야기 찾기</span><input type="text" bind:value={query} maxlength="40" spellcheck="false" autocomplete="off" placeholder="찾을 말" /></label>
			<ol>
				{#each found as r (r.i)}
					<li><button type="button" onclick={() => open(r.i)}><b class="num">{fmt(r.score, 2)}</b><span class="line"><b>{STORIES[r.i].plot}</b> {STORIES[r.i].text}</span><span class="hits">겹친 말 {#each r.hits.slice(0, 3) as h, k (h.word)}{k ? ', ' : ''}‘{nameOf(h.word)}’ {h.times}번{/each}</span></button></li>
				{/each}
				{#if !first}<li class="none">{why}</li>{/if}
			</ol>
		</div>
	{/snippet}

	{#snippet controls()}
		<Choice label="점수 매기는 법" bind:value={mode} options={[{ value: 'count', label: '세기만 하기' }, { value: 'shave', label: '흔한 말 깎기 (TF-IDF)' }]} />
		<Toggle label="조사를 떼고 세기" bind:checked={split} onchange={resplit} />
		<Btn onclick={() => open((at + 47) % N)}>다른 글 펼치기</Btn>
	{/snippet}

	{#snippet now()}
		{#if shave}
			<p>‘{nameOf(sel.key)}’{jo(nameOf(sel.key), '은')} 이 글에 {sel.n}번, {sel.df === N ? '200편 모두에' : `200편 가운데 ${sel.df}편에`} 나옵니다. 드문 정도 {fmt(idf, 2)}{jo(fmt(idf, 2), '을')} 곱해 <b class="num">{fmt(sel.s, 1)}점</b>입니다.</p>
		{:else}
			<p>‘{nameOf(sel.key)}’{jo(nameOf(sel.key), '은')} 이 글에 <b class="num">{sel.n}번</b> 나옵니다. 다른 글까지 보면 {sel.df === N ? '200편 모두에' : `200편 가운데 ${sel.df}편에`} 나옵니다.</p>
		{/if}
		<p>{#if !first}{why}{:else}찾기에서 맨 위에 온 글은 ‘{STORIES[first.i].plot}’입니다. {#if lead >= 0.985}점수는 거의 모두{:else}점수의 <b class="num">{pct(lead)}</b>가{/if} ‘{nameOf(first.hits[0].word)}’에서 나왔습니다.{/if}{#if unknown.length}{' '}‘{unknown[0]}’{jo(unknown[0], '은')} 어느 이야기에도 없는 말이라 셀 수 없습니다.{/if}</p>
	{/snippet}

	{#snippet how()}
		<p>낱말마다 두 가지를 셉니다. <b>이 글에 나온 횟수</b>와, 200편 가운데 그 낱말이 <b>나온 글의 수</b>입니다. 나온 글이 적을수록 드문 말이므로 큰 수를 곱해 줍니다. 모든 글에 나온 말에는 0을 곱합니다. 받침에 따라 모양만 바뀌는 ‘은’과 ‘는’은 같은 낱말로 셉니다.</p>
		<p>찾을 때도 같은 점수를 씁니다. 찾을 말에 든 낱말에도 점수를 매긴 다음, 점수 높은 낱말이 겹치는 글을 위로 올립니다. ‘달리기에서 누가 이겼을까’로 찾을 때 세기만 하면 ‘이·가’가 많은 글이 올라오고, 흔한 말을 깎으면 ‘달리기’가 나온 글이 올라옵니다. 찾은 글 앞의 숫자는 찾을 말과 그 글의 낱말 점수가 얼마나 닮았는지를 0에서 1 사이로 잰 것입니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{\text{점수}}=\underbrace{\mathrm{tf}}_{\text{이 글에 나온 횟수}}\times\underbrace{\ln\frac{N}{\mathrm{df}}}_{\text{드문 정도}}`} say="점수는 이 글에 나온 횟수에, 글의 수를 그 낱말이 나온 글의 수로 나눈 값의 로그를 곱한 것">
			N은 글의 수, df는 그 낱말이 나온 글의 수입니다. ln은 자연로그로, 큰 배수를 완만하게 줄여 줍니다. 20편에 한 편꼴로 나온 말은 3.0, 200편에 한 편뿐인 말은 5.3이 됩니다.
		</Formula>
		<Formula html={tex`\live{n}{4}\times\ln\frac{200}{\live{df}{10}}=\live{n}{4}\times\live{idf}{2.996}=\model{\live{s}{11.98}}`} live={{ n: sel.n, df: sel.df, idf: fmt(idf, 3), s: fmt(sel.n * idf, 2) }} say="지금 고른 낱말의 횟수와 나온 글의 수를 넣은 식">
			지금 고른 ‘{nameOf(sel.key)}’의 숫자를 넣은 식입니다. 횟수를 TF(Term Frequency), 드문 정도를 IDF(Inverse Document Frequency)라고 합니다. 둘을 곱해서 TF-IDF입니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="나온 글의 수에 따른 드문 정도" series={[{ name: '드문 정도', data: curve, tone: 'model' }]} x={[0, N]} y={[0, 5.6]} height={230} xlabel="그 낱말이 나온 글의 수" ylabel="곱하는 수" fx={(v) => `${Math.round(v)}편`} vline={{ at: sel.df, text: `${nameOf(sel.key)} ${sel.df}편` }} />
	{/snippet}

	{#snippet limit()}
		<p>점수가 높다고 뜻이 중요한 말은 아닙니다. 200편 가운데 {NAMED}편에서는 ‘지우’ 같은 사람 이름의 점수가 가장 높습니다. ‘개’와 ‘강아지’는 아무 관계 없는 말로 봅니다. 식은 프로그램마다 조금 달라서, 파이썬에서 많이 쓰는 scikit-learn은 곱하는 수에 1을 더해 모든 글에 나온 말도 0점이 되지 않게 합니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1972년 스파크 존스가 문서를 더 잘 찾으려고, 드문 낱말이 겹치면 더 큰 점수를 주는 방법을 냈습니다. 한 글에 나온 횟수로 낱말의 무게를 재는 생각은 그보다 앞서 1950년대 룬까지 거슬러 올라갑니다. 뒤에 솔턴이 이 둘을 곱해 하나의 점수로 합쳤습니다.</p>
	{/snippet}
</Sim>

<style>
	.band { position: absolute; left: 1px; right: 1px; top: calc(100% - var(--under) + 1px); background: var(--model); transition: height 0.45s ease; }
	.two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 8px 36px; margin-top: 14px; }
	.cap { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 8px; margin: 0 0 8px; font-size: 15px; font-weight: 600; line-height: 1.4; }
	.cap small { font-size: 13px; font-weight: 400; color: var(--ink2); }
	.ranks { list-style: none; margin: 0; padding: 0; font-size: 15px; line-height: 1.3; }
	.ranks li { display: grid; grid-template-columns: 5.2em 5.4em minmax(30px, 1fr) 2.6em; align-items: center; gap: 8px; height: 26px; }
	.far { border-top: 1px dashed var(--ink3); }
	.ranks b { text-align: right; font-weight: 550; }
	.on .word, .ranks .on b { font-weight: 700; }
	.on .word { color: var(--hand-ink); }
	.sum { color: var(--ink2); }
	.lane { height: 13px; background: linear-gradient(var(--rule2), var(--rule2)) left / 1px 100% no-repeat; }
	.lane i { display: block; height: 100%; background: var(--model); transition: width 0.45s ease; }
	.find { margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--rule); }
	.find label { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; font-size: 15px; font-weight: 600; }
	input { flex: 1 1 260px; min-width: 0; height: 40px; padding: 0 12px; border: 1px solid var(--rule2); border-radius: 3px; background: var(--paper); font-size: 16px; font-weight: 500; }
	input:hover, input:focus { border-color: var(--hand); }
	.find ol { list-style: none; margin: 6px 0 0; padding: 0; min-height: 108px; }
	.find button { display: grid; grid-template-columns: 2.6em minmax(0, 1fr) auto; align-items: center; gap: 10px; width: 100%; min-height: 36px; padding: 0; border: 0; background: none; text-align: left; font-size: 15px; line-height: 1.35; cursor: pointer; }
	.find button > .num { color: var(--model-ink); }
	.find button:hover .line b { text-decoration: underline; text-underline-offset: 0.2em; }
	.line { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ink2); }
	.line b { color: var(--ink); margin-right: 4px; }
	.hits { font-size: 14px; color: var(--ink2); white-space: nowrap; }
	.none { padding: 8px 0; font-size: 15px; color: var(--ink2); }
	@media (max-width: 640px) {
		.two { grid-template-columns: minmax(0, 1fr); gap: 16px; }
		.find button { grid-template-columns: 2.6em minmax(0, 1fr); padding: 5px 0; gap: 0 8px; }
		.hits { grid-column: 2; }
	}
</style>
