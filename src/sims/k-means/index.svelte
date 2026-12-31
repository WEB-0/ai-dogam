<script lang="ts">
	import { Sim, Plot, Handle, Chart, Player, Slider, Toggle, Btn, Formula, M, Runner, tex, itex, rng, fmt, josa, mean, std, mark, paintField, rgba, GROUP, MARKS, type Scale } from '#kit';
	import { PENGUINS, PENGUIN_SOURCE, SPECIES } from '#data/penguins.ts';
	import { attach, relocate, spread, type Pt } from './algo';

	/* 날개 길이와 부리 길이는 눈금이 달라서, 둘 다 평균 0·표준편차 1로 맞춘 뒤 거리를 잰다 */
	const wing = PENGUINS.map((p) => p[3]), bill = PENGUINS.map((p) => p[1]);
	const mx = mean(wing), sx = std(wing), my = mean(bill), sy = std(bill);
	const pts: Pt[] = PENGUINS.map((p) => [(p[3] - mx) / sx, (p[1] - my) / sy]);
	const toMm = (c: Pt): Pt => [c[0] * sx + mx, c[1] * sy + my];
	const fromMm = (x: number, y: number): Pt => [(x - mx) / sx, (y - my) / sy];

	let seed = 4;
	const scatter = (k: number): Pt[] => { const r = rng(seed); return Array.from({ length: k }, () => { const p = r.pick(pts); return [p[0] + r.normal(0, 0.15), p[1] + r.normal(0, 0.15)] as Pt; }); };

	let k = $state(3);
	let centers = $state.raw<Pt[]>(scatter(3));
	let group = $state.raw<number[] | null>(null);
	let trail = $state.raw<Pt[][]>([]);
	let J = $state.raw<number[]>([]);
	let phase = $state<'attach' | 'move'>('attach');
	let moved = $state(0);
	let shift = $state(0);
	let species = $state(false);

	function clear() { group = null; trail = []; J = []; phase = 'attach'; moved = 0; }
	const run = new Runner({
		rate: 1.6,
		step() {
			if (phase === 'attach') {
				const next = attach(pts, centers);
				moved = group ? next.filter((g, i) => g !== group![i]).length : pts.length;
				group = next;
				J = [...J, spread(pts, next, centers)];
				phase = 'move';
				return moved > 0;
			}
			const next = relocate(pts, group!, centers);
			shift = Math.max(...next.map((c, i) => Math.hypot(c[0] - centers[i][0], c[1] - centers[i][1])));
			trail = [...trail, centers];
			centers = next;
			J = [...J, spread(pts, group!, next)];
			phase = 'attach';
		},
		reset() { clear(); centers = scatter(k); }
	});
	function again(n = k) { seed++; k = n; run.reset(); }
	function drag(i: number, p: { x: number; y: number }) { run.pause(); run.count = 0; run.done = false; clear(); centers = centers.map((c, j) => (j === i ? fromMm(p.x, p.y) : c)); }

	const round = $derived(Math.ceil(J.length / 2));
	const match = $derived.by(() => {
		if (!group) return 0;
		const t = Array.from({ length: k }, () => [0, 0, 0]);
		group.forEach((g, i) => t[g][PENGUINS[i][0]]++);
		return t.reduce((s, r) => s + Math.max(...r), 0);
	});

	function draw(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c;
		if (group) {
			const tint = centers.map((_, i) => rgba(c[GROUP[i]], 0.1));
			paintField(g, s, (x, y) => { const [u, v] = fromMm(x, y); let b = 0, bd = Infinity; centers.forEach((q, i) => { const d = (q[0] - u) ** 2 + (q[1] - v) ** 2; if (d < bd) { bd = d; b = i; } }); return tint[b]; });
		}
		PENGUINS.forEach((p, i) => mark(g, s.x(p[3]), s.y(p[1]), 4, group ? c[GROUP[group[i]]] : c.ink3, c.paper, species ? MARKS[p[0]] : 'dot'));
		g.lineWidth = 2; g.lineJoin = 'round';
		centers.forEach((q, i) => {
			if (!trail.length) return;
			g.strokeStyle = c.ink; g.beginPath();
			[...trail.map((t) => t[i]), q].forEach((t, j) => { const [x, y] = toMm(t); if (j) g.lineTo(s.x(x), s.y(y)); else g.moveTo(s.x(x), s.y(y)); });
			g.stroke();
		});
	}
</script>

<Sim
	legend={[
		...(species ? [{ tone: 'ink3', text: SPECIES[0] }, { tone: 'ink3', text: SPECIES[1], mark: 'tri' }, { tone: 'ink3', text: SPECIES[2], mark: 'square' }] as const : [{ tone: 'ink3', text: '펭귄 한 마리' }] as const),
		{ tone: 'hand', text: '중심 (끌어서 옮길 수 있음)', mark: 'ring' },
		...(group ? [{ tone: 'c1', text: '색은 지금 든 무리', mark: 'area' }] as const : []),
		...(trail.length ? [{ tone: 'ink', text: '중심이 지나온 길', mark: 'line' }] as const : [])
	]}
	predict={{
		ask: '종 이름은 가리고 길이 두 가지만 줍니다. K-평균이 나눈 세 무리는 실제 세 종과 얼마나 맞을까요?',
		options: ['세 마리에 한 마리꼴로 맞는다', '절반쯤 맞는다', '열에 아홉 넘게 맞는다'],
		answer: 2,
		because: '342마리 가운데 327마리(96%)가 맞습니다. 종마다 몸의 비율이 달라 점들이 이미 뭉쳐 있었고, K-평균은 그 뭉친 자리를 찾아냈습니다. 종이 무엇인지 알아낸 것은 아닙니다.',
		check: '‘실행’을 누르고, 멈추면 ‘실제 종 보기’를 켜 보세요.'
	}}
	tries={[
		{ title: '중심 셋을 한쪽 구석에 몰아 놓기', look: '출발이 나빠도 다섯 번 되풀이하면 멈춥니다. 오차 J는 157.8로, 처음 놓은 자리에서 시작했을 때와 같습니다.', run: () => { k = 3; run.reset(); centers = [[1.9, 1.6], [2.1, 1.2], [1.6, 1.9]]; run.play(); } },
		{ title: '무리를 5개로 늘려 다시 뿌리기', look: '누를 때마다 다른 자리에서 시작해 끝까지 간 결과를 보여 줍니다. 오차 J가 91.5에서 끝나기도 하고 113.6에서 끝나기도 합니다. 시작점에 따라 덜 좋은 답에서 멈출 수 있습니다.', run: () => { again(5); run.skip(400); } },
		{ title: '실제 종과 견주어 보기', look: '모양이 실제 종, 색이 K-평균의 무리입니다. 어긋난 점은 대부분 두 무리가 맞닿은 곳에 있습니다.', run: () => { k = 3; seed = 4; run.reset(); run.skip(60); species = true; } }
	]}
	data={PENGUIN_SOURCE}
>
	{#snippet intro()}
		<p>남극에서 펭귄 342마리의 날개와 부리 길이를 쟀습니다. 어느 종인지는 가려 두었습니다. 점이 어떻게 뭉쳐 있는지만 보고 무리를 나누어야 합니다.</p>
	{/snippet}

	{#snippet stage()}
		<Plot x={[169, 234]} y={[30.5, 61]} xlabel="날개 길이 (mm)" ylabel="부리 길이 (mm)" label="펭귄의 날개 길이와 부리 길이를 찍은 그림" {draw}>
			{#snippet children(s)}
				{#each centers as c, i (i)}
					{const p = $derived(toMm(c))}
					<Handle {s} x={p[0]} y={p[1]} r={11} tone={GROUP[i]} inner={String(i + 1)} label="중심 {i + 1}" onmove={(q) => drag(i, q)} />
				{/each}
			{/snippet}
		</Plot>
	{/snippet}

	{#snippet controls()}
		<Player {run} />
		<Slider label="무리 수 K" bind:value={k} min={2} max={5} onchange={() => run.reset()} />
		<Btn onclick={() => again()}>중심 다시 뿌리기</Btn>
		<Toggle label="실제 종 보기" bind:checked={species} />
	{/snippet}

	{#snippet now()}
		{#if !group}
			<p>중심 {josa(k + '개', '을')} 아무 데나 놓았습니다. 아직 어느 점도 무리에 들지 않았습니다.</p>
		{:else if run.done}
			<p>무리를 바꾼 점이 없어서 멈췄습니다. {round}번 되풀이했고 오차 J는 <b class="num">{fmt(J[J.length - 1], 1)}</b>입니다.</p>
			{#if species && k === 3}<p>실제 종과 견주면 342마리 중 <b class="num">{match}</b>마리가 맞습니다.</p>{/if}
		{:else if phase === 'move'}
			<p><b>붙이기.</b> 점마다 가장 가까운 중심에 붙였습니다. {round === 1 ? '처음이라 모든 점이 자리를 잡았습니다.' : `${josa(moved + '개', '이')} 무리를 바꿨습니다.`}</p>
			<p>다음은 중심을 옮길 차례입니다.</p>
		{:else}
			<p><b>옮기기.</b> 중심을 자기 무리의 한가운데로 옮겼습니다. {shift < 0.05 ? '이제 거의 움직이지 않습니다.' : '중심이 움직였으니 더 가까운 중심이 생긴 점이 있을 수 있습니다.'}</p>
			<p>오차 J는 <b class="num">{fmt(J[J.length - 1], 1)}</b>입니다.</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>하는 일은 두 가지뿐입니다. 점마다 가장 가까운 중심에 <b>붙이고</b>, 중심을 자기에게 붙은 점들의 한가운데로 <b>옮깁니다</b>. 중심이 움직이면 더 가까운 중심이 바뀌는 점이 생기니 다시 붙이고, 또 옮깁니다. 아무 점도 무리를 바꾸지 않으면 끝입니다.</p>
		<p>두 가지 일 모두 점과 중심 사이 거리의 제곱을 다 더한 값, 곧 <b>오차 J</b>를 줄이거나 그대로 둡니다. 늘리는 일은 없습니다. 점을 나누는 방법의 수에도 끝이 있으니 언젠가 반드시 멈춥니다. 다만 멈춘 자리가 가장 좋은 답이라는 보장은 없습니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`J=\sum_{k=1}^{K}\ \sum_{i\in \model{C_k}}\lVert x_i-\model{\mu_k}\rVert^2=\err{\live{J}{\text{–}}}`} live={{ J: J.length ? fmt(J[J.length - 1], 1) : '–' }} say="J는 모든 점에 대해, 점과 자기 무리 중심 사이 거리의 제곱을 더한 값">
			x는 점, <span class="k-model">μ</span>는 중심, <span class="k-model">C</span>는 그 무리에 든 점들입니다. 모든 점에서 자기 무리의 중심까지 거리를 재고, 제곱해서 다 더한 값이 <span class="k-err">오차 J</span>입니다. K-평균은 이 값을 줄여 갑니다.
		</Formula>
		<Formula html={tex`\model{\mu_k}=\frac{1}{|\model{C_k}|}\sum_{i\in \model{C_k}}x_i`} say="중심 뮤 케이는 그 무리에 든 점들의 평균">
			‘옮기기’에서 중심은 무리에 든 점들의 평균 자리로 갑니다. 이름에 ‘평균’이 들어간 까닭입니다. 거리는 두 길이의 눈금을 고르게 맞춘 뒤에 잽니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="단계마다 줄어드는 오차 J" series={[{ name: '오차 J', data: J, tone: 'err' }]} zero xlabel="단계 (붙이기와 옮기기를 번갈아)" ylabel="오차 J" x={[0, Math.max(12, J.length - 1)]} />
	{/snippet}

	{#snippet limit()}
		<p>둥글고 크기가 비슷한 무리를 잘 나눕니다. 초승달처럼 휘어진 무리는 가운데를 뚝 잘라 버립니다. 중심까지의 거리밖에 보지 않기 때문입니다.</p>
		<p>무리가 몇 개인지도 사람이 정해 주어야 합니다. <M t={itex`K`} />를 늘리면 J는 거의 언제나 줄어드니, J가 작다고 좋은 답은 아닙니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1957년 벨 연구소의 스튜어트 로이드가 신호를 몇 개의 정해진 값으로 바꾸어 보낼 때 생기는 오차를 줄이려고 이 방법을 냈습니다. 글은 연구소 안팎에서 돌려 읽히다가 1982년에야 학술지에 실렸습니다. 지금 쓰는 이름은 1967년 제임스 맥퀸의 논문에서 나왔습니다.</p>
	{/snippet}
</Sim>
