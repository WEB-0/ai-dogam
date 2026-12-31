<script lang="ts">
	import { Sim, Plot, Handle, Chart, Player, Slider, Toggle, Formula, M, Runner, tex, itex, fmt, mark, alpha, theme, paintField, rgba, clamp, GROUP, MARKS, type Scale } from '#kit';
	import { meetups, paths } from '../../worlds/clusters/park';
	import { kmeans } from '../../worlds/clusters/kmeans';
	import { LONE, UNSEEN, begin, copy, dbscan, hues, look, more, neighbours, type Spread } from './algo';

	const CROWD = { paths: paths(59), meetups: meetups(2) };
	let place = $state<'paths' | 'meetups'>('paths');
	let radius = $state(11);
	let need = $state(4);
	let mode = $state<'spread' | 'means'>('spread');
	let run1 = $state.raw<Spread | null>(null); // 처음부터 한 명씩 둘러보는 중

	const pts = $derived(CROWD[place].pts);
	const from = $derived(CROWD[place].from);
	const n = $derived(pts.length);
	/* 위쪽 산책로의 왼쪽 끝에 있는 사람 */
	const tip = (() => { const { pts: p, from: f } = CROWD.paths; let b = -1; p.forEach((q, i) => { if (f[i] === 0 && q[0] < 45 && (b < 0 || q[1] < p[b][1])) b = i; }); return b; })();
	let sel = $state(tip);

	const near = $derived(neighbours(pts, radius));
	const order = $derived([sel, ...pts.map((_, i) => i).filter((i) => i !== sel)]);
	const end = $derived(dbscan(near, need, order));
	const hue = $derived(hues(end, near, need));
	const view = $derived(run1 ?? end);
	const lone = $derived(view.label.filter((g) => g === LONE).length);
	const at = $derived(run1 ? run1.now : sel);
	const dense = $derived(near[at].length >= need);
	/* 무리에 들었지만 거기서 더 번지지 않은(아직 차례를 기다리거나 둘레가 빽빽하지 않은) 사람이 있는지. 그림에서 속이 비어 있다 */
	const hollow = $derived.by(() => { const wait = new Set(run1?.wait); return view.label.some((g, i) => g >= 0 && (near[i].length < need || wait.has(i))); });

	/* K-평균: 색은 원래 산책로와 가장 많이 겹치는 차례로 */
	const K = $derived(place === 'paths' ? 2 : 3);
	const means = $derived.by(() => {
		const m = kmeans(pts, K, 20), tone = new Array<number>(K).fill(-1);
		const c = m.centers.flatMap((_, k) => Array.from({ length: K }, (_, f) => ({ k, f, n: from.filter((v, i) => v === f && m.group[i] === k).length }))).sort((a, b) => b.n - a.n);
		for (const { k, f } of c) if (tone[k] < 0 && !tone.includes(f)) tone[k] = f;
		return { ...m, tone };
	});
	const crossed = $derived([0, 1].map((f) => from.filter((v, i) => v === f && means.tone[means.group[i]] !== f).length));

	/* 반지름을 바꿀 때 무리 수가 어떻게 달라지는지 */
	const sweep = $derived(Array.from({ length: 43 }, (_, i) => { const r = 3 + i / 2; return [r, dbscan(neighbours(pts, r), need).groups] as const; }));

	const run = new Runner({
		rate: 14,
		step() { mode = 'spread'; const s = run1 ? copy(run1) : begin(n); look(s, near, need, order); run1 = s; return more(s); },
		reset() { run1 = null; }
	});
	/** 진행을 멈추고, 다 끝난 결과를 보이는 상태로 */
	function free() { run.pause(); run.count = 0; run.done = false; run1 = null; }
	function setRadius(r: number) { free(); mode = 'spread'; radius = Math.round(clamp(r, 3, 24) * 2) / 2; }
	function choose(p: { x: number; y: number }) { let b = 0; pts.forEach((q, i) => { if (Math.hypot(q[0] - p.x, q[1] - p.y) < Math.hypot(pts[b][0] - p.x, pts[b][1] - p.y)) b = i; }); free(); mode = 'spread'; sel = b; }
	function go(where: 'paths' | 'meetups', r: number, m = 4) { free(); place = where; radius = r; need = m; mode = 'spread'; sel = where === 'paths' ? tip : 0; }
	/* 두 산책로가 처음 붙는 반지름으로 맞추고, 양쪽을 이어 준 사람을 고른다 */
	function bridge() {
		go('paths', 11);
		while (end.groups > 1) radius += 0.5;
		sel = from.findIndex((f, i) => f < 0 && near[i].length >= need && [0, 1].every((path) => near[i].some((q) => from[q] === path && near[q].length >= need)));
	}

	function draw(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, R = clamp(1.25 * s.ux, 3.4, 5.6), X = (i: number) => s.x(pts[i][0]), Y = (i: number) => s.y(pts[i][1]);
		if (mode === 'means') {
			const tint = means.tone.map((t) => rgba(c[GROUP[t]], theme.dark ? 0.2 : 0.13));
			paintField(g, s, (x, y) => { let b = 0, bd = Infinity; means.centers.forEach((q, k) => { const d = (q[0] - x) ** 2 + (q[1] - y) ** 2; if (d < bd) { bd = d; b = k; } }); return tint[b]; }, 2);
			pts.forEach((_, i) => { const t = means.tone[means.group[i]]; mark(g, X(i), Y(i), R, c[GROUP[t]], c.paper, MARKS[t]); });
			return;
		}
		const { label, by, groups } = view, wait = new Set(run1?.wait), full = (i: number) => near[i].length >= need && !wait.has(i);
		/* 빽빽한 사람마다 반지름만큼 칠한다. 칠한 곳에 있으면 그 무리에 든다 */
		for (let k = 0; k < groups; k++) {
			g.beginPath();
			label.forEach((v, i) => { if (v === k && full(i)) { g.moveTo(X(i) + radius * s.ux, Y(i)); g.arc(X(i), Y(i), radius * s.ux, 0, 7); } });
			g.fillStyle = alpha(c[GROUP[hue[k] % 5]], theme.dark ? 0.2 : 0.13); g.fill();
		}
		g.lineWidth = 1.5; g.lineCap = 'round';
		by.forEach((p, i) => { if (p < 0) return; g.strokeStyle = c[GROUP[hue[label[i]] % 5]]; g.beginPath(); g.moveTo(X(p), Y(p)); g.lineTo(X(i), Y(i)); g.stroke(); });
		if (run1) { g.strokeStyle = c.ink; g.lineWidth = 2.5; g.beginPath(); for (const i of run1.got) { g.moveTo(X(run1.now), Y(run1.now)); g.lineTo(X(i), Y(i)); } g.stroke(); }
		label.forEach((v, i) => {
			if (v === UNSEEN) return mark(g, X(i), Y(i), R, c.ink3, c.paper);
			if (v === LONE) { mark(g, X(i), Y(i), R, c.ink3, c.paper); return mark(g, X(i), Y(i), R * 0.55, c.paper); }
			const h = hue[v]; mark(g, X(i), Y(i), R, c[GROUP[h % 5]], c.paper, MARKS[h % 6]);
			if (!full(i)) mark(g, X(i), Y(i), R * 0.48, c.paper, undefined, MARKS[h % 6]);
		});
	}
	const m1 = (v: number) => fmt(v, v % 1 ? 1 : 0);
</script>

<Sim
	legend={mode === 'means'
		? [{ tone: 'c1', text: '한 무리' }, { tone: 'c2', text: '다른 무리', mark: 'tri' }, { tone: 'ink', text: '무리의 중심', mark: 'ring' }]
		: [{ tone: 'c1', text: '무리에 든 사람' }, ...(hollow ? [{ tone: 'c1' as const, text: '거기서 더 번지지 않은 사람', mark: 'ring' as const }] : []), { tone: 'c1', text: '번져 나간 길', mark: 'line' }, { tone: 'ink3', text: '외톨이', mark: 'ring' }, ...(run1 && !run.done ? [{ tone: 'ink3' as const, text: '아직 안 본 사람' }] : []), { tone: 'hand', text: run1 ? '이웃으로 치는 반지름' : '이웃으로 치는 반지름 (끌어서 바꿀 수 있음)', mark: 'ring' }]}
	predict={{
		ask: '지금은 반지름 11 m에서 두 무리입니다. 반지름을 절반쯤인 6 m로 줄이면 몇 무리가 될까요?',
		options: ['그대로 두 무리', '서너 무리', '열 무리가 넘는다'],
		answer: 2,
		because: '사람 사이가 반지름보다 벌어졌거나 둘레에 자기까지 4명이 안 되는 곳마다 번지기가 멈춥니다. 그래서 길게 이어지던 두 무리가 14토막으로 끊깁니다. 무리 수를 정하지 않아도 되는 대신 반지름을 잘 정해야 합니다.',
		check: '반지름 슬라이더를 6까지 내려 보세요.'
	}}
	change={{ from: 'k-means', text: '중심까지의 거리 대신, 가까운 이웃끼리 이어지는지를 봅니다. 무리 수 대신 반지름을 정합니다.' }}
	tries={[
		{ title: '반지름을 6 m로 줄이기', look: '두 산책로가 토막토막 끊어져 14무리가 되었습니다. 이웃이 모자라 외톨이가 된 사람도 늘었습니다.', run: () => go('paths', 6) },
		{ title: '두 무리가 붙는 순간', look: '반지름이 17.5 m가 되자, 외따로 있던 한 사람의 둘레에 위쪽 산책로 사람과 아래쪽 산책로 사람이 함께 들어왔습니다. 이 한 사람을 거쳐 두 무리가 통째로 하나가 됩니다.', run: bridge },
		{ title: 'K-평균으로 나누기', look: '같은 사람들을 곧은 선으로 갈랐습니다. 산책로마다 끝부분이 잘려 다른 무리로 넘어갔고, 외따로 있는 사람도 모두 어느 한쪽에 들었습니다.', run: () => { go('paths', 11); mode = 'means'; } },
		{ title: '빽빽함이 다른 세 모임', look: '왼쪽의 촘촘한 두 모임은 나뉘었는데 오른쪽 사람들은 모두 외톨이입니다. 오른쪽이 한 무리로 묶일 때까지 반지름을 키우면 그 전에 왼쪽 둘이 하나로 붙어 버립니다. 여기서는 K-평균이 셋을 제대로 나눕니다.', run: () => go('meetups', 7) }
	]}
	data="공원 사람들의 자리는 설명하려고 만든 것입니다"
>
	{#snippet intro()}
		<p>공원을 위에서 내려다보니 사람들이 굽은 산책로 둘을 따라 늘어서 있습니다. 외따로 있는 사람도 있습니다. 중심까지의 거리로 나누는 K-평균은 이렇게 휜 무리의 끝을 잘라 다른 무리에 붙여 버립니다.</p>
	{/snippet}

	{#snippet stage()}
		<Plot x={[2, 188]} y={[-10, 105]} square axes={false} aspect={1.78} maxHeight={450} {draw} onpress={choose} cursor="pointer" label="공원에 있는 사람들을 위에서 본 그림. 같은 무리는 같은 색으로 칠해져 있다">
			{#snippet children(s)}
				{#if mode === 'means'}
					{#each means.centers as q, k (k)}<circle class="center" cx={s.x(q[0])} cy={s.y(q[1])} r="10" style:fill="var(--{GROUP[means.tone[k]]})" />{/each}
				{:else}
					<circle class="reach" cx={s.x(pts[at][0])} cy={s.y(pts[at][1])} r={radius * s.ux} />
					{#if !run1}
						{const side = $derived(pts[sel][0] + radius > s.xd[1] - 22 ? -1 : 1)}
						<circle class="picked" cx={s.x(pts[sel][0])} cy={s.y(pts[sel][1])} r="9" />
						<Handle {s} x={pts[sel][0] + side * radius} y={pts[sel][1]} axis="x" label="이웃으로 치는 반지름" text="{m1(radius)} m" onmove={(p) => setRadius(Math.abs(p.x - pts[sel][0]))} />
					{/if}
				{/if}
				<path class="bar" d="M{s.r - 14 - 20 * s.ux} {s.b - 12}v5h{20 * s.ux}v-5" /><text class="unit" x={s.r - 14 - 10 * s.ux} y={s.b - 16} text-anchor="middle">20 m</text>
			{/snippet}
		</Plot>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="번지기" step="한 명 보기" />
		<Slider label="이웃으로 치는 반지름" value={radius} min={3} max={24} step={0.5} f={(v) => m1(v) + ' m'} onchange={setRadius} />
		<Slider label="빽빽하다고 볼 기준" value={need} min={2} max={10} f={(v) => v + '명'} onchange={(v) => { free(); mode = 'spread'; need = v; }} />
		<div class="means"><Toggle label="K-평균으로 나누어 보기 ({K}무리)" checked={mode === 'means'} onchange={(v) => { free(); mode = v ? 'means' : 'spread'; }} /></div>
	{/snippet}

	{#snippet now()}
		{#if mode === 'means'}
			<p>K-평균은 점을 가까운 중심에 붙여서 무리가 곧은 선으로 갈립니다.</p>
			{#if place === 'meetups'}<p>모임마다 중심이 하나씩 놓여 {crossed.some(Boolean) ? '거의 ' : ''}세 모임 그대로 나뉘었습니다. 무리가 셋이라는 것은 미리 알려 주었습니다.</p>{:else}<p>위쪽 산책로에서 <b class="num">{crossed[0]}</b>명, 아래쪽 산책로에서 <b class="num">{crossed[1]}</b>명이 다른 무리로 넘어갔습니다. 외따로 있는 {from.filter((f) => f < 0).length}명도 모두 어느 한쪽에 들었습니다.</p>{/if}
		{:else if run1 && !run.done}
			{#if dense}
				<p>이 사람 둘레 {m1(radius)} m 안에는 자기까지 <b class="num">{near[at].length}</b>명이 있습니다. {need}명 이상이라 이웃을 모두 같은 무리에 넣습니다. {run1.got.length ? `새로 들어온 사람은 ${run1.got.length}명입니다.` : '모두 이미 들어와 있었습니다.'}</p>
			{:else if run1.label[at] === LONE}
				<p>이 사람 둘레에는 {#if near[at].length > 1}자기까지 <b class="num">{near[at].length}</b>명뿐입니다.{:else}아무도 없습니다.{/if} {need}명이 안 되어 외톨이로 적어 둡니다.</p>
			{:else}
				<p>이 사람은 무리에 들었지만 둘레에 자기까지 <b class="num">{near[at].length}</b>명뿐입니다. 여기서는 더 번지지 않습니다.</p>
			{/if}
			<p>{run1.wait.length ? `둘러볼 차례를 기다리는 사람이 ${run1.wait.length}명 있습니다.` : '더 번질 곳이 없습니다. 아직 보지 않은 사람에게서 새로 시작합니다.'}</p>
		{:else}
			<p>{run1 ? `${n}명을 모두 둘러보았습니다.` : `반지름이 ${m1(radius)} m이면`} {#if view.groups}{#if view.groups > 1}<b class="num">{view.groups}</b>무리가 되고{:else}<b>한 무리</b>로 이어지고{/if}, {lone ? `${lone}명은 어느 무리에도 들지 않습니다.` : '남는 사람은 없습니다.'}{:else}빽빽한 곳이 없어 모두 외톨이입니다.{/if}</p>
			{#if !run1}<p>주황 원 안에는 {#if near[sel].length > 1}자기까지 <b class="num">{near[sel].length}</b>명이 있습니다.{:else}자기 혼자뿐입니다.{/if} {dense ? `${need}명 이상이라 여기서 번져 나갑니다.` : `${need}명이 안 되어 여기서는 번지지 않습니다.`}</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>한 사람을 골라 반지름 안에 자기까지 몇 명이 있는지 셉니다. 정해 둔 기준을 채우면 빽빽한 곳으로 보고, 그 이웃을 모두 같은 무리에 넣습니다. 새로 들어온 사람도 차례로 자기 둘레를 세고, 거기도 빽빽하면 이웃을 또 넣습니다. 무리는 이렇게 <b>빽빽한 곳을 따라 번지므로</b> 모양이 휘어 있어도 끝까지 이어집니다.</p>
		<p>더 넣을 사람이 없으면 그 무리는 끝나고, 아직 보지 않은 사람에게서 새로 시작합니다. 끝까지 어느 무리에도 닿지 않은 사람은 외톨이로 남깁니다. 반지름을 6 m로 줄이면 무리의 색인데 속이 빈 점이 여럿 생깁니다. 이웃 덕분에 무리에 들었지만 자기 둘레는 빽빽하지 않아 더 번지지 못한 사람입니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`N(p)=\{\,q\ :\ \lVert p-q\rVert\le\hand{r}\,\}`} say="엔 피는 점 피에서 거리 알 안에 있는 모든 점 큐">
			고른 사람 <M t={itex`p`} />에게서 거리가 <span class="k-hand">반지름 r</span> 안에 있는 사람 <M t={itex`q`} />를 모두 모은 것입니다. 그림에서는 주황 원 안에 있는 사람들이고, 자기도 들어갑니다.
		</Formula>
		<Formula html={tex`|N(p)|=\model{\live{a}{4}}\ \ \live{rel}{\ge}\ \ \hand{\live{m}{4}}`} live={{ a: near[at].length, rel: dense ? '≥' : '<', m: need }} say="이웃의 수를 기준과 견준 식">
			이웃을 센 <span class="k-model">수</span>가 <span class="k-hand">기준</span>을 채우면 빽빽한 곳입니다. {dense ? '지금 주황 원은 기준을 채워서 여기서 번져 나갑니다.' : '지금 주황 원은 기준에 모자라서 여기서는 번지지 않습니다.'}
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="반지름에 따라 달라지는 무리 수" series={[{ name: '무리 수', data: sweep, tone: 'model' }]} zero height={250} xlabel="이웃으로 치는 반지름 (m)" ylabel="무리 수" x={[3, 24]} vline={{ at: radius, text: `지금 ${m1(radius)} m` }} />
	{/snippet}

	{#snippet limit()}
		<p>무리 수를 묻지 않는다고 아무것도 정하지 않는 것은 아닙니다. 두 산책로에서 기준을 4명으로 두면 반지름이 8 m에서 17 m 사이일 때는 늘 두 무리지만, 7.5 m면 다섯 무리가 되고 17.5 m면 하나로 붙습니다. 알맞은 반지름과 기준은 사람이 찾아야 합니다.</p>
		<p>그 반지름을 모든 곳에 똑같이 씁니다. 촘촘한 무리와 성긴 무리가 섞여 있으면 둘 다 잘 묶는 반지름이 없을 수 있습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1996년 뮌헨 대학교의 마르틴 에스터, 한스페터 크리겔, 외르크 잔더, 쉬샤오웨이가 발표했습니다. 지도 위의 위치처럼 공간에 놓인 많은 자료에서 모양이 제멋대로인 무리를 찾으려는 방법이었습니다. DBSCAN은 ‘잡음이 섞인 공간 자료를 빽빽한 정도로 묶기’라는 영어 이름의 머리글자이고, 잡음은 여기서 말한 외톨이입니다. 이 논문은 2014년에 데이터 마이닝 학회(SIGKDD)가 오래 쓰인 연구에 주는 상을 받았습니다.</p>
	{/snippet}
</Sim>

<style>
	.means { margin-block: -6px; }
	.reach { fill: var(--hand); fill-opacity: 0.08; stroke: var(--hand); stroke-width: 2.5; pointer-events: none; }
	.picked { fill: none; stroke: var(--hand); stroke-width: 2.5; pointer-events: none; }
	.center { stroke: var(--ink); stroke-width: 3; }
	.bar { fill: none; stroke: var(--ink3); stroke-width: 1.5; }
	.unit { font-size: 13px; fill: var(--ink3); }
</style>
