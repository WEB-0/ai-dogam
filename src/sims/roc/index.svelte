<script lang="ts">
	import { Sim, Plot, Handle, Chart, Bars, Player, Slider, Choice, Formula, Runner, tex, fmt, int, pct, mark, mix, alpha, sigmoid, clamp, type Scale } from '#kit';
	import { TUMORS, TUMOR_SOURCE } from '#data/tumor.ts';
	import { accuracy, auc, count, falseRate, heap, precision, recall, resize, roc, type Case } from './algo.ts';

	/* 가로 자리. 점수(로짓)를 그대로 펼치면 양 끝이 너무 길어서, 끝으로 갈수록 좁아지는 눈금을 쓴다. 눈금에는 확률을 적는다 */
	const at = (z: number) => Math.asinh(z / 3), back = (t: number) => 3 * Math.sinh(t);
	const logit = (p: number) => Math.log(p / (1 - p));
	const LO = -2, HI = 2.65, NOTCH = 0.05;
	let width = $state(0);
	const ticks = $derived((width && width < 460 ? [0.001, 0.1, 0.5, 0.9, 0.999] : [0.001, 0.01, 0.1, 0.5, 0.9, 0.99, 0.999]).map((p) => at(logit(p))));
	/** 자리 → 기준으로 삼은 확률 */
	function chance(t: number): string {
		if (t < at(-10.2)) return '0%';
		if (t > at(19.5)) return '100%';
		const p = clamp(100 * sigmoid(back(t)), 0.01, 99.99);
		return fmt(p, p < 0.095 || p > 99.905 ? 2 : p < 0.95 || p > 99.05 ? 1 : 0) + '%';
	}
	/* 점수가 흩어진 모양은 그대로 두고 1,000명 가운데 환자가 10명인 곳을 만든다 */
	const CROWD: Record<'real' | 'rare', readonly Case[]> = { real: TUMORS, rare: resize(TUMORS, 990, 10) };

	let who = $state<'real' | 'rare'>('real');
	let t = $state(0);
	const cases = $derived(CROWD[who]);
	const U = $derived(who === 'real' ? '건' : '명');
	const ill = $derived(who === 'real' ? '암' : '환자');
	const c = $derived(count(cases, back(t)));
	const sick = $derived(c.tp + c.fn), well = $derived(c.fp + c.tn), said = $derived(c.tp + c.fp);
	const line = $derived(roc(cases));
	const area = $derived(auc(line));
	/** 모두 암이 아니라고만 답할 때 맞히는 몫 */
	const lazy = $derived(well / cases.length);

	const run = new Runner({
		rate: 14,
		/* 맨 위에서부터 한 눈금씩 내린다 */
		step() { t = run.count === 0 ? HI : Math.max(LO, Math.round((t - NOTCH) / NOTCH) * NOTCH); return t > LO; },
		reset() { t = 0; }
	});
	function hold() { run.pause(); run.count = 0; run.done = false; }
	function set(v: number, w: 'real' | 'rare') { hold(); who = w; t = v; }
	/** ROC 곡선 위의 점을 끌면 가장 가까운 자리의 기준으로 옮긴다 */
	function follow(p: { x: number; y: number }) {
		hold();
		let best = line[0], bd = Infinity;
		for (const q of line) { const d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2; if (d < bd) { bd = d; best = q; } }
		t = clamp(at(best.cut), LO, HI);
	}

	/* 점 무더기는 그림의 크기가 바뀔 때만 다시 쌓는다. 자리가 모자라면 점을 줄인다 */
	const HEAD = 30, GAP = 5;
	interface Pile { key: string; r: [number, number]; x: Float64Array; h: Float64Array }
	let last: Pile | null = null;
	function pile(s: Scale, up: number, down: number): Pile {
		const key = [who, s.l, s.r, up, down].join();
		if (last?.key === key) return last;
		const x = new Float64Array(cases.length), h = new Float64Array(cases.length), r: [number, number] = [3, 3];
		([0, 1] as const).forEach((y) => {
			const idx = cases.map((_, i) => i).filter((i) => cases[i].y === y), px = idx.map((i) => s.x(at(cases[i].z)) - s.l);
			let d = 9, a = heap(px, d);
			while (a.top > (y ? down : up) && d > 2) { d -= 0.25; a = heap(px, d); }
			r[y] = d / 2; idx.forEach((i, k) => { x[i] = s.l + a.x[k]; h[i] = a.h[k]; });
		});
		return (last = { key, r, x, h });
	}
	function draw(g: CanvasRenderingContext2D, s: Scale) {
		const k = s.c, y0 = s.y(0), X = s.x(t), p = pile(s, y0 - s.t - HEAD - GAP, s.b - y0 - GAP);
		g.fillStyle = alpha(k.model, 0.08); g.fillRect(X, s.t, Math.max(0, s.r - X), s.b - s.t);
		g.strokeStyle = k.rule2; g.lineWidth = 1; g.beginPath(); g.moveTo(s.l, y0); g.lineTo(s.r, y0); g.stroke();
		cases.forEach((q, i) => {
			const wrong = q.z >= back(t) !== (q.y === 1), r = p.r[q.y] * 0.9;
			mark(g, p.x[i], q.y ? y0 + GAP + p.h[i] : y0 - GAP - p.h[i], q.y ? r * 0.92 : r, wrong ? k.err : mix(k.paper, q.y ? k.c2 : k.c1, 0.8), undefined, q.y ? 'tri' : 'dot');
		});
		g.strokeStyle = k.hand; g.lineWidth = 2.5; g.beginPath(); g.moveTo(X, s.t + 10); g.lineTo(X, s.b); g.stroke();
	}
	function curve(g: CanvasRenderingContext2D, s: Scale) {
		const k = s.c;
		g.strokeStyle = k.rule2; g.lineWidth = 1.5; g.setLineDash([5, 5]); g.beginPath(); g.moveTo(s.x(0), s.y(0)); g.lineTo(s.x(1), s.y(1)); g.stroke(); g.setLineDash([]);
		g.lineJoin = 'round';
		const go = (list: typeof line, w: number, color: string) => { g.strokeStyle = color; g.lineWidth = w; g.beginPath(); list.forEach((q, i) => (i ? g.lineTo(s.x(q.x), s.y(q.y)) : g.moveTo(s.x(q.x), s.y(q.y)))); g.stroke(); };
		go(line, 2, alpha(k.model, 0.4));
		go(line.filter((q) => q.cut >= back(t)), 3, k.model);
	}

	const NONE = 1e-9;
	const scores = $derived([
		{ label: '정확도', value: accuracy(c), note: `${int(cases.length)}${U} 가운데 ${int(c.tp + c.tn)}${U}을 맞힘` },
		{ label: '재현율', value: recall(c), note: `${ill} ${sick}${U} 가운데 ${c.tp}${U}을 찾음` },
		{ label: '정밀도', value: said ? precision(c) : NONE, note: said ? `암이라고 한 ${int(said)}${U} 중 진짜 ${c.tp}${U}` : '암이라고 답한 것이 없어 셀 수 없음' }
	]);
	/* 기준을 끝에서 끝까지 옮겼을 때의 세 점수 */
	const sweep = $derived.by(() => { const o: { t: number; c: ReturnType<typeof count> }[] = []; for (let v = LO; v <= HI + 1e-9; v += NOTCH) o.push({ t: v, c: count(cases, back(v)) }); return o; });
</script>

<Sim
	legend={[{ tone: 'c1', text: '암이 아닌 혹' }, { tone: 'c2', text: '암', mark: 'tri' }, { tone: 'err', text: '잘못 답한 것' }, { tone: 'hand', text: '기준 (끌어서 옮기기)', mark: 'line' }]}
	predict={{
		ask: '환자가 100명에 1명인 곳에서 이 모델을 씁니다. 검사하지 않고 모두 암이 아니라고 답하는 것과 견주면 어느 쪽의 정확도가 높을까요?',
		options: ['모델이 높다', '모두 암이 아니라고 답하는 쪽이 높다', '둘이 거의 같다'],
		answer: 1,
		because: '모두 암이 아니라고 하면 1,000명 가운데 990명을 맞혀 99%입니다. 모델은 환자 10명 가운데 9명을 찾지만 암이 아닌 36명에게 헛경보를 울려 96%에 그칩니다. 정확도만 보면 환자를 한 명도 찾지 못하는 쪽을 고르게 됩니다.',
		check: '해 보기의 셋째와 넷째 단추를 차례로 눌러 정확도와 재현율을 견주어 보세요.'
	}}
	tries={[
		{ title: '놓치지 않게 기준을 10%로', look: '놓친 암이 22건에서 4건으로 줄고, 헛경보는 13건에서 65건으로 늡니다. 정확도는 88%로 떨어지지만 암을 놓치지 않는 것이 먼저라면 이쪽이 낫습니다.', run: () => set(at(logit(0.1)), 'real') },
		{ title: '헛경보가 없게 기준을 95%로', look: '암이 아닌 혹에 울린 헛경보가 한 건도 없습니다. 그 대신 암 셋 가운데 하나인 70건을 놓칩니다.', run: () => set(at(logit(0.95)), 'real') },
		{ title: '환자가 드물 때 모두 암이 아니라고 하기', look: '점 1,000개 가운데 환자는 10명입니다. 모두 암이 아니라고 답했더니 정확도가 99%입니다. 재현율은 0%입니다. 환자를 한 명도 찾지 못했습니다.', run: () => set(HI, 'rare') },
		{ title: '같은 1,000명에게 기준 50% 쓰기', look: '환자 10명 가운데 9명을 찾지만 정확도는 96%로 오히려 낮습니다. 암이라고 답한 45명 가운데 진짜 환자는 9명뿐입니다.', run: () => set(0, 'rare') }
	]}
	data={TUMOR_SOURCE}
	pre="혹마다 모델이 매긴 확률(그 혹을 빼고 배운 로지스틱 회귀의 답)"
>
	{#snippet intro()}
		<p>가슴에 생긴 혹 569건마다 모델이 암일 확률을 매겼습니다. 확률이 기준을 넘으면 암이라고, 넘지 않으면 암이 아니라고 답합니다. 기준을 어디에 둘지는 사람이 정합니다.</p>
	{/snippet}

	{#snippet stage()}
		<div bind:clientWidth={width}><Plot x={[LO, HI]} y={[-0.34, 0.66]} axes="x" xticks={ticks} fx={(v) => chance(v)} xlabel="모델이 매긴 암일 확률" aspect={2.6} maxHeight={318} {draw} label="혹마다 점 하나. 위는 암이 아닌 혹, 아래는 암이고 오른쪽일수록 암일 확률이 높다" ondrag={(p) => { hold(); t = clamp(p.x, LO, HI); }} onpress={(p) => { hold(); t = clamp(p.x, LO, HI); }} cursor="ew-resize">
			{#snippet children(s)}
				{const X = $derived(s.x(t))}
				{#if X - s.l > 140}<text class="ans" x={X - 17} y={s.t + 15} text-anchor="end">암이 아니라고 답함</text>{/if}
				{#if s.r - X > 118}<text class="ans" x={X + 17} y={s.t + 15}>암이라고 답함</text>{/if}
				<text class="tag" x={s.r - 10} y={s.y(0) - 40} text-anchor="end">헛경보 <tspan class="big">{int(c.fp)}</tspan>{U}</text>
				<text class="tag" x={s.l} y={s.b - 12}>놓친 암 <tspan class="big">{c.fn}</tspan>{U}</text>
				<Handle {s} x={t} y={s.iy(s.t + 10)} axis="x" label="암이라고 답할 기준" bx={[LO, HI]} onmove={(p) => { hold(); t = p.x; }} />
			{/snippet}
		</Plot></div>
		<div class="low">
			<table class="cm">
				<caption>혼동 행렬</caption>
				<thead><tr><td></td><th scope="col">답: 암 아님</th><th scope="col">답: 암</th></tr></thead>
				<tbody>
					<tr><th scope="row">실제: 암 아님</th><td class="ok"><b class="num">{int(c.tn)}</b><span>맞힘</span></td><td class="no"><b class="num">{int(c.fp)}</b><span>헛경보</span></td></tr>
					<tr><th scope="row">실제: 암</th><td class="no"><b class="num">{c.fn}</b><span>놓침</span></td><td class="ok"><b class="num">{c.tp}</b><span>찾음</span></td></tr>
				</tbody>
			</table>
			<div class="score"><Bars label="정확도, 재현율, 정밀도" items={scores} max={1} f={(v) => (v === NONE ? '–' : pct(v))} labelWidth="3.4em" /></div>
			<div class="roc">
				<Plot x={[0, 1]} y={[0, 1]} xticks={[0, 0.5, 1]} yticks={[0, 0.5, 1]} fx={(v) => pct(v)} fy={(v) => pct(v)} xlabel="헛경보율" ylabel="재현율" aspect={1.02} maxHeight={262} draw={curve} label="ROC 곡선. 기준을 옮길 때마다 헛경보율과 재현율이 만나는 자리">
					{#snippet children(s)}
						<text class="area" x={s.r - 4} y={s.b - 10} text-anchor="end">넓이 {fmt(area, 3)}</text>
						<Handle {s} x={falseRate(c)} y={recall(c)} r={7} label="ROC 곡선에서 지금 자리" onmove={follow} />
					{/snippet}
				</Plot>
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Slider label="암이라고 답할 기준" bind:value={t} min={LO} max={HI} step={NOTCH} f={(v) => (v <= LO ? '0% (모두 암)' : v >= HI ? '100% (모두 암 아님)' : chance(v))} ends={['놓치지 않기', '헛경보 줄이기']} onchange={hold} />
		<Player {run} play="기준 낮춰 가기" step={false} always />
		<Choice label="환자의 비율" bind:value={who} options={[{ value: 'real', label: '이 자료 그대로' }, { value: 'rare', label: '100명에 1명' }]} onchange={hold} />
	{/snippet}

	{#snippet now()}
		{#if !said}
			<p>{int(cases.length)}{U} 모두에게 암이 아니라고 답했습니다. 정확도는 <b class="num">{pct(lazy, who === 'rare' ? 0 : 1)}</b>입니다.</p>
			{#if who === 'rare'}<p>그런데 환자 <b class="num">{sick}</b>명은 한 명도 찾지 못했습니다. 환자가 드물면 아무것도 하지 않아도 정확도가 높게 나옵니다.</p>
			{:else}<p>암 <b class="num">{sick}</b>건은 한 건도 찾지 못했습니다.</p>{/if}
		{:else if !c.tn}
			<p>모두에게 암이라고 답했습니다. 놓친 암은 없지만 암이 아닌 <b class="num">{int(well)}</b>{U}에 모두 헛경보를 울렸습니다.</p>
		{:else}
			<p>기준은 <b class="num">{chance(t)}</b>이고 정확도는 <b class="num">{pct(accuracy(c), 1)}</b>입니다.</p>
			<p>{ill} {sick}{U} 가운데 {#if c.fn}<b class="num">{c.fn}</b>{U}을 놓쳤습니다.{:else}놓친 것이 없습니다.{/if} 헛경보는 {#if c.fp}<b class="num">{int(c.fp)}</b>{U}입니다.{:else}없습니다.{/if}</p>
			{#if who === 'rare'}<p>모두 암이 아니라고만 답하면 99%입니다. {accuracy(c) < lazy ? '정확도만 보면 이 모델이 더 나쁩니다.' : '정확도만 보면 별 차이가 없습니다.'}</p>
			{:else if t === 0}<p>암 열에 하나를 놓쳤습니다. 94%라는 말에는 이것이 드러나지 않습니다.</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>모델은 혹마다 암일 확률을 매깁니다. 답을 내려면 어디서 자를지 정해야 합니다. 자르고 나면 네 칸이 생깁니다. 찾은 암, 놓친 암, 헛경보, 그리고 암이 아니라고 맞힌 것입니다. 이 네 칸의 표를 <b>혼동 행렬</b>이라고 합니다.</p>
		<p>기준을 낮추면 놓친 암이 찾은 쪽으로 넘어옵니다. 그 자리에 섞여 있던 암 아닌 혹도 함께 넘어와 헛경보가 됩니다. 기준을 끝에서 끝까지 옮기며, 암 가운데 찾은 비율(재현율)과 암이 아닌 혹 가운데 헛경보가 된 비율(헛경보율)을 점으로 찍어 이은 선이 <b>ROC 곡선</b>입니다.</p>
		<p>두 무리가 잘 갈라질수록 곡선이 왼쪽 위 구석으로 붙고, 곡선 아래 <b>넓이</b>가 1에 가까워집니다. 넓이는 암 하나와 암 아닌 혹 하나를 아무렇게나 골랐을 때 모델이 암 쪽에 더 높은 확률을 매겼을 비율과 같습니다. 동전을 던져 답하면 점선을 따라가고 넓이는 0.5입니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\text{재현율}=\frac{\text{찾은 암}}{\text{찾은 암}+\err{\text{놓친 암}}}=\frac{\live{tp}{190}}{\live{tp}{190}+\err{\live{fn}{22}}}=\live{r}{89.6}\%`} live={{ tp: c.tp, fn: c.fn, r: fmt(100 * recall(c), 1) }} say="재현율은 찾은 암을, 찾은 암과 놓친 암을 더한 수로 나눈 값">
			진짜 암 가운데 몇이나 찾았는지입니다. 기준을 낮추면 올라갑니다.
		</Formula>
		<Formula html={tex`\text{정밀도}=\frac{\text{찾은 암}}{\text{찾은 암}+\err{\text{헛경보}}}=\frac{\live{tp}{190}}{\live{tp}{190}+\err{\live{fp}{13}}}=\live{p}{93.6}\%`} live={{ tp: c.tp, fp: c.fp, p: said ? fmt(100 * precision(c), 1) : '–' }} say="정밀도는 찾은 암을, 찾은 암과 헛경보를 더한 수로 나눈 값">
			암이라는 답을 얼마나 믿을 수 있는지입니다. 환자가 드물면 헛경보가 상대적으로 많아져 크게 떨어집니다.
		</Formula>
		<Formula html={tex`\text{정확도}=\frac{\text{맞힌 수}}{\text{모두}}=\frac{\live{ok}{534}}{\live{n}{569}}=\live{a}{93.8}\%`} live={{ ok: int(c.tp + c.tn), n: int(cases.length), a: fmt(100 * accuracy(c), 1) }} say="정확도는 맞힌 수를 모두의 수로 나눈 값">
			놓친 암과 헛경보를 똑같은 잘못 하나로 셉니다. 그래서 어느 쪽을 틀렸는지 알려 주지 않습니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="기준에 따라 바뀌는 정확도, 재현율, 정밀도" height={290} y={[0, 114]} x={[LO, HI]} fx={(v) => chance(v)} fy={(v) => fmt(v, 0) + '%'} xlabel="암이라고 답할 기준" vline={{ at: t, text: `기준 ${chance(t)}` }}
			series={[{ name: '정확도', data: sweep.map((q) => [q.t, 100 * accuracy(q.c)] as const), tone: 'ink' }, { name: '재현율', data: sweep.map((q) => [q.t, 100 * recall(q.c)] as const), tone: 'model' }, { name: '정밀도', data: sweep.map((q) => [q.t, q.c.tp + q.c.fp ? 100 * precision(q.c) : NaN] as const), tone: 'c4', dash: true }]} />
	{/snippet}

	{#snippet limit()}
		<p>ROC 곡선은 기준을 어디에 두어야 하는지 알려 주지 않습니다. 암 하나를 놓치는 일과 헛경보 하나를 울리는 일 가운데 무엇이 얼마나 더 나쁜지는 사람이 정해야 합니다.</p>
		<p>환자의 비율이 달라져도 이 곡선은 거의 그대로입니다. 드문 병에서는 곡선이 좋아 보여도 암이라는 답의 대부분이 헛경보일 수 있습니다.</p>
		<p>이 모델은 세포핵에서 잰 값 여섯 가지로만 배운 예시이며 의료 진단에 쓰는 것이 아닙니다. 자료에는 암인 혹이 ‘악성’, 암이 아닌 혹이 ‘양성’으로 적혀 있습니다. 검사 결과가 ‘양성’이라는 말과 헷갈리기 쉬워 여기서는 쓰지 않았습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1954년 피터슨, 버드솔, 폭스가 잡음 속에 신호가 있는지 가려내는 문제를 다룬 논문에서 ROC 곡선으로 수신기의 성능을 견주었습니다. ROC는 ‘수신기 동작 특성’을 뜻하는 영어의 머리글자입니다. 이 이론은 제2차 세계대전 때의 레이더 연구에서 자라났습니다.</p>
	{/snippet}
</Sim>

<style>
	.ans { font-size: 14px; font-weight: 600; fill: var(--hand-ink); paint-order: stroke; stroke: var(--paper); stroke-width: 4px; pointer-events: none; }
	.tag { font-size: 14px; font-weight: 600; fill: var(--err-ink); paint-order: stroke; stroke: var(--paper); stroke-width: 5px; pointer-events: none; }
	.big { font-size: 26px; font-weight: 700; font-variant-numeric: tabular-nums; }
	.area { font-size: 13px; paint-order: stroke; stroke: var(--paper); stroke-width: 4px; }
	.low { display: grid; gap: 18px 30px; margin-top: 14px; align-items: start; }
	@media (min-width: 720px) { .low { grid-template-columns: 234px minmax(0, 1fr) 256px; } }
	.cm { border-collapse: separate; border-spacing: 3px; font-size: 13px; line-height: 1.4; width: 100%; table-layout: fixed; }
	.cm caption { text-align: left; font-size: 14px; font-weight: 600; padding-bottom: 4px; }
	.cm th { font-weight: 500; color: var(--ink2); padding: 2px 4px; }
	.cm tr > :first-child { width: 52px; text-align: left; padding-left: 0; }
	.cm tbody td { padding: 9px 6px 8px; text-align: center; border-radius: 2px; }
	.cm b { display: block; font-size: 25px; line-height: 1.15; }
	.ok { background: var(--good-wash); color: var(--good-ink); }
	.no { background: var(--err-wash); color: var(--err-ink); }
	.score { padding-top: 2px; }
</style>
