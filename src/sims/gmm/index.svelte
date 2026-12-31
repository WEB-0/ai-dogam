<script lang="ts">
	import { Sim, Plot, Handle, Chart, Player, Slider, Choice, Formula, M, Runner, tex, itex, fmt, pct, josa, mark, alpha, theme, paintField, rgba, GROUP, MARKS, type Scale } from '#kit';
	import { PENGUIN_SOURCE } from '#data/penguins.ts';
	import { BILL, PTS, UNIT, WING, fromMm, toMm } from '../../worlds/clusters/penguins';
	import { paths } from '../../worlds/clusters/park';
	import { kmeans } from '../../worlds/clusters/kmeans';
	import { NINETY, axes, em, join, score, split, type Cloud, type Pt } from './algo';

	/* 크기와 모양이 같은 구름을 몇 곳에 놓고 시작한다 */
	const same = (at: Pt[], v: number): Cloud[] => at.map((mu) => ({ share: 1 / at.length, mu, S: [v, 0, v] }));
	const park = paths(59), walk = park.pts.map((p): Pt => [p[0] / 10, p[1] / 10]);
	/* view: 계산에 쓰는 자리를 그림의 눈금(mm, m)으로. unit: 계산의 눈금 하나가 그림에서 얼마인지 */
	const SETS = {
		penguins: { pts: PTS, from: null, view: toMm, back: (x: number, y: number) => fromMm(x, y), unit: [UNIT.wing, UNIT.bill], film: em(PTS, same([[-0.5, -0.4], [0, 0.5], [0.5, -0.4]], 0.5), 0.01), who: '마리', new: '새 펭귄' },
		paths: { pts: walk, from: park.from, view: (p: Pt): Pt => [p[0] * 10, p[1] * 10], back: (x: number, y: number): Pt => [x / 10, y / 10], unit: [10, 10], film: em(walk, same([[2.61, 6.35], [7.34, 8.85]], 4), 0.01), who: '명', new: '새 사람' }
	};
	let place = $state<'penguins' | 'paths'>('penguins');
	let mode = $state<'soft' | 'hard'>('soft');
	let many = $state(40);
	const HOME: Pt = [206.4, 48]; // 2번과 3번 중심의 한가운데
	let spot = $state.raw<Pt>(HOME); // 새 점의 자리 (그림의 눈금)
	let t = $state<number | null>(null); // 처음부터 맞추는 중이면 몇 번째 장면인지

	const set = $derived(SETS[place]);
	const K = $derived(set.film[0].clouds.length);
	const scene = $derived(set.film[t ?? set.film.length - 1]);
	const ready = $derived(t === null || t === set.film.length - 1); // 다 맞춘 뒤에 새 점을 넣는다
	const at = $derived(set.back(spot[0], spot[1]));

	/* K-평균: 중심의 차례를 타원의 차례에 맞춘다 */
	const means = $derived.by(() => {
		const m = kmeans(set.pts, K, 20), end = set.film[set.film.length - 1].clouds, tone = new Array<number>(K).fill(-1);
		const c = m.centers.flatMap((q, k) => end.map((e, j) => ({ k, j, d: Math.hypot(q[0] - e.mu[0], q[1] - e.mu[1]) }))).sort((a, b) => a.d - b.d);
		for (const { k, j } of c) if (tone[k] < 0 && !tone.includes(j)) tone[k] = j;
		const centers: Pt[] = new Array(K), count = new Array<number>(K).fill(0);
		tone.forEach((j, k) => (centers[j] = m.centers[k])); m.group.forEach((g) => count[tone[g]]++);
		return { centers, count, group: m.group.map((g) => tone[g]) };
	});
	const nearest = (c: readonly Pt[], p: Pt) => { let b = 0; c.forEach((q, k) => { if (Math.hypot(q[0] - p[0], q[1] - p[1]) < Math.hypot(c[b][0] - p[0], c[b][1] - p[1])) b = k; }); return b; };

	/** 새 점이 무리마다 속한 비율 */
	const ratio = $derived(mode === 'soft' ? split(scene.clouds, at) : means.centers.map((_, k) => (k === nearest(means.centers, at) ? 1 : 0)));
	const best = $derived(ratio.indexOf(Math.max(...ratio)));
	/** 넣기 전의 중심과 넣은 뒤의 중심 */
	const before = $derived(mode === 'soft' ? scene.clouds.map((c) => c.mu) : means.centers);
	const pulled = $derived(mode === 'soft' && ready && scene.R ? join(set.pts, scene.R, at, ratio, many) : scene.clouds);
	const after = $derived(mode === 'soft' ? pulled.map((c) => c.mu) : means.centers.map((c, k): Pt => { const n = means.count[k], w = ratio[k] * many; return [(n * c[0] + w * at[0]) / (n + w), (n * c[1] + w * at[1]) / (n + w)]; }));

	/* 산책로: 저마다 어느 무리로 갔는지, 다른 산책로 사람들과 묶인 사람은 누구인지 */
	const owner = $derived(mode === 'hard' ? means.group : scene.R?.map((r) => r.indexOf(Math.max(...r))) ?? null);
	const lost = $derived.by(() => {
		const f = set.from; if (!f || !owner) return [];
		const [a, b] = [0, 1].map((flip) => f.map((v, i) => i).filter((i) => f[i] >= 0 && (owner[i] ^ flip) !== f[i]));
		return a.length <= b.length ? a : b;
	});
	const sure = $derived(lost.filter((i) => Math.max(...(scene.R?.[i] ?? [0])) > 0.9).length);
	const torn = $derived(scene.R ? scene.R.filter((r) => Math.max(...r) < 0.9).length : 0);

	const run = new Runner({
		rate: 5,
		step() { mode = 'soft'; t = t === null ? 0 : t + 1; return t < set.film.length - 1; },
		reset() { t = null; }
	});
	function free() { run.pause(); run.count = 0; run.done = false; t = null; }
	function go(where: 'penguins' | 'paths', how: 'soft' | 'hard', p: Pt, n: number) { free(); place = where; mode = how; spot = p; many = n; }

	/* 비율대로 나눈 둥근 점 */
	function pie(g: CanvasRenderingContext2D, x: number, y: number, r: number, share: readonly number[], c: Scale['c']) {
		let a = -Math.PI / 2;
		share.forEach((v, k) => { if (v < 0.01) return; const b = a + v * 2 * Math.PI; g.beginPath(); g.moveTo(x, y); g.arc(x, y, r, a, b); g.closePath(); g.fillStyle = c[GROUP[k]]; g.fill(); a = b; });
		g.beginPath(); g.arc(x, y, r, 0, 7); g.strokeStyle = c.paper; g.lineWidth = 1.5; g.stroke();
	}
	const slice = (share: readonly number[], r: number) => {
		let a = -Math.PI / 2;
		return share.map((v) => { if (v > 0.995) return `M0 ${-r}A${r} ${r} 0 1 1 -0.01 ${-r}Z`; if (v < 0.005) return ''; const b = a + v * 2 * Math.PI, d = `M0 0L${r * Math.cos(a)} ${r * Math.sin(a)}A${r} ${r} 0 ${v > 0.5 ? 1 : 0} 1 ${r * Math.cos(b)} ${r * Math.sin(b)}Z`; a = b; return d; });
	};
	function oval(g: CanvasRenderingContext2D, s: Scale, c: Cloud) {
		const [x, y] = set.view(c.mu), q = axes(c.S, set.unit[0] * s.ux, -set.unit[1] * s.uy);
		g.beginPath(); g.ellipse(s.x(x), s.y(y), q.long * NINETY, q.short * NINETY, q.angle, 0, 7);
	}
	function draw(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, big = place === 'paths' ? 5 : 4;
		const tint = Array.from({ length: K }, (_, k) => rgba(c[GROUP[k]], theme.dark ? 0.24 : 0.16));
		if (mode === 'hard') paintField(g, s, (x, y) => tint[nearest(means.centers, set.back(x, y))], 2);
		else if (scene.R) paintField(g, s, (x, y) => { const r = split(scene.clouds, set.back(x, y)), q: [number, number, number, number] = [0, 0, 0, tint[0][3]]; r.forEach((v, k) => { for (let j = 0; j < 3; j++) q[j] += v * tint[k][j]; }); return q; }, 4, true);
		if (mode === 'soft' && ready) { g.setLineDash([5, 5]); g.lineWidth = 1.5; scene.clouds.forEach((q, k) => { oval(g, s, q); g.strokeStyle = c[GROUP[k]]; g.stroke(); }); g.setLineDash([]); }
		const wrong = new Set(lost);
		set.pts.forEach((p, i) => {
			const [u, v] = set.view(p), x = s.x(u), y = s.y(v), r = mode === 'soft' ? scene.R?.[i] : null;
			if (wrong.has(i)) { g.beginPath(); g.arc(x, y, big + 3.5, 0, 7); g.strokeStyle = c.err; g.lineWidth = 2; g.stroke(); }
			if (!owner) mark(g, x, y, big, c.ink3, c.paper);
			else if (r && Math.max(...r) < 0.9) pie(g, x, y, big + 2.5, r, c);
			else mark(g, x, y, big, c[GROUP[owner[i]]], c.paper, MARKS[owner[i]]);
		});
		if (mode === 'soft') { g.lineWidth = 2.5; pulled.forEach((q, k) => { oval(g, s, q); g.strokeStyle = c[GROUP[k]]; g.stroke(); }); }
	}
	const place1 = (s: Scale, p: Pt) => { const [x, y] = set.view(p); return [s.x(x), s.y(y)] as const; };
	const no = (k: number) => `${k + 1}번`;
	const parts = $derived(ratio.map((v, k) => ({ k, v })).filter((q) => q.v >= 0.005).sort((a, b) => b.v - a.v));
	const fits = $derived(set.film.filter((q) => q.did === 'fit').map((q, i) => [i + 1, q.fit] as const));
	const turn = $derived(t === null ? fits.length : Math.max(0, Math.floor(t / 2)));
	const h = $derived(scene.clouds.map((c) => score(c, at)));
	const up = $derived(Math.max(2, Math.ceil(-Math.log10(Math.max(...h))))); // 가장 큰 h 가 1보다 커지게 10의 몇 제곱을 곱할지
	/* 둘째 식의 숫자: 새 점을 넣기 전에 그 무리가 받은 몫과 그 평균, 새 점의 몫, 넣은 뒤의 평균 */
	const own = $derived(set.pts.length * scene.clouds[best].share);
	const mid = $derived(set.view(scene.clouds[best].mu)[0]);
	const part = $derived(split(scene.clouds, at)[best]);
	const moved = $derived((own * mid + part * many * spot[0]) / (own + part * many));
	const birds = $derived(place === 'penguins');
</script>

{#snippet over(s: Scale)}
	{const [px, py] = $derived([s.x(spot[0]), s.y(spot[1])])}
	{#if ready}
		{#each before as q, k (k)}
			{const [x, y] = $derived(place1(s, q))}
			{#if ratio[k] >= 0.005}<line class="pull" x1={px} y1={py} x2={x} y2={y} style:stroke="var(--{GROUP[k]})" style:stroke-width={1.5 + 9 * ratio[k]} />{/if}
			<circle class="old" cx={x} cy={y} r="5" />
		{/each}
	{/if}
	{#each after as q, k (k)}
		{const [x, y] = $derived(place1(s, q))}
		<circle class="center" cx={x} cy={y} r="12" style:fill="var(--{GROUP[k]})" /><text class="no" {x} {y} dy="0.36em" text-anchor="middle">{k + 1}</text>
		{#if ready}
			{const side = $derived(px > x ? -1 : 1)}{const x0 = $derived(place1(s, before[k])[0])}
			<text class="pct" x={side < 0 ? Math.min(x - 17, x0 - 10) : Math.max(x + 17, x0 + 10)} {y} dy="0.36em" text-anchor={side < 0 ? 'end' : 'start'}>{pct(ratio[k])}</text>
		{/if}
	{/each}
	{#if ready}
		<Handle {s} x={spot[0]} y={spot[1]} r={14} tone="paper" label={set.new} onmove={(p) => { free(); spot = [p.x, p.y]; }} />
		<g class="cut" transform="translate({px} {py})">{#each slice(ratio, 13) as d, k (k)}<path {d} style:fill="var(--{GROUP[k]})" />{/each}</g>
	{/if}
{/snippet}

<Sim
	legend={mode === 'hard'
		? [{ tone: 'c1', text: '색과 모양은 들어간 무리' }, { tone: 'ink', text: '넣기 전의 중심', mark: 'ring' }, { tone: 'hand', text: `${set.new} (끌어서 옮기기)`, mark: 'ring' }]
		: [scene.R ? { tone: 'c1', text: '색은 무리, 여러 색은 걸친 점' } : { tone: 'ink3', text: '아직 나누지 않은 점' }, { tone: 'c1', text: '무리의 90%가 드는 타원', mark: 'line' }, ...(ready ? [{ tone: 'c1', text: '넣기 전의 타원과 중심', mark: 'dash' }, { tone: 'hand', text: `${set.new} (끌어서 옮기기)`, mark: 'ring' }] as const : []), ...(lost.length ? [{ tone: 'err', text: '다른 산책로와 묶인 사람', mark: 'ring' }] as const : [])]}
	predict={{
		ask: '초승달처럼 휘어진 무리 둘에 타원 둘을 맞추면, 엉뚱한 무리로 넘어가는 점이 생깁니다. 그런 점에는 어떤 비율이 나올까요?',
		options: ['반반에 가까워서 헷갈린다는 것이 드러난다', '한쪽에 90% 넘게 속한다고 나온다'],
		answer: 1,
		because: '산책로에 있는 120명 가운데 38명이 엉뚱한 쪽으로 넘어가는데, 38명 모두 90%가 넘습니다. 비율은 무리가 정말 타원 모양일 때만 믿을 수 있습니다.',
		check: '해 보기의 ‘굽은 산책로에 맞추기’를 눌러 보세요.'
	}}
	change={{ from: 'k-means', text: '점을 무리 하나에 통째로 넣지 않고 비율로 나누어 넣습니다. 무리도 중심 하나가 아니라 기울어진 타원으로 나타냅니다.' }}
	tries={[
		{ title: '세 무리에 걸친 자리', look: '비율이 33%, 34%, 33%로 거의 똑같이 나뉩니다. 세 타원이 모두 새 펭귄 쪽으로 조금씩 끌려옵니다.', run: () => go('penguins', 'soft', [200.6, 43.6], 40) },
		{ title: '1번과 3번의 꼭 한가운데', look: '새 펭귄을 넣기 전의 두 중심에서 똑같이 떨어져 있는데 1번에 19%, 3번에 72% 속합니다. 3번 타원이 이쪽으로 길게 누워 있기 때문입니다.', run: () => go('penguins', 'soft', [202.9, 42.9], 40) },
		{ title: 'K-평균처럼 딱 잘라 나누기', look: '사이에 놓인 펭귄이 통째로 한 무리에 들어가고, 중심도 하나만 끌려옵니다. 경계를 조금 넘기면 통째로 다른 무리로 바뀝니다.', run: () => go('penguins', 'hard', HOME, 40) },
		{ title: '굽은 산책로에 맞추기', look: '긴 타원 하나가 위쪽 산책로의 왼쪽만 덮고, 남은 사람은 모두 큰 타원 하나에 들었습니다. 엉뚱하게 묶인 38명도 비율은 모두 90%가 넘습니다.', run: () => go('paths', 'soft', [110.6, 74], 1) }
	]}
	data={`${PENGUIN_SOURCE}. 공원 사람들의 자리는 설명하려고 만든 것입니다`}
>
	{#snippet intro()}
		<p>펭귄 342마리의 날개와 부리 길이입니다. K-평균은 한 마리를 반드시 한 무리에만 넣었습니다. 그런데 두 무리 사이에 어중간하게 놓인 펭귄도 있습니다.</p>
	{/snippet}

	{#snippet stage()}
		{#if place === 'penguins'}
			<Plot x={WING} y={BILL} xlabel="날개 길이 (mm)" ylabel="부리 길이 (mm)" aspect={1.32} maxHeight={470} {draw} children={over} label="펭귄의 날개 길이와 부리 길이를 찍고 무리마다 타원을 그린 그림" />
		{:else}
			<Plot x={[2, 188]} y={[-10, 105]} square axes={false} aspect={1.5} maxHeight={450} {draw} children={over} label="공원에 있는 사람들을 위에서 보고 타원 둘을 맞춘 그림" />
		{/if}
	{/snippet}

	{#snippet controls()}
		<Player {run} play="처음부터 맞추기" />
		<Slider label="이 자리에 넣을 {set.new}" bind:value={many} min={1} max={100} f={(v) => v + set.who} onchange={free} />
		<Choice label="나누는 방법" value={mode} options={[{ value: 'soft', label: '비율로' }, { value: 'hard', label: '딱 잘라 (K-평균)' }]} onchange={(v) => { free(); mode = v; }} />
	{/snippet}

	{#snippet now()}
		{#if !ready}
			{#if scene.did === 'start'}
				<p>크기와 모양이 똑같은 타원 {K}개를 놓았습니다. 아직 어느 점도 나누지 않았습니다.</p>
			{:else if scene.did === 'split'}
				<p><b>나누기(E).</b> 점마다 지금 타원들에 속한 비율을 구했습니다. <b class="num">{torn}</b>{josa(set.who, '은')} 어느 무리에도 90% 넘게 속하지 않아 여러 색으로 나뉘었습니다.</p>
			{:else}
				<p><b>다시 맞추기(M).</b> 점마다 속한 비율만큼만 계산에 넣어 타원의 중심과 모양을 다시 구했습니다. 점들이 이 타원들에서 나올 법한 정도(로그 가능도)는 <b class="num">{fmt(scene.fit, 1)}</b>{josa(fmt(scene.fit, 1), '이').slice(-1)} 되었습니다.</p>
			{/if}
			{#if t}<p>{t < 3 ? '첫 번째' : `${Math.ceil(t / 2)}번째`} 되풀이입니다.</p>{/if}
		{:else}
			{#if run.done}<p>로그 가능도가 거의 오르지 않게 되어 {turn}번 만에 멈췄습니다. 이제 {josa(set.new, '을')} 넣어 봅니다.</p>{/if}
			{#if mode === 'hard'}
				<p>{josa(set.new, '은')} 가장 가까운 <b>{no(best)}</b> 무리에 통째로 들어갔습니다. {many > 1 ? `${many}${josa(set.who, '이')} 모두 ${no(best)}으로 가서 그` : no(best)} 중심만 끌려오고, 나머지 중심은 그대로입니다.</p>
			{:else if parts.length === 1}
				<p>{josa(set.new, '은')} <b>{no(best)}</b> 무리에 거의 <b class="num">100%</b> 속합니다. {birds ? '무리 사이로 옮기면 비율이 나뉩니다.' : ''}</p>
			{:else}
				<p>{josa(set.new, '은')} {#each parts as q, i (q.k)}{i ? ', ' : ''}{no(q.k)} 무리에 <b class="num">{pct(q.v)}</b>{/each} 속합니다.</p>
				<p>이 자리에 {many}{josa(set.who, '을')} 넣으면 {parts.map((q) => `${no(q.k)}은 ${fmt(q.v * many, 1)}${set.who}`).join(', ')}{josa(set.who, '을').slice(-1)} 받은 셈이 됩니다. 그래서 {parts.length > 2 ? '세' : '두'} 타원이 점선에서 실선으로 함께 끌려옵니다.</p>
			{/if}
			{#if place === 'paths'}<p>산책로에 있는 120명 가운데 <b class="num">{lost.length}</b>명이 다른 산책로 사람들과 묶였습니다. {mode === 'hard' ? '' : sure === lost.length ? '그런데도 모두 비율이 90%가 넘습니다.' : `그 가운데 ${sure}명은 비율이 90%가 넘습니다.`}</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>무리마다 기울어진 타원 모양의 점 구름을 하나씩 둡니다. 가운데가 가장 빽빽하고 멀어질수록 성겨지는 이런 구름을 <b>정규분포</b>, 다른 이름으로 가우시안이라고 합니다. 먼저 점마다 어느 구름에서 나왔을 법한지 따져 비율로 <b>나눕니다</b>(E). 그다음 구름마다 점들을 자기에게 속한 비율만큼만 계산에 넣어 중심과 폭, 기울기를 <b>다시 맞춥니다</b>(M).</p>
		<p>구름이 움직이면 비율이 달라지니 다시 나누고, 또 맞춥니다. 지금 점들이 이 구름들에서 나올 법한 정도를 <b>가능도</b>라고 하는데, 되풀이할 때마다 오르거나 그대로입니다. 거의 오르지 않으면 멈춥니다. 가능도는 0에 아주 가까운 수라서 아래 그래프에는 로그를 씌운 값을 그렸습니다. 위로 갈수록 잘 맞습니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{r_{\live{n}{1}}}=\frac{\live{a}{0.0}}{\live{b}{0.0+0.0+0.0}}=\model{\live{r}{0\%}}`} live={{ n: String(best + 1), a: fmt(h[best] * 10 ** up, 2), b: h.map((v) => fmt(v * 10 ** up, 2)).join(' + '), r: pct(part) }} say="새 점이 한 무리에 속한 비율은 그 구름에서 나올 법한 정도를 모든 구름의 합으로 나눈 값">
			아래에 더한 수는 차례로 1번부터 {no(K - 1)}까지 구름마다 {set.new}의 자리에 점이 나올 법한 정도입니다. 큰 무리일수록, 그 자리가 빽빽할수록 큽니다(보기 좋게 {['100', '1,000', '1만'][up - 2] ?? `10의 ${up}제곱`}을 곱했습니다). 그 합에서 {no(best)} 구름이 차지하는 만큼이 <span class="k-model">비율 r</span>입니다.{mode === 'hard' ? ' 지금 그림의 K-평균은 이 비율을 구하지 않고 가장 가까운 무리에 100%를 줍니다.' : ''}
		</Formula>
		<Formula html={tex`\model{\mu}=\frac{\sum_i r_i\,x_i}{\sum_i r_i}=\frac{\live{a}{1}\times\live{b}{1}+\hand{\live{c}{1}}\times\hand{\live{d}{1}}}{\live{e}{1}+\hand{\live{f}{1}}}=\model{\live{g}{1}}`} live={{ a: fmt(own, 1), b: fmt(mid, 1), c: fmt(part * many, 1), d: fmt(spot[0], 1), e: fmt(own, 1), f: fmt(part * many, 1), g: fmt(moved, 1) }} say="타원의 중심은 점의 자리에 비율을 곱해 더하고, 비율의 합으로 나눈 값">
			타원의 <span class="k-model">중심 μ</span>는 점의 자리 x를 비율 r만큼만 계산에 넣은 평균입니다. 숫자는 {no(best)} 무리의 {birds ? '날개 길이(mm)' : '가로 자리(m)'}입니다. 이미 있던 {fmt(own, 1)}{set.who} 몫의 평균에 <span class="k-hand">{set.new} {fmt(part * many, 1)}{set.who} 몫</span>이 더해집니다. 폭과 기울기도 같은 비율로 다시 잽니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="되풀이할 때마다 올라가는 로그 가능도" series={[{ name: '로그 가능도', data: fits, tone: 'model' }]} height={230} xlabel="되풀이한 횟수" ylabel="로그 가능도" x={[0, fits.length + 1]} vline={t === null || !turn ? undefined : { at: turn, text: `지금 ${turn}번` }} />
	{/snippet}

	{#snippet limit()}
		<p>무리가 타원 모양이라고 미리 정해 두고 시작하는 방법입니다. 휘어진 무리에는 맞지 않고, 그때 나온 비율도 믿을 수 없습니다. 그런 무리는 이웃을 따라가는 DBSCAN이 더 잘 묶습니다. 퍼센트가 나온다고 K-평균보다 늘 낫지도 않습니다. 이 펭귄들을 실제 종과 견주면 K-평균은 327마리, 이 방법은 324마리를 맞힙니다.</p>
		<p>무리가 몇 개인지는 여기서도 사람이 정합니다. 처음에 타원을 어디 놓느냐에 따라 덜 좋은 답에서 멈추기도 합니다. 그림의 실선은 {set.new}을 넣고 한 번만 다시 맞춘 타원입니다. 끝까지 되풀이하면 대개 더 끌려가고 비율도 달라집니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1977년 아서 뎀프스터, 낸 레어드, 도널드 루빈은 일부가 비어 있는 자료에서도 알맞은 값을 추정하려고 여러 분야에 흩어져 있던 계산법을 하나로 정리했습니다. 그리고 나누는 단계인 expectation(기댓값 구하기)과 다시 맞추는 단계인 maximization(최대화)의 머리글자를 따 EM이라는 이름을 붙였습니다. 섞인 정규분포를 나누는 문제는 이보다 앞선 1894년에 칼 피어슨이 다른 계산법으로 풀었습니다.</p>
	{/snippet}
</Sim>

<style>
	.pull { stroke-linecap: round; opacity: 0.75; pointer-events: none; }
	.old { fill: var(--paper); stroke: var(--ink); stroke-width: 1.5; pointer-events: none; }
	.center { stroke: var(--paper); stroke-width: 2; pointer-events: none; }
	.no { font-size: 14px; font-weight: 700; fill: #fff; pointer-events: none; }
	.pct { font-size: 16px; font-weight: 700; fill: var(--ink); paint-order: stroke; stroke: var(--paper); stroke-width: 4.5px; stroke-linejoin: round; pointer-events: none; }
	.cut { pointer-events: none; }
</style>
