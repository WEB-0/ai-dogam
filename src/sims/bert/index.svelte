<script lang="ts">
	import { Sim, Chart, Choice, Formula, M, Player, Runner, tex, itex, fmt, josa, pct } from '#kit';
	import { loadBert, MEASURED } from '../../worlds/pretrained/bert';
	import Blank from '../../worlds/pretrained/Blank.svelte';
	import { loadGpt, STORY_SOURCE } from '../../worlds/story/model';
	import { goOn, PAGES, parts, patch, Reader, spots, type Answer, type Key, type Sway } from './algo';

	let reader = $state.raw<Reader | null>(null), lost = $state(false);
	$effect(() => { Promise.all([loadBert(), loadGpt()]).then(([b, g]) => (reader = new Reader(b, g)), () => (lost = true)); });

	/* ---- 글, 빈칸, 가려 본 자리 ---- */
	let key = $state<Key>('ride'), kind = $state(0), at = $state(spots('ride').at), tried = $state.raw<readonly number[]>([spots('ride').at]);
	const text = $derived(PAGES[key][kind]), words = $derived(parts(text)), spot = $derived(spots(key)), story = $derived(key === 'errand' || key === 'lost');
	const seen = $derived(reader?.look(text, words[at].t, story) ?? null);
	const others = $derived(PAGES[key].flatMap((_, k) => (k === kind ? [] : [k])));
	/** 실마리 아래에 바꿔 끼울 말을 둔다. 실마리를 가렸으면 짝이 되는 말 아래에 둔다 */
	const swapAt = $derived(at === spot.clue ? spot.at : spot.clue);
	const swap = $derived(others.length ? { at: swapAt, words: others.map((k) => parts(PAGES[key][k])[swapAt].text) } : undefined);
	const looks = $derived(reader && story ? tried.map((i) => ({ i, ...reader!.look(text, words[i].t, true) })) : []);
	const marks = $derived.by(() => { const m: (readonly [boolean, boolean] | undefined)[] = []; for (const q of looks) m[q.i] = [q.bert.right, q.gpt.right]; return m; });
	const hits = $derived({ bert: looks.filter((q) => q.bert.right).length, gpt: looks.filter((q) => q.gpt.right).length });
	const loss = $derived({ bert: looks.reduce((s, q) => s - Math.log(q.bert.p), 0) / (looks.length || 1), gpt: looks.reduce((s, q) => s - Math.log(q.gpt.p), 0) / (looks.length || 1) });

	function put(k: Key, to = 0, i = spots(k).at) { key = k; kind = to; at = i; tried = [i]; run.rate = k === 'ride' || k === 'honor' ? 1 : 2.4; }
	function set(k: Key, to = 0, i?: number) { run.reset(); put(k, to, i); }
	function pick(i: number) { run.pause(); at = i; if (!tried.includes(i)) tried = [...tried, i]; }
	/** 짧은 글에서는 바꿔 끼울 말을 한 바퀴 돌고, 이야기에서는 아직 안 가려 본 조각을 앞에서부터 가린다 */
	let turns = 0;
	const run: Runner = new Runner({
		step: () => {
			if (!story) { kind = (kind + 1) % PAGES[key].length; at = spot.at; return ++turns < PAGES[key].length; }
			const next = words.findIndex((_, i) => !tried.includes(i));
			if (next >= 0) { at = next; tried = [...tried, next]; }
			return tried.length < words.length;
		},
		reset: () => { turns = 0; put(key); }, rate: 1
	});

	/* ---- 다른 조각이 답에 준 영향. 조각마다 다시 읽어야 해서 조금씩 나누어 셈한다 ---- */
	let last = $state.raw<{ of: string; s: Sway } | null>(null);
	const sway = $derived(last?.of === at + text ? last.s : null);
	$effect(() => {
		if (!reader) return;
		const work = reader.swaying(text, words[at].t), of = at + text;
		let live = true;
		const go = () => {
			if (!live) return;
			const end = performance.now() + 9;
			for (;;) { const s = work.next(); if (s.done) { last = { of, s: s.value }; return; } if (performance.now() > end) break; }
			setTimeout(go);
		};
		go();
		return () => { live = false; };
	});
	/** 조사를 빼고 영향이 가장 큰 말 */
	const strong = $derived.by(() => { if (!sway) return null; let b = -1; sway.by.forEach((v, i) => { if (i !== at && !words[i].tail && (b < 0 || v > sway.by[b])) b = i; }); return b < 0 || sway.by[b] < 0.02 ? null : { i: b, left: sway.left[b] }; });

	const OPEN = '비가 왔다. 민수는', tails = $derived(reader ? { bert: patch(reader.bert, OPEN, 9), gpt: goOn(reader.gpt, OPEN, 7) } : null);
	const J = (w: string, j: Parameters<typeof josa>[1]) => josa(w, j).slice(w.length);
	const NAMES: Record<Key, string> = { ride: '친구와 탔다', honor: '왔다, 오셨다', errand: '심부름', lost: '우산' };
	/* 앞뒤를 다 볼 때 가장 크게 나아진 갈래부터 */
	const KIND = Object.entries(MEASURED.kinds).sort(([a, p], [b, q]) => Number(b === '전체') - Number(a === '전체') || q.bert - q.gpt - (p.bert - p.gpt)), few = MEASURED.few, line = (v: readonly number[]) => v.map((y, i) => [i, y * 100] as [number, number]);
</script>

{#snippet panel(who: 'bert' | 'gpt', title: string, a: Answer | undefined)}
	<section class={who} aria-label="{title}의 답">
		<p class="head"><b>{title}</b>{#if story}<span><i></i>맞힌 말 {hits[who]}/{looks.length}</span>{/if}</p>
		{#each { length: 5 }, i (i)}{const g = $derived(a?.rows[i])}<p class={['row', { truth: story && g?.id === seen?.truth.id }]}><span class="w">{g?.text ?? ''}</span><span class="lane"><i style:width="{((g?.p ?? 0) * 100).toFixed(1)}%"></i></span><span class="p">{g ? pct(g.p) : ''}</span></p>{/each}
	</section>
{/snippet}

<Sim
	legend={[{ tone: 'hand', text: '빈칸, 바꿔 끼울 말', mark: 'ring' }, { tone: 'model', text: 'BERT의 답에 준 영향 (굵을수록 큼)', mark: 'line' }, { tone: 'ink3', text: 'GPT에게 안 보이는 뒷글', mark: 'hatch' }, ...(story ? [{ tone: 'good', text: '원래 글의 말', mark: 'square' } as const] : [])]}
	predict={{
		ask: '‘서아는 친구와 (    )를 탔다’에서 ‘탔다’를 ‘먹었다’로 바꿉니다. 앞만 보는 GPT의 막대는 어떻게 될까요?',
		options: ['먹을거리가 위로 올라온다', '막대가 모두 조금씩 짧아진다', '하나도 달라지지 않는다'],
		answer: 2,
		because: 'GPT는 빈칸 앞의 ‘서아는 친구와’까지만 읽고 답합니다. 뒤에 오는 말은 무엇으로 바꾸어도 GPT의 계산에 들어가지 않습니다.',
		check: '‘탔다’ 아래의 ‘먹었다’를 누르고 두 모델의 막대를 견주어 보세요.'
	}}
	tries={[
		{ title: '‘탔다’를 ‘먹었다’로 바꾸기', look: 'BERT의 첫째 답이 썰매에서 케이크로 바뀝니다. 빈칸보다 뒤에 있는 말이 답을 바꾸었습니다. GPT의 막대는 그대로입니다.', run: () => set('ride', 1) },
		{ title: '두 문장 뒤의 ‘김밥’을 ‘떡’으로', look: '가게에서 산 것이 달걀에서 쌀로 바뀝니다. 떡을 만드는 이야기에서는 쌀을 산다는 것을 빈칸을 채우며 익혔습니다. GPT는 우유, 감자, 달걀, 쌀을 비슷하게 봅니다.', run: () => set('errand', 1) },
		{ title: '이야기를 처음부터 하나씩 가리기', look: '37개 가운데 BERT는 37개, GPT는 30개를 맞힙니다. GPT의 밑줄은 태오, 할머니, 달걀처럼 처음 나오는 말에서 끊깁니다.', run: () => { set('errand'); run.skip(99); } },
		{ title: '우산의 색 가리기', look: '두 모델의 막대가 모두 다섯 색으로 갈라지고, BERT도 빨간 우산을 파란 우산이라고 답합니다. 앞뒤 어디에도 색을 알려 주는 말이 없습니다.', run: () => set('lost', 0, parts(PAGES.lost[0]).findIndex((p) => p.text === '빨간')) }
	]}
	change={{ from: 'transformer', text: '글을 읽는 쪽(인코더)만 남겨 앞뒤를 모두 보고, 글 속에 가린 말을 맞히며 배웁니다.' }}
	data={STORY_SOURCE}
	pre="BERT와 GPT의 가중치, 이야기 2,960편에서 맞힌 비율, 주제 나누기의 정답률(20번 평균)"
>
	{#snippet intro()}
		<p>‘서아는 친구와 (    )를’까지만 읽어서는 빈칸에 들어갈 말을 알기 어렵습니다. 뒤에 ‘탔다’가 보이면 답이 좁혀집니다. 짧은 이야기를 배운 작은 BERT와, 앞만 보는 GPT에게 같은 빈칸을 묻습니다.</p>
	{/snippet}

	{#snippet stage()}
		<p class="cap">{!story ? '빈칸에 들어갈 말 맞히기' : kind ? '두 낱말을 바꾼 이야기에서 맞히기' : '배우지 않은 이야기에서 맞히기'}<small>{others.length ? '낱말을 누르면 빈칸이 되고, 점선 말을 누르면 바뀝니다' : '낱말을 누르면 빈칸이 됩니다'}</small></p>
		<div class="hold"><Blank pieces={words} {at} fill={seen?.bert.rows[0].text ?? ''} lines={sway?.by ?? []} veil {marks} {swap} label="‘{NAMES[key]}’ 글" onpick={pick} onswap={(k) => set(key, others[k], at)} /></div>
		<div class="two">
			{@render panel('bert', '앞뒤를 다 보는 BERT', seen?.bert)}
			{@render panel('gpt', '앞만 보는 GPT', seen?.gpt)}
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play={story ? '하나씩 가려 보기' : '뒷말 바꿔 보기'} always />
		<Choice label="글" value={key} options={Object.entries(NAMES).map(([value, label]) => ({ value: value as Key, label }))} onchange={(k) => set(k)} />
	{/snippet}

	{#snippet now()}
		{#if !seen}
			<p>{lost ? '모델을 불러오지 못했습니다. 쪽을 새로 고쳐 보세요.' : '모델을 불러오고 있습니다.'}</p>
		{:else}
			{const b = $derived(seen.bert.rows[0])}{const g = $derived(seen.gpt.rows[0])}
			{#if story && seen.bert.right && seen.gpt.right}<p>원래 말은 ‘<b>{seen.truth.text}</b>’입니다. BERT는 <span class="num">{pct(b.p)}</span>, GPT는 {pct(g.p)}의 확률로 둘 다 맞혔습니다.</p>
			{:else if story && !seen.bert.right && !seen.gpt.right}<p>원래 말은 ‘{seen.truth.text}’입니다. BERT는 ‘<b>{b.text}</b>’ <span class="num">{pct(b.p)}</span>, GPT는 ‘{g.text}’ {pct(g.p)}로 둘 다 틀렸습니다.</p>
			{:else if story}<p>원래 말은 ‘{seen.truth.text}’입니다. BERT의 첫째 답은 ‘<b>{b.text}</b>’ <span class="num">{pct(b.p)}</span>{seen.bert.right ? '로 맞았고' : '로 틀렸고'}, GPT의 첫째 답은 ‘{g.text}’ {pct(g.p)}로 {seen.gpt.right ? '맞았습니다' : '틀렸습니다'}.</p>
			{:else}<p>BERT의 첫째 답은 ‘<b>{b.text}</b>’ <span class="num">{pct(b.p)}</span>입니다. {at ? '빈칸 앞의 말만 읽은 GPT의 첫째 답은' : '빈칸 앞에 읽을 말이 없는 GPT는 이야기 첫머리에 흔한 말을 고릅니다. 첫째 답은'} ‘{g.text}’ {pct(g.p)}입니다.</p>{/if}
			{#if strong}{const w = $derived(words[strong.i].text)}<p>조사 말고는 빈칸 {strong.i < at ? '앞' : '뒤'}의 ‘{w}’{J(w, '이')} BERT의 답에 가장 큰 영향을 주었습니다. ‘{w}’까지 가리면 ‘{b.text}’의 확률이 {pct(b.p)}에서 {pct(strong.left)}로 바뀝니다.</p>{:else if sway}<p>조사가 아닌 말을 하나씩 더 가려 보아도 BERT의 답은 거의 바뀌지 않습니다.</p>{/if}
			{#if looks.length > 1}<p>지금까지 가려 본 {looks.length}개 가운데 BERT는 {hits.bert}개, GPT는 {hits.gpt}개를 맞혔습니다.</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>다음 말을 맞히며 배우는 GPT는 뒤를 보면 답이 새므로 앞만 봅니다. BERT는 앞뒤를 다 보는 대신, 글의 조각(그림의 상자 하나) 가운데 15%를 가리고 원래 말을 맞히며 배웁니다. 답이 원래 글에 들어 있어 사람이 정답을 적어 줄 필요가 없습니다.</p>
		<p>빈칸을 채우려면 무엇을 탈 수 있는지, 누구에게 높임말을 쓰는지 알아야 합니다. 이렇게 익힌 신경망은 글을 나누거나(분류) 찾는(검색) 일에 주로 씁니다.</p>
		<p>챗봇처럼 글을 이어 쓰는 데는 맞지 않습니다. ‘{OPEN}’ 뒤에 빈칸을 하나씩 붙여 채우게 하면 BERT는 ‘{tails?.bert ?? '…'}’, GPT는 ‘{tails?.gpt ?? '…'}’라고 씁니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`P(x_t\mid x_1,\dots,x_{t-1},\,\model{x_{t+1},\dots,x_n})=\model{\live{p}{0}}`} live={{ p: seen ? fmt(seen.bert.rows[0].p, 3) : '…' }} say="빈칸 앞의 조각과 뒤의 조각을 모두 보았을 때 빈칸이 어떤 조각일 확률">
			BERT가 빈칸 <M t={itex`x_t`} />를 {seen ? `‘${seen.bert.rows[0].text}’` : '…'}{seen ? J(seen.bert.rows[0].text, '으로') : ''} 볼 확률입니다. <M t={itex`n`} />은 글의 조각 수입니다. GPT의 식에는 파란 부분이 없어서 같은 말의 확률이 {seen ? fmt(seen.same, 3) : '…'}입니다.
		</Formula>
		<Formula html={tex`L=-\frac{1}{|M|}\sum_{t\in M}\ln \model{P(x_t\mid\cdot)}`} say="가린 자리마다 원래 말에 준 확률에 로그를 씌워 평균 내고 부호를 바꾼 값">
			배울 때 줄이는 틀린 정도(손실)입니다. <M t={itex`M`} />은 가린 자리의 모음이고 ln은 자연로그입니다. 점(·) 자리에는 위 식처럼 빈칸 앞뒤의 조각이 들어갑니다. {#if story && reader}지금까지 가려 본 {looks.length}자리로 재면 BERT는 {fmt(loss.bert, 2)}, GPT는 {fmt(loss.gpt, 2)}입니다.{:else}원래 말의 확률이 모두 1이면 0이 됩니다.{/if}
		</Formula>
	{/snippet}

	{#snippet graph()}
		<div class="meas">
			<p class="t">배우지 않은 이야기 2,960편에서 한 조각씩 가려 맞힌 비율</p>
			<table>
				<thead><tr><th scope="col">가린 말</th><th scope="col">맞힌 비율</th><th scope="col" class="b">BERT</th><th scope="col">GPT</th></tr></thead>
				<tbody>{#each KIND as [name, k] (name)}<tr class={{ all: name === '전체' }}><th scope="row">{name}</th><td><span class="lane"><i style:width="{k.bert * 100}%"></i></span><span class="lane"><i class="g" style:width="{k.gpt * 100}%"></i></span></td><td class="b">{pct(k.bert, 1)}</td><td>{pct(k.gpt, 1)}</td></tr>{/each}</tbody>
			</table>
			<p class="s">처음 나온 이름은 앞에 실마리가 없어 GPT가 거의 맞히지 못합니다. BERT는 뒤에 다시 나오는 이름을 보고 맞힙니다.</p>
			<p class="t">배운 것을 다른 일에 쓰기: 이야기의 주제 열 가지 나누기</p>
			<Chart label="이름표를 붙인 이야기의 수에 따른 주제 나누기 정답률" height={196} x={[0, 5]} y={[0, 100]} fx={(v) => (Number.isInteger(v) ? String(2 ** v) : '')} fy={(v) => fmt(v, 0) + '%'} xlabel="주제마다 이름표를 붙인 이야기 수" ylabel="맞힌 비율" series={[{ name: '미리 배운 BERT', data: line(few.bert), tone: 'model' }, { name: '낱말 점수(TF-IDF)', data: line(few.words), tone: 'ink2' }, { name: '안 배운 신경망', data: line(few.raw), tone: 'ink3', dash: true }]} />
			<p class="s">BERT가 자리마다 내놓은 숫자를 평균 내어 분류기에 넣었습니다. 이름표가 주제마다 한 편뿐이면 BERT가 {pct(few.bert[0])}, 낱말 점수가 {pct(few.words[0])}입니다. 열여섯 편이 되면 낱말 점수가 따라잡아 조금 앞섭니다. 이 이야기들은 낱말만 보아도 주제가 갈리기 때문입니다.</p>
		</div>
	{/snippet}

	{#snippet limit()}
		<p>이 BERT는 조각 689개로 쓴 짧은 이야기만 배웠고 가중치는 15만 개쯤입니다. 2018년에 공개된 BERT는 작은 쪽도 1억 1천만 개였습니다. 그래서 ‘서아는 친구와 (    )를 불렀다’에 노래 대신 배를 넣는 일도 있습니다. 견준 GPT는 가중치가 이 BERT의 두 배쯤이니, GPT가 뒤진 까닭은 크기가 아닙니다.</p>
		<p>화면에서는 한 조각씩 가리지만 배울 때는 여러 곳을 한꺼번에 가렸습니다. 진짜 BERT가 함께 풀던 문제, 두 문장이 이어지는지 맞히기는 뺐습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2018년 10월 구글의 데블린과 동료들이 발표했습니다. 앞선 방법들은 글을 한 번에 한 방향으로만 보며 미리 배웠습니다. 이들은 낱말을 가리고 앞뒤 문맥을 함께 보며 맞히게 했습니다. 제목에 함께 적은 영어 이름은 ‘트랜스포머로 만든, 양쪽을 보는 인코더의 표현’이라는 뜻이고 BERT는 그 머리글자입니다. 인코더는 글을 읽어 숫자로 바꾸는 신경망을 말합니다.</p>
	{/snippet}
</Sim>

<style>
	.cap { margin: 0 0 2px; font-size: 16px; font-weight: 650; line-height: 1.5; display: flex; flex-wrap: wrap; gap: 0 8px; align-items: baseline; }
	small { font-size: 13.5px; font-weight: 400; color: var(--ink2); }
	/* 글을 바꿀 때 아래가 밀리지 않게 자리를 잡아 둔다. 휴대전화에서는 막대가 첫 화면에 들어오도록 비워 두지 않는다 */
	.hold { display: grid; align-content: center; min-height: 250px; }
	.two { display: grid; grid-template-columns: 1fr 1fr; gap: 0 32px; margin-top: 10px; border-top: 1px solid var(--rule); padding-top: 10px; }
	.head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 0 10px; margin: 0 0 4px; font-size: 15px; line-height: 1.45; }
	.head span { display: inline-flex; align-items: center; gap: 6px; font-size: 14px; color: var(--ink2); font-variant-numeric: tabular-nums; }
	.head i { width: 18px; height: 3px; background: var(--model); }
	.gpt .head i { background: var(--ink3); }
	.row { display: grid; grid-template-columns: 6em minmax(0, 1fr) 2.7em; align-items: center; gap: 8px; margin: 0; font-size: 15px; line-height: 24px; white-space: nowrap; }
	.w { position: relative; padding-left: 14px; overflow: hidden; text-overflow: ellipsis; }
	.truth .w { font-weight: 700; }
	.truth .w::before { content: ''; position: absolute; left: 0; top: 8px; width: 8px; height: 8px; background: var(--good); }
	.lane { height: 12px; background: var(--rule); }
	.lane i { display: block; height: 100%; background: var(--model); transition: width 0.3s; }
	.gpt .lane i { background: var(--ink3); }
	.p { text-align: right; font-variant-numeric: tabular-nums; }
	.meas .t { margin: 0 0 4px; font-size: 15px; font-weight: 600; line-height: 1.5; }
	.meas .s + .t { margin-top: 18px; }
	.meas .s { margin: 8px 0 0; font-size: 14.5px; line-height: 1.65; color: var(--ink2); }
	table { width: 100%; border-collapse: collapse; font-size: 14px; line-height: 1.4; }
	th { font-weight: 500; text-align: left; white-space: nowrap; }
	thead th { font-size: 13px; font-weight: 400; color: var(--ink2); }
	th, td { padding: 3px 0; }
	td, th + th { padding-left: 10px; }
	thead th:nth-child(n + 3), td:nth-child(n + 3) { width: 3.7em; text-align: right; font-variant-numeric: tabular-nums; }
	.b { color: var(--model-ink); }
	.all { font-weight: 650; border-bottom: 1px solid var(--rule); }
	.all th { font-weight: 650; }
	td .lane { display: block; height: 6px; }
	td .lane + .lane { margin-top: 2px; }
	td .g { background: var(--ink3); }
	@media (max-width: 640px) {
		.hold { min-height: 0; }
		.two { gap: 0 14px; }
		.row { grid-template-columns: 5.7em minmax(0, 1fr) 2.9em; gap: 4px; font-size: 13.5px; line-height: 22px; }
		.w { padding-left: 11px; }
		.truth .w::before { top: 8px; width: 7px; height: 7px; }
		.head { font-size: 14px; }
	}
</style>
