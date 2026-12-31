<script lang="ts">
	import { Sim, Plot, Chart, Player, Slider, Formula, Runner, tex, alpha, fmt, int, mark, tickText, type Scale } from '#kit';
	import { BIKE_SOURCE, COUNT, dayName, rides, TEMP } from '../../worlds/bike/days';
	import Rides from '../../worlds/bike/Rides.svelte';
	import { boost, errors, pile } from '../../worlds/trees/regress';
	import { fillStairs, strokeStairs } from '../../worlds/trees/steps';
	import { COUNTS, DAYS, LINED, REST } from './days';
	import Trees from './Trees.svelte';

	const MOST = 100, WET = 10, LEAVES = 4;
	const temps = DAYS.map((d) => d.temp), newTemps = REST.map((d) => d.temp), newCounts = REST.map((d) => d.count);
	let n = $state(0);
	/* 틀린 정도 그래프를 그려 둔 데까지. 더해 보지 않은 나무의 점수를 미리 보이면 예상하기의 답이 드러난다 */
	let far = $state(0);
	let rate = $state(0.3);
	const learn = (r: number) => { const b = boost(LINED, COUNTS, MOST, r, { leaves: LEAVES }); return { b, seen: errors(b, r, temps, COUNTS), fresh: errors(b, r, newTemps, newCounts) }; };
	const course = $derived(learn(rate));
	const answered = $derived(pile(course.b, n, rate));
	const next = $derived(course.b.trees[n]);
	/* 지금 남은 오차. 원래 날의 차례로 되돌린다 */
	const left = $derived.by(() => { const r = new Float64Array(DAYS.length); LINED.who.forEach((i, k) => (r[i] = course.b.left[n][k])); return r; });
	const worst = $derived(DAYS.reduce((b, _, i) => (Math.abs(left[i]) > Math.abs(left[b]) ? i : b), 0));
	const best = $derived(course.fresh.indexOf(Math.min(...course.fresh)));

	const run = new Runner({ rate: 3, step() { n++; far = Math.max(far, n); return n < MOST; }, reset() { n = 0; far = 0; } });
	function set(k: number, seen = k) { run.pause(); n = k; far = Math.max(far, seen); run.count = k; run.done = k >= MOST; }

	const wet = (i: number) => DAYS[i].rain >= WET;
	function ring(g: CanvasRenderingContext2D, s: Scale, x: number, y: number, r: number, color: string) { g.fillStyle = s.c.paper; g.strokeStyle = color; g.lineWidth = 2; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.stroke(); }
	function sticks(g: CanvasRenderingContext2D, s: Scale, lo: (i: number) => number, hi: (i: number) => number) {
		g.strokeStyle = alpha(s.c.err, 0.5); g.lineWidth = 1.5; g.beginPath();
		DAYS.forEach((d, i) => { g.moveTo(s.x(d.temp), s.y(lo(i))); g.lineTo(s.x(d.temp), s.y(hi(i))); });
		g.stroke();
	}
	function under(g: CanvasRenderingContext2D, s: Scale) { sticks(g, s, (i) => DAYS[i].count - left[i], (i) => DAYS[i].count); strokeStairs(g, s, answered, s.c.model, 2.5); }
	function over(g: CanvasRenderingContext2D, s: Scale) { const r = s.w < 460 ? 4 : 4.6; DAYS.forEach((d, i) => { if (wet(i)) ring(g, s, s.x(d.temp), s.y(d.count), r, s.c.ink); }); }
	function drawLeft(g: CanvasRenderingContext2D, s: Scale) {
		g.strokeStyle = s.c.ink3; g.lineWidth = 1.5; g.beginPath(); g.moveTo(s.l, s.y(0)); g.lineTo(s.r, s.y(0)); g.stroke();
		fillStairs(g, s, next, alpha(s.c.model, 0.12));
		sticks(g, s, () => 0, (i) => left[i]);
		strokeStairs(g, s, next, s.c.model, 2.25, [7, 4]);
		DAYS.forEach((d, i) => { if (wet(i)) ring(g, s, s.x(d.temp), s.y(left[i]), 3.8, s.c.err); else mark(g, s.x(d.temp), s.y(left[i]), 4.2, s.c.err, s.c.paper); });
	}
	const tenk = (v: number) => (Math.abs(v) >= 1000 ? tickText(v, 10000) : String(v));

	/* 비율을 바꾸면 새 날의 틀린 정도가 어떻게 달라지는가 */
	const RATES = [[1, 'c4'], [0.3, 'model'], [0.05, 'c1']] as const;
	const paths = RATES.map(([r, tone]) => ({ name: `비율 ${r}`, data: learn(r).fresh, tone, dash: r !== 0.3 }));
</script>

<Sim
	legend={[{ tone: 'ink', text: '배운 50일' }, { tone: 'ink', text: '그 가운데 비가 10mm 이상 온 날', mark: 'ring' }, { tone: 'ink3', text: '처음 보는 302일' }, { tone: 'model', text: '지금까지 더한 답', mark: 'line' }, { tone: 'err', text: '남은 오차' }, { tone: 'model', text: '다음에 더할 나무', mark: 'dash' }]}
	predict={{
		ask: '나무를 더할 때마다 배운 50일에서 틀린 정도는 줄어듭니다. 처음 보는 302일에서 틀린 정도는 어떻게 될까요?',
		options: ['함께 계속 줄어든다', '줄다가 멈추어 그대로다', '줄다가 다시 늘어난다'],
		answer: 2,
		because: '처음 몇 그루는 기온에 따른 큰 흐름을 배웁니다. 큰 흐름을 다 배운 뒤에 남는 오차는 그날따라 비가 왔다는 식의 사정입니다. 나무는 그것까지 기온 탓으로 외워서 다른 날에는 틀린 답을 합니다.',
		check: '‘더하기’를 누르고 ‘틀린 정도’ 그래프에서 파란 선이 가장 낮은 자리를 찾아보세요.'
	}}
	change={{ from: 'adaboost', text: '틀린 점의 비중을 키우는 대신, 남은 오차를 다음 나무가 맞힐 정답으로 줍니다. 그래서 대여 수처럼 수를 맞히는 문제에도 씁니다.' }}
	tries={[
		{ title: '여섯 그루에서 멈추기', look: '처음 보는 날의 틀린 정도가 6,300회로 가장 작은 자리입니다. 답은 기온에 따른 큰 흐름을 따라갑니다.', run: () => { rate = 0.3; set(6, MOST); } },
		{ title: '백 그루까지 더하기', look: '배운 날의 점은 거의 다 지나는데 처음 보는 날의 틀린 정도는 7,900회로 커집니다. 비가 31.5mm 온 5월 12일 하루 때문에 14℃ 근처의 답이 3,500회까지 꺼졌습니다.', run: () => { rate = 0.3; set(MOST); } },
		{ title: '오차를 한 번에 다 더하기', look: '비율을 1로 두면 두 그루 만에 가장 나아졌다가 곧 나빠집니다. 가장 나을 때도 6,800회씩 틀려서 0.3씩 나누어 더할 때만 못합니다.', run: () => { rate = 1; set(2, MOST); } },
		{ title: '0.05씩 아주 조금만 더하기', look: '여섯 그루로는 아직 흐름을 따라가지 못합니다. 틀린 정도가 6,300회까지 줄어드는 자리는 46그루로 밀려납니다.', run: () => { rate = 0.05; set(6, MOST); } }
	]}
	data={BIKE_SOURCE}
>
	{#snippet intro()}
		<p>기온만 보고 그날 공공자전거를 몇 번 빌릴지 맞힙니다. 기온을 네 구간으로만 나누어 답하는 작은 나무 한 그루로는 어림도 없습니다. 그래서 첫 나무가 맞히고 남은 오차를 둘째 나무가, 거기서 또 남은 것을 셋째 나무가 맡습니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="two">
			<div>
				<Rides days={DAYS} rest={REST} look={(i) => (wet(i) ? { hide: true } : undefined)} r={4.4} {under} {over} xlabel="" aspect={1.7} maxHeight={285} yr={[0, COUNT[1]]} yticks={[0, 10000, 20000, 30000, 40000]} label="기온과 하루 대여 수. 나무 {n}그루를 더한 답이 계단으로 그려져 있다" />
				<p class="cap">남은 오차 <span>점마다 실제 대여 수에서 파란 답을 뺀 값</span></p>
				<Plot x={TEMP} y={[-22000, 18000]} aspect={2.5} maxHeight={205} xlabel="하루 평균 기온 (℃)" yticks={[-20000, -10000, 0, 10000]} fy={tenk} draw={drawLeft} label="지금 남은 오차와, 그 오차를 배워 다음에 더할 나무" />
			</div>
			<div>
				<p class="cap">더한 나무 {n > 12 ? '(마지막 12그루)' : ''}</p>
				<Trees trees={course.b.trees.slice(0, n)} x={TEMP} top={13500} label="지금까지 더한 나무 {n}그루가 저마다 배운 오차" />
				<Chart label="나무 수에 따른 틀린 정도" height={228} xlabel="더한 나무 수" ylabel="틀린 정도 (회)" x={[0, MOST]} y={[0, 10500]} fy={(v) => (v ? tickText(v, 10000) : '0')} fx={(v) => String(Math.round(v))} series={[{ name: '배운 50일', data: course.seen.slice(0, far + 1), tone: 'ink3', dash: true }, { name: '처음 보는 302일', data: course.fresh.slice(0, far + 1), tone: 'model' }]} vline={{ at: n, text: '' }} />
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="더하기" step="한 그루 더" />
		<Slider label="더한 나무" value={n} min={0} max={MOST} f={(v) => v + '그루'} onchange={(k) => set(k)} />
		<Slider label="한 번에 더하는 비율" bind:value={rate} min={0.05} max={1} step={0.05} f={(v) => fmt(v)} />
	{/snippet}

	{#snippet now()}
		{#if n === 0}
			<p>아직 나무가 없어서 어떤 날에도 50일의 평균인 <b>{rides(course.b.base)}</b>라고 답합니다. 점까지의 자홍색 막대가 모두 남은 오차입니다.</p>
			<p>아래 파란 점선은 그 오차를 배운 첫 나무입니다. {rate === 1 ? '답에 통째로 더합니다.' : `답에 ${fmt(rate)}배만 더합니다.`}</p>
		{:else}
			<p>나무 {n}그루를 더한 답은 배운 날에서 <b class="num">{rides(course.seen[n])}</b>, 처음 보는 날에서 <b class="num">{rides(course.fresh[n])}</b>쯤 틀립니다.</p>
			{#if n > best + 2 && course.fresh[n] > course.fresh[best] * 1.03}
				<p>처음 보는 날의 틀린 정도는 {best}그루일 때 {rides(course.fresh[best])}로 가장 작았습니다. 그 뒤에 더한 나무들은 배운 날에만 맞는 답을 외웠습니다.</p>
			{:else}
				<p>가장 크게 남은 날은 {dayName(DAYS[worst].date)}입니다. 실제로는 {rides(DAYS[worst].count)}인데 답은 {rides(DAYS[worst].count - left[worst])}입니다.{#if wet(worst)}&ensp;비가 {DAYS[worst].rain}mm 온 날입니다.{/if}</p>
			{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>처음 답은 배운 날들의 평균 하나입니다. 날마다 실제 대여 수에서 답을 뺀 것이 <b>남은 오차</b>입니다. 다음 나무는 질문 세 번으로 기온을 네 구간으로 나누고, 구간마다 거기 든 날들의 남은 오차를 평균해 답합니다. 그 답에 정해 둔 비율(학습률)을 곱해 지금 답에 더하고, 오차를 다시 잽니다.</p>
		<p>비율이 1이면 새 나무의 말을 다 믿고 한꺼번에 따라갑니다. 비율을 작게 두면 여러 그루에 나누어 조금씩 따라가므로, 한 그루가 잘못 배운 것이 답에 크게 들어가지 않습니다.</p>
		<p>그래프의 <b>틀린 정도</b>는 날마다 남은 오차를 제곱해 평균 내고, 다시 제곱근을 씌운 값입니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\err{r}=y-\model{F(x)}=\live{y}{00000}-\model{\live{f}{00000}}=\err{\live{r}{-00000}}`} live={{ y: int(DAYS[worst].count), f: int(DAYS[worst].count - left[worst]), r: int(left[worst]).replace('-', '−') }} say="남은 오차 r은 실제 값 y에서 지금 답 F x를 뺀 값">
			지금 오차가 가장 크게 남은 {dayName(DAYS[worst].date)}을 넣은 식입니다. 실제 대여 수가 y, 파란 계단의 답이 <span class="k-model">F(x)</span>입니다.
		</Formula>
		<Formula html={tex`\model{F_m(x)}=\model{F_{m-1}(x)}+\hand{\live{e}{0.00}}\,h_m(x)`} live={{ e: fmt(rate) }} say="m그루를 더한 답은 앞의 답에, 한 번에 더하는 비율 곱하기 m번째 나무의 답을 더한 것">
			h<sub>m</sub>이 남은 오차를 배운 m번째 나무입니다. 앞의 나무들은 고치지 않고 새 나무만 얹습니다.
		</Formula>
		<Formula html={tex`-\frac{\partial}{\partial F}\,\frac{(y-F)^2}{2}=y-F=\err{r}`} say="틀린 만큼을 제곱해 2로 나눈 값을 답 F로 미분하고 부호를 바꾸면 남은 오차 r이 된다">
			제곱한 오차가 가장 가파르게 줄어드는 방향이 바로 남은 오차입니다. 그 방향으로 조금씩 내려가는 셈이라 이름에 기울기를 뜻하는 ‘그래디언트’가 붙었습니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="한 번에 더하는 비율에 따른 새 날의 틀린 정도" height={270} xlabel="더한 나무 수" ylabel="처음 보는 302일의 틀린 정도 (회)" x={[0, MOST]} y={[5500, 10500]} fy={(v) => tickText(v, 10000)} fx={(v) => String(Math.round(v))} series={paths} vline={{ at: n, text: '지금' }} />
	{/snippet}

	{#snippet limit()}
		<p>비가 왔는지는 알려 주지 않았으므로 나무는 비 온 날을 가려낼 길이 없습니다. 실제로 쓸 때는 비와 요일과 습도 같은 특징을 함께 주고, 떼어 둔 자료의 오차가 다시 커지기 시작하면 나무를 그만 더합니다.</p>
		<p>배운 기온 밖에서는 맨 끝 구간의 답을 되풀이할 뿐입니다. 배운 날 가운데 가장 더웠던 31.2℃를 넘으면 몇 도이든 답이 같습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>통계학자 제롬 프리드먼이 1999년 보고서로 먼저 공개하고, 2001년 학술지에 실었습니다. 부스팅을 ‘오차가 줄어드는 쪽으로 답을 조금씩 옮기는 일’로 풀어낸 덕분에, 틀린 정도를 재는 방법만 바꾸면 종류를 가리는 문제와 수를 맞히는 문제에 모두 쓰게 되었습니다.</p>
	{/snippet}
</Sim>

<style>
	.two { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); gap: 6px 28px; align-items: start; }
	.cap { margin: 0 0 4px; font-size: 14px; font-weight: 600; line-height: 1.5; }
	.cap span { margin-left: 6px; font-weight: 400; color: var(--ink2); }
	@media (max-width: 640px) { .two { grid-template-columns: minmax(0, 1fr); gap: 14px; } }
</style>
