<script lang="ts">
	import { Sim, Player, Choice, Btn, Formula, Chart, tex } from '#kit';
	import Town from '../../worlds/town/Town.svelte';
	import { Finder } from '../../worlds/town/finder.svelte.ts';
	import { HOME_TOWN, parse, solve, WALL } from '../../worlds/town/search';

	/* 이 시뮬레이션에서는 진흙을 쓰지 않는다. 칸 수만 센다 */
	const PLAIN = { ...HOME_TOWN, cell: HOME_TOWN.cell.map((c) => (c === WALL ? WALL : 0)) };
	const MAZE = parse([
		'S.#.....#.......#.......', '#.#.###.#.#####.#.#####.', '..#.#...#.#...#...#.....', '.##.#.###.#.#.#####.###.',
		'....#.....#.#.....#...#.', '.##########.#####.###.#.', '.#..........#...#...#.#.', '.#.##########.#.###.#.##',
		'.#.#........#.#...#.#...', '.#.#.######.#.###.#.###.', '...#.#......#...#...#...', '####...####...#...#...#G'
	]);

	let way = $state<'bfs' | 'dfs'>('bfs');
	const f = new Finder(() => ({ way }));
	f.edit(PLAIN);
	const town = $derived(f.town), snap = $derived(f.snap);
	const both = $derived({ bfs: solve(town, 'bfs'), dfs: solve(town, 'dfs') });
	const steps = (p?: readonly number[] | null) => (p ? p.length - 1 : null);
	const other = $derived(way === 'bfs' ? 'dfs' : 'bfs');
	const NAME = { bfs: '너비 우선', dfs: '깊이 우선' } as const;

	/* 출발점에서 여기까지 지나온 칸 수 */
	const walked = (from: Int32Array, i: number) => { let c = 0; for (let k = from[i]; k >= 0; k = from[k]) c++; return c; };
	/* 꺼낸 차례대로, 출발점에서 몇 칸 떨어진 곳을 보고 있었는지 */
	const depth = (w: 'bfs' | 'dfs') => { const s = both[w], d = new Array<number>(s.opened).fill(0); s.turn.forEach((t, i) => { if (t) d[t - 1] = walked(s.from, i); }); return d; };
	const here = $derived(snap.now < 0 ? 0 : walked(snap.from, snap.now));
</script>

<Sim
	legend={[
		{ tone: 'ink', text: '출발점' }, { tone: 'good', text: '도착점' },
		{ tone: 'model', text: '꺼내 본 칸 (숫자는 꺼낸 차례)', mark: 'area' }, { tone: 'model', text: '적어 둔 칸', mark: 'dash' }, { tone: 'model', text: '찾은 길', mark: 'line' }
	]}
	predict={{
		ask: '깊이 우선 탐색은 한 길로 갈 수 있는 데까지 계속 들어갑니다. 이 지도에서는 너비 우선의 절반도 안 되는 칸만 보고 도착합니다. 그렇게 찾은 길은 가장 짧은 길일까요?',
		options: ['그렇다. 적게 보고 찾았으니 가장 짧다', '아니다. 훨씬 돌아가는 길일 수 있다'],
		answer: 1,
		because: '깊이 우선은 75칸만 보고 도착하지만 찾은 길이 74칸입니다. 너비 우선은 192칸을 보는 대신 20칸짜리 길을 찾습니다. 깊이 우선은 처음 닿은 길을 답으로 낼 뿐, 더 짧은 길이 있는지는 보지 않습니다.',
		check: '‘깊이 우선’을 고르고 ‘길 찾기’를 눌러 보세요.'
	}}
	tries={[
		{ title: '깊이 우선으로 찾기', look: '한 번도 되돌아오지 않고 75칸 만에 도착합니다. 대신 길이 구불구불해서 74칸이나 됩니다.', run: () => { way = 'dfs'; f.edit(PLAIN); f.run.play(); } },
		{ title: '너비 우선으로 찾기', look: '출발점에서 물결처럼 고르게 퍼집니다. 도착점에 닿는 순간 그 길이 가장 짧은 길입니다.', run: () => { way = 'bfs'; f.edit(PLAIN); f.run.play(); } },
		{ title: '갈림길이 많은 미로에서 견주기', look: '미로에서는 두 방법 모두 막다른 길을 헤맵니다. 어느 쪽이 덜 헤맬지는 도착점이 어디에 있는지에 달렸습니다. 도착점을 옮겨 보세요.', run: () => { f.edit(MAZE); f.run.play(); } }
	]}
>
	{#snippet intro()}
		<p>출발점에서 도착점까지 길을 찾습니다. 갈 수 있는 칸을 적어 두고 하나씩 꺼내는데, 먼저 적은 칸부터 꺼내느냐 나중에 적은 칸부터 꺼내느냐에 따라 찾는 모습이 달라집니다. 지도를 눌러 벽을 세우거나 두 점을 옮겨도 됩니다.</p>
	{/snippet}

	{#snippet stage()}
		<Town {town} {snap} brush={WALL} onedit={f.edit} label="칸으로 나눈 동네 지도" cellText={(i) => (snap.turn[i] ? String(snap.turn[i]) : undefined)} />
	{/snippet}

	{#snippet controls()}
		<Player run={f.run} play="길 찾기" step="한 칸" />
		<Choice label="꺼내는 순서" bind:value={way} options={[{ value: 'bfs', label: '너비 우선' }, { value: 'dfs', label: '깊이 우선' }]} onchange={() => f.run.reset()} />
		<Btn onclick={() => f.edit(PLAIN)}>처음 지도로</Btn>
	{/snippet}

	{#snippet now()}
		{#if snap.path}
			<p>{NAME[way]}으로 <b class="num">{snap.opened}</b>칸을 보고 <b class="num">{steps(snap.path)}</b>칸짜리 길을 찾았습니다.</p>
			{#if both[other].path}<p>같은 지도에서 {NAME[other]}은 {both[other].opened}칸을 보고 {steps(both[other].path)}칸짜리 길을 찾습니다.</p>{/if}
		{:else if snap.path === null}
			<p>갈 수 있는 칸을 모두 보았지만 길이 없습니다.</p>
		{:else if snap.now < 0}
			<p>출발점 하나만 적혀 있습니다. ‘길 찾기’를 누르면 이 칸을 꺼내고 이웃한 칸들을 새로 적습니다.</p>
		{:else}
			<p><b class="num">{snap.opened}</b>번째 칸을 꺼냈습니다. 적어 두고 아직 꺼내지 않은 칸(점선)은 <b class="num">{snap.mark.reduce((s, m) => s + (m === 1 ? 1 : 0), 0)}</b>칸입니다.</p>
			<p>{way === 'bfs' ? '다음에는 그 가운데 가장 먼저 적은 칸을 꺼냅니다.' : '다음에는 그 가운데 가장 나중에 적은 칸을 꺼냅니다.'}</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>칸 하나를 꺼내면 그 이웃 가운데 아직 적지 않은 칸을 모두 적어 둡니다. 도착점을 꺼낼 때까지 이 일을 되풀이합니다.</p>
		<p><b>너비 우선</b>은 줄 서기와 같습니다. 먼저 온 칸이 먼저 나갑니다. 그래서 한 칸 거리를 모두 본 다음 두 칸 거리를 보고, 그다음 세 칸 거리를 봅니다. <b>깊이 우선</b>은 접시 쌓기와 같습니다. 이웃을 맨 위에 올리고, 아래에 있던 칸이면 맨 위로 옮긴 다음, 맨 위 칸부터 꺼냅니다. 그래서 한 길로 계속 들어가다가 막히면 가장 가까운 갈림길로 돌아옵니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`d(\text{이웃})=d(\text{꺼낸 칸})+1=\live{d}{0}+1=\model{\live{n}{1}}`} live={{ d: here, n: here + 1 }} say="이웃의 거리는 꺼낸 칸의 거리에 1을 더한 값">
			d는 출발점에서 그 칸까지 지나온 칸 수입니다. 새로 적는 이웃은 방금 꺼낸 칸보다 한 칸 더 멉니다.
		</Formula>
		<Formula html={tex`\text{너비 우선:}\quad d_1\le d_2\le d_3\le\cdots`} say="너비 우선에서는 먼저 꺼낸 칸의 거리가 나중에 꺼낸 칸의 거리보다 크지 않다">
			꺼낸 차례대로 d를 늘어놓았습니다. 먼저 적은 칸부터 꺼내면 가까운 칸이 다 나간 뒤에야 더 먼 칸이 나옵니다. 그래서 도착점을 꺼냈을 때 그보다 짧은 길은 남아 있지 않습니다. 깊이 우선은 이 차례를 지키지 않습니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="꺼낸 순서에 따라 출발점에서 얼마나 떨어진 칸을 보고 있었는지" height={230} series={[{ name: '너비 우선', data: depth('bfs'), tone: way === 'bfs' ? 'model' : 'ink3' }, { name: '깊이 우선', data: depth('dfs'), tone: way === 'dfs' ? 'model' : 'ink3' }]} zero xlabel="꺼낸 차례" ylabel="출발점에서 지나온 칸 수 d" />
	{/snippet}

	{#snippet limit()}
		<p>두 방법 모두 칸의 수만 셉니다. 어떤 길은 1분, 어떤 길은 5분이 걸린다면 칸 수가 적은 길이 빠른 길은 아닙니다. 이때는 걸린 시간을 재며 찾아야 합니다.</p>
		<p>갈림길이 다시 만나지 않고 끝없이 갈라지는 문제에서는 너비 우선이 적어 둘 것이 걷잡을 수 없이 늘어납니다. 깊이 우선은 끝이 없는 길로 들어서면 돌아오지 못합니다.</p>
	{/snippet}

	{#snippet history()}
		<p>깊이 우선의 한 형태는 19세기 프랑스의 트레모가 미로를 푸는 방법으로 이미 연구했습니다. 너비 우선은 1945년 콘라트 추제가 논문에 적었지만 1972년에야 출판되었습니다. 그사이 1959년에 에드워드 무어가 미로를 빠져나오는 가장 짧은 길을 찾는 방법으로 따로 발표했습니다.</p>
	{/snippet}
</Sim>
