<script lang="ts">
	import { Sim, Player, Toggle, Handle, Plot, Formula, Runner, tex, fmt, int, pct, lerp, mean, clamp, mark, alpha, type Scale } from '#kit';
	import Rides from '../../worlds/bike/Rides.svelte';
	import Duo from '../../worlds/bike/Duo.svelte';
	import { BIKE_SOURCE, DAYS36, rides, type Ride } from '../../worlds/bike/days.ts';
	import { bestLine, rmse, squares } from '../../worlds/bike/fit.ts';
	import { curve, misses, tiles } from '../../worlds/bike/draw.ts';

	/* 손잡이 둘은 영하 12도와 34도에 있다. 선은 두 손잡이의 높이로 정해진다. 가장 더운 날의 점(31.6도)을 가리지 않는 자리다 */
	const XL = -12, XR = 34;
	type Ends = readonly [number, number];
	const midT = mean(DAYS36.map((d) => d.temp)), midC = mean(DAYS36.map((d) => d.count));
	const START: Ends = [midC, midC];
	/** 가장 추운 날. 기록을 잘못 적는 실험에 쓴다 */
	const COLD = DAYS36.reduce((k, d, i) => (d.temp < DAYS36[k].temp ? i : k), 0);
	/* 1만 회 어긋난 것을 1로 세면 제곱해서 더한 값이 읽기 좋은 크기가 된다 */
	const UNIT = 1e8;
	const HOT = 28;

	let ends = $state.raw<Ends>(START);
	let wrong = $state<number | null>(null); // 잘못 적은 대여 수
	let boxes = $state(false);
	let hot = $state(false);
	let settled = $state(false); // 선이 최소제곱 답에 놓여 있나
	let trail = $state.raw<(readonly [number, number])[]>([]);
	let turning = $state(false);

	const days = $derived<readonly Ride[]>(wrong === null ? DAYS36 : DAYS36.map((d, i) => (i === COLD ? { temp: d.temp, count: wrong! } : d)));
	const slopeOf = (e: Ends) => (e[1] - e[0]) / (XR - XL);
	const at = (e: Ends) => (t: number) => e[0] + slopeOf(e) * (t - XL);
	const endsOf = (ds: readonly Ride[]): Ends => { const l = bestLine(ds); return [l.a + l.b * XL, l.a + l.b * XR]; };
	const f = $derived(at(ends));
	const b = $derived(slopeOf(ends));
	const a = $derived(f(0));
	const total = $derived(squares(days, f) / UNIT);
	const best = $derived(endsOf(days));
	const low = $derived(squares(days, at(best)) / UNIT);
	const near = $derived(total < low * 1.01);
	const first = endsOf(DAYS36);
	const before = $derived(trail.length > 1 ? trail[trail.length - 2][1] : null);

	function place(e: Ends) { ends = e; trail = [...trail.slice(-900), [slopeOf(e), squares(days, at(e)) / UNIT]]; }
	/** 손으로 옮기면 재생을 멈추고 다시 누를 수 있게 둔다 */
	function hold() { run.pause(); run.count = 0; run.done = false; settled = false; turning = false; hot = false; }

	let from: Ends = START;
	const GO = 50, SWEEP = 170;
	const run = new Runner({
		rate: 60,
		step() {
			if (run.count === 0) { from = ends; if (!turning) hot = false; }
			let k = run.count + 1;
			if (turning) {
				/* 가운데 높이는 그대로 두고 기울기만 천천히 바꾼다 */
				const turn = (s: number): Ends => [midC + s * (XL - midT), midC + s * (XR - midT)];
				if (k <= SWEEP) { place(turn(lerp(-600, 1960, k / SWEEP))); return; }
				if (k === SWEEP + 1) from = ends;
				k -= SWEEP;
			}
			const t = Math.min(1, k / GO), q = t * t * (3 - 2 * t);
			place([lerp(from[0], best[0], q), lerp(from[1], best[1], q)]);
			if (t < 1) return;
			settled = true; turning = false;
			return false;
		},
		reset() { ends = START; wrong = null; trail = [[0, squares(DAYS36, () => midC) / UNIT]]; settled = false; turning = false; hot = false; }
	});
	run.reset();

	function drag(k: 0 | 1, y: number) { if (settled || run.playing || run.done) hold(); hot = false; place(k ? [ends[0], y] : [y, ends[1]]); }
	/** 하루의 기록을 바꾼다. 컴퓨터가 고른 선이면 그 자리에서 다시 고른다 */
	function record(v: number) {
		wrong = v; trail = [];
		if (settled) ends = endsOf(DAYS36.map((d, i) => (i === COLD ? { temp: d.temp, count: v } : d)));
		trail = [[slopeOf(ends), squares(days, at(ends)) / UNIT]];
	}

	function under(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, shown = hot ? days.filter((d) => d.temp >= HOT) : days;
		if (boxes) {
			tiles(g, s, shown, f, alpha(c.err, 0.13), alpha(c.err, 0.55));
			/* 넓이 1의 크기를 보여 주는 본보기 */
			const w = Math.abs(s.uy) * 10000, x = s.r - w - 8, y = s.y(11200);
			g.strokeStyle = c.ink3; g.lineWidth = 1.2; g.setLineDash([4, 3]); g.strokeRect(x, y, w, w); g.setLineDash([]);
		} else misses(g, s, shown, f, c.err);
		if (wrong !== null) curve(g, s, at(first), c.ink3, 1.5, [6, 5]);
		curve(g, s, f, c.model, 2.8);
	}
	function bowl(g: CanvasRenderingContext2D, s: Scale) {
		const y = (v: number) => s.y(Math.min(v, s.yd[1])), X = (v: number) => clamp(s.x(v), s.l, s.r);
		g.fillStyle = alpha(s.c.err, 0.42);
		for (const [m, v] of trail) { g.beginPath(); g.arc(X(m), y(v), 2.2, 0, 7); g.fill(); }
		if (settled) { g.strokeStyle = s.c.ink2; g.lineWidth = 1.5; g.setLineDash([6, 4]); g.beginPath(); g.moveTo(s.l, y(low)); g.lineTo(s.r, y(low)); g.stroke(); g.setLineDash([]); }
		mark(g, X(b), y(total), 6.5, s.c.err, s.c.paper);
	}
	const typical = $derived(rmse(days, f));
	/** 잘못 적은 하루가 제곱해 더한 값에서 차지하는 몫 */
	const share = $derived(squares([days[COLD]], f) / UNIT / total);
</script>

<Sim
	legend={[
		{ tone: 'ink', text: '하루' }, { tone: 'model', text: '선이 답하는 대여 수', mark: 'line' },
		{ tone: 'err', text: boxes ? '틀린 만큼을 한 변으로 하는 정사각형' : '틀린 만큼 (위아래로 잰다)', mark: boxes ? 'area' : 'line' },
		...(wrong !== null ? [{ tone: 'ink3' as const, text: '잘못 적기 전의 선', mark: 'dash' as const }] : []),
		{ tone: 'hand', text: '끌어서 옮기는 곳' }
	]}
	predict={{
		ask: '첫째 선은 이틀을 5천 회씩 틀렸습니다. 둘째 선은 하루를 딱 맞히고 하루를 1만 회 틀렸습니다. 틀린 만큼을 제곱해 더하면 어느 쪽이 더 나쁠까요?',
		options: ['같다. 둘 다 합쳐서 1만 회 틀렸다', '첫째 선. 이틀을 다 틀렸다', '둘째 선. 하루를 크게 틀렸다'],
		answer: 2,
		because: '1만 회를 1로 세면 첫째 선은 0.25에 0.25를 더해 0.5이고, 둘째 선은 0에 1을 더해 1입니다. 제곱하면 크게 틀린 하루가 훨씬 무거워집니다. 그래서 컴퓨터가 고르는 선은 크게 벗어난 날 쪽으로 끌려갑니다.',
		check: '‘틀린 만큼을 정사각형으로’를 켜고 넓이를 견주어 보세요.'
	}}
	tries={[
		{ title: '기울기만 천천히 바꿔 보기', look: '제곱해 더한 값이 줄다가 다시 커지면서 그릇 모양을 그립니다. 마지막에는 그릇의 바닥으로 돌아옵니다.', run: () => { run.reset(); trail = []; turning = true; run.play(); } },
		{ title: '하루치 기록에 0을 하나 더 적기', look: '가장 추운 1월 25일의 3,100회를 3만 1천 회로 잘못 적습니다. 36일 가운데 하루일 뿐인데 선의 왼쪽 끝이 4,500회쯤 들립니다. 그 점을 위아래로 더 끌어 보세요.', run: () => { run.reset(); run.skip(GO); boxes = true; record(DAYS36[COLD].count * 10); } },
		{ title: '28도가 넘는 날만 보기', look: '컴퓨터가 고른 선인데도 나흘 모두 선 아래에 있습니다. 너무 더우면 덜 타는데, 곧은 선은 더울수록 많이 탄다고만 답합니다.', run: () => { run.reset(); run.skip(GO); boxes = false; hot = true; } }
	]}
	data={BIKE_SOURCE}
>
	{#snippet intro()}
		<p>서울에서 공공자전거를 하루에 몇 번 빌렸는지 적은 기록입니다. 달마다 5일, 15일, 25일을 뽑아 36일을 찍었습니다. 두 주황 점을 끌어 선을 옮기면서, 기온만 보고 대여 수를 가장 잘 맞히는 자리를 찾아보세요.</p>
	{/snippet}

	{#snippet stage()}
		<Duo>
			{#snippet main()}
				<Rides {days} {under} look={(i) => (hot && days[i].temp < HOT ? { tone: 'rule2' } : i === COLD && wrong !== null ? { hide: true } : undefined)} label="36일의 기온과 자전거 대여 수, 그 사이에 그은 직선">
					{#snippet children(s)}
						{#if boxes}<text class="one" x={s.r - 8 - (10000 * s.uy) / 2} y={s.y(6200) + 5} text-anchor="middle">넓이 1</text>{/if}
						{#if wrong !== null}<Handle {s} x={DAYS36[COLD].temp} y={wrong} axis="y" by={[0, 39000]} r={6} tone="ink" label="1월 25일의 대여 수" text={rides(wrong)} onmove={(p) => record(p.y)} />{/if}
						<Handle {s} x={XL} y={ends[0]} axis="y" label="선의 왼쪽 끝" onmove={(p) => drag(0, p.y)} />
						<Handle {s} x={XR} y={ends[1]} axis="y" label="선의 오른쪽 끝" onmove={(p) => drag(1, p.y)} />
					{/snippet}
				</Rides>
			{/snippet}
			{#snippet side()}
				<p class="sum"><span>틀린 만큼을 제곱해 더한 값</span><b class="num">{fmt(total, 1)}</b></p>
				<p class="cap">1만 회 틀리면 1, 2만 회 틀리면 4입니다.</p>
				<Plot x={[-700, 2060]} y={[0, 105]} aspect={0.95} maxHeight={262} xlabel="기울기 (1℃에 늘어나는 수)" ylabel="제곱해 더한 값" label="기울기에 따라 제곱해 더한 값이 그리는 그릇 모양" draw={bowl}>
					{#snippet children(s)}
						{#if settled}<text class="low" x={s.r} y={s.y(low) + 18} text-anchor="end">가장 작은 값 {fmt(low, 1)}</text>
						{:else if trail.length < 2}<text class="low" x={(s.l + s.r) / 2} y={s.y(78)} text-anchor="middle">선을 끌면 지나온 자리가 찍힙니다</text>{/if}
					{/snippet}
				</Plot>
			{/snippet}
		</Duo>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="가장 덜 틀리는 선" step={false} always />
		<Toggle label="틀린 만큼을 정사각형으로" bind:checked={boxes} />
	{/snippet}

	{#snippet now()}
		{#if hot}
			<p>28도가 넘은 나흘 모두 선보다 아래에 있습니다. 선은 이날들에 평균 <b class="num">{rides(mean(days.filter((d) => d.temp >= HOT).map((d) => f(d.temp))))}</b>라고 답했지만 실제로는 <b class="num">{rides(mean(days.filter((d) => d.temp >= HOT).map((d) => d.count)))}</b>였습니다.</p>
		{:else if wrong !== null && settled}
			<p>1월 25일을 <b class="num">{rides(wrong)}</b>로 바꾸자 컴퓨터가 고르는 선이 점선에서 파란 선으로 옮겨 갔습니다.</p>
			<p>나머지 35일은 그대로입니다. 제곱해 더한 값 {fmt(total, 1)} 가운데 <b class="num">{pct(share)}</b>가 이 하루에서 나왔습니다.</p>
		{:else if settled}
			<p>컴퓨터가 고르는 선입니다. 두 끝을 어떻게 옮겨도 제곱해 더한 값이 <b class="num">{fmt(low, 1)}</b>보다 작아지지 않습니다.</p>
			<p>기온이 1도 오를 때마다 하루에 <b class="num">{int(b)}</b>회씩 더 빌린다고 답하는 선이고, 한 날에 {rides(typical)}쯤 틀립니다.</p>
		{:else if trail.length <= 1 && wrong === null && !run.playing}
			<p>지금은 기온을 보지 않고 늘 {rides(midC)}라고 답하는 선입니다. 추운 날은 너무 많게, 따뜻한 날은 너무 적게 답합니다.</p>
			<p>제곱해 더한 값은 <b class="num">{fmt(total, 1)}</b>입니다. 이 값을 얼마나 줄일 수 있을까요?</p>
		{:else}
			<p>기온이 1도 오를 때마다 하루에 <b class="num">{int(Math.abs(b))}</b>회씩 {b < 0 ? '덜' : '더'} 빌린다고 답하는 선입니다. 한 날에 {rides(typical)}쯤 틀립니다.</p>
			<p>{run.playing ? (turning && run.count <= SWEEP ? '선의 가운데는 그대로 두고 기울기만 바꾸는 중입니다.' : '가장 덜 틀리는 선으로 옮겨 가는 중입니다.')
				: near ? '컴퓨터가 고르는 선과 거의 같습니다.'
				: before === null ? '선은 그대로 두고 1월 25일의 기록만 바꾸었습니다. ‘가장 덜 틀리는 선’을 누르면 컴퓨터가 다시 고릅니다.'
				: total < before ? '제곱해 더한 값이 조금 전보다 줄었습니다.' : '제곱해 더한 값이 조금 전보다 늘었습니다. 반대로 끌어 보세요.'}</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>선은 기온마다 대여 수를 하나씩 답합니다. 그 답과 실제 대여 수의 차이가 <b>틀린 만큼</b>입니다. 맞히려는 것이 대여 수이므로 차이는 언제나 위아래로 잽니다. 점에서 선까지 비스듬히 잰 가장 짧은 거리가 아닙니다.</p>
		<p>틀린 만큼을 제곱해 모두 더한 값을 선의 성적으로 삼습니다. 기울기를 바꿔 가면 이 값은 줄다가 다시 커집니다. 가장 작아지는 선은 하나뿐이고, 컴퓨터는 선을 이리저리 움직여 보지 않고 식 하나로 그 자리를 바로 구합니다. 이것을 최소제곱법이라고 합니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{\hat y}=\model{\live{a}{0}}+\model{\live{b}{0}}\,x`} live={{ a: int(a), b: b < 0 ? `(${int(b)})` : int(b) }} say="답 와이 햇은 절편에 기울기 곱하기 기온을 더한 값">
			지금 그어진 선입니다. x는 기온, <span class="k-model">ŷ</span>(와이 햇)는 선이 답하는 대여 수입니다. x에 20을 넣으면, 곧 20도인 날이라면 {int(f(20))}회라고 답합니다.
		</Formula>
		<Formula html={tex`E=\sum_{i=1}^{36}\left(y_i-\model{\hat y_i}\right)^2=\err{\live{E}{0}}`} live={{ E: fmt(total, 1) }} say="E는 36일 모두에 대해 실제 대여 수에서 선의 답을 뺀 값을 제곱해 더한 값">
			E가 ‘제곱해 더한 값’입니다. y는 실제 대여 수라서 괄호 안이 <span class="k-err">자홍색 차이</span> 하나가 됩니다. 1만 회를 1로 세어 36일치를 더했습니다.
		</Formula>
		<Formula html={tex`\model{b}=\frac{\sum (x_i-\bar x)(y_i-\bar y)}{\sum (x_i-\bar x)^2}`} say="가장 좋은 기울기 b는, 기온과 대여 수가 각자의 평균에서 벗어난 만큼을 곱해 더한 값을 기온이 평균에서 벗어난 만큼의 제곱을 더한 값으로 나눈 것">
			E를 가장 작게 만드는 기울기입니다. x̄와 ȳ는 36일의 평균입니다. 평균보다 따뜻한 날에 평균보다 많이 빌렸을수록 위쪽이 커집니다. 선의 높이는 평균 기온에서 평균 대여 수를 답하도록 맞춥니다.
		</Formula>
	{/snippet}

	{#snippet limit()}
		<p>곧은 선이라서 오르다가 꺾이는 모양을 그리지 못합니다. 제곱해서 더하기 때문에 잘못 적은 기록 하나에도 선이 끌려갑니다.</p>
		<p>기온과 대여 수가 함께 움직인다는 것만 알려 주고 까닭은 말해 주지 않습니다. 비가 왔는지, 쉬는 날이었는지도 모릅니다. 그래서 기온이 같은 두 날에는 대여 수가 크게 달라도 똑같이 답합니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1805년 프랑스의 르장드르가 혜성의 궤도를 구하는 책의 부록에서 최소제곱법을 처음 발표했습니다. 독일의 가우스는 1809년에 낸 책에서 자신이 1795년부터 이 방법을 써 왔다고 주장했습니다.</p>
	{/snippet}
</Sim>

<style>
	.sum { display: grid; margin: 0; line-height: 1.2; }
	.sum span { font-size: 15px; font-weight: 550; line-height: 1.5; }
	.sum b { font-size: 38px; font-weight: 700; color: var(--err-ink); letter-spacing: -0.02em; }
	.cap { margin: 4px 0 10px; font-size: 14px; line-height: 1.5; color: var(--ink2); }
	.one { font-size: 13px; font-weight: 550; }
	.low { font-size: 13px; font-weight: 600; paint-order: stroke; stroke: var(--paper); stroke-width: 4px; }
</style>
