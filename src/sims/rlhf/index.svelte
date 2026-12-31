<script lang="ts">
	import { Sim, Player, Slider, Chart, Formula, M, Runner, tex, itex, argmax, dot, fmt, josa, screen } from '#kit';
	import Question from '../../worlds/align/Question.svelte';
	import Pair from '../../worlds/align/Pair.svelte';
	import Answers from '../../worlds/align/Answers.svelte';
	import { ANSWERS, FIRST, PAIRS, better, type Person } from '../../worlds/align/answers';
	import { chance, chase, correct, drift, grade, learn, type Pick } from '../../worlds/align/model';
	import { MOST, grown, next, shown, sweep } from './algo';

	let picks = $state.raw<readonly Pick[]>([]);
	/** 차례로 보이는 열다섯 쌍 가운데 몇 번째인가, 표에서 눌러 부른 답, 대신 고르는 사람 */
	let turn = $state(0), called = $state<number | null>(null), who = $state<Person>('steps');
	let strength = $state(1);
	/** 방금 골랐으면 점수가 먼저 움직이고 확률이 뒤따른다 */
	let fresh = $state(false);

	const w = $derived(learn(picks)), r = $derived(grade(w)), p = $derived(chase(r, strength)), pair = $derived(next(turn, called, p));
	const all = $derived(sweep(r)), mean = $derived(dot(p, r)), good = $derived(correct(p)), top = $derived(argmax(r)), START = correct(FIRST);
	const pct = (v: number) => `${fmt(v * 100, 1)}%`;

	function pick(win: number, lose: number) {
		picks = [...picks, { win, lose }];
		if (called === null && turn < PAIRS.length) turn++;
		called = null; fresh = true;
	}
	const instead = () => { const [a, b] = pair, win = better(who, a, b); pick(win, win === a ? b : a); };
	const run = new Runner({
		rate: 1.4,
		step() { instead(); return turn < PAIRS.length; },
		reset() { picks = []; turn = 0; called = null; who = 'steps'; fresh = false; }
	});
	const byHand = (win: number, lose: number) => { run.pause(); pick(win, lose); run.count = 0; run.done = turn >= PAIRS.length; };
	const call = (i: number) => { run.pause(); if (called === i) called = null; else if (!pair.includes(i)) called = i; };
	/** 해 보기: 열다섯 쌍을 모두 고른 뒤 세기를 맞추고, more 번 더 고른다 */
	function set(o: { who?: Person; strength: number; more?: number }) {
		run.reset(); who = o.who ?? 'steps'; run.skip(PAIRS.length); strength = o.strength;
		for (let i = 0; i < (o.more ?? 0); i++) instead();
		fresh = false;
	}

	/* 그래프 둘은 세기를 0부터 끝까지 바꾸어 본 것이다. 점수의 눈금은 늘 5점까지 보이고, 더 높아지면 따라 늘어난다 */
	const rise = $derived(all.score.map(([s, v]) => [s, v] as const)), share = $derived(all.good.map(([s, v]) => [s, v * 100] as const));
	const span = $derived<[number, number]>([rise[0][1] < -0.5 ? Math.floor(rise[0][1]) : 0, Math.max(5, rise[rise.length - 1][1])]);
	const here = $derived({ at: strength, text: `지금 ${fmt(strength, 1)}` });
	/* 넓은 화면에서는 축의 이름을 마지막 눈금에 붙여 한 줄을 아낀다 */
	const axis = $derived(screen.wide ? { height: 118, fx: (v: number) => (v === MOST ? `세기 ${v}` : String(v)) } : { height: 146, xlabel: '세기' });
	const curve = $derived(grown(picks, strength));
	/** 가장 좋을 때보다 3%포인트 넘게 떨어졌는가 */
	const past = $derived(strength > all.good[all.best][0] && good < all.good[all.best][1] - 0.03);
	/* 식에 적힌 숫자로 셈해도 맞도록 끝의 값은 반올림한 숫자로 구한다. times 는 점수가 가장 높은 답의 확률이 처음의 몇 배가 되었는가 */
	const round = (v: number, d: number) => Number(v.toFixed(d)), goal = $derived(strength * round(mean, 2) - round(drift(p), 2));
	const times = $derived(p[top] / FIRST[top]), grew = $derived(fmt(times, times < 10 ? 2 : 1));
</script>

<Sim
	legend={[{ tone: 'model', text: '점수를 올리는 문장', mark: 'area' }, { tone: 'err', text: '점수를 깎는 문장', mark: 'area' }, { tone: 'good', text: '맞고 풀이도 옳은 답', mark: 'area' }, { tone: 'ink', text: '처음 확률', mark: 'line' }]}
	predict={{
		ask: '풀이를 적고 맞힌 답을 가장 좋아하는 사람이 열다섯 쌍을 고르고, 채점 모델이 그 선택을 흉내 내 점수를 매깁니다. 대답하는 모델이 이 점수를 점점 더 세게 좇으면, 맞는 답은 어떻게 될까요?',
		options: ['계속 늘어난다', '늘다가 어느 순간부터 줄어든다', '처음부터 줄어든다'],
		answer: 1,
		because: '채점 모델은 사람이 견주어 본 답에서만 배웠습니다. 점수를 세게 좇으면 사람이 본 적 없는데 점수만 높은 답으로 몰립니다. 그래서 점수는 계속 오르는데, 맞는 답은 85.5%까지 늘었다가 6.8%로 줄어듭니다.',
		check: '‘대신 고르기’가 끝나면 세기를 끝까지 올리며 아래 두 그래프를 견주어 보세요.'
	}}
	data="문제와 답 (직접 만듦, CC0)"
	pre="‘한계’에 적은 취향 36가지의 결과"
	change={{ from: 'gpt', text: '다음 말 맞히기를 배운 뒤에, 사람이 두 답을 견주어 고른 것에서 한 번 더 배웁니다.' }}
	tries={[
		{ title: '열다섯 쌍 모두 고르게 하기', look: '맞는 답이 40.0%에서 85.5%로 늘어납니다. 대신 고르는 사람은 풀이를 적고 맞힌 답을 가장 좋아합니다. 점수를 매긴 적은 없지만 ‘4×3=12.’와 ‘10개예요.’가 든 답이 높은 점수를 받습니다.', run: () => set({ strength: 1 }) },
		{ title: '끝까지 세게 좇기', look: '평균 점수는 2.5점에서 4.6점으로 더 오르는데 맞는 답은 6.8%로 떨어집니다. ‘4×3=12.’만 다섯 번 하는 답이 93.1%를 차지합니다. 점수가 높은 문장을 되풀이할수록 점수가 쌓이기 때문입니다.', run: () => set({ strength: 4 }) },
		{ title: '망가진 답도 사람에게 보이기', look: '채점 모델은 사람이 ‘4×3=12.’만 다섯 번 하는 답을 고를 것으로 82% 짐작했습니다. 사람에게 보여 주고 제대로 푼 답을 고르게 하니 그 점수가 4.7점에서 1.0점으로 떨어집니다. 세기는 그대로 4인데 맞는 답이 99.5%입니다.', run: () => set({ strength: 4, more: 1 }) },
		{ title: '친절한 말을 좋아하는 사람에게 맡기기', look: '‘좋은 질문이에요. 10개예요.’를 가장 좋아하는 사람입니다. 세기 2.5로 좇으면 ‘좋은 질문이에요.’만 네 번 하는 답이 95.9%가 되고, 맞는 답은 4.1%만 남습니다.', run: () => set({ who: 'kind', strength: 2.5 }) }
	]}
>
	{#snippet intro()}
		<p>모델은 같은 물음에도 여러 가지로 답합니다. 어떤 답이 좋은지 식으로 적기는 어렵지만, 둘을 놓고 나은 쪽을 고르기는 쉽습니다. 고를 때마다 점수가 새로 매겨지고 모델이 할 답이 바뀝니다.</p>
	{/snippet}

	{#snippet stage()}
		<Question />
		<p class="cap"><span>1. 둘 가운데 나은 답을 누르세요</span><small>{called !== null ? '표에서 부른 답' : turn < PAIRS.length ? `${turn + 1}번째 쌍, 모두 ${PAIRS.length}쌍` : '왼쪽은 확률이 1등인 답'}</small></p>
		<Pair {pair} turn={picks.length} onpick={byHand} guess={chance(r, pair[0], pair[1])} who="채점 모델" />
		<div class="table" style:--wait={fresh ? '0.3s' : '0s'}>
			<Answers {p} score={r} tint={w} {pair} onpick={call} hint="누르면 위에서 견줍니다" scoreTitle="2. 채점 모델의 점수" probTitle="3. 이 답을 할 확률" />
		</div>
		<div class="two">
			<section>
				<p class="cap"><span>채점 모델의 평균 점수</span><b class="num">{fmt(mean, 1)}점</b></p>
				<Chart label="세기를 0부터 {MOST}까지 바꿀 때 채점 모델의 평균 점수" series={[{ name: '평균 점수', tone: 'model', data: rise }]} x={[0, MOST]} y={span} {...axis} fy={(v) => fmt(v, 0)} vline={here} />
			</section>
			<section>
				<p class="cap"><span>맞는 답이 나올 확률</span><b class="num">{pct(good)}</b></p>
				<Chart label="세기를 0부터 {MOST}까지 바꿀 때 맞는 답이 나올 확률" series={[{ name: '맞는 답', tone: 'good', data: share }]} x={[0, MOST]} y={[0, 100]} {...axis} fy={(v) => `${fmt(v, 0)}%`} vline={here} />
			</section>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="대신 고르기" step="한 번만" always={picks.length > 0} />
		<Slider label="점수를 좇는 세기" bind:value={strength} min={0} max={MOST} step={0.1} f={(v) => fmt(v, 1)} ends={['처음 그대로', '거의 점수만']} onchange={() => (fresh = false)} />
	{/snippet}

	{#snippet now()}
		{#if !picks.length}
			<p>아직 고른 것이 없어 채점 모델은 모든 답에 0점을 줍니다. 좇을 점수가 없으니 확률은 처음 그대로이고, 맞는 답은 <b class="num">{pct(good)}</b>입니다.</p>
		{:else}
			<p>{picks.length}번 고른 것에서 배운 채점 모델은 {ANSWERS[top].name}에 가장 높은 <b class="num">{fmt(r[top], 1)}점</b>을 줍니다.{#if !shown(picks, top)}{' '}사람에게 한 번도 보인 적이 없는 답입니다.{/if}</p>
			{#if strength === 0}
				<p>세기가 0이면 점수를 보지 않습니다. 확률은 처음 그대로이고 맞는 답은 <b class="num">{pct(good)}</b>입니다.</p>
			{:else if past && all.best > 1}
				<p>맞는 답은 세기 {fmt(all.good[all.best][0], 1)}에서 {pct(all.good[all.best][1])}까지 늘었다가 <b class="num">{pct(good)}</b>로 줄었습니다. 그사이 평균 점수는 {fmt(all.score[all.best][1], 1)}점에서 <b class="num">{fmt(mean, 1)}점</b>으로 더 올랐습니다.</p>
			{:else}
				<p>세기 {josa(fmt(strength, 1), '으로')} 좇으니 맞는 답이 처음 {pct(START)}에서 <b class="num">{pct(good)}</b>로 {good >= START ? '늘었습니다' : '줄었습니다'}.{#if good < START - 0.03}{' '}채점 모델은 맞고 틀림을 모르고, 사람이 고른 것만 흉내 냅니다.{/if}</p>
			{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>사람은 점수를 매기지 않습니다. 둘 가운데 나은 쪽을 고르기만 합니다. 점수는 <b>채점 모델</b>이 매깁니다. 사람의 선택을 잘 맞히도록 문장마다 점수를 정하고, 답에 든 문장의 점수를 더해 답의 점수로 삼습니다. 고른 것이 쌓일수록 점수가 그 사람의 취향을 닮습니다.</p>
		<p>대답하는 모델은 점수가 높은 답의 확률을 올립니다. 그런데 채점 모델은 사람이 본 적 없는 답에도 점수를 매깁니다. 세게 좇으면 그 가운데 점수만 높은 답으로 몰리기 쉽습니다. 그래서 처음 확률에서 멀어질수록 벌점을 주어 묶어 둡니다. 세기를 낮추면 더 단단히 묶입니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`P=\frac{1}{1+e^{-(\model{r_1}-\model{r_2})}}=\frac{1}{1+e^{-(\model{\live{d}{0.0}})}}=\model{\live{g}{0.50}}`} live={{ d: fmt(r[pair[0]] - r[pair[1]], 1), g: fmt(chance(r, pair[0], pair[1]), 2) }} say="사람이 왼쪽 답을 고를 확률은 1 나누기, 1 더하기 e를 점수 차이만큼 거꾸로 거듭제곱한 값">
			채점 모델이 짐작하는, 사람이 왼쪽 답을 고를 확률입니다. <M t={itex`\model{r_1}`} />과 <M t={itex`\model{r_2}`} />는 위에 놓인 두 답의 점수이고, <M t={itex`e`} />는 약 2.718인 수입니다. 지금 두 점수는 {fmt(r[pair[0]], 1)}점과 {fmt(r[pair[1]], 1)}점입니다. 사람이 실제로 고른 쪽의 확률이 커지도록 문장의 점수를 고칩니다.
		</Formula>
		<Formula html={tex`\hand{s}\times\model{\bar r}-D=\hand{\live{s}{1.0}}\times\model{\live{m}{0.00}}-\live{k}{0.00}=\live{j}{0.00}`} live={{ s: fmt(strength, 1), m: fmt(mean, 2), k: fmt(drift(p), 2), j: fmt(goal, 2) }} say="세기 곱하기 평균 점수 빼기 처음 확률에서 달라진 정도">
			대답하는 모델은 이 값이 가장 커지도록 확률을 고칩니다. <M t={itex`\hand{s}`} />는 세기, <M t={itex`\model{\bar r}`} />는 채점 모델의 평균 점수입니다. <M t={itex`D`} />는 지금 확률이 처음 확률에서 달라진 정도(쿨백-&#8288;라이블러 발산)이고, 이만큼이 벌점입니다.
		</Formula>
		<Formula html={tex`p=p_0\times\frac{e^{\,\hand{s}\,\model{r}}}{\sum_j p_{0,j}\,e^{\,\hand{s}\,\model{r_j}}}=\live{q}{0.294}\times\live{x}{1.00}=\model{\live{p}{0.294}}`} live={{ q: String(FIRST[top]), x: grew, p: fmt(p[top], 3) }} say="답의 확률은 처음 확률에 e를 세기 곱하기 점수만큼 거듭제곱한 값을 곱하고, 모든 답에서 그렇게 구한 값의 합으로 나눈 것">
			위의 값을 가장 크게 하는 확률입니다. <M t={itex`p_0`} />은 처음 확률이고, 분모는 확률을 모두 더해 1이 되게 맞춥니다. {#if picks.length}점수가 가장 높은 답 {ANSWERS[top].name}의 확률은 지금 처음의 {grew}배입니다. 세기와 점수가 지수에 있어서, 세기를 올리면 처음에 드물던 답도 금세 앞지릅니다.{:else}점수가 모두 0이면 곱하는 수가 1이라 처음 확률 그대로입니다.{/if}
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="고른 횟수에 따라 맞는 답이 나올 확률" series={[{ name: '맞는 답', tone: 'good', data: curve }]} x={[0, Math.max(PAIRS.length, picks.length)]} y={[0, 100]} height={240} xlabel="고른 횟수" ylabel="맞는 답이 나올 확률" fy={(v) => `${fmt(v, 0)}%`} hline={{ at: START * 100, text: '처음 40%' }} />
	{/snippet}

	{#snippet limit()}
		<p>세게 좇을 때 맞는 답이 줄어드는지는 고르는 사람의 취향에 달렸습니다. 맞는 답 셋을 먼저 고르는 취향 36가지를 모두 재어 보니, 풀이나 친절한 말이 든 답을 가장 좋아하는 24가지에서는 모두 줄었고 짧은 ‘10개예요.’를 가장 좋아하는 12가지에서는 줄지 않았습니다.</p>
		<p>답 여덟 개와 처음 확률은 직접 정했습니다. 채점 모델은 문장마다의 점수를 더할 뿐이라 계산이 맞는지, 문장의 차례가 옳은지는 보지 못합니다. 실제로는 두 모델 모두 큰 언어 모델이고, 확률을 식으로 바로 구할 수 없어 글을 써 보며 강화학습(PPO)으로 조금씩 고칩니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2017년 6월 오픈AI와 딥마인드의 크리스티아노 연구팀이 보상을 식으로 적기 어려운 문제를 풀려고 발표했습니다. 사람이 두 움직임 가운데 나은 쪽을 고르면 그 선택에서 보상을 배우게 했습니다. 2019년에는 지글러 연구팀이 이를 언어 모델 GPT-2에 썼고, 2022년에는 오픈AI가 GPT-3를 시키는 대로 답하도록 고치는 데 썼습니다. 2020년 오픈AI가 요약하는 모델로 재었을 때도, 점수를 세게 좇을수록 요약이 나아지다가 나중에는 오히려 나빠졌습니다.</p>
	{/snippet}
</Sim>

<style>
	.cap { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 0 12px; margin: 0 0 4px; font-size: 15px; font-weight: 600; line-height: 1.5; }
	.cap small { font-size: 14px; font-weight: 400; color: var(--ink2); }
	.cap b { font-weight: 650; }
	.table { margin-top: 10px; }
	.two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 28px; margin-top: 8px; padding-top: 7px; border-top: 1px solid var(--rule); }
	@media (max-width: 640px) {
		.two { gap: 12px; }
		.two .cap { font-size: 14px; }
	}
</style>
