<script lang="ts">
	import { Sim, Handle, Chart, Player, Toggle, Btn, Formula, M, Runner, tex, itex, rng, fmt, pct, alpha, arrow, mark, ramp, text, theme, GROUP, MARKS, type Scale } from '#kit';
	import Mountain from '../../worlds/mountain/Mountain.svelte';
	import { AROUND, COLS, DEPTH, HEIGHT, PACE, PEAKS, ROWS, spotAt, spotOf, START, TOP, WIDTH, type Spot } from '../../worlds/mountain/mountain.ts';
	import { ascent, atLeastOnce, climb, LUCK, REACH } from './algo';

	let start = $state.raw<Spot>(START);
	let path = $state.raw<number[]>([spotOf(START)]);
	let fog = $state(true);
	let areas = $state(false);
	/* 마친 등산. 길을 그릴 것과 출발한 자리만 찍을 것이 있다 */
	let ends = $state.raw<{ path: number[]; line: boolean }[]>([]);
	let been = $state.raw<Spot[]>([]);
	let r = rng(3);

	const run = new Runner({
		rate: 3,
		step() {
			const at = path[path.length - 1], next = climb(at);
			if (next === at) { ends = [...ends, { path, line: true }]; return false; }
			path = [...path, next];
			been = [...been, spotAt(next)];
		},
		reset() { path = [spotOf(start)]; ends = []; been = []; }
	});
	/* 출발점을 옮긴다. 앞서 오른 길과 걷힌 안개는 남겨 둔다 */
	function put(p: Spot) { run.pause(); run.count = 0; run.done = false; start = p; path = [spotOf(p)]; }
	function go() { been = [...been, start]; run.play(); }
	const snap = (p: Spot): Spot => spotAt(spotOf({ x: Math.min(WIDTH, Math.max(0, p.x)), y: Math.min(DEPTH, Math.max(0, p.y)) }));
	/* 안개를 걷고 산 전체를 본다 */
	function look(byPeak: boolean) { fog = false; areas = byPeak; }
	function anywhere() { put(spotAt(r.int(HEIGHT.length))); go(); }
	function hundred() { const q = rng(4); ends = Array.from({ length: 100 }, () => ({ path: ascent(q.int(HEIGHT.length)), line: false })); }

	const here = $derived(path[path.length - 1]), z = $derived(HEIGHT[here]), next = $derived(climb(here));
	const stopped = $derived(next === here);
	const reached = $derived(REACH[here]);
	const highest = $derived(Math.max(0, ...ends.map((e) => HEIGHT[e.path[e.path.length - 1]])));
	const wins = $derived(ends.filter((e) => REACH[e.path[0]] === 0).length);
	const tally = $derived(PEAKS.map((_, k) => ends.filter((e) => REACH[e.path[0]] === k).length));
	const many = $derived(ends.length > 9);
	const seen = $derived([...been, start, spotAt(here)]);
	const ahead = $derived(fog || many ? null : ascent(here));

	/* 둘레 아홉 칸. 지도처럼 위가 북쪽 */
	const nine = $derived([1, 0, -1].flatMap((dr) => [-1, 0, 1].map((dc) => { const c = (here % COLS) + dc, w = Math.floor(here / COLS) + dr; return c >= 0 && c < COLS && w >= 0 && w < ROWS ? w * COLS + c : -1; })));
	const WAYS = ['왼쪽 위', '위', '오른쪽 위', '왼쪽', '', '오른쪽', '왼쪽 아래', '아래', '오른쪽 아래'];
	const way = $derived(WAYS[nine.indexOf(next)]);

	function over(g: CanvasRenderingContext2D, s: Scale) {
		const X = (i: number) => s.x(spotAt(i).x), Y = (i: number) => s.y(spotAt(i).y);
		const line = (p: readonly number[], color: string, w: number, dash: number[] = []) => { g.strokeStyle = color; g.lineWidth = w; g.setLineDash(dash); g.beginPath(); p.forEach((i, k) => (k ? g.lineTo(X(i), Y(i)) : g.moveTo(X(i), Y(i)))); g.stroke(); g.setLineDash([]); };
		g.lineJoin = 'round'; g.lineCap = 'round';
		for (const e of ends) {
			const k = REACH[e.path[0]];
			if (e.line) { line(e.path, alpha(s.c.model, 0.45), 1.5); mark(g, X(e.path[0]), Y(e.path[0]), 3, s.c.model, s.c.paper); }
			else mark(g, X(e.path[0]), Y(e.path[0]), 4.5, s.c[GROUP[k]], s.c.paper, MARKS[k]);
		}
		/* 출발한 자리에 가린 봉우리의 높이와 횟수를 위에 다시 적는다 */
		if (many) PEAKS.forEach((p, i) => {
			text(g, `${p.z} m`, s.x(p.x), s.y(p.y) - 18, s.c.ink, { size: i ? 13 : 15, weight: i ? 600 : 700, align: 'center', halo: s.c.paper });
			text(g, `${tally[i]}번`, s.x(p.x), s.y(p.y) - 38, s.c.ink, { size: 18, weight: 700, align: 'center', halo: s.c.paper });
		});
		if (ahead) line(ahead, s.c.model, 1.5, [2, 5]);
		line(path, s.c.model, 2.5);
		for (const i of path) mark(g, X(i), Y(i), 3.5, s.c.model, s.c.paper);
		if (path.length > 1) mark(g, X(here), Y(here), 7, s.c.model, s.c.paper);
		if (!stopped) {
			for (const j of AROUND[here]) mark(g, X(j), Y(j), 2, s.c.ink2);
			arrow(g, X(here), Y(here), X(next), Y(next), s.c.ink, 2, 8);
		}
	}
</script>

<Sim
	legend={[
		{ tone: 'hand', text: '출발점 (끌거나, 지도를 눌러 옮김)' }, ...(many ? [{ tone: 'ink3' as const, text: '작은 표시는 출발한 자리' }] : []), { tone: 'model', text: '올라간 길', mark: 'line' },
		...(fog ? [{ tone: 'rule2' as const, text: '안개. 아직 안 가 본 곳', mark: 'area' as const }] : many ? [] : [{ tone: 'model' as const, text: '여기서부터 갈 길', mark: 'dash' as const }]),
		areas ? { tone: 'c1' as const, text: '색이 같은 땅에서는 같은 봉우리에 닿음', mark: 'area' as const } : { tone: 'good' as const, text: '짙을수록 높은 곳 (선 하나에 100 m)', mark: 'area' as const }
	]}
	predict={{
		ask: '봉우리가 넷 있는 산입니다. 아무 데서나 100번 출발해 늘 높은 쪽으로만 가면, 가장 높은 봉우리에 몇 번쯤 닿을까요?',
		options: ['거의 100번', '70번쯤', '40번쯤', '10번쯤'],
		answer: 2,
		because: '가장 높은 봉우리로 이어지는 땅은 전체의 38%뿐입니다. 다른 곳에서 출발하면 낮은 봉우리에 올라서고, 거기서는 어느 쪽으로 가도 내리막이라 멈춥니다.',
		check: '해 보기의 ‘아무 데서나 100번 출발하기’를 눌러 세어 보세요.'
	}}
	tries={[
		{ title: '다 오른 뒤에 안개 걷기', look: '7걸음 만에 660 m에서 멈춥니다. 오른쪽에 980 m 봉우리가 있지만, 안개 속에서 둘레만 보고는 있는 줄도 모릅니다.', run: () => { start = START; run.reset(); run.skip(20); look(false); } },
		{ title: '출발점을 오른쪽으로 한 칸 옮기기', look: '250 m만 옮겼는데 전혀 다른 봉우리에 오릅니다. 흐린 선이 옮기기 전에 오른 길입니다.', run: () => { look(false); start = { x: 3.25, y: 2.5 }; run.reset(); run.skip(30); put({ x: 3.5, y: 2.5 }); go(); } },
		{ title: '아무 데서나 100번 출발하기', look: '작은 표시는 출발한 자리이고, 닿은 봉우리와 같은 모양, 같은 색입니다. 가장 높은 봉우리에는 42번 닿았습니다. 나머지 58번은 둘레에 있는 낮은 봉우리에서 멈췄습니다.', run: () => { look(false); start = START; run.reset(); hundred(); } },
		{ title: '닿는 봉우리로 땅을 나누어 보기', look: '땅이 네 조각으로 나뉩니다. 같은 색 안에서는 어디서 출발해도 같은 봉우리에서 멈춥니다. 출발점을 끌어 경계를 넘어 보세요.', run: () => { look(true); start = START; run.reset(); } }
	]}
>
	{#snippet intro()}
		<p>안개가 짙어 한 걸음 앞까지만 보이는 산입니다. 지도도 없습니다. 꼭대기에 가려면 발밑 둘레를 살펴 조금이라도 높은 쪽으로 옮겨 가는 수밖에 없어 보입니다.</p>
	{/snippet}

	{#snippet stage()}
		<Mountain label="위에서 내려다본 산 지도와 올라간 길" {seen} bind:fog onfog={() => (areas = false)} tint={areas ? REACH : null} notes={many ? tally.map((v) => `${v}번`) : null} kinds={many || areas} {over} ontap={(p) => { put(snap(p)); go(); }}>
			{#snippet children(s)}
				<Handle s={{ ...s, grid: PACE }} x={start.x} y={start.y} label="출발점" bx={[0, WIDTH]} by={[0, DEPTH]} onmove={put} onend={go} />
			{/snippet}
		</Mountain>
		<div class="under">
			<div>
				<p>알고리즘이 보는 것 (m)</p>
				<div class="nine" role="img" aria-label="지금 자리와 둘레 여덟 곳의 높이">
					{#each nine as i, k (k)}<span class={{ me: k === 4, best: i >= 0 && i === next && !stopped }} style:background={i < 0 ? 'none' : ramp(theme.c, (HEIGHT[i] / TOP.z) * 0.45, 'good')}>{i < 0 ? '' : fmt(HEIGHT[i], 0)}</span>{/each}
				</div>
			</div>
			<Chart label="걸음마다 선 자리의 높이" height={158} x={[0, 12]} y={[0, 1000]} xlabel="걸음 수" ylabel="높이 (m)" series={[{ name: '높이', data: path.map((i, k) => [k, HEIGHT[i]]), tone: 'model' }]} hline={fog ? undefined : { at: TOP.z, text: '가장 높은 봉우리' }} />
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="오르기" step="한 걸음" />
		<Btn onclick={anywhere}>아무 데서나 출발</Btn>
		{#if areas}<Toggle label="닿는 봉우리의 색으로 땅 칠하기" bind:checked={areas} />{/if}
	{/snippet}

	{#snippet now()}
		{#if many && path.length === 1}
			<p>아무 데서나 <b class="num">{ends.length}</b>번 출발해 가장 높은 봉우리에 <b class="num">{wins}</b>번 닿았습니다.</p>
			<p>나머지 {ends.length - wins}번은 낮은 봉우리에서 멈췄습니다.</p>
		{:else if stopped}
			<p>{path.length > 1 ? `${path.length - 1}걸음 만에 ` : ''}<b class="num">{fmt(z, 0)}</b> m에서 멈췄습니다. 둘레 여덟 곳이 모두 지금보다 낮습니다.</p>
			<p>{fog ? '여기가 산에서 가장 높은 곳인지는 둘레만 보아서는 알 수 없습니다. 안개를 걷어 보세요.' : reached === 0 ? '이번에는 가장 높은 봉우리입니다.' : `더 높은 ${TOP.z} m 봉우리를 두고 멈췄습니다. 거기로 가려면 먼저 내려가야 합니다.`}</p>
		{:else}
			<p>{path.length > 1 ? `${path.length - 1}걸음째, 지금` : '출발점은'} <b class="num">{fmt(z, 0)}</b> m입니다. 둘레에서 가장 높은 곳은 {way}의 <b class="num">{fmt(HEIGHT[next], 0)}</b> m입니다.</p>
			{#if path.length === 1 && !ends.length}<p>‘오르기’를 누르거나 출발점을 끌어다 놓으면 오르기 시작합니다.</p>{/if}
		{/if}
		{#if ends.length > 1 && !(many && path.length === 1)}
			<p>{fog ? `지금까지 ${ends.length}번 올라서 닿은 가장 높은 곳은 ${fmt(highest, 0)} m입니다.` : `지금까지 ${ends.length}번 올라 가장 높은 봉우리에 ${wins}번 닿았습니다.`}</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>지금 자리의 둘레 여덟 방향을 한 걸음 거리까지만 살핍니다. 그 가운데 가장 높은 곳으로 옮기고, 거기서 다시 살핍니다. 둘레가 모두 지금보다 낮으면 멈춥니다.</p>
		<p>지도를 다 보는 우리 눈에는 답답해 보이지만, 알고리즘이 아는 것은 지도 아래 아홉 칸의 숫자뿐입니다. 멈춘 곳은 둘레에서 가장 높을 뿐이고 산에서 가장 높다는 뜻은 아닙니다. 이런 곳의 높이를 <b>국소 최댓값</b>(좁은 범위 안에서만 가장 큰 값)이라고 부릅니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{x}\ \leftarrow\ \underset{y\,\in\,N(\model{x})}{\arg\max}\ f(y)`} say="x를, x의 둘레 N에 든 자리 y 가운데 높이 f가 가장 큰 곳으로 바꾼다">
			<span class="k-model">x</span>는 지금 자리, <M t={itex`N(x)`} />는 그 둘레 여덟 곳, <M t={itex`f`} />는 높이입니다. arg max는 값이 가장 큰 자리를 고르라는 뜻입니다. 둘레의 자리 y 가운데 가장 높은 곳으로 가고, 거기가 지금보다 높지 않으면 멈춥니다.
		</Formula>
		<Formula html={tex`1-(1-p)^{\hand{n}}=1-(1-0.38)^{\hand{\live{n}{1}}}=\live{v}{38\%}`} live={{ n: Math.max(1, ends.length), v: pct(atLeastOnce(Math.max(1, ends.length))) }} say="한 번에 닿을 확률이 p일 때 n번 출발해 한 번이라도 닿을 확률은 1 빼기 1 빼기 p의 n제곱">
			아무 데서나 한 번 출발해 가장 높은 봉우리에 닿을 확률이 p(이 산에서는 0.38)일 때, <span class="k-hand">n</span>번 출발해 한 번이라도 닿을 확률입니다. {ends.length ? `지금까지 ${ends.length}번 올랐습니다.` : '아직 한 번도 오르지 않아 n = 1로 두었습니다.'}
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="출발 횟수에 따라 가장 높은 봉우리에 한 번이라도 닿을 확률" height={250} x={[1, 12]} y={[0, 1]} fy={(v) => pct(v)} xlabel="아무 데서나 출발한 횟수 n" ylabel="한 번이라도 닿을 확률" series={[{ name: '닿을 확률', data: Array.from({ length: 12 }, (_, i) => [i + 1, atLeastOnce(i + 1)]), tone: 'model' }]} vline={ends.length > 0 && ends.length <= 12 ? { at: ends.length, text: `지금 ${ends.length}번` } : undefined} />
	{/snippet}

	{#snippet limit()}
		<p>낮은 봉우리에 갇히면 스스로 빠져나오지 못합니다. 이 산에서는 아무 데서나 다섯 번만 출발해 보아도 열에 아홉은 꼭대기를 찾습니다. 봉우리가 아주 많거나 가장 높은 봉우리로 이어지는 땅이 좁은 산이라면 그것으로 모자랍니다. 평평한 땅에서는 더 높은 쪽이 없어 그대로 멈춥니다.</p>
	{/snippet}

	{#snippet history()}
		<p>처음 만든 한 사람을 꼽기는 어렵습니다. 1958년 11월 영국 테딩턴에서 열린 학술회의에서 올리버 셀프리지는 스스로 나아지며 무늬를 알아보는 기계 ‘판데모니엄’을 발표하면서, 아무 쪽으로나 조금씩 움직여 보고 점수가 떨어지면 되돌아오는 방법을 언덕 오르기라고 불렀습니다.</p>
		<p>1961년 마빈 민스키는 인공지능이 풀 문제를 정리한 글에서 이 방법이 낮은 봉우리에 갇히는 일을 따로 다루었습니다.</p>
	{/snippet}
</Sim>

<style>
	.under { display: grid; gap: 6px 32px; margin-top: 12px; align-items: end; }
	.under p { margin: 0 0 6px; font-size: 13px; font-weight: 500; line-height: 1.4; }
	.nine { display: grid; grid-template-columns: repeat(3, 58px); gap: 3px; }
	.nine span { display: grid; place-items: center; height: 38px; font-size: 15px; font-variant-numeric: tabular-nums; border-radius: 2px; }
	.nine .me { outline: 2px solid var(--model); font-weight: 700; }
	.nine .best { outline: 2px solid var(--ink); font-weight: 700; }
	@media (min-width: 620px) { .under { grid-template-columns: auto minmax(0, 1fr); } }
</style>
