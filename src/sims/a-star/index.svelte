<script lang="ts">
	import { Sim, Player, Slider, Choice, Btn, Chart, Formula, tex, fmt } from '#kit';
	import Town from '../../worlds/town/Town.svelte';
	import { Finder } from '../../worlds/town/finder.svelte.ts';
	import { cost, far, HOME_TOWN, MUD, solve, WALL } from '../../worlds/town/search';

	let w = $state(1);
	const f = new Finder(() => ({ way: 'best', w }));
	const town = $derived(f.town), snap = $derived(f.snap);

	const open = $derived(town.cell.filter((c) => c !== WALL).length);
	const dijkstra = $derived(solve(town, 'best', 0));
	const best = $derived(dijkstra.path ? cost(town, dijkstra.path) : null);
	const time = $derived(snap.path ? cost(town, snap.path) : null);
	const last = $derived(snap.now);
	/* 방금 펼친 칸의 점수 (시작 전에는 출발점) */
	const spot = $derived(last < 0 ? town.start : last), g = $derived(snap.g[spot]), h = $derived(far(town, spot)), score = $derived(g + w * h);
	const short = (v: number) => fmt(v, Number.isInteger(v) ? 0 : 2);
	const plain = $derived(solve(town, 'best', 1).opened);

	/* 어림의 비중을 0에서 3까지 바꾸며 끝까지 찾아 본 결과 */
	const sweep = $derived(Array.from({ length: 13 }, (_, i) => { const v = i / 4, s = solve(town, 'best', v); return { v, n: s.opened, t: s.path ? cost(town, s.path) : NaN }; }));

	function setW(v: number) { w = v; f.run.reset(); }
</script>

<Sim
	legend={[
		{ tone: 'ink', text: '출발점' }, { tone: 'good', text: '도착점' },
		{ tone: 'model', text: '꺼내 본 칸 (숫자는 방금 꺼낸 칸의 점수)', mark: 'area' }, { tone: 'model', text: '적어 둔 칸', mark: 'dash' }, { tone: 'model', text: '찾은 길', mark: 'line' }
	]}
	predict={{
		ask: '다익스트라는 이 지도에서 220칸을 꺼내 보고 가장 빠른 길을 찾았습니다. 도착점까지 남은 거리를 어림할 줄 아는 A*는 몇 칸쯤 꺼내 볼까요?',
		options: ['200칸쯤. 별로 줄지 않는다', '80칸쯤. 3분의 1로 준다', '26칸. 길에 있는 칸만 본다'],
		answer: 1,
		because: '78칸입니다. 도착점에서 멀어지는 칸은 점수가 커져 뒤로 밀리므로, 맨 아래 두 줄과 도착점 오른쪽은 거의 꺼내지 않습니다. 그래도 26칸만 볼 수는 없습니다. 어림은 벽도 진흙도 모르니 막힌 쪽은 가 봐야 압니다.',
		check: '‘길 찾기’를 누르고, 끝나면 ‘지금 화면에서는’에 나오는 칸 수를 보세요.'
	}}
	change={{ from: 'dijkstra', text: '걸린 시간에 도착점까지 남은 시간의 어림을 더해서, 그 값이 가장 작은 칸부터 꺼냅니다.' }}
	tries={[
		{ title: '어림을 끄기 (w = 0)', look: '다익스트라와 똑같아집니다. 도착점이 어느 쪽인지 모른 채 사방으로 퍼져 220칸을 봅니다.', run: () => { setW(0); f.run.play(); } },
		{ title: '어림을 두 배로 믿기 (w = 2)', look: '54칸만 보고 끝나지만 진흙을 가로지르는 36분짜리 길을 답으로 냅니다. 가장 빠른 길은 26분입니다.', run: () => { setW(2); f.run.play(); } },
		{ title: '도착점 앞을 벽으로 막기', look: '도착점 바로 앞에서 벽에 막혀, 적어 둔 다른 칸으로 돌아갑니다. 곧장 갈 수 없는 지도에서는 어림이 빗나가서, 꺼내 보는 칸이 78칸에서 152칸으로 늘어납니다.', run: () => { const cell = HOME_TOWN.cell.slice(); for (let r = 2; r <= 10; r++) cell[r * 24 + 17] = WALL; for (const c of [18, 19, 20]) { cell[2 * 24 + c] = WALL; cell[10 * 24 + c] = WALL; } w = 1; f.edit({ ...HOME_TOWN, cell }); f.run.play(); } }
	]}
>
	{#snippet intro()}
		<p>출발점에서 도착점까지 가장 빨리 가는 길을 찾습니다. 길 한 칸은 1분, 빗금 친 진흙길은 5분이 걸립니다. 지도를 눌러 벽을 세우거나 두 점을 끌어 옮겨도 됩니다.</p>
	{/snippet}

	{#snippet stage()}
		<Town {town} {snap} brush={f.brush} onedit={f.edit} label="칸으로 나눈 동네 지도" cellText={(i) => (i === last && !snap.path && i !== town.start ? fmt(score, 0) : undefined)} />
	{/snippet}

	{#snippet controls()}
		<Player run={f.run} play="길 찾기" step="한 칸" />
		<Slider label="어림을 믿는 정도 w" value={w} min={0} max={3} step={0.25} f={(v) => fmt(v, 2)} ends={['다익스트라', '어림을 세 배로']} onchange={setW} />
		<Choice label="눌러서 칠할 것" bind:value={f.brush} options={[{ value: WALL, label: '벽' }, { value: MUD, label: '진흙길' }]} />
		<Btn onclick={() => f.edit(HOME_TOWN)}>처음 지도로</Btn>
	{/snippet}

	{#snippet now()}
		{#if snap.path}
			<p>도착했습니다. <b class="num">{snap.opened}</b>칸을 꺼내 보고 <b class="num">{time}</b>분 걸리는 길을 찾았습니다.</p>
			{#if time === best}<p>이보다 빠른 길은 없습니다. {w === 0 ? `어림을 쓰면(w = 1) ${plain}칸만 보고도 이만큼 빠른 길을 찾습니다.` : `어림 없이 찾으면 ${dijkstra.opened}칸을 보아야 합니다.`}</p>{:else}<p>가장 빠른 길은 {best}분입니다. 어림을 너무 믿어서 {(time ?? 0) - (best ?? 0)}분 늦은 길을 골랐습니다.</p>{/if}
		{:else if snap.path === null}
			<p>갈 수 있는 칸을 모두 보았지만 길이 없습니다.</p>
		{:else if last < 0}
			<p>출발점에서 시작합니다. 길로 쓸 수 있는 칸은 {open}개입니다.</p>
		{:else}
			<p><b class="num">{snap.opened}</b>번째로 꺼낸 칸입니다. 여기까지 <b class="num">{fmt(g, 0)}</b>분 걸렸고, 도착점까지는 벽과 진흙이 없어도 <b class="num">{h}</b>분이 남았습니다.</p>
			<p>{w === 0 ? '어림을 껐으니 걸린 시간이 그대로 점수입니다.' : w === 1 ? `둘을 더한 점수는 ${short(score)}입니다.` : `남은 시간에 w를 곱해 더한 점수는 ${short(score)}입니다.`} 적어 둔 칸 가운데 점수가 가장 작은 것을 다음에 꺼냅니다.</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>적어 둔 칸마다 점수를 매기고 점수가 가장 작은 칸부터 꺼냅니다. 칸을 꺼내면 그 이웃을 새로 적어 둡니다. 점수는 두 가지를 더한 것입니다. 하나는 <b>여기까지 오는 데 실제로 걸린 시간</b>이고, 다른 하나는 <b>도착점까지 남은 시간의 어림</b>입니다.</p>
		<p>어림은 벽도 진흙도 없다고 치고 가로세로로 몇 칸 떨어졌는지 센 값입니다. 실제로는 이보다 빨리 갈 수 없습니다. 남은 시간을 부풀리지 않는 어림이라서, 도착점에 닿았을 때 그보다 빠른 길이 남아 있을 수 없습니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\begin{aligned}f(n)&=\model{g(n)}+\hand{w}\cdot h(n)\\&=\model{\live{g}{0}}+\hand{\live{w}{1.00}}\times\live{h}{20}=\live{f}{20}\end{aligned}`} live={{ g: fmt(g, 0), w: fmt(w, 2), h, f: short(score) }} say="칸 n의 점수 f는 여기까지 온 시간 g에, 남은 시간의 어림 h를 w배 해서 더한 값">
			f는 칸 n의 점수입니다. <span class="k-model">g</span>는 출발점에서 그 칸까지 걸린 시간, h는 도착점까지 남은 시간의 어림입니다. <span class="k-hand">w</span>가 0이면 다익스트라, 1이면 A*입니다. 아랫줄은 방금 꺼낸 칸의 숫자입니다.
		</Formula>
		<Formula html={tex`h(n)\le h^{*}(n)\ \Rightarrow\ \text{찾은 길이 가장 빠르다}`} say="어림 h가 실제 남은 시간 h별보다 크지 않으면, 찾은 길이 가장 빠르다">
			h*는 그 칸에서 도착점까지 실제로 걸리는 가장 짧은 시간입니다. 어림이 이보다 크지 않으면 답이 언제나 옳습니다. w를 1보다 키우면 부풀린 어림이 실제보다 커질 수 있어서 이 약속이 깨집니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="어림의 비중에 따라 꺼내 본 칸 수" series={[{ name: '꺼내 본 칸', data: sweep.map((s) => [s.v, s.n]), tone: 'model' }]} zero height={170} ylabel="꺼내 본 칸 수" vline={{ at: w, text: `지금 w = ${fmt(w, 2)}` }} />
		<Chart label="어림의 비중에 따라 찾은 길의 시간" series={[{ name: '찾은 길', data: sweep.map((s) => [s.v, s.t]), tone: 'model' }]} zero height={170} ylabel="찾은 길 (분)" xlabel="어림을 믿는 정도 w" vline={{ at: w, text: '' }} />
	{/snippet}

	{#snippet limit()}
		<p>도착점이 어디인지 알아야 하고, 남은 거리를 어림할 방법도 있어야 합니다. 벽이 많아 곧장 갈 수 없는 지도에서는 어림이 자주 빗나가서, 다익스트라보다 덜 보는 이득이 작아집니다.</p>
		<p>퍼즐을 푸는 문제처럼 가 볼 곳이 걷잡을 수 없이 많으면, 꺼낸 칸과 적어 둔 칸을 모두 기억하느라 메모리가 먼저 바닥납니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1968년 스탠퍼드 연구소의 피터 하트, 닐스 닐슨, 버트럼 래피얼이 발표했습니다. 스스로 길을 찾아 움직이는 로봇 셰이키를 만들던 팀이었습니다.</p>
	{/snippet}
</Sim>
