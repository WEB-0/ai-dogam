<script lang="ts">
	import { Sim, Player, Slider, Choice, Chart, Formula, Runner, tex, fmt, pct, josa, std, rgba, alpha, type Scale } from '#kit';
	import Scatter from '../../worlds/penguins/Scatter.svelte';
	import Newcomer from '../../worlds/penguins/Newcomer.svelte';
	import { BILL, DEPTH, keep, paintRegions, PENGUINS, PENGUIN_SOURCE, SP_TONE, SPECIES, speciesLegend } from '../../worlds/penguins/penguins.ts';
	import { asker, birds, leaveOneOut, nearest, vote, type Weigh } from './algo.ts';

	const flock = birds(PENGUINS.map((p) => [p[1], p[2], p[0]] as const));
	/* 거리를 재는 세 가지 눈금. 그림은 그대로 두고 거리를 셈하는 단위만 바꾼다 */
	const UNITS = [
		{ value: 'mm', label: '둘 다 mm', short: 'mm', w: [1, 1] },
		{ value: 'cm', label: '두께만 cm', short: '두께만 cm', w: [1, 0.1] },
		{ value: 'std', label: '눈금 맞춤', short: '눈금 맞춤', w: [1 / std(flock.x), 1 / std(flock.y)] }
	] as const satisfies readonly { value: string; label: string; short: string; w: Weigh }[];
	type Unit = (typeof UNITS)[number]['value'];
	const weigh = (u: Unit): Weigh => UNITS.find((q) => q.value === u)!.w;
	/* 짝수 표는 비기기 쉬워서 홀수만 쓴다 */
	const LADDER = [1, 3, 5, 7, 9, 11, 15, 21, 31, 41, 61, 81, 101, 121, 151, 181, 211, 241, 271, 301, 341], LAST = LADDER.length - 1;
	const START = { at: 2, me: { x: 47.6, y: 21 } };

	let at = $state(START.at);
	let unit = $state<Unit>('mm');
	let me = $state.raw(START.me);
	const K = $derived(LADDER[at]);
	const w = $derived(weigh(unit));

	const run = new Runner({
		rate: 1.4,
		/* 재생하면 K = 1부터 끝까지, 한 단계씩 누르면 지금 자리에서 하나 더 */
		step() { at = run.playing && run.count === 0 ? 0 : Math.min(LAST, at + 1); return at < LAST; },
		reset() { at = START.at; me = START.me; unit = 'mm'; }
	});
	/** 손으로 K 를 바꾸면 언제든 다시 재생할 수 있게 둔다 */
	function hold() { run.pause(); run.count = 0; run.done = false; }
	function set(k: number, u: Unit = 'mm') { hold(); me = START.me; unit = u; at = LADDER.indexOf(k); }

	const near = $derived(nearest(flock, w, me.x, me.y, K));
	const ballot = $derived(vote(flock, near));
	const kind = $derived(ballot.win);
	const gap = (i: number) => Math.hypot(w[0] * (flock.x[i] - me.x), w[1] * (flock.y[i] - me.y));

	/* 한 마리씩 빼고 물어본 결과. 단위마다 한 번만 센다 */
	const memo = new Map<Unit, Int32Array>();
	const score = (u: Unit) => { let h = memo.get(u); if (!h) memo.set(u, (h = leaveOneOut(flock, weigh(u)))); return h; };
	const hits = $derived(score(unit)[K - 1]);
	const curve = (u: Unit) => Array.from(score(u), (h, i) => [Math.log2(i + 1), (100 * h) / flock.n] as const);

	const back = keep();
	function under(g: CanvasRenderingContext2D, s: Scale) {
		back(g, s, `${unit}${K}`, (q) => paintRegions(q, s, asker(flock, w, K), SP_TONE.map((t) => rgba(s.c[t], 0.17)), { line: rgba(s.c.model, 0.9), coarse: K <= 24 ? 8 : 16 }));
		g.save();
		g.beginPath(); g.rect(s.l, s.t, s.r - s.l, s.b - s.t); g.clip();
		const x = s.x(me.x), y = s.y(me.y), far = gap(near[near.length - 1]);
		g.strokeStyle = s.c.ink2; g.lineWidth = 1.2; g.setLineDash([4, 4]);
		g.beginPath(); g.ellipse(x, y, (far / w[0]) * s.ux + 6, (far / w[1]) * s.uy + 6, 0, 0, 7); g.stroke();
		g.setLineDash([]);
		g.strokeStyle = alpha(s.c.ink, K <= 41 ? 0.9 : 0.35); g.lineWidth = K <= 15 ? 1.8 : 1;
		g.beginPath(); for (const i of near) { g.moveTo(x, y); g.lineTo(s.x(flock.x[i]), s.y(flock.y[i])); } g.stroke();
		g.restore();
	}
	const first = $derived(near[0]);
	const even = $derived(SPECIES.filter((_, k) => ballot.count[k] === ballot.count[kind]));
	const said = $derived(josa(SPECIES[kind], '이라').slice(SPECIES[kind].length) + '고 답합니다.');
</script>

<Sim
	legend={[...speciesLegend(), { tone: 'hand', text: '새 펭귄 (끌어서 옮기기)', mark: 'ring' }, { tone: 'ink', text: '점선 안의 K마리에게 묻기', mark: 'dash' }, { tone: 'model', text: '답이 갈리는 경계', mark: 'line' }]}
	predict={{
		ask: '이웃을 1마리에서 341마리까지 늘려 가며 물어봅니다. 종을 맞히는 비율은 어떻게 될까요?',
		options: ['많이 물어볼수록 계속 오른다', '조금 오르다가 뚝 떨어진다', '처음부터 계속 떨어진다'],
		answer: 1,
		because: '한 마리에게만 물으면 94%, 세 마리에게 물으면 96%입니다. 그러다 341마리에게 물으면 44%로 떨어집니다. 멀리 있는 펭귄까지 부르면 얼마나 가까운지는 상관없이 수가 많은 종이 이깁니다.',
		check: '‘K 키우기’를 누르고 바탕색과 맞힌 비율이 어떻게 바뀌는지 보세요.'
	}}
	tries={[
		{ title: '가장 가까운 한 마리에게만 묻기', look: '턱끈이던 답이 아델리로 바뀝니다. 오른쪽 끝을 보면 턱끈 한 마리가 젠투의 땅을 쐐기처럼 파고들어 있습니다. 남다른 한 마리도 제 둘레의 답을 혼자 정합니다.', run: () => set(1) },
		{ title: '211마리에게 묻기', look: '같은 자리의 새 펭귄이 이번에는 젠투가 됩니다. 바탕에서 턱끈의 땅이 사라졌습니다. 턱끈은 모두 68마리뿐이라 표를 다 모아도 모자랍니다.', run: () => set(211) },
		{ title: '부리 두께만 cm로 적기', look: '점은 하나도 움직이지 않았는데 이웃이 위아래로 길게 늘어섭니다. 두께 차이가 10분의 1로 줄어 거리에 거의 들지 않기 때문입니다. 옆의 턱끈을 두고 한참 아래의 젠투에게 묻습니다.', run: () => set(5, 'cm') }
	]}
	data={PENGUIN_SOURCE}
>
	{#snippet intro()}
		<p>종을 아는 펭귄 342마리가 있는데 종을 모르는 새 펭귄이 왔습니다. 부리의 길이와 두께가 비슷할수록 그림에서 가까이 놓입니다. 가까운 차례로 몇 마리를 불러 종을 묻고, 가장 많이 나온 종을 답으로 삼습니다.</p>
	{/snippet}

	{#snippet stage()}
		<Scatter x={BILL} y={DEPTH} {under} maxHeight={384} label="펭귄의 부리 길이와 두께를 찍은 그림. 바탕색은 그 자리에 새 펭귄을 놓았을 때의 답">
			{#snippet children(s)}
				<Newcomer {s} x={me.x} y={me.y} {kind} onmove={(p) => (me = { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 })} />
			{/snippet}
		</Scatter>
		<div class="votes">
			<div class={['bar', { fine: K <= 41 }]} aria-hidden="true">
				{#each ballot.count as c, k (k)}{#if c}<span style:flex-grow={c} style:--n={c} style:--t="var(--{SP_TONE[k]})"></span>{/if}{/each}
			</div>
			<ul aria-label="투표 결과">
				{#each ballot.count as c, k (k)}<li class={{ win: k === kind }}>{SPECIES[k]} <span class="num">{c}</span>표</li>{/each}
			</ul>
		</div>
	{/snippet}

	{#snippet controls()}
		<Slider label="물어볼 이웃 수 K" bind:value={at} min={0} max={LAST} f={(v) => LADDER[v] + '마리'} ends={['가장 가까운 한 마리', '거의 모두']} onchange={hold} />
		<Player {run} play="K 키우기" step="조금 더" always />
		<Choice label="거리를 재는 눈금" bind:value={unit} options={UNITS.map(({ value, short }) => ({ value, label: short }))} />
	{/snippet}

	{#snippet now()}
		{#if at === LAST}
			<p>거의 모두에게 물었습니다. 새 펭귄을 어디에 놓아도 수가 가장 많은 <b>아델리</b>라고 답합니다.</p>
		{:else if K === 1}
			<p>가장 가까운 펭귄은 {SPECIES[kind]}입니다. 그 한 마리를 따라 새 펭귄의 종도 <b>{SPECIES[kind]}</b>{said}</p>
		{:else if ballot.tie}
			<p>{even.length > 2 ? '세 종이' : `${josa(even[0], '과')} ${josa(even[1], '이')}`} <b class="num">{ballot.count[kind]}</b>표씩 얻어 비겼습니다. 더 가까운 이웃이 있는 쪽을 골라 새 펭귄의 종을 <b>{SPECIES[kind]}</b>{said}</p>
		{:else}
			<p>가까운 {K}마리 가운데 {josa(SPECIES[kind], '이')} <b class="num">{ballot.count[kind]}</b>표로 가장 많습니다. 새 펭귄의 종을 <b>{SPECIES[kind]}</b>{said}</p>
		{/if}
		{#if unit === 'cm' && at < LAST}<p>두께가 1mm 달라도 0.1만큼만 멀다고 셉니다. 그래서 길이만 비슷하면 이웃이 됩니다.</p>{/if}
		{#if unit === 'std' && at < LAST}<p>길이와 두께의 차이를 저마다 흩어진 폭으로 나눈 뒤에 셉니다. 어느 한쪽이 거리를 혼자 정하지 못합니다.</p>{/if}
		<p>한 마리씩 빼 놓고 나머지에게 물으면 342마리 가운데 <b class="num">{hits}</b>마리({pct(hits / flock.n)})의 종을 맞힙니다.</p>
	{/snippet}

	{#snippet how()}
		<p>미리 배워 두는 것이 없습니다. 새 펭귄이 오면 342마리 모두와 거리를 재고, 가까운 차례로 줄을 세워 앞의 <b>K마리</b>를 부릅니다. 그 K마리의 종을 세어 가장 많은 쪽을 답합니다.</p>
		<p>바탕색은 평면의 모든 자리에 새 펭귄을 놓고 똑같이 물어본 결과입니다. 이웃이 적으면 남다른 한 마리에도 답이 뒤집혀 경계가 들쭉날쭉합니다. 이웃을 늘리면 경계가 매끈해집니다. 너무 늘리면 멀리 있는 펭귄까지 표를 던져 수가 많은 종으로 답이 쏠립니다.</p>
	{/snippet}

	{#snippet formula()}
		{#if unit === 'cm'}
			<Formula html={tex`\model{d}=\sqrt{(\hand{\live{x}{0}}-\live{a}{0})^2+(\hand{\live{y}{0}}-\live{b}{0})^2}=\model{\live{d}{0}}`} live={{ x: fmt(me.x, 1), y: fmt(me.y / 10, 2), a: fmt(flock.x[first], 1), b: fmt(flock.y[first] / 10, 2), d: fmt(gap(first)) }} say="거리 d는 부리 길이 차이의 제곱과 두께 차이의 제곱을 더해 제곱근을 씌운 값">
				<span class="k-hand">새 펭귄</span>과 가장 가까운 이웃 사이의 거리입니다. 앞은 길이(mm), 뒤는 두께(cm)입니다. 두께는 숫자가 작아서 차이가 나도 거리에 거의 보태지 않습니다.
			</Formula>
		{:else if unit === 'std'}
			<Formula html={tex`\model{d}=\sqrt{\left(\frac{\hand{\live{x}{0}}-\live{a}{0}}{\live{sx}{0}}\right)^{2}+\left(\frac{\hand{\live{y}{0}}-\live{b}{0}}{\live{sy}{0}}\right)^{2}}=\model{\live{d}{0}}`} live={{ x: fmt(me.x, 1), y: fmt(me.y, 1), a: fmt(flock.x[first], 1), b: fmt(flock.y[first], 1), sx: fmt(1 / w[0]), sy: fmt(1 / w[1]), d: fmt(gap(first)) }} say="차이를 저마다의 표준편차로 나눈 뒤 제곱해 더하고 제곱근을 씌운 거리">
				<span class="k-hand">새 펭귄</span>과 가장 가까운 이웃 사이의 거리입니다. 길이와 두께의 차이를 저마다 흩어진 폭(표준편차)으로 나누어, 두 특징이 거리에 비슷하게 들도록 했습니다.
			</Formula>
		{:else}
			<Formula html={tex`\model{d}=\sqrt{(\hand{\live{x}{0}}-\live{a}{0})^2+(\hand{\live{y}{0}}-\live{b}{0})^2}=\model{\live{d}{0}}`} live={{ x: fmt(me.x, 1), y: fmt(me.y, 1), a: fmt(flock.x[first], 1), b: fmt(flock.y[first], 1), d: fmt(gap(first)) }} say="거리 d는 부리 길이 차이의 제곱과 두께 차이의 제곱을 더해 제곱근을 씌운 값">
				<span class="k-hand">새 펭귄</span>과 가장 가까운 이웃 사이의 거리입니다. 앞은 부리 길이의 차이, 뒤는 두께의 차이입니다. 모눈종이에서 두 점 사이를 자로 재는 것과 같습니다. 그림은 가로 1mm와 세로 1mm를 다른 길이로 그려서 점선이 길쭉해 보입니다.
			</Formula>
		{/if}
		<Formula html={tex`\model{\hat y}=\argmax_{c}\ \sum_{i\in \model{N_K}}\mathbf{1}[\,y_i=c\,]`} say="답은 가까운 K마리 가운데 종 c가 몇 마리인지 세어 가장 많은 c">
			<span class="k-model">N<sub>K</sub></span>는 가까운 K마리이고, y<sub>i</sub>는 그 가운데 i번째 펭귄의 종입니다. 1[ ]은 안의 말이 맞으면 1, 틀리면 0이어서 모두 더하면 종이 c인 펭귄의 수가 됩니다. 이 수가 가장 큰 c가 답 <span class="k-model">ŷ</span>입니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="이웃 수 K에 따라 종을 맞힌 비율" height={270} y={[40, 108]} fx={(v) => String(Math.round(2 ** v))} fy={(v) => fmt(v, 0) + '%'} xlabel="이웃 수 K" ylabel="한 마리씩 빼고 맞힌 비율" vline={{ at: Math.log2(K), text: `K = ${K}` }}
			series={[...UNITS.filter((u) => u.value !== unit).map((u, i) => ({ name: u.label, data: curve(u.value), tone: i ? ('ink2' as const) : ('ink3' as const), dash: !i })), { name: UNITS.find((u) => u.value === unit)!.label, data: curve(unit), tone: 'model' as const }]} />
	{/snippet}

	{#snippet limit()}
		<p>여기서처럼 하면 물어볼 때마다 모든 펭귄과 거리를 다시 재야 합니다. 백만 마리라면 백만 번입니다. 특징이 아주 많아지면 모두 비슷하게 멀어지기 쉬워, 누가 가까운 이웃인지 가려내기 어렵습니다.</p>
		<p>거리를 어떤 눈금으로 재느냐도 사람이 정합니다. 단위 하나에 답이 바뀌므로 보통은 특징마다 눈금을 맞춘 뒤에 씁니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1951년 버클리의 통계학자 에벌린 픽스와 조지프 호지스가 미국 공군 항공의학교에 낸 보고서에서 가까운 이웃을 보고 분류하는 규칙을 처음 내놓았습니다. 자료가 어떤 모양으로 퍼져 있는지 몰라도 쓸 수 있는 방법을 찾던 연구였습니다. 1967년에는 토머스 커버와 피터 하트가, 자료가 아주 많으면 가장 가까운 하나만 보아도 틀릴 확률이 가장 좋은 방법의 두 배를 넘지 않음을 증명했습니다.</p>
	{/snippet}
</Sim>

<style>
	.votes { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 20px; margin: 10px 12px 0 46px; }
	.bar { display: flex; flex: 1 1 240px; height: 18px; gap: 2px; }
	.bar span { flex-basis: 0; min-width: 2px; background: var(--t); }
	/* 표가 몇 장 안 될 때는 한 표씩 금을 그어 보인다 */
	.fine span { background: repeating-linear-gradient(to right, var(--t) 0 calc(100% / var(--n) - 1.5px), var(--paper) calc(100% / var(--n) - 1.5px) calc(100% / var(--n))); }
	.votes ul { display: flex; justify-content: space-between; gap: 14px; width: 17.5em; list-style: none; margin: 0; padding: 0; font-size: 15px; line-height: 1.5; color: var(--ink2); white-space: nowrap; }
	.win { color: var(--ink); font-weight: 650; }
	@media (max-width: 560px) { .votes { margin-inline: 0; } }
</style>
