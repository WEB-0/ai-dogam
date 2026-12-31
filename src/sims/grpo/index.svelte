<script lang="ts">
	import { onMount } from 'svelte';
	import { Sim, Player, Slider, Toggle, Chart, Formula, M, Runner, tex, itex, fmt } from '#kit';
	import Question from '../../worlds/align/Question.svelte';
	import Answers from '../../worlds/align/Answers.svelte';
	import Round from './Round.svelte';
	import Bands from './Bands.svelte';
	import { FIRST } from '../../worlds/align/answers';
	import { LAST, LUCKY, MOST, STEP, course, force, luck, more, tally, times, win, type Tally } from './algo';

	/* 처음 묶음에 여러 가지 답이 골고루 나오고, 끝의 확률이 400판의 가운데쯤인 운 */
	const LUCK = luck(7367), DIAL = String(STEP);
	let size = $state(8), strict = $state(false);
	/** 앞의 답 하나하나를 볼 수 있게 천천히 시작해서 점점 빨라진다 */
	const run = new Runner({ rate: 1.6, max: 2 * LAST - 1, step() { run.rate = run.count < 7 ? 1.6 : Math.min(14, run.rate * 1.13); }, reset() { run.rate = 1.6; } });

	/* 끝까지 배운 기록을 한꺼번에 만들고 지금 단계까지만 보여 준다. 그래서 푸는 횟수를 바꾸면 같은 운으로 다시 배운 결과가 바로 나온다.
	   한 묶음은 두 단계이다: 풀고 채점하기, 밀기 */
	const all = $derived(course(size, strict, LUCK)), turn = $derived(Math.min(LAST - 1, run.count >> 1)), pushed = $derived(run.count % 2 === 1), n = $derived((run.count + 1) >> 1);
	const g = $derived(all.groups[turn]), p = $derived(all.p[n]), theta = $derived(all.theta[n]);
	const START = { ten: win(FIRST, false), good: win(FIRST, true), lucky: FIRST[LUCKY] };
	const right = $derived(g.marks.filter(Boolean).length), ten = $derived(win(p, false)), before = $derived(win(all.p[turn], false)), good = $derived(win(p, true)), odd = $derived(g.picks.filter((i) => i === LUCKY).length);
	const idle = $derived(all.groups.filter((q) => !q.sd).length);
	const pct = (v: number) => `${fmt(v * 100, 1)}%`;
	const mean = $derived(Number(g.mean.toFixed(2)));

	function go(o: { size: number; strict?: boolean; steps: number }) { run.reset(); size = o.size; strict = o.strict ?? false; run.skip(o.steps); }

	/* 운을 바꾸어 가며 200판씩 되풀이한 평균. 화면이 뜬 뒤 조금씩 나누어 계산한다. 앞은 마지막 답만, 뒤는 풀이까지 볼 때 */
	const RUNS = 200, books: readonly [Tally, Tally] = [tally(), tally()];
	let ready = $state.raw<readonly boolean[]>([false, false]);
	let timer: ReturnType<typeof setTimeout> | undefined;
	function work() {
		const i = [Number(strict), Number(!strict)].find((k) => books[k].runs < RUNS), end = performance.now() + 7;
		if (i !== undefined && !run.playing) {
			while (books[i].runs < RUNS && performance.now() < end) more(books[i], i === 1);
			if (books[i].runs >= RUNS) ready = ready.map((v, k) => v || k === i);
		}
		if (i !== undefined) timer = setTimeout(work, run.playing ? 250 : 4);
	}
	onMount(() => { timer = setTimeout(work, 400); return () => clearTimeout(timer); });
	const book = $derived(ready[Number(strict)] ? books[Number(strict)] : null);
	const mid = $derived((at: number) => (book ? book.sum.map((s, i) => [i + 1, (100 * s[at]) / RUNS] as [number, number]) : []));

	/* 식에는 이번 묶음을 넣는다. 적힌 숫자로 셈해도 맞도록 평균은 셋째, 표준편차는 넷째 자리까지 적고, 끝의 값은 반올림한 숫자로 구한다 */
	const round = (v: number) => Number(v.toFixed(2)), wrap = (v: number) => (v < 0 ? `(${fmt(v)})` : fmt(v));
	const from = $derived(round(all.theta[turn][1])), pull = $derived(round(force(g, 1)));
</script>

<Sim
	legend={[
		{ tone: 'model', text: '밀어 올림', mark: 'area' }, { tone: 'err', text: '내림', mark: 'area' }, { tone: 'good', text: '맞고 풀이도 옳은 답', mark: 'area' },
		{ tone: 'good', text: '풀이가 틀렸는데 맞힌 답', mark: 'hatch' }, { tone: 'ink', text: '처음 확률', mark: 'line' }
	]}
	predict={{
		ask: '한 문제를 여러 번 풀게 하고 맞으면 1점, 틀리면 0점을 줍니다. 평균보다 점수가 높은 답은 밀어 올리고 낮은 답은 내립니다. 이것을 한 번씩만 풀게 하면서 40번 되풀이하면 맞는 답이 늘어날까요?',
		options: ['여러 번 풀 때와 똑같이 늘어난다', '느리지만 조금씩 늘어난다', '조금도 늘지 않는다'],
		answer: 2,
		because: '견줄 답이 하나뿐이면 그 점수가 곧 평균입니다. 맞으면 1점과 1점을, 틀리면 0점과 0점을 견주니 차이가 늘 0입니다.',
		check: '‘한 문제를 푸는 횟수’를 1번으로 내리고 ‘학습시키기’를 눌러 보세요.'
	}}
	change={{ from: 'dpo', text: '사람이 고른 쌍이 없습니다. 모델이 여러 번 풀어 낸 답을 채점하고, 함께 나온 답들의 평균과 견줍니다.' }}
	tries={[
		{ title: '하나씩만 풀게 하기', look: '카드가 한 장뿐이라 평균선이 늘 그 카드에 붙어 있고 화살표가 없습니다. 40묶음을 풀어도 여덟 답의 막대가 모두 처음 그대로입니다. 여기서 주황 점을 오른쪽으로 한 칸만 끌어도 막대와 띠가 움직입니다.', run: () => go({ size: 1, steps: 79 }) },
		{ title: '여덟 번씩 풀게 하기', look: '10개라고 답할 확률이 48.0%에서 96.8%로 늘어납니다. 마지막 묶음에서는 여덟 장이 모두 1점입니다. 그런데 그 가운데 세 장이 빗금, 곧 풀이가 틀린 답입니다.', run: () => go({ size: 8, steps: 79 }) },
		{ title: '우연히 맞힌 답도 밀어 올리기', look: '빗금 친 카드의 풀이는 ‘3×2=6. 6+4=10.’입니다. 문제에 나온 수를 아무렇게나 섞었는데 우연히 10이 나왔습니다. 마지막 답만 채점하므로 제대로 푼 답과 똑같이 밀려 올라가, 확률이 8.0%에서 9.3%로 늘어납니다.', run: () => go({ size: 8, steps: 1 }) },
		{ title: '풀이까지 보고 채점하기', look: '풀이가 틀리면 10개라고 해도 0점을 줍니다. 풀이가 틀렸는데 맞힌 답은 8.0%에서 3.0%로 줄고, 맞고 풀이도 옳은 답이 93.2%가 됩니다. 실제로는 풀이가 옳은지 하나하나 가리기가 어려워 마지막 답만 볼 때가 많습니다.', run: () => go({ size: 8, strict: true, steps: 79 }) }
	]}
	data="문제와 답 (직접 만듦, CC0)"
	pre="‘한계’에 적은 300판의 결과"
>
	{#snippet intro()}
		<p>모델에게 같은 문제를 여러 번 풀게 하고 맞으면 1점을 줍니다. 사람이 고르는 대신, 함께 나온 답들의 평균과 견줍니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="stack">
			<Question />
			<div>
				<p class="cap"><span class={{ off: pushed }}>1. {times(size)} 풀고 {strict ? '풀이까지' : '마지막 답만'} 채점하기</span><span class={{ off: !pushed }}>2. 평균보다 나으면 올리고 못하면 내리기</span><small>{turn + 1}번째 묶음</small></p>
				<Round group={g} {turn} {pushed} fast={run.playing && run.rate > 5} hint={run.count === 0} onsize={(v) => (size = v)} />
			</div>
			<div class="table"><Answers {p} tint={theta} /></div>
			<div class="bands">
				<p class="cap"><span>묶음을 거듭하는 동안 모델이 할 답</span></p>
				<Bands p={all.p} {n} />
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="학습시키기" />
		<Slider label="한 문제를 푸는 횟수" bind:value={size} min={1} max={MOST} f={(v) => `${v}번`} ends={['견줄 답이 없음', '많이 견줌']} />
		<Toggle label="풀이까지 보고 채점" bind:checked={strict} />
	{/snippet}

	{#snippet now()}
		{#if run.done}
			{#if size === 1}
				<p>{times(size)}씩 {LAST}묶음을 풀었습니다. 답 하나의 점수는 언제나 그 묶음의 평균이어서, 확률이 한 번도 움직이지 않았습니다. 10개라고 답할 확률은 처음 그대로 <b class="num">{pct(ten)}</b>입니다.</p>
			{:else}
				<p>{times(size)}씩 {LAST}묶음을 배웠습니다. 10개라고 답할 확률이 처음 {pct(START.ten)}에서 <b class="num">{pct(ten)}</b>로 늘었습니다.</p>
				<p>맞고 풀이도 옳은 답은 {pct(START.good)}에서 <b class="num">{pct(good)}</b>가 되었습니다. 풀이가 틀렸는데 맞힌 답{p[LUCKY] > START.lucky ? '도' : '은'} {pct(START.lucky)}에서 <b class="num">{pct(p[LUCKY])}</b>로 {p[LUCKY] > START.lucky ? '함께 늘었습니다' : '줄었습니다'}.</p>
				<p>{LAST}묶음 가운데 {idle}개는 점수가 모두 같아서 배울 것이 없었습니다.</p>
			{/if}
		{:else}
			{#if size === 1}
				<p>한 번 풀어 <b>{right}점</b>을 받았습니다. 답이 하나뿐이라 평균도 {right}점입니다. 차이가 0이니 밀 것이 없{pushed ? '어 확률이 그대로입니다' : '습니다'}.</p>
			{:else if !g.sd}
				<p>{times(size)} 모두 {right ? 1 : 0}점이라 평균도 {right ? 1 : 0}점입니다. 평균보다 나은 답도 못한 답도 없어서 {pushed ? '확률이 그대로입니다' : '이번 묶음에서는 배울 것이 없습니다'}.</p>
			{:else if !pushed}
				<p>{times(size)} 가운데 <b>{times(right)}</b> 1점을 받아 평균은 <b class="num">{fmt(mean)}점</b>입니다. 1점을 받은 답은 평균보다 {fmt(1 - mean)}점 높으니 밀어 올리고, 0점을 받은 답은 {fmt(mean)}점 낮으니 내릴 차례입니다.</p>
			{:else}
				<p>1점을 받은 답에 든 문장은 밀어 올리고 0점을 받은 답에 든 문장은 내렸습니다. 10개라고 답할 확률이 {pct(before)}에서 <b class="num">{pct(ten)}</b>로 {ten >= before ? '올랐습니다' : '내렸습니다'}.</p>
			{/if}
			{#if odd}<p>빗금 친 카드{odd > 1 ? ` ${odd}장은` : '는'} {strict ? '10개라고 했지만 풀이가 틀려서 0점을 받았습니다.' : g.sd ? '풀이가 틀렸는데 우연히 맞힌 답입니다. 제대로 푼 답과 점수가 같아 똑같이 밀어 올립니다.' : '풀이가 틀렸는데도 1점을 받았습니다.'}</p>{/if}
			{#if n > 1 && size > 1}<p>{n}묶음을 배우는 동안 풀이가 틀렸는데 맞힌 답은 {pct(START.lucky)}에서 <b class="num">{pct(p[LUCKY])}</b>가 되었습니다.</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>모델이 지금 확률대로 같은 문제를 여러 번 풉니다. 이때 나온 답들이 한 묶음(그룹)입니다. 마지막 답만 보고 맞으면 1점, 틀리면 0점을 준 뒤 묶음의 평균을 구합니다. 평균보다 나은 답에 든 문장은 밀어 올리고 못한 답에 든 문장은 내립니다. 그렇게 고친 모델이 다시 풉니다.</p>
		<p>점수가 모두 같은 묶음에서는 배우는 것이 없습니다. 하나씩 풀면 늘 그렇고, 둘씩 풀면 처음에는 절반이 그렇습니다. 많이 풀수록 견줄 답이 생기지만 푸는 계산도 그만큼 늘어납니다.</p>
		<p>정답이 늘었다고 푸는 법을 배운 것은 아닙니다. 채점이 마지막 답만 보므로, 우연히 맞힌 답에 든 ‘3×2=6.’도 함께 올라갑니다.</p>
	{/snippet}

	{#snippet formula()}
		{#if g.sd}
		<Formula html={tex`\begin{aligned}\model{A_{\text{1점}}}&=\frac{1-\bar r}{\sigma}=\frac{1-\live{m}{0.375}}{\live{s}{0.4841}}=\model{\live{u}{1.29}}\\[14pt]\err{A_{\text{0점}}}&=\frac{0-\bar r}{\sigma}=\frac{0-\live{k}{0.375}}{\live{t}{0.4841}}=\err{\live{d}{-0.77}}\end{aligned}`} live={{ m: fmt(g.mean, 3), k: fmt(g.mean, 3), s: fmt(g.sd, 4), t: fmt(g.sd, 4), u: fmt(g.up), d: fmt(g.down) }} say="일점을 받은 답의 에이는 일 빼기 묶음의 평균을 표준편차로 나눈 값, 영점을 받은 답의 에이는 영 빼기 묶음의 평균을 표준편차로 나눈 값">
			답을 미는 세기 <M t={itex`A`} say="에이" />입니다. 윗줄은 1점을 받은 답, 아랫줄은 0점을 받은 답입니다. 점수에서 묶음의 평균 <M t={itex`\bar r`} say="알 바" />를 빼고, 점수가 흩어진 정도(표준편차) <M t={itex`\sigma`} say="시그마" />로 나눕니다. 수가 적은 쪽을 더 세게 밉니다.
		</Formula>
		{:else}
		<Formula html={tex`\begin{aligned}A&=\frac{r-\bar r}{\sigma}\\[14pt]r-\bar r&=\live{r}{1}-\live{m}{1.000}=0\vphantom{\frac{\bar r}{\sigma}}\end{aligned}`} live={{ r: right ? 1 : 0, m: fmt(g.mean, 3) }} say="에이는 점수 빼기 묶음의 평균을 표준편차로 나눈 값. 이번 묶음에서는 점수 빼기 평균이 영">
			답을 미는 세기 <M t={itex`A`} say="에이" />입니다. 점수 <M t={itex`r`} say="알" />에서 묶음의 평균 <M t={itex`\bar r`} say="알 바" />를 빼고, 점수가 흩어진 정도(표준편차) <M t={itex`\sigma`} say="시그마" />로 나눕니다. 이번 묶음은 {size === 1 ? '답이 하나뿐이라' : '점수가 모두 같아서'} 뺀 값이 0이고, 미는 세기도 0입니다.
		</Formula>
		{/if}
		<Formula html={tex`\begin{aligned}\model{\theta}&\leftarrow\model{\theta}+\frac{\alpha}{\hand{G}}\sum_{i=1}^{G}A_i\,c_i\\&=\live{o}{0.00}+\frac{\live{a}{0.2}}{\hand{\live{g}{8}}}\times\live{f}{0.00}=\model{\live{n}{0.00}}\end{aligned}`} live={{ o: fmt(from), a: DIAL, g: String(size), f: wrap(pull), n: fmt(from + (STEP / size) * pull) }} say="세타를 세타 더하기, 알파 나누기 지에, 답마다 에이와 시를 곱해 모두 더한 값을 곱한 것으로 바꾼다">
			문장 하나를 미는 값 <M t={itex`\model{\theta}`} say="세타" />를 고치는 식입니다. 답의 확률은 그 답에 든 문장들의 <M t={itex`\model{\theta}`} say="세타" />를 더한 값이 클수록 커집니다. <M t={itex`\alpha`} say="알파" />는 한 번에 고치는 크기, <M t={itex`\hand{G}`} say="지" />는 푸는 횟수, <M t={itex`A_i`} say="에이 아이" />는 <M t={itex`i`} say="아이" />번째 답을 미는 세기, <M t={itex`c_i`} say="시 아이" />는 그 답에 이 문장이 든 횟수입니다. 숫자는 이번 묶음에서 ‘10개예요.’를 고친 것입니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="한 문제를 푸는 횟수에 따라 1점을 받을 확률" series={[{ name: n ? `${n}묶음 뒤` : '배우기 전', tone: 'good' as const, data: mid(n) }, ...(n < LAST ? [{ name: `${LAST}묶음 뒤`, tone: 'ink3' as const, dash: true, data: mid(LAST) }] : [])]} x={[1, MOST]} y={[0, 100]} height={250} xlabel="한 문제를 푸는 횟수" ylabel={`1점을 받을 확률 (${RUNS}판 평균)`} fy={(v) => `${fmt(v, 0)}%`} vline={book ? { at: size, text: `지금 ${size}번` } : undefined} empty="계산하는 중입니다" />
		<p class="note">{LAST}묶음을 배우는 것이 한 판이고, 운을 바꾸어 가며 {RUNS}판을 한 평균입니다. {n ? '하나씩 푼 왼쪽 끝은 처음 그대로입니다. 하나에서 둘로 늘릴 때 가장 많이 오르고, 여덟 번을 넘으면 더 풀어도 거의 달라지지 않습니다.' : '‘학습시키기’를 누르면 초록 선이 왼쪽 끝만 남기고 점선까지 올라갑니다.'}</p>
	{/snippet}

	{#snippet limit()}
		<p>답 여덟 개와 처음 확률은 직접 정했습니다. 여기서는 한 문제만 되풀이하지만 실제로는 수많은 문제를 함께 풉니다. 원래 방법에는 확률이 한 번에 너무 많이 바뀌지 않게 자르는 장치와, 처음 모델에서 멀어질수록 주는 벌점이 더 있습니다. 묶음마다 한 번만 고치는 이 화면에서는 자를 일이 없고, 벌점은 뺐습니다.</p>
		<p>마지막 답만 채점할 때 풀이가 틀린 답이 언제나 함께 느는 것은 답들이 ‘10개예요.’를 나누어 쓰기 때문입니다. 답마다 확률을 따로 고치는 모델을 정답이 97%쯤 될 때까지 가르쳐 보니, 300판 가운데 226판에서 풀이가 틀린 답이 도리어 줄었습니다. 실제 언어 모델은 어느 답을 쓸 때나 같은 가중치를 씁니다.</p>
		<p>여러 번 풀어도 한 번도 맞히지 못하면 모두 0점이라 견줄 것이 없습니다. 모델이 가끔이라도 맞히는 문제에서만 배웁니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2024년 2월 딥시크의 사오 연구팀이 수학 문제를 푸는 언어 모델을 다룬 논문에서 발표했습니다. PPO에는 점수를 미리 어림하는 가치 모델이 따로 필요해서 메모리가 많이 듭니다. 이것을 없애려고 같은 문제에 낸 여러 답의 점수를 서로 견주게 했습니다. 2025년 1월에 나온 딥시크-R1도 이 방법으로 배웠습니다. 수학 문제는 마지막 답이 맞았는지를 규칙으로 채점해 점수를 주었습니다.</p>
	{/snippet}
</Sim>

<style>
	.stack { display: flex; flex-direction: column; }
	.cap { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 26px; margin: 0 0 4px; font-size: 15px; font-weight: 600; line-height: 1.5; }
	.cap small { margin-left: auto; font-size: 14px; font-weight: 400; color: var(--ink2); }
	.off { font-weight: 400; color: var(--ink3); }
	.table { margin-top: 7px; }
	.bands { margin-top: 8px; }
	.bands .cap { margin-bottom: 8px; }
	.note { margin: 8px 0 0; font-size: 14px; line-height: 1.6; color: var(--ink2); }
	/* 휴대전화에서는 답의 표가 길어서, 푸는 횟수를 바꿀 때 함께 봐야 하는 띠를 표 위로 올린다 */
	@media (max-width: 640px) {
		.bands { order: 1; }
		.table { order: 2; margin-top: 16px; }
		.off { display: none; }
	}
</style>
