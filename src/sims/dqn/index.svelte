<script lang="ts">
	import { untrack } from 'svelte';
	import { Sim, Player, Slider, Choice, Btn, Bars, Formula, M, tex, itex, fmt, int, rgb, theme, type Tone } from '#kit';
	import Plane from '../../worlds/cartpole/Plane.svelte';
	import Pole from '../../worlds/cartpole/Pole.svelte';
	import Rounds from '../../worlds/cartpole/Rounds.svelte';
	import { DEG, TIP, type State } from '../../worlds/cartpole/physics';
	import { mine, Ride } from '../../worlds/cartpole/ride.svelte';
	import { Lesson, recent, Tape } from '../../worlds/cartpole/tape.svelte';
	import { cell, crashes, Dqn, force, GAMMA, Grid, KEEPS, LEFT, learned, RIGHT, scores, SPAN, WIDE, type NetShot } from './algo';
	import { CARTS, COPIED, LAST, MEMORY, TABLE } from './measured';

	/* 설정마다 수레 40대의 평균과 가장 비슷하게 배우는 축에 드는 씨앗(tools/train/pole_dqn.mts) */
	const HOME = 7, TOTAL = 150, FULL = KEEPS.length - 1;
	let level = $state(FULL), cells = $state(24);
	let who = $state<'me' | 'net' | 'grid'>('me');

	/* 한 번 배운 것은 테이프에 남겨 두고 다시 쓴다 */
	const nets = new Map<number, Tape<NetShot>>(), grids = new Map<number, Tape<Float32Array>>();
	function netTape(k: number) { let t = nets.get(k); if (!t) nets.set(k, (t = new Tape(new Dqn(HOME, { keep: KEEPS[k] }), TOTAL))); return t; }
	function gridTape(c: number) { let t = grids.get(c); if (!t) grids.set(c, (t = new Tape(new Grid(HOME, c), TOTAL))); return t; }
	const net = $derived(netTape(level)), grid = $derived(gridTape(cells)), full = $derived(netTape(FULL));
	/* 느린 기기에서는 밀린 차례가 한 화면에 몰려 화면이 더 늦어진다. 한 화면에 두 차례까지만 셈한다 */
	let frame: CSSNumberish | null = null, turn = 0;
	const lesson = new Lesson(() => {
		const all = level === FULL ? [net, grid] : [net, grid, full], now = document.timeline.currentTime;
		turn = now === frame ? turn + 1 : 1; frame = now;
		return turn < 3 ? all : all.map((t) => ({ get ready() { return t.ready; }, work(ms: number, until?: number) { if (ms === Infinity) t.work(ms, until); } }));
	}, TOTAL, () => { if (who === 'me') drive('net'); });
	const run = lesson.run, n = $derived(lesson.n), shot = $derived(net.at[n]), table = $derived(grid.at[n]);

	const right = (s: State) => {
		const u = s[2] / TIP, v = s[3] / WIDE;
		if (who === 'grid') { const c = cell(cells, u, v); return table[c + RIGHT] > table[c + LEFT] ? RIGHT : LEFT; }
		const [l, r] = scores(shot.p, u, v);
		return r > l ? RIGHT : LEFT;
	};
	const ride = new Ride((s) => force(right(s)));
	$effect(() => { void [n, level, cells, who]; untrack(ride.forget); });
	function drive(w: typeof who) { who = w; if (w === 'me') ride.me(); else ride.auto(); }
	function remember(k: number, goal = TOTAL) { level = k; lesson.rush(goal); if (who !== 'net') drive('net'); }
	/* 표를 새로 나누면 지금 보고 있는 판까지 다시 배운다. 금방 끝나지 않으면 화면을 멈추지 않도록 나누어 셈한다 */
	function split(c: number) { const t = gridTape(c), to = run.playing ? TOTAL : n, late = (t.work(60, n), t.ready < n); cells = c; if (late) lesson.rush(to); }
	function slice(c: number) { level = FULL; cells = c; lesson.rush(); drive('grid'); }

	/* 어느 쪽이 얼마나 나은지를 색으로: 왼쪽이면 파랑, 오른쪽이면 자홍. 30점 넘게 차이 나면 가장 진하다 */
	const hue = $derived([rgb(theme.c.model), rgb(theme.c.err)] as const);
	const tint = (d: number) => { const [r, g, b] = hue[d > 0 ? 0 : 1]; return [r, g, b, 235 * Math.min(1, Math.abs(d) / 30) ** 0.5] as const; };
	const paintNet = $derived((u: number, v: number) => { const [l, r] = scores(shot.p, u, v); return tint(l - r); });
	const blank = (c: number) => table[c] === 0.5 && table[c + 1] === 0.5;
	const paintGrid = $derived((u: number, v: number) => { const c = cell(cells, u, v); return blank(c) ? null : tint(100 * (table[c] - table[c + 1])); });
	const filled = $derived.by(() => { let k = 0; for (let c = 0; c < table.length; c += 2) if (!blank(c)) k++; return k; });

	/* 글에 쓰는 숫자 */
	const outNet = $derived(net.out.slice(0, n)), outGrid = $derived(grid.out.slice(0, n));
	const aNet = $derived(recent(net.out, n)), aGrid = $derived(recent(grid.out, n)), since = $derived(learned(outNet)), sinceGrid = $derived(learned(outGrid)), fell = $derived(crashes(outNet));
	/* k 판부터 내리 2초도 못 버틴 판 수 */
	const rut = (k: number) => { let m = 0; while (outNet[k - 1 + m] < 2) m++; return m; };
	const span = (k: number) => `${int(KEEPS[k])}걸음 (${SPAN[k]})`;
	const lean = $derived(ride.calm[2] * DEG), spin = $derived(ride.calm[3] * DEG);
	const now2 = $derived(scores(shot.p, ride.calm[2] / TIP, ride.calm[3] / WIDE));
	/* 기억에서 마지막으로 뽑아 배운 걸음 */
	const one = $derived.by(() => {
		const [u, v, u2, v2, r, a, end] = shot.step, best = Math.max(...scores(shot.aim, u2, v2)), had = scores(shot.p, u, v)[a], want = 100 * r + (end ? 0 : GAMMA * best);
		return { end: end > 0, r: 100 * r, best, had, want };
	});
	const GOAL = tex`\begin{aligned}&\good{y}=r+\gamma\max_b Q_{\bar\theta}(s',b)\\&\good{\live{y}{0.0}}=\live{p}{0.0}+0.97\times\live{m}{0.0}\end{aligned}`;
	const num = (v: number, d = 1) => (v < 0 ? `(${fmt(v, d)})` : fmt(v, d));
</script>

{#snippet map(name: string, tone: Tone, note: string, kind: 'net' | 'grid')}
	<div>
		<h3><i style:background="var(--{tone})"></i>{name} <small>{note}</small></h3>
		{#if kind === 'grid'}<Plane label="{cells}×{cells}칸 점수표. 파란색은 왼쪽, 자홍색은 오른쪽으로 미는 점수가 큰 칸" paint={paintGrid} {cells} {ride} on={who === 'grid'} />
		{:else}<Plane label="신경망이 그린 점수. 파란색은 왼쪽, 자홍색은 오른쪽으로 미는 점수가 큰 자리" paint={paintNet} dots={shot.dots} {ride} on={who === 'net'} />{/if}
	</div>
{/snippet}

<Sim
	legend={[
		{ tone: 'model', text: '왼쪽으로 밀 자리', mark: 'area' }, { tone: 'err', text: '오른쪽으로 밀 자리', mark: 'area' }, { tone: 'ink', text: '지금 막대' }, { tone: 'ink2', text: '신경망이 기억하는 걸음', mark: 'square' }, { tone: 'rule2', text: '점수가 없는 칸 (빗금)', mark: 'area' }
	]}
	predict={{
		ask: '신경망이 방금 겪은 3초만 기억하고, 그 경험만 되풀이해 배웁니다. 막대를 버티는 시간은 어떻게 될까요?',
		options: ['새 경험만 배우니 더 빨리 는다', '느리지만 꾸준히 는다', '잘 버티다가도 갑자기 못 버틴다'],
		answer: 2,
		because: `3초치 기억에서는 막대가 한 번 넘어진 일이 큰 몫을 차지합니다. 신경망은 온 지도가 같은 가중치를 나누어 쓰므로, 그 몇 걸음에 맞추는 사이에 다른 자리의 점수까지 바뀝니다. 수레 ${CARTS}대 가운데 ${MEMORY[0].crashed}대가 이렇게 잘 세우던 법을 잊었습니다.`,
		check: '‘기억해 둘 지난 경험’을 맨 왼쪽으로 옮기고 그래프를 보세요.'
	}}
	change={{ from: 'q-learning', text: '칸마다 적던 점수를 이제 신경망이 내놓습니다. 지난 걸음을 모아 두고 섞어서 배우는 것도 새로 더했습니다.' }}
	tries={[
		{ title: '방금 겪은 3초만 기억하기', look: '61판에 다섯 판을 내리 10초 버티고, 그 뒤로도 거의 모든 판을 버팁니다. 그러다 121판부터 여덟 판을 내리 1초도 못 버팁니다. 점선은 5분치를 기억한 신경망입니다.', run: () => remember(0) },
		{ title: '무너진 때의 지도 보기', look: '124판을 배운 때입니다. 신경망 지도의 오른쪽이 파란색, 왼쪽이 자홍색입니다. 막대가 기우는 쪽의 반대로 밀어서 더 빨리 넘어뜨립니다. 주황 점을 119판으로 옮기면 두 색이 제자리에 있습니다.', run: () => remember(0, 124) },
		{ title: '점수표를 40×40칸으로 나누기', look: '150판을 배워도 1,600칸 가운데 883칸에만 점수가 있습니다. 점수표는 끝내 다섯 판을 내리 버티지 못하는데, 신경망은 59판에 해냈습니다.', run: () => slice(40) },
		{ title: '점수표를 12×12칸으로 나누기', look: '점수표는 49판, 신경망은 59판에 처음으로 다섯 판을 내리 10초 버팁니다. 칸이 144개뿐이면 금방 다 가 보므로 배우는 빠르기는 신경망에 뒤지지 않습니다.', run: () => slice(12) }
	]}
	pre="기억의 양에 따른 막대그래프와 글에 적은 수레 {CARTS}대의 결과"
>
	{#snippet intro()}
		<p>수레를 좌우로 밀어 막대가 넘어지지 않게 받쳐야 합니다. Q-러닝의 로봇은 칸에서 칸으로 걸었지만 막대의 기울기에는 칸이 없습니다. 2.1도와 2.2도 사이에도 값이 끝없이 많습니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="desk">
			<div>
				<div class="who" role="group" aria-label="수레를 미는 쪽">
					<span aria-hidden="true">미는 쪽</span>
					<Btn on={who === 'me'} onclick={() => drive('me')}>나</Btn>
					<Btn on={who === 'net'} onclick={() => drive('net')}>신경망</Btn>
					<Btn on={who === 'grid'} onclick={() => drive('grid')}>점수표</Btn>
					{#if who !== 'me'}<button type="button" class="hold" onclick={ride.run.toggle}>{ride.run.playing ? '멈추기' : '움직이기'}</button>{/if}
				</div>
				<Pole {ride} label="수레 위에 막대가 서 있는 그림" who={who === 'grid' ? '점수표' : '신경망'} height={286} />
			</div>
			<div class="maps">
				{@render map('점수표', 'c4', `${int(cells * cells)}칸 가운데 ${int(filled)}칸`, 'grid')}
				{@render map('신경망', 'c2', `${int(shot.held)}걸음 기억`, 'net')}
				<div class="cut"><span aria-hidden="true">점수표를 나눈 칸</span><Choice label="점수표를 나눈 칸" hideLabel value={cells} options={[4, 12, 24, 40].map((c) => ({ value: c, label: `${c}×${c}` }))} onchange={split} /></div>
			</div>
		</div>
		<Rounds {lesson} label="배운 판이 늘 때 신경망과 점수표가 막대를 버틴 시간" lines={[
			{ name: `신경망, 기억 ${span(level)}`, tone: 'c2', out: net.out, mark: true },
			...(level < FULL && full.out.length ? [{ name: `신경망, 기억 ${span(FULL)}`, tone: 'c2' as const, out: full.out, dash: true }] : []),
			{ name: `점수표, ${cells}×${cells}칸`, tone: 'c4', out: grid.out }
		]} />
	{/snippet}

	{#snippet controls()}
		<Player {run} play="학습시키기" step="한 판" />
		<Slider label="기억해 둘 지난 경험" bind:value={level} min={0} max={FULL} f={span} ends={['방금 겪은 일만', '넉넉히']} onchange={() => remember(level)} />
	{/snippet}

	{#snippet now()}
		{#if n === 0 && who === 'me'}
			{#if !mine.best}<p>막대가 {lean < 0 ? '왼쪽' : '오른쪽'}으로 조금 기울어 있습니다. 밀어 주지 않으면 1초도 안 되어 넘어집니다.</p>
			{:else}<p>{ride.down ? `이번에는 ${fmt(ride.time, 1)}초를 버텼습니다. ` : ''}가장 오래 버틴 기록은 <b class="num">{fmt(mine.best, 1)}초</b>입니다.</p>{/if}
			<p>지도 두 장의 검은 점이 지금 막대입니다. 막대가 기울면 점이 옆으로, 기우는 빠르기가 바뀌면 위아래로 움직입니다.</p>
			{#if mine.best}<p>‘학습시키기’를 누르면 신경망과 점수표가 같은 일을 배웁니다.</p>{/if}
		{:else}
			<p><b>{n}판을 배웠습니다.</b> 최근 {Math.min(n, 10)}판에서 신경망은 평균 <b class="num">{fmt(aNet, 1)}초</b>, 점수표는 <b class="num">{fmt(aGrid, 1)}초</b>를 버텼습니다.</p>
			{#if !since}<p>신경망은 아직 막대를 세우는 법을 배우지 못했습니다.{aNet < 2 ? ' 기억에 담긴 것도 거의 넘어진 경험입니다.' : ''}</p>
			{:else if fell.length}<p>신경망은 {since}판에 처음으로 다섯 판을 내리 10초 버텼습니다. 그런데 <b class="num">{fell.map((k) => `${k}판부터 ${rut(k)}판`).join(', ')}</b>을 내리 2초도 못 버텼습니다.</p>
			{:else if since === n}<p>신경망은 방금 처음으로 다섯 판을 내리 10초 버텼습니다.</p>
			{:else if outNet[n - 1] < 2}<p>신경망은 {since}판에 처음으로 다섯 판을 내리 10초 버텼는데, 방금 판은 <b class="num">{fmt(outNet[n - 1], 1)}초</b> 만에 넘어졌습니다.</p>
			{:else}<p>신경망은 {since}판에 처음으로 다섯 판을 내리 10초 버텼고, 그 뒤로 무너지지 않았습니다.</p>{/if}
			{#if ride.hits && who !== 'me'}<p>막대를 {ride.hits}번 툭 쳤는데 {ride.lost === 0 ? `${ride.hits > 1 ? '모두 ' : ''}다시 세웠습니다` : ride.lost === ride.hits ? `${ride.hits > 1 ? '번번이 ' : ''}넘어졌습니다` : `${ride.lost}번은 넘어졌습니다`}.</p>
			{:else if who === 'me' && mine.best}<p>내가 가장 오래 버틴 기록은 <b class="num">{fmt(mine.best, 1)}초</b>입니다.</p>
			{:else}<p>점수표는 {#if filled === 0}아직 비어 있습니다.{:else if filled === cells * cells}{int(filled)}칸에 모두 점수가 있습니다.{:else}{int(cells * cells)}칸 가운데 <b class="num">{int(filled)}</b>칸에만 점수가 있습니다.{/if}{sinceGrid ? ` ${sinceGrid}판에 처음으로 다섯 판을 내리 10초 버텼습니다.` : ''}</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>막대의 모습은 기울기와 기우는 빠르기, 두 숫자입니다. 점수표는 지도를 칸으로 잘라 칸마다 왼쪽과 오른쪽 점수를 적습니다. 칸이 크면 다른 모습이 한 칸에 섞이고, 잘면 그 많은 칸을 다 가 봐야 합니다. <b>DQN</b>은 표 대신 신경망에 두 숫자를 넣어 두 점수를 얻습니다. 안 가 본 자리의 점수도 이어서 어림합니다.</p>
		<p>대신 한 자리의 점수를 고치면 다른 자리도 움직입니다. 방금 겪은 일만 배우면 앞서 맞춰 둔 점수가 틀어집니다. 그래서 지난 걸음을 모아 두고 서른두 개씩 아무렇게나 뽑아 배웁니다. 이것이 <b>경험 재생</b>입니다.</p>
		<p>목표 점수는 잠깐 멈춰 둔 사본이 냅니다. 배우는 신경망이 내면 점수를 고칠 때마다 목표도 움직이기 때문입니다. 이 작은 문제에서는 사본이 없어도 비슷하게 배웁니다. 수레 {CARTS}대가 처음으로 다섯 판을 내리 버틴 때는 사본이 있으나 없으나 평균 {fmt(COPIED.without.first, 0)}판이었습니다.</p>
	{/snippet}

	{#snippet formula()}
		<div class="fit">
			<Formula html={tex`\model{Q_\theta}\bigl(\live{a}{0.0}^\circ,\ \live{w}{0}^\circ\text{/초}\bigr)=\bigl(\text{왼쪽}\ \model{\live{l}{50.0}},\ \text{오른쪽}\ \model{\live{r}{50.0}}\bigr)`} live={{ a: fmt(lean, 1), w: fmt(spin, 0), l: fmt(now2[0], 1), r: fmt(now2[1], 1) }} say="큐 세타에 기울기와 빠르기를 넣으면 왼쪽 점수와 오른쪽 점수가 나온다">
				지금 막대의 기울기와 빠르기를 넣었을 때 신경망이 내놓는 점수입니다. {who === 'net' ? '점수가 큰 쪽으로 밉니다.' : ''} <M t={itex`\model{\theta}`} />는 신경망 속 숫자(가중치) 82개입니다. {cells}×{cells}칸 점수표에는 숫자 {int(2 * cells * cells)}개를 적어야 합니다.
			</Formula>
			<Formula html={shot.held ? GOAL : tex`\good{y}=r+\gamma\max_b Q_{\bar\theta}(s',b)`} live={{ y: fmt(one.want, 1), p: fmt(one.r, 1), m: one.end ? '0' : num(one.best) }} say="목표 와이는, 받은 점수 알 더하기, 감마 곱하기 사본이 어림한 다음 모습의 가장 큰 점수">
				{shot.held ? '기억에서 마지막으로 뽑은 걸음의' : '기억에서 뽑은 걸음 하나의'} <span class="k-good">목표</span> <M t={itex`\good{y}`} />입니다.{shot.held ? '' : ' ‘학습시키기’를 누르면 숫자가 들어갑니다.'} <M t={itex`r`} />은 그 걸음에 받은 점수로, 막대가 똑바로 설수록 크고 3점까지 받습니다. {#if one.end}이 걸음에서 막대가 넘어졌으므로 앞으로 받을 점수는 0입니다.{:else}max는 다음 모습 <M t={itex`s'`} />에서 왼쪽과 오른쪽(<M t={itex`b`} />)의 점수 가운데 큰 것이고, 사본 <M t={itex`\bar\theta`} />가 냅니다.{/if} <M t={itex`\gamma`} />는 먼 점수를 깎는 할인율 0.97입니다.
			</Formula>
			<Formula html={tex`L(\model{\theta})=\frac{1}{32}\sum_{i=1}^{32}\bigl(\good{y_i}-\model{Q_\theta(s_i,a_i)}\bigr)^2`} say="틀린 정도 엘은, 뽑은 서른두 걸음마다 목표에서 신경망의 점수를 뺀 값을 제곱해 평균한 것">
				<M t={itex`s_i`} />는 뽑은 걸음의 막대 모습, <M t={itex`a_i`} />는 그때 민 쪽입니다. 서른두 걸음의 빗나간 만큼을 제곱해 평균한 값이 틀린 정도(손실)입니다. 이 값이 줄어드는 쪽으로 <M t={itex`\model{\theta}`} />를 조금씩 고칩니다.{shot.held ? ` 위의 걸음에서는 ${num(one.want)} − ${num(one.had)} = ${fmt(one.want - one.had, 1)}점이 빗나갔습니다.` : ''}
			</Formula>
		</div>
	{/snippet}

	{#snippet graph()}
		<div class="bars">
			<h3>기억의 양과 무너진 수레</h3>
			<Bars label="기억의 양에 따라 배운 것이 무너진 수레의 수" labelWidth="5.4em" max={CARTS} f={(v) => `${v}대`} picked={level} onpick={(i) => remember(i)} items={MEMORY.map((m, i) => ({ label: SPAN[i], value: m.crashed, tone: 'c2' as const, note: `마지막 ${LAST}판 평균 ${fmt(m.last, 1)}초` }))} />
			<p>기억의 양마다 수레 {CARTS}대를 {TOTAL}판씩 가르쳐 센 것입니다. ‘무너짐’은 다섯 판을 내리 10초 버틴 뒤에 세 판을 내리 2초도 못 버틴 것입니다. 그래프의 막대를 누르면 그 양으로 다시 배웁니다.</p>
		</div>
	{/snippet}

	{#snippet limit()}
		<p>숫자가 둘뿐인 이 지도는 표로도 풀립니다. 12×12칸 점수표로 배운 수레 {CARTS}대가 마지막 {LAST}판에서 평균 {fmt(TABLE[1].last, 1)}초를 버텼습니다. 신경망이 꼭 있어야 하는 것은 숫자가 많을 때입니다. 수레의 자리와 빠르기까지 넷을 12칸씩 나누면 20,736칸이 되고, 게임 화면은 점 하나하나가 숫자라서 표를 만들 수 없습니다.</p>
		<p>여기서는 길에 끝이 없다고 치고, 2초에 한 번쯤 바람이 막대를 흔들게 하고, 한 판을 10초에서 끊었습니다. 점수표도 지난 걸음을 되풀이해 배웁니다. 그림은 실제의 절반 빠르기로 움직입니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2013년 12월 딥마인드의 므니흐와 동료들이 발표했습니다. 화면의 점만 보고 게임하는 법을 배우게 하려고 합성곱 신경망을 Q-러닝으로 학습시켰고, 아타리 게임 일곱 개로 시험했습니다. 목표 점수를 내는 사본은 2015년 네이처에 실은 논문에서 더했습니다.</p>
		<p>막대 세우기는 1983년 바토, 서튼, 앤더슨이 논문에서 풀어 보인 문제입니다. 수레와 막대의 무게, 미는 힘, 넘어진 것으로 치는 12도까지 그 논문의 값을 그대로 썼습니다.</p>
	{/snippet}
</Sim>

<style>
	.desk { display: grid; gap: 18px 24px; margin-bottom: 14px; }
	.desk > div { min-width: 0; }
	.who { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 8px; }
	.hold { margin-left: auto; min-height: 44px; padding: 0 2px; border: 0; background: none; font-size: 14px; color: var(--ink2); text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
	.maps { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
	h3 { font-family: var(--sans); font-weight: 650; font-size: 17px; line-height: 1.4; margin: 0 0 6px; }
	.who span, .cut span { font-size: 15px; font-weight: 550; }
	.who span { margin-right: 4px; }
	.cut { grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; }
	.maps h3 { display: flex; flex-wrap: wrap; align-items: center; gap: 0 7px; }
	h3 i { width: 14px; height: 4px; border-radius: 2px; flex: none; }
	h3 small { font-size: 14px; font-weight: 500; color: var(--ink2); letter-spacing: 0; }
	.bars h3 { font-size: 15px; font-weight: 600; }
	.bars p { margin: 10px 0 0; font-size: 14px; line-height: 1.6; color: var(--ink2); }
	/* 숫자를 넣은 식이 길어져도 휴대전화에서 쪽 전체가 넓어지지 않고 식만 옆으로 밀리게 */
	.fit { contain: inline-size; }
	@media (max-width: 679px) { .maps h3 small { flex-basis: 100%; } }
	@media (min-width: 680px) { .desk { grid-template-columns: minmax(0, 0.74fr) minmax(0, 1fr); } }
</style>
