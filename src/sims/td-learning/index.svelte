<script lang="ts">
	import { onMount } from 'svelte';
	import { Sim, Player, Slider, Btn, Chart, Formula, Runner, tex, fmt, pct, josa } from '#kit';
	import Lane from './Lane.svelte';
	import { ALPHAS, byEnd, byStep, CELLS, LAST, learn, more, off, survey, truth, walks, type Fix, type Survey } from './algo';

	/* 처음 두 판이 짧고 하나는 목표, 하나는 웅덩이에서 끝난다. 100판 뒤의 차이는 로봇 여러 대의 평균과 비슷하다 */
	const HOME = 21904, END = 999, SLOW = 2;
	let right = $state(0.5), alpha = $state(0.1);
	/** 몇 번째 판(0부터), 그 판에서 몇 걸음째. END 는 그 판이 끝났음 */
	let ep = $state(0), st = $state(0);
	const all = $derived(walks(HOME, right)), T = $derived(truth(right)), L = $derived(learn(all, alpha));
	const path = $derived(all[ep]), len = $derived(path.length - 1), k = $derived(Math.min(st, len)), ended = $derived(k === len);
	const run = new Runner({
		rate: 2.2,
		step() {
			if (ended) { ep++; st = 0; }
			st = (run.playing && ep >= SLOW) || k + 1 >= len ? END : k + 1;
			run.rate = ep < 1 ? 2.2 : ep < SLOW ? 3.5 : Math.min(14, 2.5 * 1.07 ** (ep - SLOW));
			return !(ep === LAST - 1 && ended);
		},
		reset() { ep = 0; st = 0; run.rate = 2.2; }
	});
	const finish = () => run.skip(ended ? all[ep + 1].length - 1 : len - k);
	function go(a: number, r: number, games = 0) { alpha = a; right = r; run.reset(); if (games) { while (!(ep === games - 1 && ended)) run.step(); } else run.play(); }

	const look = $derived.by(() => {
		const M = L.mc[ep].slice(), D = L.td[ep].slice();
		let step: Fix | undefined;
		for (let i = 1; i <= k; i++) step = byStep(D, path[i - 1], path[i], alpha);
		return { M, D, step, ends: ended ? byEnd(M, path, alpha) : [] };
	});
	/** 마친 판 수, 지난 20판의 값 */
	const n = $derived(ended ? ep + 1 : ep), from = $derived(Math.max(0, n - 19));
	const pastM = $derived(L.mc.slice(from, n + 1)), pastD = $derived(L.td.slice(from, n + 1));
	const swing = (P: number[][]) => { const v = P.map((q) => q[3]); return `${fmt(Math.min(...v), 0)}에서 ${fmt(Math.max(...v), 0)}`; };
	const eM = $derived(off(look.M, T)), eD = $derived(off(look.D, T));
	const seen = $derived([...new Set(path.slice(0, k + 1))].filter((i) => CELLS.includes(i as 1)));
	const lineM = $derived(L.mc.slice(0, n + 1).map((v) => off(v, T))), lineD = $derived(L.td.slice(0, n + 1).map((v) => off(v, T)));

	/* 로봇 300대로 센 평균. 화면이 뜬 뒤 조금씩 나누어 계산한다 */
	const ROBOTS = 300, book = new Map<string, Survey>(), key = (p: number) => p.toFixed(2);
	let sum = $state.raw<Survey | null>(null);
	let timer: ReturnType<typeof setTimeout> | undefined;
	function work() {
		const s = book.get(key(right)) ?? survey(right), end = performance.now() + 7;
		book.set(key(right), s);
		while (s.robots < ROBOTS && performance.now() < end) more(s, 1);
		const full = s.robots >= ROBOTS;
		if (full && sum !== s) sum = s;
		timer = setTimeout(work, full ? 200 : 4);
	}
	onMount(() => { timer = setTimeout(work, 300); return () => clearTimeout(timer); });
	const sweep = $derived((which: 'mc' | 'td') => (sum ? ALPHAS.map((a, i) => [a, sum![which][i] / sum!.robots] as [number, number]) : []));

	/* 두 그림을 담은 상자의 너비. 한 줄로 쌓일 때(626px 보다 좁을 때)는 그림을 낮춘다 */
	let width = $state(0);
	const tall = $derived(width && width < 626 ? 150 : 310);
	const nth = (v: number) => (v <= 10 ? '첫 두 세 네 다섯 여섯 일곱 여덟 아홉 열'.split(' ')[v - 1] + ' 번째' : `${v}번째`);
	/* 식에 넣을 숫자. 몬테카를로는 판이 끝나야 셀 수 있다 */
	const num = (v: number) => (v < 0 ? `(${fmt(v, 1)})` : fmt(v, 1)), got = (v: number) => (v < 0 ? `(${fmt(v, 0)})` : fmt(v, 0)), a = $derived(fmt(alpha, 2));
	const fM = $derived(look.ends.find((f) => f.cell === 3)), v0 = $derived(L.mc[ep][3]);
	const fD = $derived(look.step ?? { cell: 3, from: 0, to: 0, toward: 0, src: 4, real: false });
</script>

<Sim
	legend={[
		{ tone: 'model', text: '칸에 적힌 값' }, { tone: 'model', text: '지난 20판의 값', mark: 'area' }, { tone: 'good', text: '진짜 값', mark: 'line' }, { tone: 'err', text: '틀린 만큼', mark: 'line' },
		...(run.count && !run.done ? [{ tone: 'good' as const, text: '실제로 받은 점수', mark: 'ring' as const }, { tone: 'model' as const, text: '빌려 쓴 짐작', mark: 'ring' as const }] : [])
	]}
	predict={{
		ask: '두 방법이 똑같은 걸음을 보고 배웁니다. 100판을 걷고 나면 어느 쪽이 진짜 값에 더 가까울까요?',
		options: ['끝까지 가 보고, 실제로 받은 점수로 고친 쪽', '한 걸음마다, 옆 칸에 적힌 짐작으로 고친 쪽', '둘이 거의 같다'],
		answer: 1,
		because: '한 판의 끝은 +100 아니면 −100입니다. 그 점수로만 고치면 값이 판마다 크게 출렁입니다. 옆 칸의 짐작에는 지난 여러 판의 결과가 섞여 있어서 덜 출렁입니다.',
		check: '100판을 걸은 뒤 연한 파란 줄이 위아래로 퍼진 길이를 견주어 보세요.'
	}}
	change={{ from: 'value-iteration', text: '규칙을 모르는 채 직접 걸어 본 기록으로 값을 어림합니다. 로봇은 정해진 대로 걷기만 하고 길을 고르지는 않습니다.' }}
	tries={[
		{ title: '고치는 정도를 1로 올리기', look: '몬테카를로는 판이 끝날 때마다 지나온 칸이 모두 +100이나 −100이 됩니다. TD는 옆 칸의 값을 그대로 베낍니다. 둘 다 자리를 잡지 못합니다.', run: () => go(1, 0.5) },
		{ title: '고치는 정도를 0.02로 낮추기', look: '거의 출렁이지 않는 대신 느립니다. 50판을 걸었는데도 둘 다 진짜 값과 20점 넘게 다릅니다. 0.1로 고쳤을 때는 11점과 5점이었습니다.', run: () => go(0.02, 0.5, 50) },
		{ title: '거의 늘 목표에 닿는 길', look: '이번에는 몬테카를로가 앞섭니다. 결과가 거의 늘 +100이라 덜 출렁이고, 지나온 칸을 한꺼번에 끌어올립니다. TD에서는 목표의 점수가 한 칸씩 건너옵니다. 20판 뒤 가운데 칸이 몬테카를로는 77점, TD는 31점입니다.', run: () => go(0.1, 0.8, 20) },
		{ title: '70% 길에서 정도를 1로 올리기', look: '여기서도 몬테카를로가 앞섭니다. 로봇 300대의 평균을 보면 고치는 정도가 0.1에서 0.7 사이일 때는 TD가, 그보다 작거나 클 때는 몬테카를로가 진짜 값에 가깝습니다. ‘수식과 그래프’의 아래쪽 그래프에서 두 선이 두 번 엇갈립니다.', run: () => go(1, 0.7, LAST) }
	]}
>
	{#snippet intro()}
		<p>이번 로봇은 지도도 규칙도 모릅니다. 가운데에서 출발해 아무렇게나 걷다가 웅덩이나 목표에 닿으면 한 판이 끝납니다. 걸어 본 기록만으로 칸마다 값(거기서 출발하면 받을 평균 점수)을 어림해야 합니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="two" bind:clientWidth={width}>
			<Lane name="끝까지 가 보고 고치기" sub="몬테카를로" tone="c2" label="몬테카를로로 배운 칸마다의 값과 진짜 값" V={look.M} {T} past={pastM} fixes={run.done ? [] : look.ends} robot={path[k]} seen={run.done ? [] : seen} maxHeight={tall} />
			<Lane name="한 걸음마다 고치기" sub="TD" tone="c4" label="TD로 배운 칸마다의 값과 진짜 값" V={look.D} {T} past={pastD} fixes={look.step && !run.done ? [look.step] : []} robot={path[k]} maxHeight={tall} />
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="걷기" step="한 걸음" />
		<Btn onclick={finish} disabled={run.done}>한 판 끝까지</Btn>
		<Slider label="한 번에 고치는 정도 α" bind:value={alpha} min={0.02} max={1} step={0.02} f={(v) => fmt(v, 2)} ends={['조금씩', '통째로']} />
		<Slider label="오른쪽으로 갈 확률" bind:value={right} min={0.5} max={0.9} step={0.05} f={(v) => pct(v)} ends={['반반', '거의 늘 오른쪽']} />
	{/snippet}

	{#snippet now()}
		{#if run.count === 0}
			<p>두 쪽 모두 가운데 다섯 칸을 0으로 적고 시작합니다. 걸음은 똑같고, 언제 무엇을 보고 고치는지만 다릅니다.</p>
			<p>초록 선은 규칙을 다 알고 계산한 진짜 값입니다. 로봇은 이 선을 모릅니다.</p>
		{:else if ep < SLOW || (!run.playing && !run.done)}
			<p><b>{nth(ep + 1)} 판{ended ? `이 ${path[len] ? '목표' : '웅덩이'}에서 끝났습니다.` : `, ${k}걸음째입니다.`}</b></p>
			<p>{ended ? `몬테카를로는 이제야 지나온 ${look.ends.length}칸을 한꺼번에 ${path[len] ? '+100' : '−100'} 쪽으로 ${pct(alpha)}만큼 옮겼습니다.` : '몬테카를로는 지나온 칸을 점으로 표시해 두고 판이 끝나기를 기다립니다.'}</p>
			<p>{look.step && look.step.from === look.step.to ? 'TD는 방금 떠난 칸을 고치려 했지만, 새로 선 칸의 값과 같아서 그대로입니다.' : `TD는 방금 떠난 칸을 ${fmt(fD.from, 1)}에서 ${josa(fmt(fD.to, 1), '으로')} 고쳤습니다. ${fD.real ? '실제로 받은' : '새로 선 칸에 적힌'} ${fmt(fD.toward, fD.real ? 0 : 1)} 쪽으로 ${pct(alpha)}만큼 옮긴 값입니다.`}</p>
		{:else}
			<p>{n}판을 걸었습니다. 진짜 값과의 차이는 몬테카를로가 <b class="num">{fmt(eM, 1)}</b>점, TD가 <b class="num">{fmt(eD, 1)}</b>점입니다.</p>
			{#if n >= 20}<p>지난 20판 동안 가운데 칸의 값이 몬테카를로에서는 {swing(pastM)}까지, TD에서는 {swing(pastD)}까지 오갔습니다.</p>{/if}
			{#if run.done}<p>고치는 정도를 움직이면 같은 걸음으로 다시 배운 결과가 바로 나옵니다.</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p><b>몬테카를로</b>는 한 판이 끝나기를 기다립니다. 마지막에 받은 점수를 보고, 그 판에 지나온 칸을 모두 그 점수 쪽으로 조금씩 옮깁니다.</p>
		<p><b>TD 학습</b>은 한 걸음 걸을 때마다 방금 떠난 칸을 고칩니다. 끝의 점수를 아직 모르므로 새로 선 칸에 적힌 값을 대신 씁니다. 처음에는 그 값도 틀렸습니다. 목표와 웅덩이 옆 칸부터 맞아 들어가면 안쪽 칸도 따라 맞습니다. TD는 시간차(temporal difference)를 줄인 말로, 한 걸음 사이에 달라진 짐작만큼 고친다는 뜻입니다.</p>
	{/snippet}

	{#snippet formula()}
		<div class="fit">
		<Formula html={tex`\begin{aligned}&V(s)\leftarrow V(s)+\hand{\alpha}\,\bigl(\good{G}-V(s)\bigr)\\&\live{v}{0.0}+\hand{\live{a}{0.10}}\times\bigl(\good{\live{g}{0}}-\live{w}{0.0}\bigr)=\model{\live{n}{0.0}}\end{aligned}`} live={{ v: fmt(v0, 1), a, g: fM ? got(fM.toward) : '?', w: num(v0), n: fM ? fmt(fM.to, 1) : '?' }} say="몬테카를로. 칸 에스의 값을, 알파 곱하기, 그 판에서 받은 점수 지와 지금 값의 차이만큼 옮긴다">
			<b>몬테카를로.</b> 칸 s에 적힌 값 V(s)를 <span class="k-good">G</span> 쪽으로 고치는 정도 <span class="k-hand">α</span>만큼 옮겨 적습니다. G는 그 판이 끝나고 실제로 받은 점수입니다. {fM ? '방금 끝난 판으로 가운데 칸을 고친 셈입니다.' : '가운데 칸을 고치려 해도 판이 끝나기 전에는 G를 몰라 셀 수 없습니다.'}
		</Formula>
		<Formula html={tex`\begin{aligned}&V(s)\leftarrow V(s)+\hand{\alpha}\,\bigl(\good{r}+\model{V(s')}-V(s)\bigr)\\&\live{v}{0.0}+\hand{\live{a}{0.10}}\times\bigl(\good{\live{r}{0}}+\model{\live{u}{0.0}}-\live{w}{0.0}\bigr)=\model{\live{n}{0.0}}\end{aligned}`} live={{ v: fmt(fD.from, 1), a, r: fD.real ? got(fD.toward) : '0', u: fD.real ? '0' : num(fD.toward), w: num(fD.from), n: fmt(fD.to, 1) }} say="티디. 칸 에스의 값을, 알파 곱하기, 받은 점수 알 더하기 다음 칸의 값에서 지금 값을 뺀 만큼 옮긴다">
			<b>TD.</b> <span class="k-good">r</span>은 이번 걸음에 받은 점수, <span class="k-model">V(s′)</span>은 새로 선 칸에 적힌 값입니다. 둘 다 한 걸음만 걸으면 압니다. 여기서는 먼 점수를 깎지 않으므로 할인율은 뺐습니다.
		</Formula>
		</div>
	{/snippet}

	{#snippet graph()}
		<Chart label="판이 거듭될 때 두 방법의 값이 진짜 값과 다른 만큼" height={220} x={[0, LAST]} zero ylabel="진짜 값과의 차이 (다섯 칸 평균)" xlabel="걸은 판 수" series={[{ name: '끝까지 가 보고', data: lineM, tone: 'c2' }, { name: '한 걸음마다', data: lineD, tone: 'c4' }]} />
		<Chart label="고치는 정도에 따라 100판 뒤에 남은 차이" height={220} x={[0, 1]} zero ylabel="100판 뒤의 차이 (로봇 300대 평균)" xlabel="한 번에 고치는 정도 α" vline={{ at: alpha, text: `지금 ${fmt(alpha, 2)}` }} series={[{ name: '끝까지 가 보고', data: sweep('mc'), tone: 'c2' }, { name: '한 걸음마다', data: sweep('td'), tone: 'c4' }]} empty="계산하는 중입니다" />
	{/snippet}

	{#snippet limit()}
		<p>TD가 늘 앞서지는 않습니다. 결과가 거의 정해진 길에서는 끝까지 가 보고 한꺼번에 고치는 쪽이 빠릅니다.</p>
		<p>여기서는 걷는 방식을 정해 두고 값만 셌습니다. 어디로 갈지 스스로 고르려면 칸마다 방향별 점수를 따로 적어야 합니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1988년 리처드 서튼이 TD 학습을 논문으로 정리했습니다. 아서 새뮤얼의 체커 프로그램에도 쓰였지만 왜 되는지는 잘 알려지지 않은 방법이었습니다. 1997년에는 원숭이 뇌의 도파민 신경이 어림한 보상과 실제로 받은 보상의 차이에 반응한다는 연구가 나왔고, 연구진은 이 차이를 TD의 식으로 설명했습니다.</p>
	{/snippet}
</Sim>

<style>
	/* 숫자를 넣은 식이 길어져도 휴대전화에서 쪽 전체가 넓어지지 않고 식만 옆으로 밀리게 */
	.fit { contain: inline-size; }
	.two { display: grid; gap: 16px 24px; grid-template-columns: minmax(0, 1fr); }
	@media (min-width: 680px) { .two { grid-template-columns: 1fr 1fr; } }
</style>
