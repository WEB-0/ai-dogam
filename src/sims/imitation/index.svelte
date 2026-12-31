<script lang="ts">
	import { onMount } from 'svelte';
	import { Sim, Player, Slider, Toggle, Chart, Formula, Runner, tex, clamp, fmt, screen } from '#kit';
	import Track from './Track.svelte';
	import { MOST, ride, School, TIMES, type Arm, type Grade, type Trip } from './algo';
	import { BACK, FAR, FULL } from './average';
	import { A, LAP, near, person, place, type Car } from './road';

	/* 여러 번 되풀이한 평균에 가까운 운을 골랐다 */
	const school = new School(54), START = place(0), ROUND = Math.round(LAP);
	let got = $state(0), k = $state(0), windy = $state(false), from = $state.raw<Car>(START), moved = $state(false), t = $state(0);
	const arm = $derived<Arm>(windy ? 'windy' : 'more');
	const left = $derived.by(() => { void got; return school.grades.again[k] as Grade | undefined; }), right = $derived.by(() => { void got; return school.grades[arm][k] as Grade | undefined; });
	const goes = (g?: Grade) => g && (moved ? ride(g.net, from, ROUND) : g.trip), tl = $derived(goes(left)), tr = $derived(goes(right));
	const end = $derived(Math.max(tl?.path.length ?? 0, tr?.path.length ?? 0) - 1);

	const run = new Runner({
		rate: 40,
		/* 아직 배우는 중이면 다 배울 때까지 제자리에서 기다린다 */
		step() { if (!tl || !tr) return; t++; return t < end; },
		reset() { from = START; moved = false; t = 0; }
	});
	function rewind() { run.pause(); run.count = 0; run.done = false; t = 0; }
	function put(c: Car) { rewind(); from = c; moved = true; }
	/** 해 보기: 더 배운 횟수를 맞추고, 출발선이나 정한 자리에서 달린다 */
	function go(times: number, w = false, c?: Car) { k = times; windy = w; if (c) put(c); else run.reset(); run.play(); }

	/* 쪽이 뜬 뒤 조금씩 나누어 배운다. 지금 보려는 것부터 먼저 */
	onMount(() => {
		let timer: ReturnType<typeof setTimeout>;
		const tick = () => {
			const wait = !left || !right;
			if (school.work(wait ? 24 : run.playing ? 3 : 7, ['again', arm])) got++;
			if (!school.done) timer = setTimeout(tick, wait ? 0 : 8);
		};
		timer = setTimeout(tick, 0);
		return () => clearTimeout(timer);
	});

	const spot = $derived(near(from.x, from.y)), off = $derived(Math.abs(spot.off)), flipped = $derived(Math.cos(from.a - A[spot.i]) < 0);
	/** 아직 다 배우지 못했으면 지금까지 배운 데까지 보인다 */
	const seen = $derived.by(() => { void got; const upto = (a: Arm) => { const g = school.grades[a], n = Math.min(k, g.length - 1); return { runs: g[n]?.runs ?? school.first, n }; }; return { again: upto('again'), side: upto(arm) }; });
	const brief = (x: Trip | undefined, n: number) => (!x ? (k ? `배우는 중 ${Math.max(0, n)}/${k}` : '배우는 중') : x.out >= 0 ? `${x.out} m에서 벗어남` : x.lost ? '길을 찾지 못함' : !moved ? '세 바퀴를 다 돎' : off > 0.8 ? '길로 돌아옴' : '벗어나지 않음');
	const fate = (x: Trip) => (x.out >= 0 ? `${x.out} m를 달리고 길을 벗어납니다` : x.lost ? '길을 찾지 못합니다' : !moved ? `벗어나지 않고 세 바퀴(${MOST} m)를 돕니다` : off > 0.8 ? '길 가운데로 돌아와 한 바퀴를 더 돕니다' : '벗어나지 않고 한 바퀴를 돕니다');
	/** 차에서 가장 가까운 배운 자리까지의 거리 */
	const gap = (g?: Grade) => (g ? fmt(Math.min(...g.runs.flatMap((r) => r.spots.map((p) => Math.hypot(p.x - from.x, p.y - from.y)))), 1) : '–'), gl = $derived(gap(left)), gr = $derived(gap(right));
	/** 달리는 동안 지금 차가 있는 곳 */
	const where = (x: Trip) => { const n = x.path.length - 1, c = x.path[Math.min(t, n)]; return x.lost && t >= n ? '길을 벗어나 멈췄습니다' : `길 가운데에서 ${fmt(Math.abs(near(c.x, c.y).off), 1)} m 떨어져 있습니다`; };
	/** 지금 차가 있는 자리에서 모델과 사람이 돌리는 운전대 */
	const wheel = (g?: Grade, x?: Trip) => { const c = x ? x.path[Math.min(t, x.path.length - 1)] : from, p = g ? clamp(g.net.steer(c), -1, 1) : 0, u = person(c); return { p, u, e: (p - u) ** 2 }; };
	const wl = $derived(wheel(left, tl)), wr = $derived(wheel(right, tr));
	const many = $derived(['', '한', '두', '세', '네', '다섯'][k]);
	const lines = (d: typeof FAR) => [{ name: '벗어난 자리에서 다시', data: d.again, tone: 'model' as const }, { name: '바람에 밀린 모습', data: d.windy, tone: 'c4' as const, dash: true }, { name: '잘 달린 모습', data: d.more, tone: 'ink3' as const }];
</script>

<Sim
	legend={[
		{ tone: 'ink2', text: '사람이 달린 자리' },
		...(k ? [{ tone: 'good' as const, text: screen.wide ? '사람이 단 답 (갈 방향)' : '사람이 단 답', mark: 'tri' as const }] : []),
		{ tone: 'good', text: '사람이라면 갈 길', mark: 'line' },
		{ tone: 'rule2', text: '겪지 못한 자리', mark: 'hatch' },
		{ tone: 'model', text: '모델이 달릴 길', mark: 'line' }
	]}
	predict={{
		ask: '사람이 잘 달린 두 바퀴를 보고 배운 차는 114 m 만에 길을 벗어납니다. 잘 달린 모습을 다섯 바퀴 더 보여 주면 어떻게 될까요?',
		options: ['벗어나지 않고 계속 돈다', '두세 배 멀리 간다', '거의 그대로다'],
		answer: 2,
		because: '119 m에서 벗어납니다. 잘 달리는 사람은 길 가운데로만 다닙니다. 길 옆으로 밀렸을 때 어떻게 돌아오는지는 일곱 바퀴를 보아도 나오지 않습니다.',
		check: '‘더 배운 횟수’를 5까지 올리고 두 지도를 견주어 보세요.'
	}}
	change={{ from: 'q-learning', text: '점수를 받으며 헤매지 않고, 잘하는 사람이 한 것을 정답 삼아 배웁니다.' }}
	tries={[
		{ title: '벗어난 자리에서 두 번 다시 배우기', look: '다시 배운 차는 세 바퀴를 다 돌고, 더 본 차는 147 m에서 벗어납니다. 배운 자리의 수는 255곳과 260곳으로 거의 같습니다. 더 본 쪽에 늘어난 점은 모두 길 가운데에 있습니다.', run: () => go(2) },
		{ title: '처음에 벗어난 굽이에서 옆으로 밀기', look: '두 번씩 더 배운 차를 길 가운데에서 2 m 바깥에 놓았습니다. 다시 배운 차는 이 가까이에서 답을 들어서 돌아오고, 빗금 위에 놓인 더 본 차는 16 m를 가다가 벗어납니다.', run: () => go(2, false, place(208, -2)) },
		{ title: '바람 부는 날의 모습을 보여 주기', look: '더 본 차도 세 바퀴를 돕니다. 바람에 2 m 넘게 밀렸다가 돌아온 자리가 자료에 들어와서 길 옆의 빗금이 군데군데 걷혔습니다. 다시 배운 차는 두 번 만에 되던 일이 이쪽은 네 바퀴째에 됩니다.', run: () => go(5, true) },
		{ title: '길 위에 거꾸로 세우기', look: '다섯 번 다시 배운 차도 7 m 만에 길을 벗어납니다. 답을 들은 것은 스스로 가 본 자리뿐이라서, 거꾸로 섰을 때 어떻게 하는지는 배운 적이 없습니다.', run: () => go(5, false, { ...START, a: START.a + Math.PI }) }
	]}
	pre="식 옆의 그래프 두 개와 그 밑의 글(운을 바꿔 180번 되풀이한 결과)"
>
	{#snippet intro()}
		<p>사람이 굽은 길을 두 바퀴 달렸습니다. 신경망은 그 모습을 보고 배운 뒤 혼자 운전합니다. 본 대로만 하면 되는데 한 바퀴를 채우지 못합니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="pair">
			<Track title="벗어난 자리에서 다시 배운 차" result={brief(tl, seen.again.n)} runs={seen.again.runs} trip={tl} {t} {from} onmove={put} onend={run.play}>
				{#snippet below()}주황 차를 끌어 길 옆으로 밀어 보세요.{/snippet}
			</Track>
			<Track title={windy ? '바람에 밀린 모습을 더 본 차' : '잘 달린 모습을 더 본 차'} result={brief(tr, seen.side.n)} runs={seen.side.runs} trip={tr} {t} {from} onmove={put} onend={run.play}>
				{#snippet below()}<Toggle label="바람 부는 날에 달린 모습으로 보여 주기" bind:checked={windy} onchange={rewind} disabled={!k} />{/snippet}
			</Track>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="달리기" step={false} always={moved} />
		<Slider label="더 배운 횟수" bind:value={k} min={0} max={TIMES} f={(v) => (v ? v + '번' : '없음')} ends={['처음 두 바퀴만', '다섯 번 더']} onchange={rewind} />
	{/snippet}

	{#snippet now()}
		{#if !left || !right || !tl || !tr}
			<p>사람이 운전대를 어떻게 돌렸는지 보며 신경망이 배우는 중입니다. 다 배우면 차가 달릴 길이 그려집니다.</p>
		{:else if t && !run.done}
			<p>지금까지 <b class="num">{t} m</b>를 달렸습니다. {#if !k}두 차 모두 {where(tl)}.{:else}다시 배운 차는 {where(tl)}. 더 본 차는 {where(tr)}.{/if}</p>
		{:else}
			{#if flipped}
				<p>두 차를 길 위에 거꾸로 세웠습니다. 지나가 본 자리이지만 이쪽을 바라보고 달려 본 적은 없습니다.</p>
			{:else if moved}
				<p>두 차를 길 가운데에서 <b class="num">{fmt(off, 1)} m</b> 떨어진 곳에 놓았습니다. {#if gl === gr}가장 가까운 배운 자리까지 <b class="num">{gl} m</b>입니다.{:else}가장 가까운 배운 자리까지 다시 배운 차는 <b class="num">{gl} m</b>, 더 본 차는 <b class="num">{gr} m</b>입니다.{/if}</p>
			{/if}
			{#if !k}
				<p>두 차 모두 사람이 달린 두 바퀴만 보고 배웠습니다. 아직 같은 모델이라 똑같이 {fate(tl)}.{#if !moved}{' '}한 바퀴는 {ROUND} m입니다.{/if}</p>
			{:else if fate(tl) === fate(tr)}
				<p>벗어난 자리에서 {many} 번 다시 배운 차도, {windy ? '바람에 밀린' : '잘 달린'} 모습을 {many} 바퀴 더 본 차도 {fate(tl)}.</p>
			{:else}
				<p>벗어난 자리에서 {many} 번 다시 배운 차는 {fate(tl)}. {windy ? '바람에 밀린' : '잘 달린'} 모습을 {many} 바퀴 더 본 차는 {fate(tr)}.</p>
			{/if}
			{#if k && !moved}
				<p>길 곳곳에서 차를 2 m 옆에 놓아 보면, 48번 가운데 다시 배운 차는 <b class="num">{left.back}</b>번, 더 본 차는 <b class="num">{right.back}</b>번 길을 지킵니다.</p>
			{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>사람이 달리는 동안 2 m마다 차의 자리와 방향, 그때 돌린 운전대를 적어 둡니다. 신경망은 자리와 방향을 받아 사람이 돌린 만큼을 내놓도록 배웁니다. 이것이 <b>행동 복제</b>(behavior cloning)입니다. 운전대를 조금만 잘못 돌려도 차는 옆으로 밀립니다. 거기는 사람이 지나간 적 없는 자리라서 더 크게 틀리고, 차는 더 밀려납니다.</p>
		<p>그래서 모델에게 운전을 맡기고, 모델이 지나간 자리마다 사람이 ‘나라면 이만큼 돌렸다’고 답을 달아 줍니다. 벗어난 자리와 돌아오는 방법이 자료에 들어오면 그것까지 넣어 처음부터 다시 배웁니다. 이 방법이 <b>대거</b>(DAgger)입니다. 자료를 모은다는 뜻의 영어(Dataset Aggregation)를 줄인 이름입니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\frac{1}{|D|}\sum_{(s,\,\good{u})\in D}\bigl(\model{\pi(s)}-\good{u}\bigr)^2=\err{\live{L}{0.0000}}`} live={{ L: left ? fmt(left.loss, 4) : '–' }} say="배운 자리마다 모델의 운전대 파이 에스에서 사람의 운전대 유를 빼고 제곱해서 평균 낸 값">
			s는 차의 자리와 방향, <span class="k-good">u</span>는 거기서 사람이 돌린 운전대, <span class="k-model">π(s)</span>는 모델이 돌린 운전대입니다. 왼쪽 끝까지 돌리면 1, 오른쪽 끝까지 돌리면 −1입니다. D는 배운 자리들이고 |D|는 그 수입니다. 배운 자리에서 <span class="k-err">틀린 만큼</span>을 제곱해 평균 낸 값이 틀린 정도(손실)이고, 신경망은 이 값만 줄입니다. 등호 뒤의 숫자는 다시 배운 차의 것입니다.{#if k && right}{' '}더 본 차에서는 <b class="num">{fmt(right.loss, 4)}</b>입니다.{/if}
		</Formula>
		<Formula html={tex`\bigl(\model{\live{p}{0.00}}-(\good{\live{u}{0.00}})\bigr)^2=\err{\live{e}{0.00}}`} live={{ p: fmt(wl.p, 2), u: fmt(wl.u, 2), e: fmt(wl.e, 2) }} say="다시 배운 차가 지금 있는 자리에서 모델의 운전대와 사람의 운전대의 차이를 제곱한 값">
			다시 배운 차가 지금 있는 자리에서 틀린 만큼입니다. 더 본 차에서는 <b class="num">{fmt(wr.e, 2)}</b>입니다. 위의 평균은 배운 자리만 계산하므로, 빗금 친 자리에서 이 값이 커져도 배우는 동안에는 드러나지 않습니다.
		</Formula>
		<Formula html={tex`D\leftarrow D\cup\bigl\{(s,\good{u(s)}) : s\in\model{\tau}\bigr\}`} say="배운 자리 디에, 모델이 달린 자취 타우 위의 자리마다 사람의 답 유 에스를 붙여 더한다">
			<span class="k-model">τ</span>는 모델이 달린 자취입니다. 그 위의 자리마다 사람의 답 <span class="k-good">u(s)</span>를 달아 배운 자리 D에 더합니다. 잘 달린 모습을 더 볼 때는 사람의 자취가 들어오니 길 가운데의 자리만 늘어납니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="더 배운 횟수에 따라 길을 벗어나기까지 달린 거리의 평균" height={210} zero x={[0, TIMES]} series={lines(FAR)} ylabel="길을 벗어나기까지 달린 거리 (m)" xlabel="더 배운 횟수 ({MOST} m에서 멈춘다)" />
		<Chart label="더 배운 횟수에 따라 2 m 옆에 놓아도 길을 벗어나지 않은 자리의 수" height={210} zero x={[0, TIMES]} y={[0, 48]} series={lines(BACK)} ylabel="2 m 옆에 놓아도 길을 지킨 자리 (48자리 가운데)" xlabel="더 배운 횟수" />
		<p class="small">두 그래프는 신경망의 첫 무게와 바람을 바꿔 가며 180번 되풀이한 평균이고, 위의 지도는 그 가운데 한 번입니다. 처음 두 바퀴만 보고 배운 차는 지도에서 114 m를 달렸지만 평균은 {Math.round(FAR.again[0])} m입니다. 180번 가운데 {FULL.again[0]}번은 이 차도 세 바퀴를 다 돌았습니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>대거는 모델이 길을 벗어나 보아야 돌아오는 법을 배웁니다. 이 화면에서는 몇 번을 벗어나도 괜찮지만 실제 도로에서는 사고입니다. 모델이 지나간 자리마다 사람이 답을 달아 주는 품도 듭니다.</p>
		<p>이 모델은 카메라로 길을 보지 않고 지도 위의 자리와 방향만 숫자로 받습니다. 그래서 길 모양이 바뀌면 처음부터 다시 배워야 합니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1988년 카네기 멜런 대학교의 포멀로가 길을 따라 달리는 자동차를 만들려고 앨빈(ALVINN)을 발표했습니다. 카메라와 레이저 거리계의 영상을 신경망에 넣으면 운전대를 돌릴 방향이 나왔습니다. 1990년 논문에서는 사람의 운전을 보며 배우게 했고, 영상을 옆으로 밀고 돌려서 차가 길을 벗어난 것처럼 보이는 그림도 신경망에 함께 보여 주었습니다.</p>
		<p>대거는 2010년 로스, 고든, 배그넬이 공개했습니다.</p>
	{/snippet}
</Sim>

<style>
	.pair { display: grid; gap: 18px 22px; }
	.small { margin: 8px 0 0; font-size: 15px; line-height: 1.65; color: var(--ink2); }
	@media (min-width: 640px) { .pair { grid-template-columns: 1fr 1fr; } }
</style>
