<script lang="ts">
	import { Sim, Choice, Formula, M, Player, Runner, tex, itex, fmt, josa, pct } from '#kit';
	import { STORY_SOURCE } from '../../worlds/story/tokens';
	import { ASKS, BLANK, MARKS, MEASURED, PAGES, filled, hidden, loadModel, source, spans, type Ask, type Key, type Model, type Pick, type Reply } from './algo';
	import Threads from './Threads.svelte';

	let model = $state.raw<Model | null>(null), lost = $state(false);
	$effect(() => { loadModel().then((m) => (model = m), () => (lost = true)); });

	/* ---- 글, 지시문, 가린 곳 ---- */
	const OWN = '지은 지시문';
	let key = $state<Key>('lost'), pick = $state.raw<Pick>({}), holes = $state.raw<readonly number[]>(PAGES.lost.holes), ask = $state<Ask | typeof OWN>('영어로'), typed = $state('');
	const src = $derived(model ? source(model.words, key, pick) : []);
	/** 직접 적은 지시문. 쌍점은 저절로 붙으니 뗀다. 배운 지시문을 적으면 목록에서 고른 것과 같다 */
	const own = $derived(typed.trim().replace(/\s*:$/, '')), mine = $derived<Ask | typeof OWN>(ASKS.find((a) => a === own) ?? OWN), blank = $derived(ask === BLANK);
	/** 같은 글에 지시문만 바꿔 붙여 얻은 답들 */
	const replies = $derived.by(() => {
		if (!model) return null;
		const m = model, r: Partial<Record<string, Reply>> = {};
		for (const a of ASKS) r[a] = m.reply(a, src, a === BLANK ? holes : []);
		if (own && mine === OWN) r[OWN] = m.reply(own, src);
		return r;
	});
	const reply = $derived(replies?.[ask]), out = $derived(reply?.boxes ?? []), lang = $derived((r?: Reply) => (r && /[a-zA-Z]/.test(r.text) ? 'en' : undefined));

	/* ---- 차례로 쓰기 ---- */
	let shown = $state(Infinity), picked = $state(-1);
	const whole = () => { shown = Infinity; picked = -1; };
	const run: Runner = new Runner({
		step: () => { if (shown > out.length) shown = 0; shown++; picked = shown - 1; return shown < out.length; },
		reset: whole, rate: 3
	});
	function choose(a: Ask | typeof OWN) { run.reset(); ask = a; }
	function set(k: Key, a: Ask | typeof OWN, p: Pick = {}, h = PAGES[k].holes) { key = k; pick = p; holes = h; choose(a); }
	function touch(i: number) {
		run.reset();
		if (blank) {
			if (holes.includes(i)) holes = holes.filter((h) => h !== i);
			else { holes = [...holes, i]; while (Math.max(...spans(src, holes)) >= MARKS.length) holes = holes.slice(1); }
		} else { const s = src[i].slot!; pick = { ...pick, [s]: ((pick[s] ?? 0) + 1) % PAGES[key].slots[s].length }; }
	}

	const J = (w: string, j: Parameters<typeof josa>[1]) => josa(w, j).slice(w.length);
	const one = $derived(picked >= 0 ? out[picked] : undefined);
	/** 고른 조각을 쓸 때 가장 많이 본 곳 */
	const seen = $derived.by(() => {
		if (!one) return null;
		const at = blank ? spans(src, holes) : [], rows = [...one.look.map((w, j) => ({ w, text: `원문의 ‘${at[j] >= 0 ? MARKS[at[j]] : src[j].text}’` })), { w: one.ask, text: '지시문' }, { w: one.end, text: '문장 끝의 표시' }];
		return rows.reduce((a, b) => (b.w > a.w ? b : a));
	});
	const sure = (p: number) => (p > 0.9995 ? '거의 100%' : pct(p, p > 0.99 ? 1 : 0));
	const size = $derived(src.reduce((n, b) => n + b.ids.length, 0)), ends = $derived(src.filter((b) => b.after).length);
	/** 가린 구간마다 원래 말과 모델이 쓴 말 */
	const gaps = $derived.by(() => { if (!blank || !reply) return []; const w = filled(reply.boxes); return hidden(src, holes).map((t, k) => ({ mark: MARKS[k], truth: t, got: w[k] ?? '' })); });
	/** 지금 답을 통째로 쓸 확률 */
	const chance = $derived(Math.exp(reply?.log ?? 0));
	const wrong = $derived(gaps.filter((g) => g.got !== g.truth));
	/* 지어낸 지시문: 모르는 낱말이 들었는가, 어느 일의 답과 똑같은가 */
	const strange = $derived(ask === OWN && !!model && model.ask(own).some((t) => t.id === 1));
	const twin = $derived(ask === OWN && reply ? ASKS.find((a) => a !== BLANK && replies?.[a]?.text === reply.text) : undefined);

	/* ‘한계’에 적은 다른 모델: 크기와 배운 글이 같고, 빈칸 채우기 없이 여섯 일만 1,500걸음 학습시킨 것. 배운 일은 배우지 않은 이야기 100편에서 90–100% 맞히지만,
	   ‘한 줄 영어로’에 ‘한 줄로’와 같은 답을 쓴 것은 100편 가운데 8편뿐이다(화면의 모델은 85편). */

	/* 틀이 다른 글 */
	const ODD = '민수는 도서관에서 책을 읽었다. 보라는 노란 공을 찼다.', odd = $derived(model ? model.reply('영어로', model.words.boxes(model.words.cut(ODD.replaceAll('.', ' .')).map((k) => (k.text === '.' ? model!.words.idOf('.', true) : k.id)))).text : '…');

	/* ---- 지시문마다 한 일 ---- */
	const TASKS = MEASURED.tasks, TABLE = Object.entries<readonly number[]>(MEASURED.table).map(([name, r]) => ({ name, new: !ASKS.some((a) => a === name), cells: [...r, Math.max(0, 1 - r.reduce((a, b) => a + b, 0))] }));
	const wash = (v: number) => (v < 0.005 ? undefined : `color-mix(in oklab, var(--model) ${Math.round(6 + 38 * v)}%, var(--paper))`);
</script>

<Sim
	legend={[{ tone: 'hand', text: '지시문, 바꿔 끼울 말', mark: 'ring' }, { tone: 'model', text: '쓰는 쪽이 쓴 글', mark: 'square' }, { tone: 'model', text: '그 조각을 쓸 때 본 곳', mark: 'line' }]}
	predict={{
		ask: '이 모델은 ‘영어로:’와 ‘한 줄로:’를 모두 배웠습니다. 배운 적 없는 ‘한 줄 영어로:’를 붙이면 무엇을 쓸까요?',
		options: ['영어 한 문장으로 줄인 글', '글 전체를 옮긴 영어', '한국어 한 문장으로 줄인 글'],
		answer: 2,
		because: '낱말은 다 아는 것이지만 두 일을 합친 지시문은 배운 적이 없습니다. 모델은 두 일을 합치지 못하고, 이 글에서는 ‘한 줄로:’를 붙였을 때와 똑같은 답을 씁니다.',
		check: '지시문 목록의 맨 아래 칸에 ‘한 줄 영어로’를 적어 보세요.'
	}}
	tries={[
		{ title: '지시문의 ‘무슨’을 ‘누구’로', look: '지시문에서 낱말 하나만 바뀌었는데 ‘잃어버린 물건’ 대신 ‘서아’라고 답합니다. 글은 그대로입니다.', run: () => set('lost', '누구 이야기') },
		{ title: '‘영어로’ 대신 ‘높임말로’', look: '엇갈리던 줄이 대부분 나란해집니다. 문장 끝만 고치고 나머지는 앞에서부터 그대로 옮겨 쓰기 때문입니다.', run: () => set('lost', '높임말로') },
		{ title: '빈칸 채우기에서 ‘모자’ 가리기', look: '‘열쇠’라고 씁니다. 모자는 이 글에 한 번만 나와서 가리면 단서가 없습니다. 모델은 모른다고 하지 않고 그럴듯한 말을 지어 씁니다.', run: () => set('lost', BLANK, {}, [3]) },
		{ title: '배운 적 없는 ‘거꾸로’', look: '글을 뒤집지 않고 높임말로 고쳐 씁니다. 그마저 ‘빨간 모자’를 ‘잃어버린 모자’로 잘못 옮겼습니다.', run: () => { typed = '거꾸로'; set('lost', OWN); } }
	]}
	change={{ from: 'bert', text: '빈칸만 채우던 읽는 쪽 뒤에 쓰는 쪽을 이어 붙여, 번역이든 분류든 글을 써서 답합니다.' }}
	data={STORY_SOURCE}
	pre="모델의 가중치, 배우지 않은 이야기 {MEASURED.stories}편에서 지시문마다 한 일의 비율, ‘한계’에 적은 다른 모델의 답"
>
	{#snippet intro()}
		<p>번역은 영어 문장을, 분류는 갈래 이름을 답합니다. 답을 모두 글로 받으면 일마다 모델을 따로 만들 필요가 없습니다. 짧은 이야기로 배운 작은 T5에 같은 글을 주고, 앞에 붙인 할 일(지시문)만 바꿉니다.</p>
	{/snippet}

	{#snippet stage()}
		<p class="cap">같은 글에 지시문만 바꿔 붙이기<small>{blank ? '읽는 쪽의 말을 누르면 가려지고, 다시 누르면 돌아옵니다' : '지시문은 그림 아래에서 고릅니다. 점선 말을 누르면 글이 바뀝니다'}</small></p>
		{#if model && replies}
			<Threads ask="{ask === OWN ? own : ask}:" strange={ask === OWN} {src} holes={blank ? holes : []} {out} {shown} {picked} all={Object.values(replies).map((r) => r!.boxes)} {blank} lang={lang(reply)} onpick={(i) => { run.pause(); picked = i === picked ? -1 : i; }} onsrc={touch} />
		{:else}<div class="wait"></div>{/if}
		<div class="asks" role="group" aria-label="지시문 고르기">
			{#each ASKS as a (a)}{const r = $derived(replies?.[a])}<button type="button" class={['row', { on: ask === a }]} aria-pressed={ask === a} onclick={() => choose(a)}><b>{a}:</b><span lang={lang(r)}>{r?.text ?? ''}</span></button>{/each}
			<div class={['row', { on: ask === OWN }]}><input type="text" value={typed} oninput={(e) => { typed = e.currentTarget.value; choose(own ? mine : '영어로'); }} onfocus={() => { if (own) choose(mine); }} maxlength="10" spellcheck="false" autocomplete="off" placeholder="직접 적기" aria-label="지시문 지어 붙이기" /><span lang={lang(replies?.[mine])} class={{ tip: !own }}>{own ? (replies?.[mine]?.text ?? '') : '배운 적 없는 지시문을 적으면 어떻게 될까요?'}</span></div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="차례로 쓰기" step="한 조각" reset="다 쓴 모습" />
		<Choice label="글" value={key} options={Object.entries(PAGES).map(([value, p]) => ({ value: value as Key, label: p.name }))} onchange={(k) => set(k, ask)} />
	{/snippet}

	{#snippet now()}
		{#if !model || !reply}
			<p>{lost ? '모델을 불러오지 못했습니다. 쪽을 새로 고쳐 보세요.' : '모델을 불러오고 있습니다.'}</p>
		{:else if one && seen}
			<p>‘<b>{one.text}</b>’{J(one.text, '을')} 고른 확률은 <span class="num">{sure(one.p)}</span>입니다. 이때 가장 많이 본 곳은 {seen.text}이고 비율은 {pct(seen.w)}입니다.</p>
		{:else if ask === OWN}
			<p>‘<b>{own}:</b>’{J(own, '은')} 배운 적 없는 지시문입니다. {strange ? '모르는 말은 모두 <모름>이라는 조각 하나로 읽습니다.' : '낱말은 모두 알지만 이렇게 붙은 것은 처음 봅니다.'}</p>
			<p>{twin ? `‘${twin}:’를 붙였을 때와 똑같이 썼습니다.` : reply.boxes.length ? '배운 일의 어느 답과도 다른 글이 나왔습니다.' : '아무것도 쓰지 않았습니다.'} 이 답 전체를 쓸 확률은 {#if chance < 0.005}1%도 안 됩니다{:else}<span class="num">{sure(chance)}</span>입니다{/if}.</p>
		{:else if blank}
			{#if !gaps.length}<p>가린 곳이 없는 글은 배운 적이 없어 엉뚱한 답을 씁니다. 읽는 쪽의 말을 눌러 가려 보세요.</p>
			{:else}<p>번호마다 그 자리에 있던 말을 씁니다. 원래 말은 {#each gaps as g, i (i)}{i ? ', ' : ''}{g.mark} <b>{g.truth}</b>{/each}입니다. {!wrong.length ? (gaps.length > 1 ? '모두 맞혔습니다.' : '맞혔습니다.') : wrong.length < gaps.length ? `${gaps.length}곳 가운데 ${gaps.length - wrong.length}곳을 맞혔습니다.` : gaps.length > 1 ? '하나도 맞히지 못했습니다.' : '맞히지 못했습니다.'}</p>{/if}
		{:else}
			<p>{#if ask === '영어로'}조각 {size}개로 된 한국어를 조각 {reply.count - 1}개로 된 영어로 옮겼습니다. 뜻이 같은 낱말을 이은 줄이 엇갈린 곳은 두 말의 어순이 다른 곳입니다.
				{:else if ask === '한 줄로'}{ends}문장, 조각 {size}개를 한 문장, 조각 {reply.count - 1}개로 줄였습니다.
				{:else if ask === '무슨 이야기'}이야기의 갈래를 묻는 일(분류)입니다. 갈래마다 점수를 매기는 대신, 배운 갈래 열 가지 가운데 하나의 이름을 글로 씁니다.
				{:else if ask === '누구 이야기'}‘무슨’이 ‘누구’로 바뀌자 갈래 대신 이야기에 나오는 이름을 씁니다.
				{:else}문장 끝 {ends}곳을 ‘습니다’로 고치고 나머지는 그대로 옮겨 썼습니다. 그래서 줄이 대부분 나란합니다.{/if} 이 답 전체를 쓸 확률은 <b class="num">{sure(chance)}</b>입니다.</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>일마다 답의 모양이 다르면 모델의 끝부분도 새로 붙여야 합니다. T5는 할 일까지 글로 적어 넣고, 답도 모두 글로 받습니다. 그래서 여러 일을 가중치 한 벌로 배울 수 있습니다.</p>
		<p>읽는 쪽(인코더)은 지시문과 글을 함께 읽어 조각(상자나 마침표)마다 숫자 60개를 내놓습니다. 쓰는 쪽(디코더)은 조각을 쓸 때마다 이 숫자들과 앞에 쓴 것을 봅니다. 보는 계산(머리) 네 벌 가운데 옮길 말을 찾는 한 벌만 그렸고, 한곳을 뚜렷이 본 조각에만 줄을 이었습니다. a나 the의 줄은 뜻과 무관한 곳에도 닿습니다.</p>
		<p>먼저 빈칸 채우기를 가르칩니다. 글의 여러 곳을 번호로 바꾸고 가린 말을 쓰게 하면, 사람이 답을 적어 주지 않아도 배웁니다. 그다음 여섯 일을 섞어 가르칩니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`P(y\mid\hand{c},x)=\prod_{t=1}^{m}\model{P(y_t\mid\hand{c},x,y_1,\dots,y_{t-1})}=\model{\live{p}{0.000}}`} live={{ p: reply ? fmt(chance, 3) : '…' }} say="지시문 c와 원문 x를 읽고 답의 조각들을 차례로 고를 확률을 모두 곱한 값">
			지시문 <M t={itex`\hand{c}`} />와 원문 <M t={itex`x`} />를 읽고 답 <M t={itex`y`} />를 쓸 확률입니다. 답의 조각 <M t={itex`y_1`} />부터 <M t={itex`y_m`} />까지(끝 표시 포함 {reply?.count ?? '…'}개)를 차례로 고르며, 그때마다 확률이 가장 높은 조각을 씁니다.
		</Formula>
		<Formula html={tex`L=-\frac{1}{m}\sum_{t=1}^{m}\ln \model{P(y_t\mid\hand{c},x,y_1,\dots,y_{t-1})}`} say="바른 답의 조각마다 준 확률에 로그를 씌워 평균 내고 부호를 바꾼 값">
			배울 때 줄이는 틀린 정도(손실)입니다. 이때 <M t={itex`y`} />는 바른 답입니다(빈칸 채우기에서는 가린 말). 번역이든 분류든 이 식 하나로 배웁니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<div class="meas">
			<p class="t">배우지 않은 이야기 {MEASURED.stories}편에서, 쓴 글이 어느 일의 바른 답과 똑같은가 (%)</p>
			<table>
				<thead><tr><th scope="col">붙인 지시문</th>{#each TASKS as t (t)}<th scope="col">{t}</th>{/each}<th scope="col">그 밖</th></tr></thead>
				<tbody>{#each TABLE as r, i (r.name)}<tr class={{ line: r.new && !TABLE[i - 1]?.new }}><th scope="row">{r.name ? r.name + ':' : '지시문 없이'}</th>{#each r.cells as v, k (k)}<td class={{ none: v < 0.005 }} style:background={k < TASKS.length ? wash(v) : undefined}>{fmt(v * 100, 0)}</td>{/each}</tr>{/each}</tbody>
			</table>
			<p class="s">배운 지시문에서는 모두 맞았습니다. 이 이야기들도 틀은 배운 것과 같습니다. 굵은 줄 아래는 배운 적 없는 지시문입니다. 다른 일의 답을 쓰거나, 어느 일의 답도 아닌 글(그 밖)을 씁니다. 빈칸 채우기는 따로 쟀고, 가린 구간의 {pct(MEASURED.blanks)}에 원래 말을 그대로 썼습니다.</p>
		</div>
	{/snippet}

	{#snippet limit()}
		<p>이 모델이 아는 것은 지시문 여섯 가지, 조각 {MEASURED.pieces}개, 이야기 틀 {MEASURED.plots}가지입니다. 화면의 글도 배운 틀로 쓴 것입니다. 틀이 다른 ‘{ODD}’를 영어로 옮기게 하면 ‘{odd}’라고 씁니다.</p>
		<p>배운 적 없는 지시문에 무엇을 쓸지는 모델마다 다릅니다. 빈칸 채우기를 건너뛰고 씨앗만 달리해 학습시킨 세 모델에 처음 화면의 글과 ‘한 줄 영어로:’를 넣어 보았습니다. 하나는 한국어 한 문장을, 하나는 글 전체를 옮긴 영어를 썼습니다. 나머지 하나는 ‘Seoa left a red hat at the park.’라고, 영어 한 문장이지만 글에 없는 이야기를 지어 썼습니다.</p>
		<p>실제 T5도 ‘translate English to German:’처럼 일마다 정해 둔 지시문으로 배웠습니다. 처음 보는 일도 지시문만 읽고 하게 하려고, 2021년에는 T5를 온갖 지시문으로 더 가르친 T0이 나왔습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2019년 10월 구글의 래펄과 동료들이 발표했고, 2020년에 학술지에 실렸습니다. 미리 배운 것을 다른 일에 옮겨 쓰는 방법(전이 학습)이 여럿 나와 서로 견주기 어려웠습니다. 이들은 번역, 질문 답하기, 분류를 모두 글을 넣으면 글이 나오는 문제로 바꾸어 같은 틀에서 견주었습니다. T5라는 이름은 제목에 함께 적은 영어 이름의 T 다섯 개에서 왔습니다.</p>
	{/snippet}
</Sim>

<style>
	.cap { margin: 0 0 6px; font-size: 16px; font-weight: 650; line-height: 1.5; display: flex; flex-wrap: wrap; gap: 0 8px; align-items: baseline; }
	small { font-size: 13.5px; font-weight: 400; color: var(--ink2); }
	.wait { height: 370px; }
	.asks { display: grid; margin-top: 12px; border-top: 1px solid var(--rule); }
	.row { display: grid; grid-template-columns: 7.2em minmax(0, 1fr); align-items: center; gap: 6px; min-height: 32px; padding: 0; border: 0; border-bottom: 1px solid var(--rule); background: none; color: var(--ink); font-size: 15px; line-height: 1.3; text-align: left; }
	button.row { cursor: pointer; touch-action: manipulation; }
	button.row:hover b { color: var(--hand-ink); }
	.row b, input { padding: 3px 6px; font-size: 15px; font-weight: 600; line-height: 1.35; border-radius: 3px; }
	input { padding: 3px 4px; font-size: 16px; }
	.row span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14.5px; }
	.on b, .on input { outline: 2.5px solid var(--hand); outline-offset: -2px; color: var(--hand-ink); }
	input { width: 100%; min-width: 0; border: 1.5px dashed var(--hand); background: var(--paper); color: var(--hand-ink); }
	input::placeholder { color: var(--ink2); font-weight: 400; }
	.tip { color: var(--ink2); }
	.meas .t { margin: 0 0 6px; font-size: 15px; font-weight: 600; line-height: 1.5; }
	.meas .s { margin: 8px 0 0; font-size: 14.5px; line-height: 1.65; color: var(--ink2); }
	table { width: 100%; border-collapse: separate; border-spacing: 2px; table-layout: fixed; font-size: 14px; line-height: 1.35; font-variant-numeric: tabular-nums; }
	th { font-weight: 500; text-align: left; }
	thead th { font-size: 13px; line-height: 1.25; font-weight: 400; color: var(--ink2); vertical-align: bottom; word-break: keep-all; }
	th:first-child { width: 28%; }
	thead th + th, td { text-align: center; padding: 4px 0; }
	.none { color: var(--ink3); }
	.line th, .line td { border-top: 2px solid var(--ink); }
	@media (max-width: 640px) {
		.wait { height: 410px; }
		.asks { margin-top: 8px; }
		.row { grid-template-columns: 7.7em minmax(0, 1fr); min-height: 35px; font-size: 14px; }
		.row b { padding: 3px 4px; font-size: 14px; }
		.row span { font-size: 13.5px; }
	}
</style>
