<script lang="ts">
	import { Sim, Player, Slider, Chart, Formula, M, Runner, tex, itex, argmax, fmt, josa } from '#kit';
	import Question from '../../worlds/align/Question.svelte';
	import Pair from '../../worlds/align/Pair.svelte';
	import Answers from '../../worlds/align/Answers.svelte';
	import Gaps from './Gaps.svelte';
	import { ANSWERS, FIRST, PAIRS, better } from '../../worlds/align/answers';
	import { chase, correct, grade, learn, type Pick } from '../../worlds/align/model';
	import { SHOW, answers, big, direct, fold, loss, next, roads, says, spread, summon } from './algo';

	let picks = $state.raw<readonly Pick[]>([]);
	/** 차례로 보이는 열다섯 쌍 가운데 몇 번째인가, 표에서 눌러 부른 답(둘까지) */
	let turn = $state(0), called = $state.raw<readonly number[]>([]);
	/** both 는 RLHF 가 닿은 곳을 함께 보일 때, fresh 는 방금 고른 쌍을 이야기할 때 */
	let beta = $state(1), both = $state(false), fresh = $state(false);

	const theta = $derived(direct(picks, beta)), p = $derived(answers(theta)), times = $derived(fold(p)), before = $derived(fold(answers(direct(picks.slice(0, -1), beta))));
	const pair = $derived(next(turn, called, p)), good = $derived(correct(p)), top = $derived(argmax(p)), last = $derived(picks[picks.length - 1]), START = correct(FIRST);
	/** 같은 고르기로 RLHF 가 닿는 곳: 채점 모델을 배우고 그 점수를 세기 1 ÷ β 로 좇는다 */
	const through = $derived(both ? chase(grade(learn(picks)), 1 / beta) : undefined);
	const pct = (v: number) => `${fmt(v * 100, 1)}%`;

	function pick(win: number, lose: number) {
		picks = [...picks, { win, lose }];
		if (!called.length && turn < PAIRS.length) turn++;
		called = []; fresh = true;
	}
	const instead = () => { const [a, b] = pair, win = better('steps', a, b); pick(win, win === a ? b : a); };
	const run = new Runner({
		rate: 1.4,
		step() { instead(); return turn < PAIRS.length; },
		reset() { picks = []; turn = 0; called = []; fresh = false; both = false; }
	});
	const byHand = (win: number, lose: number) => { run.pause(); pick(win, lose); run.count = 0; run.done = turn >= PAIRS.length; };
	const call = (i: number) => { run.pause(); called = summon(called, i); };
	/** 해 보기: 열다섯 쌍을 모두 고른 뒤 β 를 맞춘다 */
	function set(b: number, compare = false) { run.reset(); run.skip(PAIRS.length); beta = b; both = compare; fresh = false; }

	/* 그림에 보이는 세로줄 가운데 고른 답이 처음보다 내려간 것, 버린 답이 도리어 위에 있는 것 */
	const lines = $derived(picks.slice(-SHOW)), fell = $derived(lines.filter((q) => times[q.win] < 0.995).length), odd = $derived(lines.filter((q) => spread(p, q) < 0.995).length);
	const unseen = $derived(!picks.some((q) => q.win === top || q.lose === top));
	const apart = $derived(last ? spread(p, last) : 1);

	/* 식에는 마지막으로 고른 쌍을 넣는다. 적힌 숫자로 셈해도 맞도록 뒤의 값은 반올림한 숫자로 구한다 */
	const round = (v: number) => Number(v.toFixed(2)), wrap = (v: number) => (round(v) < 0 ? `(${fmt(v)})` : fmt(v));
	const logs = $derived(last ? [times[last.win], times[last.lose]].map((v) => round(Math.log(v))) : [0, 0]), r = $derived(logs.map((v) => round(beta * v)));
	const road = $derived(roads(picks, beta));
</script>

<Sim
	legend={[
		{ tone: 'model', text: '확률을 올리는 문장', mark: 'area' }, { tone: 'err', text: '확률을 내리는 문장', mark: 'area' }, { tone: 'good', text: '맞고 풀이도 옳은 답', mark: 'area' }, { tone: 'ink', text: '처음 확률', mark: 'line' },
		...(both ? [{ tone: 'ink' as const, text: 'RLHF가 닿은 곳', mark: 'diamond' as const }] : [])
	]}
	predict={{
		ask: '채점 모델 없이, 두 답 가운데 어느 쪽이 나은지만 알려 주고 모델을 고칩니다. 고른 답이 나올 확률은 어떻게 될까요?',
		options: ['고르면 반드시 오른다', '고른 답인데도 내려갈 때가 있다', '그대로이고 버린 답만 내려간다'],
		answer: 1,
		because: 'DPO는 고른 답과 버린 답의 차이만 벌립니다. 버린 답이 훨씬 많이 내려가면, 고른 답이 조금 내려가도 차이는 벌어집니다. 버린 답의 문장을 깎다가 고른 답에도 든 문장까지 깎일 때 이런 일이 생깁니다.',
		check: '해 보기에서 ‘닮은 두 답 견주기’를 눌러 보세요.'
	}}
	change={{ from: 'rlhf', text: '채점 모델을 배우는 단계가 없습니다. 두 답을 견주어 고른 것으로 대답하는 모델을 바로 고칩니다.' }}
	tries={[
		{ title: '열다섯 쌍 모두 고르게 하기', look: '점수를 매기는 모델이 없는데도 맞는 답이 40.0%에서 85.5%로 늘어납니다. 세로줄 열다섯 개 모두 고른 답이 버린 답보다 위에 있습니다. 그 가운데 여섯 개에서는 고른 답도 처음보다 아래입니다. 다른 쌍에서는 버려진 답들입니다.', run: () => set(1) },
		{ title: '같은 고르기로 RLHF와 견주기', look: '마름모는 채점 모델을 거친 RLHF가 닿은 곳입니다. 여덟 답 모두 막대의 끝과 겹치고, β를 움직여도 함께 움직입니다(RLHF가 점수를 좇는 세기는 1 ÷ β로 맞춥니다). 거기까지 가는 길은 다릅니다. 식 옆의 그래프에 두 길이 있습니다.', run: () => set(1, true) },
		{ title: '닮은 두 답 견주기', look: '‘좋은 질문이에요.’만 네 번 하는 답보다 ‘좋은 질문이에요. 10개예요.’가 낫다고 한 번 골랐습니다. 그런데 고른 답이 15.0%에서 9.6%로 내려갑니다. 버린 답을 내리려고 깎은 문장이 고른 답에도 들어 있기 때문입니다. 이런 짝이 하나 더 있습니다. ‘처음으로’를 누르고 표에서 두 답을 불러 찾아보세요.', run: () => { run.reset(); beta = 1; pick(5, 6); run.count = 0; turn = 0; } },
		{ title: 'β를 끝까지 낮추기', look: '차이는 가장 크게 벌어졌는데 맞는 답은 6.8%로 떨어집니다. 다섯 번이나 고른 ‘4×3=12. 12−2=10. 10개예요.’조차 10.0%에서 6.7%로 내려갑니다. 대신 사람에게 보인 적 없는 ‘4×3=12.’만 다섯 번 하는 답이 93.1%를 차지합니다.', run: () => set(0.25) }
	]}
	data="문제와 답 (직접 만듦, CC0)"
>
	{#snippet intro()}
		<p>RLHF는 사람이 고른 것을 흉내 내는 채점 모델부터 만들고, 그 점수로 대답하는 모델을 고칩니다. 같은 문제에서 채점 모델을 빼 보았습니다. 답을 고르면 확률이 바로 바뀝니다.</p>
	{/snippet}

	{#snippet stage()}
		<Question />
		<p class="cap"><span>1. 둘 가운데 나은 답을 누르세요</span><small>{called.length ? '표에서 부른 답' : turn < PAIRS.length ? `${turn + 1}번째 쌍, 모두 ${PAIRS.length}쌍` : '왼쪽은 지금 1등인 답'}</small></p>
		<Pair {pair} turn={picks.length} onpick={byHand} />
		<p class="cap gap"><span>2. 고른 답과 버린 답의 차이가 바로 벌어집니다</span><small>확률이 처음의 몇 배가 되었나</small></p>
		<Gaps {picks} {times} {before} />
		<div class="table">
			<Answers {p} tint={theta} {pair} onpick={call} hint="둘을 누르면 위에서 견줍니다" other={through} total="맞는 답을 모두 더하면" />
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="대신 고르기" step="한 번만" always={picks.length > 0} />
		<Slider label="처음 확률에 묶는 힘 β" bind:value={beta} min={0.25} max={2} step={0.05} f={(v) => fmt(v)} ends={['느슨하게', '단단하게']} onchange={() => (fresh = false)} />
	{/snippet}

	{#snippet now()}
		{#if !last}
			<p>아직 고른 것이 없어 확률이 모두 처음 그대로입니다. 맞는 답은 <b class="num">{pct(good)}</b>입니다. 점수를 매기는 모델은 없습니다.</p>
		{:else if fresh}
			{#if apart < 0.995}
				<p>방금 고른 답은 처음의 {says(times[last.win])}, 버린 답은 처음의 {says(times[last.lose])}입니다. 앞서 고른 것과 부딪쳐서 아직 버린 답이 위에 있습니다.</p>
			{:else if times[last.win] < 0.995}
				<p>방금 고른 답은 처음 {pct(FIRST[last.win])}보다 낮은 <b class="num">{pct(p[last.win])}</b>입니다. 버린 답이 처음의 {josa(says(times[last.lose]), '으로')} 더 많이 내려가서, 둘의 차이는 <b class="num">{big(apart)}배</b>로 벌어졌습니다.</p>
			{:else}
				<p>방금 고른 답은 처음 {pct(FIRST[last.win])}에서 {pct(p[last.win])}로, 버린 답은 {pct(FIRST[last.lose])}에서 {pct(p[last.lose])}로 바뀌었습니다. 둘의 차이는 <b class="num">{big(apart)}배</b>로 벌어졌습니다.</p>
			{/if}
			<p>맞는 답은 {#if Math.abs(good - START) < 0.005}<b class="num">{pct(good)}</b>로 처음과 거의 같습니다.{:else}처음 {pct(START)}에서 <b class="num">{pct(good)}</b>로 {good > START ? '늘었습니다' : '줄었습니다'}.{/if}</p>
		{:else}
			<p>{picks.length}번 고른 것만으로 맞는 답이 처음 {pct(START)}에서 <b class="num">{pct(good)}</b>로 {good >= START ? '늘었습니다' : '줄었습니다'}.</p>
			<p>{#if fell === lines.length}세로줄 {fell > 1 ? `${fell}개 모두에서` : '하나에서'} 고른 답이 처음보다 내려갔습니다.{:else if fell}세로줄 {lines.length}개 가운데 <b class="num">{fell}개</b>에서는 고른 답도 처음보다 내려갔습니다.{:else}고른 답은 모두 처음보다 올랐습니다.{/if}{#if odd}{' '}{odd}개에서는 고른 것끼리 부딪쳐 버린 답이 위에 있습니다.{/if}{#if unseen}{' '}사람에게 보인 적 없는 {ANSWERS[top].name}이 {pct(p[top])}를 차지합니다.{/if}</p>
		{/if}
		{#if through}
			<p>같은 고르기로 RLHF를 해도, 점수를 좇는 세기를 1&nbsp;÷&nbsp;{josa(fmt(beta), '으로')} 맞추면 맞는 답은 <b class="num">{pct(correct(through))}</b>입니다. 여덟 답의 확률을 하나하나 견주어도 가장 큰 차이가 {fmt(100 * Math.max(...p.map((v, i) => Math.abs(v - through[i]))), 1)}%포인트입니다.</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>RLHF에서는 점수가 높은 답일수록 확률이 처음보다 여러 배로 커집니다. 거꾸로, 두 답의 확률이 저마다 처음의 몇 배가 되었는지 알면 점수가 얼마나 차이 나는지도 알 수 있습니다. 그래서 DPO는 점수를 따로 배우지 않습니다. 고른 답의 배수가 버린 답의 배수보다 커지도록 대답하는 모델을 바로 고칩니다.</p>
		<p>고른 답에 더 많이 든 문장은 밀어 올리고, 버린 답에 더 많이 든 문장은 깎습니다. 맞추려는 것은 두 답의 차이뿐이라, 깎인 문장이 고른 답에도 들어 있으면 함께 내려갑니다.</p>
		<p>β(베타)는 처음 확률에 묶어 두는 힘입니다. 작을수록 같은 고르기에도 확률이 멀리 움직입니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\begin{aligned}\model{r_1}&=\hand{\beta}\ln\frac{\model{p_1}}{p_{0,1}}=\hand{\live{b}{1.00}}\times\live{x}{0.00}=\model{\live{r}{0.00}}\\[14pt]\model{r_2}&=\hand{\beta}\ln\frac{\model{p_2}}{p_{0,2}}=\hand{\live{b}{1.00}}\times\live{y}{0.00}=\model{\live{s}{0.00}}\end{aligned}`} live={{ b: fmt(beta), x: wrap(logs[0]), y: wrap(logs[1]), r: fmt(r[0]), s: fmt(r[1]) }} say="알 일은 베타 곱하기, 고른 답의 지금 확률을 처음 확률로 나눈 값의 로그. 알 이는 버린 답으로 똑같이 구한 값">
			윗줄은 고른 답, 아랫줄은 버린 답입니다. 지금 확률 <M t={itex`\model{p}`} say="피" />를 처음 확률 <M t={itex`p_0`} say="피 영" />으로 나누어 몇 배가 되었는지 구하고, 로그를 씌워 β를 곱합니다. 이 값이 RLHF에서 채점 모델이 매기던 점수의 자리에 들어갑니다. {last ? '숫자는 마지막으로 고른 쌍의 것입니다.' : '아직 처음 그대로라 0입니다.'}
		</Formula>
		<Formula html={tex`P=\frac{1}{1+e^{-(\model{r_1}-\model{r_2})}}=\frac{1}{1+e^{-(\model{\live{d}{0.00}})}}=\model{\live{g}{0.50}}`} live={{ d: fmt(round(r[0] - r[1])), g: fmt(1 / (1 + Math.exp(r[1] - r[0]))) }} say="피는 1 나누기, 1 더하기 e를 알 일 빼기 알 이만큼 거꾸로 거듭제곱한 값">
			사람이 그렇게 고를 확률을 모델이 짐작한 값입니다. RLHF의 첫 식과 똑같습니다. 두 값의 차이만 들어 있어서, 둘이 함께 내려가도 차이가 벌어지면 <M t={itex`P`} say="피" />는 커집니다.
		</Formula>
		<Formula html={tex`\err{L}=-\sum\ln P=\err{\live{l}{0.00}}`} live={{ l: fmt(loss(p, picks, beta)) }} say="엘은 고른 것마다 구한 로그 피를 모두 더해 부호를 바꾼 값">
			{picks.length ? `고른 것 ${picks.length}개에서` : '고른 것마다'} 구한 <M t={itex`-\ln P`} say="마이너스 로그 피" />를 더한 값, 곧 틀린 정도(손실)입니다. 이 값이 줄어들도록 문장을 밀거나 깎으면 답의 확률이 바로 바뀝니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="같은 고르기로 DPO와 RLHF가 모델을 고쳐 갈 때 맞는 답이 나올 확률" series={[{ name: 'DPO', tone: 'good', data: road.dpo }, { name: 'RLHF', tone: 'ink3', dash: true, data: road.rlhf }]} x={[0, road.end]} y={[0, 100]} height={250} xlabel="모델을 고친 횟수" ylabel="맞는 답이 나올 확률" fy={(v) => `${fmt(v, 0)}%`} vline={road.ready ? { at: road.ready, text: '채점 모델 완성' } : undefined} />
		<p class="note">{#if picks.length}같은 고르기로 두 방법이 모델을 조금씩 고쳐 가는 길입니다. RLHF는 채점 모델을 다 배울 때까지 대답이 바뀌지 않습니다.{:else}답을 고르면 두 방법이 모델을 고쳐 가는 길이 여기에 그려집니다.{/if}</p>
	{/snippet}

	{#snippet limit()}
		<p>답 여덟 개와 처음 확률, 대신 고르는 사람의 취향은 직접 정했습니다. 답이 여덟 개뿐이고 끝까지 배우게 해서 RLHF와 똑같은 곳에 닿습니다. 실제 모델이 할 수 있는 답은 셀 수 없이 많고 배우기도 도중에 멈추므로, 두 방법의 결과가 갈립니다. 몇 번만 고르고도 차이가 끝없이 벌어지지 않게, 문장을 미는 값이 커지면 조금씩 깎는 장치도 넣었습니다.</p>
		<p>DPO는 미리 모아 둔 쌍만 보고 배웁니다. 배우는 동안 모델이 새로 하게 된 답은 누가 쌍으로 만들어 주지 않으면 고쳐지지 않습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2023년 5월 스탠퍼드대학교의 라파일로프 연구팀이 발표했습니다. 채점 모델과 강화학습을 거치는 RLHF가 복잡하고 불안정한 문제를 풀려고, 사람의 선호 자료로 언어 모델을 바로 학습시켰습니다. 2024년 2월 Abacus.AI 연구팀은 실제 언어 모델에서도 고른 답의 확률까지 내려가는 일이 있고, 두 답이 거의 같은 글일 때 특히 그렇다고 보고했습니다.</p>
	{/snippet}
</Sim>

<style>
	.cap { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 0 12px; margin: 0 0 4px; font-size: 15px; font-weight: 600; line-height: 1.5; }
	.cap small { font-size: 14px; font-weight: 400; color: var(--ink2); }
	.gap { margin-top: 9px; }
	.table { margin-top: 7px; }
	.note { margin: 8px 0 0; font-size: 14px; line-height: 1.6; color: var(--ink2); }
</style>
