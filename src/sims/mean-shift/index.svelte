<script lang="ts">
	import { Sim, Plot, Handle, Chart, Player, Slider, Formula, M, Runner, tex, itex, fmt, josa, mark, alpha, theme, contours, paintField, rgba, clamp, GROUP, MARKS, type Scale } from '#kit';
	import { lawn, paths } from '../../worlds/clusters/park';
	import { average, crowd, settle, walk, type Pt } from './algo';

	const CROWD = { lawn: lawn(367), paths: paths(59) };
	const HOME: Pt = [83, 68];
	const uid = $props.id();
	let place = $state<'lawn' | 'paths'>('lawn');
	let r = $state(25);
	let start = $state.raw<Pt>(HOME);
	let t = $state(-1); // 몇 걸음째인지. −1 이면 다 걸은 결과를 보이는 중

	const pts = $derived(CROWD[place].pts);
	const all = $derived(settle(pts, r));
	/* 여러 사람이 닿은 곳부터 색을 준다. 혼자뿐인 곳은 −1 */
	const hue = $derived.by(() => { let c = 0; return all.peaks.map((p) => (p.who > 1 ? c++ : -1)); });
	const alone = $derived(all.peaks.filter((p) => p.who === 1).length);
	const most = $derived(Math.max(...all.peaks.map((p) => p.who)));
	/* 멈춘 곳까지 0.5 m 안으로 들어온 첫 걸음. 그 뒤로는 눈에 보이게 움직이지 않는다 */
	const arrive = (p: Pt[]) => { const e = p[p.length - 1]; return p.findIndex((q) => Math.hypot(q[0] - e[0], q[1] - e[1]) < 0.5); };
	const hit = $derived(all.paths.map(arrive));
	const longest = $derived(Math.max(...hit, 1));
	const mine = $derived(walk(pts, start, r));
	const steps = $derived(arrive(mine));
	const on = (p: Pt[], k: number, h: number) => (k >= h ? p[p.length - 1] : p[k]);
	const here = $derived(t < 0 ? start : on(mine, t, steps));
	const inside = $derived(average(pts, here, r));
	const rest = $derived(t < 0 ? 0 : hit.filter((h) => h <= t).length);
	const trail = $derived(t < 0 || t >= steps ? [...mine.slice(0, steps), mine[mine.length - 1]] : mine.slice(0, t + 1));
	const last = $derived(mine[mine.length - 1]);

	const sweep = $derived(Array.from({ length: 25 }, (_, i) => { const h = 8 + 3 * i; return [h, settle(pts, h).peaks.length] as const; }));

	const run = new Runner({
		rate: 2.5,
		step() { t = t < 0 ? 1 : t + 1; return t < Math.max(longest, steps); },
		reset() { t = -1; }
	});
	/** 걷기를 멈추고, 다 걸은 결과를 보이는 상태로 */
	function free() { run.pause(); run.count = 0; run.done = false; t = -1; }
	function go(where: 'lawn' | 'paths', h: number, from: Pt = HOME) { free(); place = where; r = h; start = from; }

	function draw(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, R = clamp(1.25 * s.ux, 3.2, 5.4), still = t < 0 || run.done;
		const peak = Math.max(...all.peaks.map((p) => crowd(pts, p.at[0], p.at[1], r))), f = (x: number, y: number) => crowd(pts, x, y, r), shade = rgba(c.model, 1);
		paintField(g, s, (x, y) => [shade[0], shade[1], shade[2], (theme.dark ? 64 : 44) * (f(x, y) / peak)], 6, true);
		contours(g, s, f, [0.12, 0.28, 0.44, 0.6, 0.76, 0.92].map((v) => v * peak), alpha(c.model, 0.34), 1, 6);
		const tone = (i: number) => { const h = hue[all.to[i]]; return h < 0 ? c.ink3 : c[GROUP[h % 5]]; };
		g.lineWidth = 1.3; g.lineJoin = 'round';
		all.paths.forEach((p, i) => {
			const k = still ? hit[i] : Math.min(t, hit[i]), done = still || t >= hit[i];
			g.strokeStyle = alpha(done ? tone(i) : c.ink3, 0.62); g.beginPath(); g.moveTo(s.x(p[0][0]), s.y(p[0][1]));
			for (let j = 1; j < k; j++) g.lineTo(s.x(p[j][0]), s.y(p[j][1]));
			const e = on(p, k, hit[i]); g.lineTo(s.x(e[0]), s.y(e[1])); g.stroke();
		});
		pts.forEach((p, i) => {
			const h = hue[all.to[i]], X = s.x(p[0]), Y = s.y(p[1]);
			if (still) return mark(g, X, Y, R, tone(i), c.paper, h < 0 ? 'dot' : MARKS[h % 6]);
			mark(g, X, Y, R * 0.42, c.ink3);
		});
		if (!still) all.paths.forEach((p, i) => { const h = hue[all.to[i]], done = t >= hit[i], e = on(p, t, hit[i]); mark(g, s.x(e[0]), s.y(e[1]), R, done ? tone(i) : c.ink3, c.paper, !done || h < 0 ? 'dot' : MARKS[h % 6]); });
	}
</script>

<Sim
	legend={[{ tone: 'c1', text: '같은 곳에 닿은 사람' }, { tone: 'c1', text: '걸어간 길', mark: 'line' }, { tone: 'model', text: '붐비는 정도', mark: 'area' }, ...(t >= 0 && !run.done ? [{ tone: 'ink3', text: '아직 걷는 사람' }] as const : [{ tone: 'ink', text: '모인 곳과 사람 수', mark: 'ring' }, ...(alone ? [{ tone: 'ink3', text: '혼자 남은 사람' }] as const : [])] as const), { tone: 'hand', text: '출발점(끌어서 옮기기)과 보는 범위', mark: 'ring' }]}
	predict={{
		ask: '무리 수를 정해 주지 않았는데 네 무리가 나왔습니다. 보는 범위를 25 m에서 50 m로 넓히면 몇 무리가 될까요?',
		options: ['그대로 네 무리. 사람들이 선 자리는 그대로이니까', '네 무리보다 적어진다', '네 무리보다 많아진다'],
		answer: 1,
		because: '두 무리가 됩니다. 범위가 넓으면 원 하나에 이웃한 두 모임이 함께 들어와서, 작은 모임에서 출발한 사람도 큰 모임 쪽으로 끌려갑니다. 사람들은 그대로인데 무리 수가 달라졌으니, 무리 수를 정한 것은 보는 범위입니다.',
		check: '보는 범위 슬라이더를 50까지 올려 보세요.'
	}}
	change={{ from: 'k-means', text: '중심을 몇 개 놓을지 정하지 않습니다. 사람마다 붐비는 쪽으로 걸어가게 하고, 모이는 곳을 중심으로 삼습니다.' }}
	tries={[
		{ title: '범위를 두 배로 넓히기', look: '네 무리가 두 무리로 줄었습니다. 이웃한 두 모임 사람들이 더 큰 모임 쪽으로 치우친 한곳에 모입니다.', run: () => go('lawn', 50) },
		{ title: '범위를 절반으로 줄이기', look: '아홉 무리로 늘었습니다. 외따로 있던 네 사람은 원 안에 자기뿐이라 제자리에 멈춰 저 혼자 한 무리가 되었습니다.', run: () => go('lawn', 12) },
		{ title: '80 m까지 내다보기', look: '모두 한곳에 모였습니다. 그런데 멈춘 자리에는 정작 아무도 서 있지 않습니다. 너무 멀리까지 평균을 내면 붐비는 모임이 아니라 모임들 사이의 빈 곳에 닿습니다.', run: () => go('lawn', 80) },
		{ title: '굽은 산책로에 써 보기', look: 'DBSCAN이 두 무리로 묶었던 사람들입니다. 길을 따라 붐비는 곳이 여러 군데라 산책로가 토막 났습니다.', run: () => go('paths', 25, [66, 44]) }
	]}
	data="공원 사람들의 자리는 설명하려고 만든 것입니다"
>
	{#snippet intro()}
		<p>공원 잔디밭 여기저기에 사람들이 모여 있습니다. 몇 군데에 모였는지, 어디가 가장 붐비는지는 모릅니다. 그래서 저마다 둘레에 보이는 사람들만 보고 한 걸음씩 옮겨 가게 했습니다.</p>
	{/snippet}

	{#snippet stage()}
		<Plot x={[2, 188]} y={[-10, 105]} square axes={false} aspect={1.78} maxHeight={450} {draw} label="공원 잔디밭에 있는 사람들을 위에서 본 그림. 저마다 붐비는 곳으로 걸어간 길이 이어져 있다">
			{#snippet children(s)}
				{#each all.peaks as p, k (k)}
					{#if hue[k] >= 0 && (t < 0 || run.done)}
						<circle class="peak" cx={s.x(p.at[0])} cy={s.y(p.at[1])} r="8" style:fill="var(--{GROUP[hue[k] % 5]})" />
					{/if}
				{/each}
				<clipPath id="{uid}-map"><rect x={s.l} y={s.t} width={s.r - s.l} height={s.b - s.t} /></clipPath>
				<circle class="reach" clip-path="url(#{uid}-map)" cx={s.x(here[0])} cy={s.y(here[1])} r={r * s.ux} style:fill-opacity={Math.min(0.08, 1.6 / r)} />
				<polyline class="way" points={trail.map((q) => `${s.x(q[0]).toFixed(1)},${s.y(q[1]).toFixed(1)}`).join(' ')} />
				{#each trail.slice(1) as q, i (i)}<circle class="foot" cx={s.x(q[0])} cy={s.y(q[1])} r="3.5" />{/each}
				{#if t < 0}<circle class="goal" cx={s.x(last[0])} cy={s.y(last[1])} r="13" />{:else}<circle class="foot now" cx={s.x(here[0])} cy={s.y(here[1])} r="7" />{/if}
				{#each all.peaks as p, k (k)}{#if p.who >= 10 && (t < 0 || run.done)}<text class="count" x={s.x(p.at[0])} y={s.y(p.at[1]) - 18} text-anchor="middle">{p.who}명</text>{/if}{/each}
				<Handle {s} x={start[0]} y={start[1]} label="출발점" bx={[4, 186]} by={[-6, 101]} onmove={(p) => { free(); start = [p.x, p.y]; }} />
				<path class="bar" d="M{s.r - 14 - 20 * s.ux} {s.b - 12}v5h{20 * s.ux}v-5" /><text class="unit" x={s.r - 14 - 10 * s.ux} y={s.b - 16} text-anchor="middle">20 m</text>
			{/snippet}
		</Plot>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="모두 걷기" step="한 걸음" />
		<Slider label="보는 범위" bind:value={r} min={8} max={80} step={1} f={(v) => v + ' m'} ends={['가까운 곳만', '멀리까지']} onchange={free} />
	{/snippet}

	{#snippet now()}
		{#if t >= 0 && !run.done}
			<p><b class="num">{t}</b>걸음째입니다. {pts.length}명 가운데 <b class="num">{rest}</b>명이 붐비는 곳에 닿아 멈췄습니다.</p>
			{#if !inside.n}<p>주황 원 안에는 아무도 없어서 원이 움직이지 않습니다.</p>{:else if t >= steps}<p>주황 원은 평균 자리가 원 한가운데와 같아져 더 움직이지 않습니다.</p>{:else}<p>주황 원 안에는 {inside.n}명이 있고, 이들의 평균 자리는 {fmt(Math.hypot(inside.at[0] - here[0], inside.at[1] - here[1]), 1)} m 떨어져 있습니다. 다음 걸음에 그리로 옮깁니다.</p>{/if}
		{:else}
			{#if all.peaks.length > 1}
				<p>보는 범위가 {r} m이면 {pts.length}명이 <b class="num">{all.peaks.length}</b>곳에 모입니다. {alone ? `그 가운데 ${alone}곳에는 한 사람뿐입니다.` : `가장 많이 모인 곳에는 ${most}명이 닿았습니다.`}</p>
			{:else}
				<p>보는 범위가 {r} m이면 {pts.length}명이 <b>모두 한곳</b>에 모입니다.</p>
			{/if}
			{#if !inside.n}<p>출발점의 원 안에 아무도 없어서 주황 점은 움직이지 않습니다.</p>{:else if steps < 1}<p>주황 점은 이미 붐비는 곳에 있어서 거의 움직이지 않습니다.</p>{:else}<p>주황 점은 <b class="num">{steps}</b>걸음 만에 멈췄습니다. 붐비는 정도가 {fmt(crowd(pts, start[0], start[1], r), 1)}에서 {josa(fmt(crowd(pts, last[0], last[1], r), 1), '으로')} 커졌습니다.</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>어떤 자리에 원을 놓고 그 안에 있는 사람들의 평균 자리를 구합니다. 이때 원 한가운데에 가까운 사람을 더 크게 칩니다. 평균은 사람이 많은 쪽으로 쏠리므로, <b>원을 평균 자리로 옮기면</b> 조금 더 붐비는 곳에 가게 됩니다. 이 일을 되풀이하면 평균 자리가 원 한가운데와 같아지는 곳에서 멈춥니다.</p>
		<p>이제 모든 사람의 자리에서 저마다 출발하게 하고, 같은 곳에 닿은 사람끼리 한 무리로 묶습니다. 붐비는 정도를 산의 높이로 여기면, 저마다 자기가 선 비탈을 올라 봉우리에 닿는 셈입니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\hand{x}\ \leftarrow\ \model{\frac{\sum_p w_p\,p}{\sum_p w_p}}\,,\qquad w_p=1-\frac{\lVert p-\hand{x}\rVert^2}{\hand{r}^2}`} say="엑스를, 원 안에 있는 사람들의 자리 피에 더블유를 곱해 더하고 더블유의 합으로 나눈 값으로 바꾼다. 더블유는 1 빼기 거리의 제곱 나누기 알의 제곱">
			<span class="k-hand">주황 원의 한가운데 x</span>를 원 안에 있는 사람들의 <span class="k-model">평균 자리</span>로 옮깁니다. <M t={itex`w_p`} />는 사람 <M t={itex`p`} />를 얼마나 크게 칠지입니다. 한가운데에 있으면 1이고, 멀어져 <span class="k-hand">보는 범위 r</span>에 가까워질수록 0으로 줄어듭니다. 원 밖에 있는 사람은 세지 않습니다.
		</Formula>
		<Formula html={tex`f(\hand{x})=\sum_{p} w_p^{\,2}=\model{\live{f}{0.0}}`} live={{ f: fmt(crowd(pts, here[0], here[1], r), 1) }} say="에프 엑스는 원 안에 있는 사람마다 더블유를 제곱해 더한 값">
			원 안에 있는 사람마다 <M t={itex`w_p`} />를 제곱해 더한 붐비는 정도이고, 파란 등고선이 이 값을 그린 것입니다. 평균 자리로 옮길 때마다 커지거나 그대로입니다. 주황 점은 {fmt(crowd(pts, start[0], start[1], r), 1)}인 곳에서 출발해 {fmt(crowd(pts, last[0], last[1], r), 1)}인 곳에 닿습니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="보는 범위에 따라 달라지는 무리 수" series={[{ name: '무리 수', data: sweep, tone: 'model' }]} zero height={270} xlabel="보는 범위 (m)" ylabel="무리 수" x={[8, 80]} vline={{ at: r, text: `지금 ${r} m` }} />
	{/snippet}

	{#snippet limit()}
		<p>무리 수를 저절로 알아내는 것처럼 보이지만, 보는 범위를 정하는 일이 곧 무리 수를 정하는 일입니다. 어느 범위가 알맞은지는 알려 주지 않습니다.</p>
		<p>외딴 사람을 따로 골라내지도 않습니다. 가까운 모임에 끌려가거나 저 혼자 한 무리가 됩니다. 원 안의 사람을 모두 똑같이 치는 방법도 있습니다. 그러면 누가 원 둘레에 새로 걸릴 때마다 평균 자리가 갑자기 뛰어서, 여기서는 가까운 사람을 더 크게 쳤습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1975년 후쿠나가 게이노스케와 래리 호스테틀러가 냈습니다. 자료가 어느 쪽으로 더 빽빽해지는지 계산해 패턴을 가려내는 데 쓰려는 방법이었습니다. 한동안 잊혔다가 1995년 이쭝 청이 더 넓은 경우에 쓸 수 있게 다듬으면서 다시 알려졌습니다. 2002년에는 도린 코마니추와 피터 미어가 사진을 비슷한 부분끼리 나누는 데 썼습니다.</p>
	{/snippet}
</Sim>

<style>
	.reach { fill: var(--hand); stroke: var(--hand); stroke-width: 2.5; pointer-events: none; }
	.way { fill: none; stroke: var(--hand); stroke-width: 3; stroke-linejoin: round; pointer-events: none; }
	.foot { fill: var(--hand); stroke: var(--paper); stroke-width: 1.5; pointer-events: none; }
	.goal { fill: none; stroke: var(--hand); stroke-width: 3; pointer-events: none; }
	.peak { stroke: var(--ink); stroke-width: 2.5; pointer-events: none; }
	.count { font-size: 14px; font-weight: 650; fill: var(--ink); paint-order: stroke; stroke: var(--paper); stroke-width: 4px; pointer-events: none; }
	.bar { fill: none; stroke: var(--ink3); stroke-width: 1.5; }
	.unit { font-size: 13px; fill: var(--ink3); }
</style>
