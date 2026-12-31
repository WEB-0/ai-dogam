<script lang="ts">
	import { onMount } from 'svelte';
	import { Sim, Player, Slider, Choice, Btn, Chart, Formula, Runner, tex, fmt, pct, argmax } from '#kit';
	import Machines from './Machines.svelte';
	import { BEST, bonus, count, LAST, machines, missed, more, play, span, tally, type How, type Tally } from './algo';

	/* 아무거나 뽑지 않으면 엉뚱한 기계에 눌러앉는 판. 열 판에 네 판꼴로 이런 일이 생긴다 */
	const HOME = 2410;
	let seed = $state(HOME), way = $state<How>('eps'), eps = $state(0.1), c = $state(0.5), show = $state(false);
	/** 방법에 맡기기 전에 이미 뽑은 것 */
	let prefix = $state.raw<number[]>([]);

	const dial = $derived(way === 'eps' ? eps : way === 'ucb' ? c : 0);
	const m = $derived(machines(seed)), best = $derived(m.p.indexOf(BEST));
	/* 끝까지 뽑은 기록을 한꺼번에 만들고 t번째까지만 보여 준다. 그래서 비율을 움직이면 같은 운으로 다시 뽑은 결과가 바로 나온다 */
	const all = $derived(play(m, prefix, way, dial, seed)), lost = $derived(missed(m, all));
	const run = new Runner({
		rate: 3,
		step() { run.rate = run.count < 9 ? 3 : Math.min(80, run.rate * 1.14); return prefix.length + run.count + 1 < LAST; },
		reset() { prefix = []; show = false; run.rate = 3; }
	});
	const t = $derived(Math.min(LAST, prefix.length + run.count));
	const pulls = $derived(all.slice(0, t)), got = $derived(count(all, t)), last = $derived(t ? all[t - 1] : null);
	const full = $derived(t >= LAST), fast = $derived(run.playing && run.rate > 12);
	const top = $derived(argmax(got.n)), rate = $derived(got.n.map((v, k) => (v ? got.w[k] / v : 0))), wins = $derived(got.w.reduce((a, b) => a + b, 0));

	function pull(k: number) { if (full) return; run.pause(); prefix = [...pulls.map((q) => q.k), k]; run.count = 0; run.done = prefix.length >= LAST; run.rate = 3; }
	function fresh() { seed = seed === HOME ? 1 : seed + 1; run.reset(); }
	function go(h: How, v: number) { seed = HOME; way = h; if (h === 'eps') eps = v; else c = v; run.reset(); show = true; run.play(); }

	/* 기계를 새로 섞어 400판씩 돌린 평균. 화면이 뜬 뒤 조금씩 나누어 계산한다 */
	const RUNS = 400, STEP = 0.05, key = (h: How, d: number) => `${h} ${d.toFixed(2)}`;
	const book = new Map<string, Tally>();
	let ready = $state.raw<Map<string, Tally>>(new Map());
	const want = $derived([key(way, dial), key('eps', eps), key('ucb', c), key('ts', 0), ...Array.from({ length: 21 }, (_, i) => key('eps', i * STEP))]);
	let timer: ReturnType<typeof setTimeout> | undefined;
	function work() {
		const id = want.find((k) => (book.get(k)?.runs ?? 0) < RUNS);
		if (id && !run.playing) {
			const [h, d] = id.split(' ') as [How, string], a = book.get(id) ?? tally(h, Number(d)), end = performance.now() + 7;
			book.set(id, a);
			while (a.runs < RUNS && performance.now() < end) more(a, 4);
			if (a.runs >= RUNS) ready = new Map([...ready, [id, a]]);
		}
		timer = setTimeout(work, id && !run.playing ? 4 : 250);
	}
	onMount(() => { timer = setTimeout(work, 300); return () => clearTimeout(timer); });
	const curve = $derived((h: How, d: number) => { const a = ready.get(key(h, d)); return a ? Array.from({ length: LAST / 5 + 1 }, (_, i) => [i * 5, a.lost[i * 5] / a.runs] as [number, number]) : []; });
	const sweep = $derived(Array.from({ length: 21 }, (_, i) => ready.get(key('eps', i * STEP))).flatMap((a) => (a ? [[a.dial * 100, a.lost[LAST] / a.runs] as [number, number]] : [])));
	const ucbEnd = $derived.by(() => { const a = ready.get(key('ucb', 0.5)); return a && a.lost[LAST] / a.runs; });

	/* 식에 넣을 기계: 방금 뽑은 기계 */
	const f = $derived(last ? last.k : 0), extra = $derived(last ? bonus(got.n[f], t, c) : 0);
	const range = $derived(last ? span(got.w[last.k], got.n[last.k]) : [0, 1]);
</script>

<Sim
	pre="예상하기의 42%(4만 판을 돌린 결과)"
	legend={[
		{ tone: 'model', text: '진짜 확률이 있을 만한 범위', mark: 'area' }, { tone: 'ink', text: '지금까지의 당첨률' },
		...(run.count && !full ? [{ tone: 'model' as const, text: way === 'eps' ? '견주는 값 (당첨률)' : way === 'ucb' ? '견주는 값 (당첨률 + 덤)' : '견주는 값 (범위에서 하나 뽑음)', mark: 'line' as const }] : []),
		{ tone: 'good', text: '당첨', mark: 'square' }, { tone: 'rule2', text: '꽝', mark: 'square' },
		...(show || full ? [{ tone: 'good' as const, text: '진짜 확률', mark: 'dash' as const }] : [])
	]}
	predict={{
		ask: '기계를 한 번씩만 뽑아 봅니다. 그 뒤로는 그때그때 당첨률이 가장 높은 기계만 뽑습니다. 이렇게 300번 뽑으면 가장 좋은 기계를 찾아낼까요?',
		options: ['거의 언제나 찾아낸다', '열 판에 여섯 판쯤 찾아낸다', '거의 찾아내지 못한다'],
		answer: 1,
		because: '4만 판을 돌려 보니 42%는 덜 좋은 기계에 눌러앉았습니다. 처음 한 번 꽝이 나온 기계는 당첨률이 0%로 적혀서, 사실은 좋은 기계여도 다시 뽑히지 않기 때문입니다.',
		check: '‘아무거나 뽑는 비율’을 0%로 내리고 맡겨 보세요.'
	}}
	tries={[
		{ title: '지금까지 좋았던 것만 뽑기 (0%)', look: '처음에 당첨된 4번만 끝까지 뽑습니다. 바로 옆 3번이 두 배나 잘 나오는데, 한 번 꽝이 나온 뒤로는 거들떠보지 않습니다.', run: () => go('eps', 0) },
		{ title: '늘 아무거나 뽑기 (100%)', look: '다섯 기계에 고르게 쌓입니다. 어느 기계가 좋은지는 잘 알게 되지만, 알고도 계속 나쁜 기계를 뽑습니다.', run: () => go('eps', 1) },
		{ title: '덜 뽑아 본 기계에 덤 주기 (UCB)', look: '파란 세로줄이 덤입니다. 안 뽑을수록 길어져 언젠가 차례가 돌아오고, 나쁜 기계로 드러날수록 뜸하게 뽑힙니다. 3번이 257번으로 가장 많이 쌓입니다.', run: () => go('ucb', 0.5) },
		{ title: '덤을 세 배로 키우기 (c = 1.5)', look: '덤이 너무 커서 나쁜 기계까지 자꾸 확인합니다. 놓친 당첨이 43.7번으로, 10%만 아무거나 뽑는 방법의 22.9번보다 많습니다.', run: () => go('ucb', 1.5) }
	]}
>
	{#snippet intro()}
		<p>뽑기 기계 다섯 대가 있습니다. 기계마다 당첨 확률이 다르지만 적혀 있지 않습니다. 뽑아 봐야 알 수 있는데, 나쁜 기계인지 알아보려고 뽑는 것도 손해입니다.</p>
	{/snippet}

	{#snippet stage()}
		<Machines {way} {pulls} n={got.n} w={got.w} next={run.count && !full ? all[t] : null} truth={show || full ? m.p : null} {fast} {full} onpull={pull} />
	{/snippet}

	{#snippet controls()}
		<Player {run} play="맡기기" step="한 번" always={prefix.length > 0} />
		<Choice label="맡길 방법" bind:value={way} options={[{ value: 'eps', label: '가끔 아무거나' }, { value: 'ucb', label: 'UCB' }, { value: 'ts', label: '톰슨' }]} />
		{#if way === 'ucb'}<Slider label="덤의 크기 c" bind:value={c} min={0} max={1.5} step={0.1} f={(v) => fmt(v, 1)} ends={['덤 없음', '덤이 아주 크다']} />
		{:else}<Slider label="아무거나 뽑는 비율" bind:value={eps} min={0} max={1} step={0.05} f={(v) => pct(v)} ends={['좋았던 것만', '늘 아무거나']} disabled={way === 'ts'} />{/if}
		<Btn onclick={fresh}>기계 섞기</Btn>
	{/snippet}

	{#snippet now()}
		{#if !last}
			<p>아직 한 번도 뽑지 않았습니다. 다섯 대 모두 당첨 확률이 0%에서 100% 사이 어디든 될 수 있습니다.</p>
			<p><span class="k-hand">뽑기</span>를 눌러 스무 번쯤 직접 뽑아 보고, 나머지는 방법에 맡겨 보세요.</p>
		{:else if full}
			<p>300번 가운데 <b class="num">{wins}</b>번 당첨됐습니다. 가장 많이 뽑은 기계는 {top + 1}번이고, 진짜 확률은 {pct(m.p[top])}입니다.</p>
			{#if top !== best}<p>가장 좋은 기계는 {pct(BEST)}짜리 {best + 1}번이었습니다. {argmax(rate) === best ? `당첨률이 가장 높다는 것이 드러났는데도 ${got.n[best]}번만 뽑았습니다.` : `${got.n[best]}번밖에 뽑지 않아서 좋은 줄 몰랐습니다.`}</p>{/if}
			<p><span class="k-err">놓친 당첨</span>은 <b class="num">{fmt(lost[t], 1)}</b>번입니다. 처음부터 {best + 1}번만 뽑았다면 평균 그만큼 더 당첨됐을 것입니다.</p>
			<p>방법이나 비율을 바꾸면 같은 운으로 다시 뽑은 결과가 바로 나옵니다.</p>
		{:else if last.why === 'mine'}
			<p>{t}번째로 {last.k + 1}번을 뽑아 <b>{last.win ? '당첨' : '꽝'}</b>이 나왔습니다. {got.n[last.k]}번 중 {got.w[last.k]}번이니 당첨률은 {pct(got.w[last.k] / got.n[last.k])}입니다.</p>
			{#if got.n[last.k] < 6}<p>진짜 확률은 열에 아홉 {pct(range[0])}와 {pct(range[1])} 사이입니다. 아직 너무 넓어서 좋은 기계인지 나쁜 기계인지 말하기에는 이릅니다.</p>
			{:else}<p>진짜 확률은 열에 아홉 {pct(range[0])}와 {pct(range[1])} 사이입니다. 더 뽑으면 더 좁아집니다.</p>{/if}
			<p>지금까지 {t}번 뽑아 {wins}번 당첨됐습니다.</p>
		{:else}
			<p>{t}번째로 {last.k + 1}번을 뽑아 <b>{last.win ? '당첨' : '꽝'}</b>이 나왔습니다.
				{#if last.why === 'first'}아직 안 뽑아 본 기계라서 먼저 한 번 뽑았습니다.
				{:else if last.why === 'any'}이번에는 아무거나 뽑을 차례였습니다.
				{:else if way === 'eps'}지금까지 당첨률이 {pct(last.look[last.k])}로 가장 높았습니다.
				{:else if way === 'ucb'}당첨률에 덤을 더한 값이 {pct(last.look[last.k])}로 가장 컸습니다.
				{:else}범위에서 하나씩 뽑은 값 가운데 {pct(last.look[last.k])}가 가장 컸습니다.{/if}</p>
			<p>지금까지 {wins}번 당첨됐습니다. 가장 좋은 기계만 뽑았다면 평균 <b class="num">{fmt(lost[t], 1)}</b>번 더 당첨됐을 것입니다. 이만큼이 <span class="k-err">놓친 당첨</span>입니다.</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>뽑을 때마다 둘 중 하나를 포기해야 합니다. 지금까지 가장 잘 나온 기계를 또 뽑으면 당장은 좋지만 더 좋은 기계를 모르고 지나갈 수 있습니다. 덜 뽑아 본 기계를 뽑으면 알게 되는 것이 있지만 나쁜 기계라면 손해입니다.</p>
		<p><b>가끔 아무거나</b>는 정한 비율만큼 아무 기계나 뽑고, 나머지는 당첨률이 가장 높은 기계를 뽑습니다. <b>UCB</b>는 당첨률에 덤을 더해서 견주는데, 덜 뽑은 기계일수록 덤이 큽니다. <b>톰슨 샘플링</b>은 기계마다 파란 범위에서 값을 하나씩 뽑아 가장 큰 쪽을 고릅니다. 잘 모르는 기계는 범위가 넓어서 가끔 큰 값이 나옵니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={last ? tex`\model{U}=\frac{w}{n}+\hand{c}\sqrt{\frac{\ln t}{n}}=\live{m}{0.00}+\live{b}{0.00}=\model{\live{u}{0.00}}` : tex`\model{U}=\frac{w}{n}+\hand{c}\sqrt{\frac{\ln t}{n}}`} live={{ m: fmt(rate[f]), b: fmt(extra), u: fmt(rate[f] + extra) }} say="유는 당첨 수 더블유를 뽑은 수 엔으로 나눈 값에, 덤을 더한 값. 덤은 씨 곱하기 루트 로그 티 나누기 엔">
			UCB가 견주는 값입니다. 앞은 당첨률, 뒤는 덤입니다. 뽑은 수 n이 작으면 덤이 크고, 모두 합한 횟수 t가 늘면 안 뽑은 기계의 덤이 조금씩 커집니다.{last ? ` 숫자는 방금 뽑은 ${f + 1}번 기계의 것입니다.` : ''}
		</Formula>
		<Formula html={tex`\model{\theta}\sim\mathrm{Beta}(1+w,\ 1+n-w)`} say="세타는 베타 분포에서 뽑은 값. 분포의 두 수는 일 더하기 당첨 수, 일 더하기 꽝의 수">
			톰슨 샘플링이 견줄 값을 뽑는 곡선입니다. 그림의 파란 모양이 이 곡선입니다. 한 번도 안 뽑았으면 0%부터 100%까지 고르고, 뽑을수록 당첨률 둘레로 좁아집니다.
		</Formula>
		<Formula html={tex`\err{R_t}=\sum_{s=1}^{t}\left(\good{p^{*}}-p_{s}\right)=\err{\live{R}{0.0}}`} live={{ R: fmt(lost[t], 1) }} say="알 티는 첫 번째부터 티 번째까지, 가장 좋은 기계의 확률에서 그때 뽑은 기계의 확률을 뺀 값을 모두 더한 것">
			<span class="k-err">놓친 당첨</span>입니다. 뽑을 때마다 <span class="k-good">가장 좋은 기계의 확률</span>에서 고른 기계의 확률을 빼서 더합니다. 이것을 후회라고 부릅니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="뽑은 횟수에 따라 쌓이는 놓친 당첨" height={250} x={[0, LAST]} zero ylabel="놓친 당첨 (방법마다 400판 평균)" xlabel="뽑은 횟수" empty="계산하는 중입니다"
			series={[{ name: `가끔 아무거나 (${pct(eps)})`, data: curve('eps', eps), tone: 'c2' }, { name: `UCB (c = ${fmt(c, 1)})`, data: curve('ucb', c), tone: 'c4' }, { name: '톰슨 샘플링', data: curve('ts', 0), tone: 'c5' }, { name: '지금 이 판', data: lost.slice(0, t + 1), tone: 'err' }]} />
		<Chart label="아무거나 뽑는 비율에 따라 300번 뒤에 놓친 당첨" height={200} x={[0, 100]} zero series={[{ name: '가끔 아무거나', data: sweep, tone: 'c2' }]} ylabel="300번 뽑은 뒤 놓친 당첨" xlabel="아무거나 뽑는 비율 (%)" vline={{ at: eps * 100, text: `지금 ${pct(eps)}` }} hline={ucbEnd ? { at: ucbEnd, text: `UCB(c = 0.5)는 ${fmt(ucbEnd, 0)}번` } : undefined} empty="계산하는 중입니다" />
	{/snippet}

	{#snippet limit()}
		<p>기계의 당첨 확률이 변하지 않는다고 보고 계산합니다. 어제까지 좋던 기계가 오늘 나빠지면 한참 뒤에야 알아챕니다.</p>
		<p>어느 기계를 뽑아도 다음에 고를 수 있는 것은 그대로 다섯 대입니다. 한 걸음마다 서 있는 자리가 달라지는 로봇이라면 다음 자리의 값까지 따져야 합니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1933년 예일 대학의 윌리엄 톰슨이 처음 다루었습니다. 두 치료법 가운데 어느 쪽이 나은지 아직 모를 때 환자에게 어떻게 나누어 쓸지가 문제였습니다. 이 방법은 오랫동안 거의 쓰이지 않다가 2011년 야후 연구진이 광고와 뉴스를 고르는 실험에서 좋은 결과를 내며 다시 주목받았습니다.</p>
		<p>UCB는 2002년 페터 아우어와 동료들이 정리한 방법입니다. 밴딧은 슬롯머신을 ‘외팔이 강도’라고 부르던 데서 온 말로, 손잡이가 여럿이라 ‘멀티암드’가 붙었습니다.</p>
	{/snippet}
</Sim>
