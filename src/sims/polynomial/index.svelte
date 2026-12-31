<script lang="ts">
	import { prefersReducedMotion, Tween } from 'svelte/motion';
	import { Sim, Player, Slider, Choice, Handle, Plot, Formula, Runner, tex, int, lerp, mark, alpha, type Scale } from '#kit';
	import Rides from '../../worlds/bike/Rides.svelte';
	import Duo from '../../worlds/bike/Duo.svelte';
	import { BIKE_SOURCE, dayName, FEW, others, rides, WEEKLY, type Ride } from '../../worlds/bike/days.ts';
	import { errors, fitCurves } from '../../worlds/bike/fit.ts';
	import { curve, misses } from '../../worlds/bike/draw.ts';

	const TOP = 9, N = FEW.length;
	const EXTRA = WEEKLY.filter((d) => !FEW.includes(d));
	const LEFT = { few: others(28), many: others(7) };
	/** 해 보기에서 옮기는 날: 18.7도였던 4월 21일 */
	const ONE = FEW.findIndex((d) => d.date === '2018-04-21');

	let deg = $state(1);
	let reach = $state(1); // 여기까지 올려 보았다. 그래프는 이만큼만 그린다
	let much = $state<'few' | 'many'>('few');
	let own = $state.raw<readonly number[]>(FEW.map((d) => d.count)); // 13일의 대여 수. 끌어서 바꿀 수 있다
	let held = $state<number | null>(null);

	const run = new Runner({
		rate: 1.1,
		/* 지금 차수에서 하나씩 올린다. 이미 9차면 0차부터 다시 */
		step() { deg = deg >= TOP ? 0 : deg + 1; reach = Math.max(reach, deg); return deg < TOP; },
		reset() { deg = 1; reach = 1; much = 'few'; own = FEW.map((d) => d.count); held = null; }
	});
	/** 손으로 바꾸면 언제든 다시 재생할 수 있게 둔다 */
	function hold() { run.pause(); run.count = 0; run.done = false; }
	function set(d: number, m: 'few' | 'many' = 'few') { hold(); own = FEW.map((v) => v.count); held = null; much = m; deg = d; reach = Math.max(reach, d); }

	const few = $derived<readonly Ride[]>(FEW.map((d, i) => ({ temp: d.temp, count: own[i] })));
	const extra = $derived(much === 'many' ? EXTRA : []);
	const learned = $derived([...few, ...extra]);
	const rest = $derived(LEFT[much]);
	const fits = $derived(fitCurves(learned, TOP));
	const known = $derived(errors(fits, learned));
	const fresh = $derived(errors(fits, rest));
	const changed = $derived(FEW.flatMap((d, i) => (own[i] !== d.count ? [i] : [])));
	const moved = $derived(changed.length > 0);
	/** 날을 옮기기 전의 곡선 */
	const before = $derived(moved ? fitCurves([...FEW, ...extra], TOP) : null);
	/** 하루를 옮긴 만큼과, 배운 기온 안에서 곡선이 가장 크게 움직인 만큼 */
	const nudge = $derived(Math.max(...own.map((v, i) => Math.abs(v - FEW[i].count))));
	const swing = $derived.by(() => {
		if (!before) return 0;
		const ts = learned.map((d) => d.temp), lo = Math.min(...ts), hi = Math.max(...ts);
		let m = 0;
		for (let i = 0; i <= 400; i++) { const t = lerp(lo, hi, i / 400); m = Math.max(m, Math.abs(fits.at(t, deg) - before.at(t, deg))); }
		return m;
	});

	/* 차수를 바꾸면 곡선이 부드럽게 휜다 */
	const shown = Tween.of(() => deg, { duration: () => (prefersReducedMotion.current ? 0 : 320) });
	const bend = $derived.by(() => { const d = shown.current, k = Math.min(TOP - 1, Math.floor(d)), u = d - k, c = fits; return (t: number) => { const v = c.all(t); return v[k] + (v[k + 1] - v[k]) * u; }; });

	function under(g: CanvasRenderingContext2D, s: Scale) {
		misses(g, s, rest, bend, alpha(s.c.err, 0.16), 1);
		misses(g, s, learned, bend, s.c.err);
		if (before) curve(g, s, (t) => before.at(t, deg), s.c.ink3, 1.5, [6, 5]);
		curve(g, s, bend, s.c.model, 2.8);
	}
	/* 13일로 배웠을 때 처음 보는 날에 틀린 정도. 51일일 때 견주려고 함께 그린다 */
	const base = errors(fitCurves(FEW, TOP), LEFT.few);
	function score(g: CanvasRenderingContext2D, s: Scale) {
		const line = (v: readonly number[], color: string, dash: number[] = [], w = 2) => {
			g.strokeStyle = color; g.lineWidth = w; g.setLineDash(dash); g.lineJoin = 'round';
			g.beginPath(); for (let d = 0; d <= reach; d++) { const y = Math.max(s.t - 60, s.y(v[d])); if (d) g.lineTo(s.x(d), y); else g.moveTo(s.x(d), y); } g.stroke(); g.setLineDash([]);
		};
		g.save(); g.beginPath(); g.rect(s.l - 8, s.t - 4, s.r - s.l + 16, s.b - s.t + 8); g.clip();
		g.strokeStyle = alpha(s.c.hand, 0.5); g.lineWidth = 1.5; g.beginPath(); g.moveTo(s.x(shown.current), s.t); g.lineTo(s.x(shown.current), s.b); g.stroke();
		if (much === 'many') line(base, s.c.ink3, [5, 4], 1.5);
		line(known, s.c.ink); line(fresh, s.c.err);
		for (let d = 0; d <= reach; d++) { mark(g, s.x(d), s.y(known[d]), d === deg ? 6 : 3.5, s.c.ink, s.c.paper); mark(g, s.x(d), s.y(fresh[d]), d === deg ? 6 : 3.5, s.c.err, s.c.paper); }
		g.restore();
	}
	/* 차수마다 w 가운데 가장 큰 것. 열 배마다 한 칸 */
	const big = $derived(Array.from({ length: TOP }, (_, i) => Math.max(...fits.weights(i + 1).slice(1).map(Math.abs))));
	function sizes(g: CanvasRenderingContext2D, s: Scale) {
		const y = (v: number) => s.y(Math.log10(v));
		g.strokeStyle = s.c.rule; g.lineWidth = 1; g.beginPath(); for (const v of [4, 5, 6]) { g.moveTo(s.l, s.y(v)); g.lineTo(s.r, s.y(v)); } g.stroke();
		g.strokeStyle = s.c.model; g.lineWidth = 2; g.lineJoin = 'round';
		g.beginPath(); big.forEach((v, i) => (i ? g.lineTo(s.x(i + 1), y(v)) : g.moveTo(s.x(1), y(v)))); g.stroke();
		big.forEach((v, i) => mark(g, s.x(i + 1), y(v), i + 1 === deg ? 6 : 3.5, s.c.model, s.c.paper));
	}
	const EQ = [
		tex`\model{\hat y}=w_0`,
		tex`\model{\hat y}=w_0+w_1x`,
		tex`\model{\hat y}=w_0+w_1x+w_2x^{2}`,
		tex`\model{\hat y}=w_0+w_1x+w_2x^{2}+w_3x^{3}`,
		tex`\model{\hat y}=w_0+w_1x+w_2x^{2}+\cdots+w_{\hand{\live{d}{4}}}\,x^{\hand{\live{d}{4}}}`
	];
	const from = $derived(rides(known[deg])), to = $derived(rides(fresh[deg]));
</script>

<Sim
	legend={[
		...(much === 'many' ? [{ tone: 'ink' as const, text: `배운 날 ${learned.length}일` }] : []),
		{ tone: 'hand', text: much === 'few' ? `배운 날 ${N}일 (위아래로 끌 수 있음)` : '끌 수 있는 날', mark: 'ring' },
		{ tone: 'ink3', text: `처음 보는 날 ${rest.length}일` }, { tone: 'model', text: '맞춘 곡선', mark: 'line' }, { tone: 'err', text: '틀린 만큼', mark: 'line' }
	]}
	change={{ from: 'linear-regression', text: '기온을 제곱하고 세제곱한 항을 더해 선을 구부립니다.' }}
	predict={{
		ask: '9차 곡선은 배운 13일을 하루에 1,300회쯤만 틀립니다. 배울 때 보지 않은 339일은 하루에 얼마나 틀릴까요?',
		options: ['비슷하게 1,300회쯤', '서너 배인 5천 회쯤', '열 배가 넘는 1만 6천 회쯤'],
		answer: 2,
		because: '곡선이 점 13개를 모두 지나려고 무리하게 휘었습니다. 점과 점 사이는 배운 적이 없어서 엉뚱한 곳을 지나갑니다. 처음 보는 날을 6,800회쯤 틀리는 곧은 선보다도 나쁩니다.',
		check: '차수를 1에서 9까지 올리며 차수 그래프의 자홍색 선을 보세요.'
	}}
	tries={[
		{ title: '0차로 내리기', look: '기온을 보지 않고 늘 같은 수를 답합니다. 배운 날도 처음 보는 날도 1만 회 가까이 틀립니다. 덜 구부린다고 좋은 것도 아닙니다.', run: () => set(0) },
		{ title: '9차에서 하루만 3천 회 올리기', look: '18.7도였던 봄날 하루를 조금 올렸을 뿐인데 영하 10도 근처의 곡선이 위아래로 뒤집힙니다. 점선이 옮기기 전입니다. 차수를 1로 내리면 같은 하루를 옮겨도 선이 거의 그대로입니다.', run: () => { set(9); own = own.map((v, i) => (i === ONE ? v + 3000 : v)); held = ONE; } },
		{ title: '9차 그대로 배운 날을 51일로 늘리기', look: '한 주에 하루씩 뽑아 배웁니다. 같은 9차인데 얌전해지고, 처음 보는 날도 6,200회쯤만 틀립니다. 배운 날이 많으면 곡선이 함부로 휘지 못합니다.', run: () => { reach = TOP; set(9, 'many'); } }
	]}
	data={BIKE_SOURCE}
>
	{#snippet intro()}
		<p>곧은 선은 더운 날에 대여 수가 도로 줄어드는 모습을 그리지 못했습니다. 이번에는 선을 구부립니다. 넉 주에 하루씩 뽑은 13일만 보고 곡선을 맞춘 다음, 보지 않은 339일도 맞히는지 채점합니다.</p>
	{/snippet}

	{#snippet stage()}
		<Duo>
			{#snippet main()}
				<Rides days={extra} {rest} r={4.5} {under} label="배운 날에 맞춘 {deg}차 곡선과 처음 보는 날들">
					{#snippet children(s)}
						{#each few as d, i (i)}
							<Handle {s} x={d.temp} y={d.count} bx={[d.temp, d.temp]} by={[0, 39000]} r={4.5} tone="ink" label="{dayName(FEW[i].date)}의 대여 수" onmove={(p) => { hold(); held = i; own = own.map((v, k) => (k === i ? p.y : v)); }} />
						{/each}
						{#if held !== null && moved}<text class="held" x={Math.max(s.l + 34, s.x(few[held].temp))} y={s.y(few[held].count) - 17} text-anchor="middle">{rides(few[held].count)}</text>{/if}
					{/snippet}
				</Rides>
			{/snippet}
			{#snippet side()}
				<p class="head">하루에 틀린 정도</p>
				<dl>
					<div><dt><i class="k"></i>배운 날</dt><dd class="num">{from}</dd></div>
					<div class="f"><dt><i class="k"></i>처음 보는 날</dt><dd class="num">{to}</dd></div>
				</dl>
				<Plot x={[-0.4, 9.4]} y={[0, 25000]} xticks={[0, 1, 2, 3, 4, 5, 6, 7, 8, 9]} yticks={[0, 10000, 20000]} aspect={0.95} maxHeight={280} xlabel="차수" ylabel="틀린 정도 (회)" label="차수에 따라 배운 날과 처음 보는 날에 틀린 정도" draw={score}>
					{#snippet children(s)}{#if much === 'many' && reach > 5}<text class="was" x={s.x(6.5)} y={s.y(20500)} text-anchor="end">13일로 배웠을 때</text>{/if}{/snippet}
				</Plot>
			{/snippet}
		</Duo>
	{/snippet}

	{#snippet controls()}
		<Slider label="구부리는 정도 (차수)" bind:value={deg} min={0} max={TOP} f={(v) => v + '차'} ends={['늘 같은 수', '마음껏 휘기']} onchange={(v) => { hold(); reach = Math.max(reach, v); }} />
		<Player {run} play="차수 올려 보기" step={false} always />
		<Choice label="배우는 날" bind:value={much} options={[{ value: 'few', label: '13일' }, { value: 'many', label: '51일' }]} onchange={hold} />
	{/snippet}

	{#snippet now()}
		{#if moved}
			<p>{changed.length === 1 ? `${dayName(FEW[changed[0]].date)} 하루를 ${rides(nudge)} 옮겼습니다.` : `배운 날 가운데 ${changed.length}일을 옮겼습니다.`} 답이 가장 많이 바뀐 기온에서는 <b class="num">{rides(swing)}</b> 달라졌습니다. 점선이 옮기기 전의 곡선입니다.</p>
			<p>처음 보는 날에는 하루에 <b class="num">{to}</b>쯤 틀립니다.</p>
		{:else if deg === 0}
			<p>기온을 보지 않고 늘 <b class="num">{rides(fits.at(0, 0))}</b>라고 답합니다. 배운 날도 처음 보는 날도 하루에 1만 회 가까이 틀립니다.</p>
		{:else}
			<p>{deg === 1 ? '곧은 선입니다.' : `${deg}차 곡선은 ${deg - 1}번까지 꺾일 수 있습니다.`} 배운 날은 하루에 <b class="num">{from}</b>, 처음 보는 날은 <b class="num">{to}</b>쯤 틀립니다.</p>
			{#if much === 'many'}
				<p>13일로 배운 {deg}차는 처음 보는 날을 {rides(base[deg])}쯤 틀렸습니다.{deg > 5 ? ' 촘촘히 배우니 엉뚱하게 휠 틈이 줄었습니다.' : ''}</p>
			{:else if deg === 1}
				<p>기온이 28도를 넘으면 대여 수가 줄어드는데 선은 계속 올라갑니다.</p>
			{:else if deg === 2}
				<p>더운 날로 갈수록 덜 가파르게 오르지만, 아직 다시 내려오지는 못합니다.</p>
			{:else if deg <= 5}
				<p>더운 날에 다시 내려오는 모양을 그려 냅니다. 여기까지는 처음 보는 날도 곧은 선만큼은 맞힙니다.</p>
			{:else}
				<p>배운 점에는 더 가까워졌지만, 점이 드문 추운 날과 아주 더운 날에서 엉뚱한 곳으로 휘었습니다.</p>
			{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>기온을 제곱한 값, 세제곱한 값도 재료로 넣습니다. 재료가 하나 늘 때마다 곡선이 한 번 더 꺾일 수 있습니다. 몇 제곱까지 넣었는지를 <b>차수</b>라고 합니다. 곡선을 고르는 방법은 선형회귀와 같아서, 배운 날의 틀린 만큼을 제곱해 더한 값이 가장 작은 것을 고릅니다.</p>
		<p>그래서 배운 날에 틀린 정도는 차수를 올리면 줄기만 하고 늘지 않습니다. 하지만 처음 보는 날은 다릅니다. 어느 차수를 넘으면 곡선은 배운 날의 우연한 높낮이까지 따라 그리고, 그 대가로 점이 없는 기온에서 엉뚱한 답을 냅니다. 이것을 <b>과적합</b>이라고 합니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={EQ[Math.min(4, deg)]} live={{ d: deg }} say="답 와이 햇은 더블유 영에 더블유 일 곱하기 엑스, 더블유 이 곱하기 엑스 제곱을 차수만큼 더한 값">
			x는 기온을 −1과 1 사이로 줄인 값이고, w는 자료를 보고 정하는 수입니다. 지금은 <span class="k-hand">{deg}차</span>라서 정해야 할 w가 {deg + 1}개입니다. 배운 날은 {learned.length}일입니다.
		</Formula>
		<Formula html={tex`\text{틀린 정도}=\sqrt{\frac{1}{n}\sum_{i=1}^{n}\left(y_i-\model{\hat y_i}\right)^2}=\err{\live{e}{0}}`} live={{ e: int(fresh[deg]) }} say="틀린 정도는 실제에서 답을 뺀 값을 제곱해 평균 내고 제곱근을 씌운 값">
			틀린 만큼을 제곱해 평균 낸 다음 제곱근을 씌워 다시 ‘회’로 돌려놓은 값입니다. 날의 수가 달라도 견줄 수 있습니다. 오른쪽 숫자는 처음 보는 {rest.length}일로 잰 것입니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Plot x={[0.6, 9.4]} y={[3.9, 6.9]} xticks={[1, 2, 3, 4, 5, 6, 7, 8, 9]} yticks={[4, 5, 6]} fy={(v) => ['1만', '10만', '100만'][v - 4]} aspect={2} maxHeight={230} xlabel="차수" ylabel="가장 큰 w (한 칸마다 열 배)" label="차수에 따라 커지는 w" draw={sizes} />
		<p class="cap">차수를 올리면 w가 {rides(big[8], '')}까지 커집니다. 큰 수끼리 더하고 빼서 점을 맞추기 때문에, 기온이 조금만 달라도 답이 크게 바뀝니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>배운 날에 틀린 정도는 차수를 올릴수록 작아지기만 하니, 그것을 보고 몇 차가 알맞은지 고를 수 없습니다. 여기서는 나머지 날의 기록이 있어서 채점했지만, 앞날을 맞힐 때는 그런 기록이 아직 없습니다.</p>
		<p>배운 기온의 바깥도 믿을 수 없습니다. 높은 차수의 곡선은 배운 날이 끝나는 자리부터 가파르게 치솟거나 떨어집니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1815년 프랑스의 제르곤이 띄엄띄엄 잰 값들 사이를 최소제곱법으로 이어 채우는 방법을 발표했습니다. 통계학의 역사를 연구한 스티글러는 1974년에 이 논문을 다항회귀 실험을 다룬 초기 연구로 소개했습니다.</p>
	{/snippet}
</Sim>

<style>
	.head { margin: 0 0 4px; font-size: 15px; font-weight: 550; line-height: 1.5; }
	dl { margin: 0 0 12px; display: grid; gap: 0; }
	dl div { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; line-height: 1.55; }
	dt { font-size: 14px; color: var(--ink2); display: flex; align-items: center; gap: 7px; }
	dd { margin: 0; font-size: 23px; font-weight: 700; letter-spacing: -0.01em; }
	.f dd { color: var(--err-ink); }
	.k { width: 16px; height: 0; border-top: 3px solid var(--ink); }
	.f .k { border-color: var(--err); }
	.was { font-size: 13px; font-weight: 550; fill: var(--ink2); paint-order: stroke; stroke: var(--paper); stroke-width: 4px; }
	.held { font-size: 14px; font-weight: 600; fill: var(--hand-ink); paint-order: stroke; stroke: var(--paper); stroke-width: 4px; pointer-events: none; }
	.cap { margin: 10px 0 0; font-size: 15px; line-height: 1.65; color: var(--ink2); }
</style>
