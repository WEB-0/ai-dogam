<script lang="ts">
	import { cubicOut } from 'svelte/easing';
	import { prefersReducedMotion, Tween } from 'svelte/motion';
	import { Sim, Player, Slider, Choice, Plot, Chart, Formula, Runner, tex, fmt, int, clamp, range, mark, alpha, type Scale } from '#kit';
	import Rides from '../../worlds/bike/Rides.svelte';
	import Duo from '../../worlds/bike/Duo.svelte';
	import { BIKE_SOURCE, FEW, others, rides, TEMP } from '../../worlds/bike/days.ts';
	import { rmse } from '../../worlds/bike/fit.ts';
	import { curve, misses } from '../../worlds/bike/draw.ts';
	import { answer, free, lasso, lassoPath, misfit, penalty, ridge, TERMS, terms, type Kind } from './algo.ts';

	/* 벌점의 세기는 121칸. 0번 칸은 벌점 없음, 1번부터는 0.0001 에서 100 까지 한 칸에 약 1.12배 */
	const END = 121, power = (k: number) => (k ? 10 ** (-4 + (k - 1) * 0.05) : 0), slot = (lam: number) => Math.round((Math.log10(lam) + 4) / 0.05) + 1;
	const NAMES = ['x', 'x²', 'x³', 'x⁴', 'x⁵', 'x⁶', 'x⁷', 'x⁸', 'x⁹'];
	const KO: Record<Kind, string> = { ridge: '릿지', lasso: '라쏘' };
	const data = terms(FEW), path = lassoPath(data), rest = others(28), wild = free(data);
	const fit = (kind: Kind, k: number) => (kind === 'ridge' ? ridge(data, power(k)) : lasso(data, path, power(k)));
	const scores = (kind: Kind) => range(END + 1).map((k) => { const f = answer(data, fit(kind, k)); return [rmse(FEW, f), rmse(rest, f)] as const; });
	const SCORE: Record<Kind, (readonly [number, number])[]> = { ridge: scores('ridge'), lasso: scores('lasso') };
	const before = answer(data, wild), most = Math.max(...wild.map(Math.abs));

	let k = $state(0);
	let kind = $state<Kind>('ridge');
	let far = $state.raw<[number, number]>([0, 0]); // 지나온 벌점의 범위. 그래프는 이만큼만 그린다
	let goal = END, rest0 = 0; // 재생이 멈출 자리와, 움직이기 전에 쉬는 박자

	const SWEEP = 24, SLOW = 2.5;
	const run = new Runner({
		rate: SWEEP,
		step() {
			if (rest0 > 0) { rest0--; return; }
			go(k >= goal ? 0 : k + 1);
			if (k < goal) return;
			if (goal === END) return false;
			/* 해 보기에서 중간에 멈췄으면 이어서 재생할 수 있게 둔다 */
			run.pause(); queueMicrotask(hold);
		},
		reset() { k = 0; kind = 'ridge'; far = [0, 0]; goal = END; rest0 = 0; run.rate = SWEEP; }
	});
	function go(v: number) { k = v; far = [Math.min(far[0], v), Math.max(far[1], v)]; }
	/** 손으로 바꾸면 언제든 다시 재생할 수 있게 둔다 */
	function hold() { run.pause(); run.count = 0; run.done = false; run.rate = SWEEP; goal = END; rest0 = 0; }

	const lam = $derived(power(k));
	const w = $derived(fit(kind, k));
	const f = $derived(answer(data, w));
	const known = $derived(SCORE[kind][k][0]), fresh = $derived(SCORE[kind][k][1]);
	const other = $derived<Kind>(kind === 'ridge' ? 'lasso' : 'ridge');
	const zero = $derived(w.filter((v) => v === 0).length);
	const big = $derived(w.reduce((b, v, j) => (Math.abs(v) > Math.abs(w[b]) ? j : b), 0));
	const over = $derived(k > slot(kind === 'ridge' ? 7 : 4));
	const show = (v: number) => (v === 0 ? '0' : v >= 9.5 ? fmt(v, 0) : String(Number(v.toPrecision(2))));
	const man = (v: number) => (Math.abs(v) >= 9.95 ? int(v) + '만' : rides(v * 10000, ''));

	const LIMIT = 2, FOOT = 50;
	/* 한꺼번에 많이 바꿔도 곡선과 막대가 부드럽게 따라온다 */
	const quick = { duration: () => (prefersReducedMotion.current ? 0 : 220), easing: cubicOut };
	const STEPS = 240, spots = range(STEPS + 1).map((i) => TEMP[0] + ((TEMP[1] - TEMP[0]) * i) / STEPS);
	const shown = Tween.of(() => spots.map((t) => clamp(f(t), -2e5, 2e5)), quick);
	const bars = Tween.of(() => w.map((v) => clamp(v, -LIMIT, LIMIT)), quick);
	const bend = $derived.by(() => { const v = shown.current; return (t: number) => { const x = clamp(((t - TEMP[0]) / (TEMP[1] - TEMP[0])) * STEPS, 0, STEPS - 1e-6), i = Math.floor(x); return v[i] + (v[i + 1] - v[i]) * (x - i); }; });

	function under(g: CanvasRenderingContext2D, s: Scale) {
		misses(g, s, rest, bend, alpha(s.c.err, 0.16), 1);
		misses(g, s, FEW, bend, s.c.err);
		if (k > 0) curve(g, s, before, s.c.ink3, 1.5, [6, 5]);
		curve(g, s, bend, s.c.model, 2.8);
	}

	/* 계수 막대. 2만이 넘으면 끝을 자르고 끊어진 표시를 한다. 아래 50px 는 항의 이름과 값(두 줄까지) */
	function columns(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, mid = (s.t + s.b - FOOT) / 2, half = mid - s.t - 3, wide = (s.r - s.l) / TERMS, b = Math.min(20, wide * 0.6);
		for (let j = 0; j < TERMS; j++) {
			const x = s.x(j + 1), v = bars.current[j];
			if (w[j] === 0) { g.fillStyle = c.paper2; g.fillRect(x - wide / 2 + 1, s.t, wide - 2, s.b - s.t); }
			const h = (Math.abs(v) / LIMIT) * half;
			g.fillStyle = v >= 0 ? c.model : c.err;
			if (h > 0) g.fillRect(x - b / 2, v >= 0 ? mid - h : mid, b, h);
			if (Math.abs(w[j]) > LIMIT && h > half - 1) {
				const y = v >= 0 ? mid - half + 9 : mid + half - 9;
				g.strokeStyle = c.paper; g.lineWidth = 3; g.beginPath(); g.moveTo(x - b / 2 - 2, y + 3); g.lineTo(x + b / 2 + 2, y - 3); g.stroke();
			}
		}
		g.strokeStyle = c.rule2; g.lineWidth = 1; g.beginPath(); g.moveTo(s.l, mid); g.lineTo(s.r, mid); g.stroke();
	}
	/* 막대 밑의 값은 천 회 단위. 정확히 0일 때만 ‘0’이라고 쓴다 */
	const short = (v: number) => (v === 0 ? '0' : Math.abs(v) >= 99.95 ? (v < 0 ? '−' : '') + int(Math.abs(v) * 10) : fmt(v * 10, Math.abs(v) >= 0.995 ? 0 : 1));
	/* 값이 길어 이웃한 것과 붙으면 하나 걸러 한 줄씩 내려 적는다. pitch 는 막대 사이의 간격(px) */
	const long = (v: number) => { const t = short(v); return t.length * 7.2 - (/[.,]/.test(t) ? 3.8 : 0); };
	const crowded = (pitch: number) => w.some((v, j) => j > 0 && (long(v) + long(w[j - 1])) / 2 > pitch - 6);

	const TOPY = 18000;
	function score(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, draw = (v: readonly (readonly [number, number])[], i: 0 | 1, color: string, width: number, dash: number[] = []) => {
			g.strokeStyle = color; g.lineWidth = width; g.lineJoin = 'round'; g.setLineDash(dash);
			g.beginPath(); for (let q = far[0]; q <= far[1]; q++) { const x = s.x(q), y = s.y(v[q][i]); if (q === far[0]) g.moveTo(x, y); else g.lineTo(x, y); } g.stroke(); g.setLineDash([]);
		};
		g.strokeStyle = alpha(c.hand, 0.5); g.lineWidth = 1.5; g.beginPath(); g.moveTo(s.x(k), s.t); g.lineTo(s.x(k), s.b); g.stroke();
		draw(SCORE[other], 1, c.ink3, 1.4, [5, 4]);
		draw(SCORE[kind], 0, c.ink, 2); draw(SCORE[kind], 1, c.err, 2.4);
		mark(g, s.x(k), s.y(known), 5.5, c.ink, c.paper); mark(g, s.x(k), s.y(fresh), 5.5, c.err, c.paper);
	}
	const TICK = [0, slot(0.01), slot(1), slot(100)];

	/* 항이 하나뿐일 때 λ에 따라 w가 줄어드는 모양 */
	const ONE = { ridge: range(101).map((i) => [i / 20, 1 / (1 + i / 20)] as const), lasso: range(101).map((i) => [i / 20, Math.max(0, 1 - i / 40)] as const) };
	const left = $derived(NAMES.filter((_, j) => w[j] !== 0));
</script>

<Sim
	legend={[
		{ tone: 'ink', text: '배운 날 13일' }, { tone: 'ink3', text: '처음 보는 날 339일' }, { tone: 'model', text: '벌점을 매겨 맞춘 곡선', mark: 'line' },
		{ tone: 'ink3', text: '벌점이 없을 때', mark: 'dash' }, { tone: 'err', text: '틀린 만큼', mark: 'line' }
	]}
	change={{ from: 'polynomial', text: '틀린 만큼에 w의 크기를 벌점으로 더해, 곡선이 함부로 휘지 못하게 합니다.' }}
	predict={{
		ask: '출렁이는 9차 곡선에 벌점을 알맞게 매기면 하루에 틀린 정도는 어떻게 될까요?',
		options: ['배운 날도 처음 보는 날도 덜 틀린다', '배운 날은 더 틀리고, 처음 보는 날은 덜 틀린다', '배운 날도 처음 보는 날도 더 틀린다'],
		answer: 1,
		because: '벌점은 곡선이 배운 점에 바짝 붙는 것을 막습니다. 그래서 배운 날에 틀린 정도는 1,300회에서 3,500회로 늘지만, 점과 점 사이에서 멋대로 휘지 않으니 처음 보는 날은 1만 6천 회에서 6,600회로 줄어듭니다.',
		check: '벌점의 세기를 1까지 올리면서 검은 선과 자홍색 선이 어디로 가는지 보세요.'
	}}
	tries={[
		{ title: '벌점을 100으로 올리기', look: '0도 위로는 곡선이 거의 평평해집니다. 0도인 날에도 30도인 날에도 2만 회 가까이 빌린다고 답합니다. 벌점이 지나치면 배운 것까지 버립니다.', run: () => { hold(); kind = 'ridge'; go(END); } },
		{ title: '같은 벌점 1에서 라쏘로 바꾸기', look: '아홉 항 가운데 다섯 개가 정확히 0이 됩니다. 같은 세기의 릿지에서는 막대가 작아질 뿐 하나도 0이 되지 않습니다.', run: () => { hold(); kind = 'lasso'; go(slot(1)); } },
		{ title: 'x³과 x⁵가 자리를 바꾸는 순간', look: '라쏘의 벌점을 0.5에서 1로 올립니다. x³이 0이 되고, 0이던 x⁵가 대신 커집니다. 두 항은 거의 함께 움직여서 하나만 남아도 곡선이 비슷합니다. 0이 되었다고 쓸모없는 항은 아닙니다.', run: () => { hold(); kind = 'lasso'; go(slot(0.5)); goal = slot(1); rest0 = 3; run.rate = SLOW; run.play(); } }
	]}
	data={BIKE_SOURCE}
>
	{#snippet intro()}
		<p>13일만 보고 맞춘 9차 곡선은 배운 점 사이에서 크게 출렁였습니다. 이번에는 차수를 낮추지 않고 9차 그대로 둡니다. 그 대신 항마다 곱하는 수가 커지면 벌점을 매깁니다.</p>
	{/snippet}

	{#snippet stage()}
		<Duo ratio={0.62}>
			{#snippet main()}
				<Rides days={FEW} {rest} {under} aspect={1.05} maxHeight={424} label="벌점 {show(lam)}을 매긴 {KO[kind]}의 9차 곡선" />
			{/snippet}
			{#snippet side()}
				<p class="head"><span>항마다 곱하는 수 w (천 회)</span><b class="num">{zero ? `0이 된 항 ${zero}개` : '0인 항 없음'}</b></p>
				<Plot x={[0.5, 9.5]} y={[0, 1]} axes={false} maxHeight={162} label="아홉 항의 계수. {NAMES.map((n, j) => `${n} ${short(w[j])}`).join(', ')}" draw={columns}>
					{#snippet children(s)}
						{const two = $derived(crowded((s.r - s.l) / TERMS))}
						{#each NAMES as n, j (n)}
							<text class={['term', { gone: w[j] === 0 }]} x={s.x(j + 1)} y={s.b - 33} text-anchor="middle">{n}</text>
							<text class={['val', { gone: w[j] === 0 }]} x={s.x(j + 1)} y={s.b - (two && j % 2 ? 4 : 17)} text-anchor="middle">{short(w[j])}</text>
						{/each}
					{/snippet}
				</Plot>
				<dl>
					<div><dt><i class="k"></i>배운 날에 틀린 정도</dt><dd class="num">{rides(known)}</dd></div>
					<div class="f"><dt><i class="k"></i>처음 보는 날에 틀린 정도</dt><dd class="num">{rides(fresh)}</dd></div>
				</dl>
				<Plot x={[0, END]} y={[0, TOPY]} xticks={TICK} yticks={[0, 10000]} fx={(v) => show(power(v))} aspect={1.6} maxHeight={186} xlabel="벌점의 세기 λ" label="벌점의 세기에 따라 배운 날과 처음 보는 날에 틀린 정도" draw={score}>
					{#snippet children(s)}{#if far[1] - far[0] > 30}<text class="tag" x={s.r} y={s.t + 4} text-anchor="end">점선은 {KO[other]}</text>{/if}{/snippet}
				</Plot>
			{/snippet}
		</Duo>
	{/snippet}

	{#snippet controls()}
		<Slider label="벌점의 세기 λ" bind:value={() => k, (v) => go(v)} min={0} max={END} f={(v) => show(power(v))} ends={['벌점 없음', '아주 세게']} onchange={hold} />
		<Player {run} play="점점 세게" step={false} always />
		<Choice label="벌점을 매기는 법" bind:value={kind} options={[{ value: 'ridge', label: '릿지' }, { value: 'lasso', label: '라쏘' }]} onchange={hold} />
	{/snippet}

	{#snippet now()}
		{#if k === 0}
			<p>벌점이 없으면 다항회귀에서 본 9차 곡선 그대로입니다. x⁷에는 <b class="num">{man(wild[6])}</b>을 곱할 만큼 수가 커졌습니다.</p>
			<p>배운 날은 하루에 {rides(known)}만 틀리지만 처음 보는 날은 <b class="num">{rides(fresh)}</b>쯤 틀립니다.</p>
		{:else if zero === TERMS}
			<p>벌점이 너무 세서 아홉 항이 모두 0이 되었습니다. 기온이 몇 도이든 늘 <b class="num">{rides(f(10))}</b>라고 답합니다.</p>
		{:else}
			{#if kind === 'lasso'}
				<p>벌점 λ가 {show(lam)}입니다. {#if zero}아홉 항 가운데 <b class="num">{zero}개가 정확히 0</b>이고 {left.join(', ')}만 남았습니다.{:else}아직 0이 된 항이 없습니다.{/if}</p>
			{:else}
				<p>벌점 λ가 {show(lam)}입니다. 가장 큰 w가 {man(most)}에서 <b class="num">{man(Math.abs(w[big]))}</b>으로 줄었습니다. 0이 된 항은 없습니다.</p>
			{/if}
			{#if over}
				<p>벌점이 지나쳐 곡선이 평평해지고 있습니다. 배운 날에도 하루에 {rides(known)}쯤 틀리고, 처음 보는 날은 <b class="num">{rides(fresh)}</b>쯤 틀립니다.</p>
			{:else}
				<p>처음 보는 날은 하루에 <b class="num">{rides(fresh)}</b>쯤 틀립니다. {kind === 'lasso' && lam < 0.02 ? '벌점이 아주 약할 때는 항이 하나씩 빠지고 다시 들어오면서 점수가 들쭉날쭉합니다.' : fresh < SCORE[kind][0][1] - 50 ? `벌점이 없을 때보다 ${rides(SCORE[kind][0][1] - fresh)} 줄었습니다.` : '아직 벌점이 없을 때와 비슷합니다.'}</p>
			{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>9차 곡선은 기온 x를 거듭 곱한 x, x², …, x⁹ 아홉 항에 저마다 다른 수 w를 곱해 더한 것입니다. 배운 점에 바짝 붙으려고 크기가 100만을 넘는 w까지 생겼고, 그래서 곡선이 출렁였습니다. 이번에는 틀린 만큼에 w의 크기를 벌점으로 더하고, 둘을 합친 값이 가장 작은 곡선을 고릅니다.</p>
		<p>w를 <b>제곱해</b> 더하면 <b>릿지</b>, 부호를 떼고 <b>크기만</b> 더하면 <b>라쏘</b>입니다. 릿지는 w가 작아질수록 벌점도 거의 사라져서 작은 w를 남겨 둡니다. 라쏘는 아무리 작은 w에도 같은 세기로 벌점을 매겨서 끝내 0으로 만듭니다.</p>
		<p>항마다 크기가 다르면 벌점이 불공평해집니다. 그래서 아홉 항을 모두 평균 0, 표준편차 1로 맞춘 뒤에(표준화) 계산했고, 막대도 그 값입니다.</p>
	{/snippet}

	{#snippet formula()}
		{#if kind === 'ridge'}
			<Formula html={tex`\begin{aligned}&\err{\textstyle\sum\left(y_i-\hat y_i\right)^2}+\hand{\lambda}\,\textstyle\sum_{j=1}^{9}w_j^{2}\\[4pt]&=\err{\live{E}{0.00}}+\hand{\live{l}{0}}\times\live{P}{0}\end{aligned}`} live={{ E: fmt(misfit(data, w), 2), l: show(lam), P: penalty(kind, w) >= 100 ? int(penalty(kind, w)) : fmt(penalty(kind, w), 2) }} say="틀린 만큼을 제곱해 더한 값에, 람다 곱하기 w를 제곱해 더한 값을 더한 것">
				릿지가 가장 작게 만드는 값입니다. <span class="k-err">앞</span>은 배운 13일에서 틀린 만큼, 뒤는 w 아홉 개를 제곱해 더한 벌점입니다. <span class="k-hand">λ</span>(람다)가 벌점의 세기이고, 여기서는 1만 회를 1로 셉니다.
			</Formula>
		{:else}
			<Formula html={tex`\begin{aligned}&\err{\textstyle\sum\left(y_i-\hat y_i\right)^2}+\hand{\lambda}\,\textstyle\sum_{j=1}^{9}\left|w_j\right|\\[4pt]&=\err{\live{E}{0.00}}+\hand{\live{l}{0}}\times\live{P}{0}\end{aligned}`} live={{ E: fmt(misfit(data, w), 2), l: show(lam), P: penalty(kind, w) >= 100 ? int(penalty(kind, w)) : fmt(penalty(kind, w), 2) }} say="틀린 만큼을 제곱해 더한 값에, 람다 곱하기 w의 절댓값을 더한 것">
				라쏘가 가장 작게 만드는 값입니다. <span class="k-err">앞</span>은 배운 13일에서 틀린 만큼, 뒤는 w 아홉 개의 크기(절댓값)를 더한 벌점입니다. <span class="k-hand">λ</span>(람다)가 벌점의 세기이고, 여기서는 1만 회를 1로 셉니다.
			</Formula>
		{/if}
		<Formula html={tex`\text{릿지}\ \ w=\frac{a}{1+\hand{\lambda}}\qquad\text{라쏘}\ \ w=\max\left(0,\ a-\frac{\hand{\lambda}}{2}\right)`} say="항이 하나뿐일 때, 릿지의 w는 a 나누기 일 더하기 람다, 라쏘의 w는 a에서 람다의 절반을 뺀 값이고 0보다 작아지면 0">
			항이 하나뿐이고 벌점이 없을 때의 답이 a라면 이렇게 됩니다(a가 양수이고 항을 제곱해 더한 값이 1일 때). 릿지는 나누기라서 0에 가까워지기만 하고, 라쏘는 빼기라서 0에 닿습니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="항이 하나일 때 벌점의 세기에 따라 줄어드는 w" series={[{ name: '릿지', data: ONE.ridge, tone: kind === 'ridge' ? 'model' : 'ink3', dash: kind !== 'ridge' }, { name: '라쏘', data: ONE.lasso, tone: kind === 'lasso' ? 'model' : 'ink3', dash: kind !== 'lasso' }]} height={230} x={[0, 5]} y={[0, 1.05]} xlabel="벌점의 세기 λ" ylabel="항이 하나일 때의 w (a = 1)" />
		<p class="cap">라쏘는 λ가 2일 때 0에 닿아 그대로 머뭅니다. 릿지는 λ를 5까지 올려도 0.17이 남습니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>벌점을 얼마나 세게 할지는 스스로 정해 주지 않습니다. 여기서는 처음 보는 339일로 채점해서 알 수 있었지만, 보통은 교차 검증으로 고릅니다.</p>
		<p>라쏘가 0으로 만든 항을 쓸모없다고 읽으면 안 됩니다. 비슷한 항이 둘이면 하나만 남기기도 하고, 벌점이나 자료가 조금 바뀌면 남는 쪽도 바뀝니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1970년 호얼과 케너드가 최소제곱법의 답이 지나치게 커지고 흔들리는 문제를 줄이려고 릿지 회귀를 발표했습니다. 라쏘는 1996년 팁시라니가 이름을 붙여 널리 알렸는데, 같은 방법이 지구물리학에서 먼저 쓰이고 있었습니다.</p>
	{/snippet}
</Sim>

<style>
	.head { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; margin: 0 0 6px; font-size: 14px; line-height: 1.5; }
	.head span { color: var(--ink2); }
	.head b { font-size: 15px; white-space: nowrap; }
	.term { font-size: 14px; font-weight: 550; }
	.val { font-size: 12px; fill: var(--ink2); font-variant-numeric: tabular-nums; }
	.term.gone { fill: var(--ink3); text-decoration: line-through; }
	.val.gone { fill: var(--ink); font-size: 14px; font-weight: 700; }
	.tag { font-size: 13px; fill: var(--ink3); paint-order: stroke; stroke: var(--paper); stroke-width: 4px; }
	dl { margin: 8px 0 0; display: grid; gap: 0; }
	dl div { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; line-height: 1.45; }
	dt { font-size: 14px; color: var(--ink2); display: flex; align-items: center; gap: 7px; }
	dd { margin: 0; font-size: 19px; font-weight: 700; letter-spacing: -0.01em; }
	.f dd { color: var(--err-ink); }
	.k { width: 16px; height: 0; border-top: 3px solid var(--ink); }
	.f .k { border-color: var(--err); }
	.cap { margin: 10px 0 0; font-size: 15px; line-height: 1.65; color: var(--ink2); }
</style>
