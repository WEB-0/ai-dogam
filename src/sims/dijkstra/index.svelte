<script lang="ts">
	import { Sim, Player, Choice, Btn, Toggle, Chart, Formula, tex, fmt } from '#kit';
	import Town from '../../worlds/town/Town.svelte';
	import { Finder } from '../../worlds/town/finder.svelte.ts';
	import { cost, HOME_TOWN, MUD, solve, WALL } from '../../worlds/town/search';

	const f = new Finder(() => ({ way: 'best', w: 0 }));
	const town = $derived(f.town), snap = $derived(f.snap);
	let compare = $state(false);
	const bfs = $derived(solve(town, 'bfs'));
	const time = $derived(snap.path ? cost(town, snap.path) : null);
	const bfsTime = $derived(bfs.path ? cost(town, bfs.path) : null);
	/* 끝까지 돌렸을 때, 확정하는 차례대로 본 시간 */
	const fixed = $derived.by(() => { const s = solve(town, 'best', 0), d: number[] = []; s.turn.forEach((t, i) => { if (t) d[t - 1] = s.g[i]; }); return d; });
	/* 방금 확정한 칸 v 와 그 바로 앞 칸 u */
	const u = $derived(snap.now >= 0 ? snap.from[snap.now] : -1);
	const step = $derived(u >= 0 ? { u: fmt(snap.g[u], 0), c: fmt(snap.g[snap.now] - snap.g[u], 0), v: fmt(snap.g[snap.now], 0) } : { u: '–', c: '–', v: '–' });
</script>

<Sim
	legend={[
		{ tone: 'ink', text: '출발점' }, { tone: 'good', text: '도착점' },
		{ tone: 'model', text: '꺼내 본 칸 (숫자는 확정한 시간, 분)', mark: 'area' }, { tone: 'model', text: '적어 둔 칸 (시간이 아직 바뀔 수 있음)', mark: 'dash' }, { tone: 'model', text: '찾은 길', mark: 'line' }
	]}
	predict={{
		ask: '칸 수로는 진흙을 가로지르는 20칸짜리 길이 가장 짧습니다. 다익스트라는 어떤 길을 고를까요?',
		options: ['진흙을 가로지르는 20칸짜리 길', '진흙을 피해 돌아가는 26칸짜리 길', '진흙을 반만 지나는 길'],
		answer: 1,
		because: '진흙 네 칸을 지나면 36분, 돌아가면 26분이 걸립니다. 다익스트라는 칸 수가 아니라 걸리는 시간을 재므로 더 긴 길을 고릅니다.',
		check: '‘길 찾기’를 누르고, 끝나면 ‘칸 수로 찾은 길’을 켜서 견주어 보세요.'
	}}
	change={{ from: 'bfs-dfs', text: '먼저 적은 칸이 아니라 여기까지 걸린 시간이 가장 짧은 칸부터 꺼냅니다.' }}
	tries={[
		{ title: '칸 수로 찾은 길과 견주기', look: '점선이 너비 우선 탐색이 찾은 길입니다. 여섯 칸 짧지만 10분 더 걸립니다.', run: () => { f.edit(HOME_TOWN); f.finish(); compare = true; } },
		{ title: '진흙을 모두 없애기', look: '모든 칸이 1분이면 너비 우선 탐색과 똑같은 차례로 퍼집니다. 칸마다 걸리는 시간이 같을 때의 다익스트라가 너비 우선입니다.', run: () => { compare = false; f.edit({ ...HOME_TOWN, cell: HOME_TOWN.cell.map((c) => (c === MUD ? 0 : c)) }); f.run.play(); } },
		{ title: '위쪽 길도 진흙으로 덮기', look: '돌아가던 위쪽 길에도 진흙이 생겼습니다. 이번에는 맨 아랫줄로 돌아가는 28분짜리 길을 고릅니다.', run: () => { compare = false; const cell = HOME_TOWN.cell.slice(); for (const c of [7, 8, 9, 10]) for (const r of [0, 1, 2]) cell[r * 24 + c] = MUD; f.edit({ ...HOME_TOWN, cell }); f.run.play(); } }
	]}
>
	{#snippet intro()}
		<p>길 한 칸은 1분, 빗금 친 진흙길은 5분이 걸립니다. 칸 수가 적은 길과 빨리 가는 길이 다를 수 있습니다. 지도를 눌러 벽이나 진흙을 칠하고 두 점을 끌어 옮겨도 됩니다.</p>
	{/snippet}

	{#snippet stage()}
		<Town {town} {snap} brush={f.brush} onedit={f.edit} label="칸으로 나눈 동네 지도" cellText={(i) => (snap.mark[i] === 2 ? fmt(snap.g[i], 0) : undefined)} ghost={compare && bfs.path ? bfs.path : undefined} />
	{/snippet}

	{#snippet controls()}
		<Player run={f.run} play="길 찾기" step="한 칸" />
		<Choice label="눌러서 칠할 것" bind:value={f.brush} options={[{ value: WALL, label: '벽' }, { value: MUD, label: '진흙길' }]} />
		<Btn onclick={() => f.edit(HOME_TOWN)}>처음 지도로</Btn>
		<Toggle label="칸 수로 찾은 길 (점선)" bind:checked={compare} />
	{/snippet}

	{#snippet now()}
		{#if snap.path}
			<p>도착했습니다. <b class="num">{time}</b>분 걸리는 길이고 {snap.path.length - 1}칸입니다. {snap.opened}칸을 꺼내 보았습니다.</p>
			{#if bfsTime !== null && bfs.path}<p>{bfsTime > (time ?? 0) ? `칸 수만 센 길은 ${bfs.path.length - 1}칸이지만 ${bfsTime}분이 걸립니다.` : '이 지도에서는 칸 수가 가장 적은 길이 가장 빠르기도 합니다.'}</p>{/if}
		{:else if snap.path === null}
			<p>갈 수 있는 칸을 모두 보았지만 길이 없습니다.</p>
		{:else if snap.now < 0}
			<p>출발점의 시간은 0분입니다. 나머지 칸은 아직 모릅니다.</p>
		{:else}
			<p>방금 <b class="num">{fmt(snap.g[snap.now], 0)}</b>분짜리 칸을 꺼내 시간을 확정했습니다. 적어 둔 칸 가운데 이보다 빨리 갈 수 있는 칸은 없습니다.</p>
			<p>지금까지 <b class="num">{snap.opened}</b>칸을 꺼냈습니다.</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>적어 둔 칸 가운데 출발점에서 가장 빨리 갈 수 있는 칸부터 하나씩 꺼내고, 꺼낸 칸의 시간은 그 자리에서 <b>확정</b>합니다. 칸을 꺼낼 때마다 그 이웃까지 가는 시간을 재어 적고, 더 빠른 길이 생겼으면 고쳐 적습니다.</p>
		<p>확정한 시간은 다시 바뀌지 않습니다. 적어 둔 칸 가운데 더 빨리 닿는 칸이 없고, 다른 칸을 거쳐 돌아오면 시간이 더 들 뿐이기 때문입니다. 도착점이 어느 쪽인지 알고 찾아가는 것이 아니라 가까운 곳부터 사방으로 넓혀 갑니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{d(v)}\leftarrow\min\bigl(\model{d(v)},\ \model{d(u)}+\text{시간}(u,v)\bigr)`} say="v까지의 시간을, 지금 아는 값과 u를 거쳐 가는 값 가운데 작은 것으로 고친다">
			방금 꺼낸 칸 u를 거쳐 이웃 v로 가는 편이 더 빠르면 <span class="k-model">v까지의 시간</span>을 고쳐 적습니다.
		</Formula>
		<Formula html={tex`\model{\live{u}{–}}+\live{c}{–}=\model{\live{v}{–}}`} live={step} say="앞 칸까지 걸린 시간에 이 칸에 들어가는 시간을 더한 값">
			{u >= 0 ? '방금 꺼낸 칸의 시간입니다. 바로 앞 칸까지 걸린 시간에 이 칸으로 들어가는 시간을 더했습니다.' : '길을 찾기 시작하면 방금 꺼낸 칸의 계산이 여기에 나옵니다.'}
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="꺼낸 차례대로 본 시간. 뒤로 갈수록 줄어드는 일이 없다" series={[{ name: '확정한 시간', data: fixed, tone: 'model' }]} zero height={210} xlabel="꺼낸 차례" ylabel="그 칸까지 걸리는 시간 (분)" vline={snap.opened ? { at: snap.opened, text: `지금 ${snap.opened}번째` } : undefined} />
	{/snippet}

	{#snippet limit()}
		<p>도착점이 오른쪽에 있어도 왼쪽 끝까지 다 둘러봅니다. 어느 쪽으로 가야 하는지 알면서도 쓰지 않기 때문입니다.</p>
		<p>지나가면 시간을 되돌려 주는 길, 곧 값이 음수인 길이 있으면 답이 틀릴 수 있습니다. 확정한 시간이 나중에 더 줄어들 수 있어서입니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1956년 에츠허르 다익스트라가 암스테르담의 카페에서 종이도 연필도 없이 20분 만에 생각해 냈다고 회고했습니다. 새 컴퓨터를 보여 주는 자리에서 누구나 알아들을 만한 문제를 찾던 참이었습니다. 논문은 1959년에 세 쪽으로 나왔습니다.</p>
	{/snippet}
</Sim>
