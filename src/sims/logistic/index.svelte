<script lang="ts">
	import { Sim, Player, Slider, Toggle, Chart, Formula, Plot, Runner, tex, fmt, int, pct, rgba, mark, paintField, text, sigmoid, type Scale } from '#kit';
	import Scatter from '../../worlds/penguins/Scatter.svelte';
	import Newcomer from '../../worlds/penguins/Newcomer.svelte';
	import { FLIPPER, keep, MASS, PENGUINS, PENGUIN_SOURCE, SP_MARK, SP_TONE, speciesLegend } from '../../worlds/penguins/penguins.ts';
	import { best, flat, learn, line, loss, plain, prepare, right, z as score, type Fit } from './algo.ts';

	const STEP = 3; // 견주어 볼 때 늘려 보는 날개 길이 (mm)
	const yes = (k: number) => PENGUINS.map((b) => (b[0] === k ? 1 : 0)), wing = PENGUINS.map((b) => b[3]);
	const JOBS = {
		gentoo: { who: '젠투', k: 2, task: prepare(wing.map((v) => [v]), yes(2)), rule: line(wing, yes(2)) },
		chin: { who: '턱끈', k: 1, task: prepare(wing.map((v) => [v]), yes(1)), rule: line(wing, yes(1)) },
		both: { who: '젠투', k: 2, task: prepare(PENGUINS.map((b) => [b[3], b[4]]), yes(2)), rule: null }
	} as const;
	type Job = keyof typeof JOBS;
	const BEST: Record<Job, Fit> = { gentoo: best(JOBS.gentoo.task), chin: best(JOBS.chin.task), both: best(JOBS.both.task) };
	const START = { x: 200, m: 4400 };

	let job = $state<Job>('gentoo');
	let x = $state(START.x);
	let m = $state(START.m);
	let straight = $state(false);
	let f = $state.raw<Fit>(BEST.gentoo);
	let steps = $state(0); // 지금까지 배운 걸음. 0 이면 다 배운 곡선을 보이는 중
	const J = $derived(JOBS[job]);
	const two = $derived(job === 'both');

	const run = new Runner({
		rate: 30,
		step() {
			if (run.count === 0) { f = flat(J.task); steps = 0; }
			/* 재생할 때는 뒤로 갈수록 한 번에 여러 걸음을 배운다. 갈수록 조금씩만 바뀌기 때문이다 */
			const n = run.playing ? 1 + Math.floor(0.3 * steps ** (2 / 3)) : 1;
			let g = f;
			for (let i = 0; i < n; i++) g = learn(J.task, g, 2);
			steps += n;
			const end = g.every((v, i) => Math.abs(v - BEST[job][i]) < 0.02);
			f = end ? BEST[job] : g;
			return !end;
		},
		reset() { x = START.x; m = START.m; straight = false; job = 'gentoo'; f = BEST.gentoo; steps = 0; }
	});
	/** 문제를 바꾸면 다 배운 곡선부터 보인다 */
	function begin(j: Job, at = x, ruler = false) { run.pause(); run.count = 0; run.done = false; steps = 0; job = j; x = at; straight = ruler; f = BEST[j]; }

	const ask = (v: number) => sigmoid(score(J.task, f, two ? [v, m] : [v]));
	const p = $derived(ask(x));
	const q = $derived(ask(x + STEP));
	const way = $derived(plain(J.task, f));
	const mid = $derived(-(way.b + (two ? way.w[1] * m : 0)) / way.w[0]);
	const top = $derived(Math.max(...wing.map(ask)));
	const hits = $derived(right(J.task, f));
	const ruler = $derived(J.rule ? J.rule.slope * x + J.rule.at0 : 0);
	const kind = $derived(p > 0.5 ? (J.k as 1 | 2) : undefined);
	/* 뒤에 오는 말이 % 다음에서 줄이 바뀌지 않도록 폭 없는 이음 글자를 붙인다 */
	const per = (v: number, d = 0) => pct(v, d) + '\u2060';
	const said = (v: number) => (v < 0.001 ? '0.1% 미만' : v > 0.999 ? '99.9% 이상' : per(v, v < 0.0995 || v > 0.9005 ? 1 : 0));

	/* 날개 길이마다 몇 마리인지 쌓은 점. 찾는 종은 100% 위로, 나머지는 0% 아래로 */
	function stacks(g: CanvasRenderingContext2D, s: Scale) {
		const wide = s.ux >= 8, bin = wide ? 1 : 2, r = wide ? 4 : 3;
		const rows = PENGUINS.map((b) => ({ k: b[0], up: b[0] === J.k, at: Math.floor(b[3] / bin) * bin + (bin - 1) / 2 })).sort((a, b) => a.k - b.k);
		const n = new Map<string, number>(), high = { true: 0, false: 0 };
		for (const b of rows) { const key = `${b.up}${b.at}`, c = (n.get(key) ?? 0) + 1; n.set(key, c); high[`${b.up}`] = Math.max(high[`${b.up}`], c); }
		const over = Math.min(4.6, (s.y(1) - s.t - 14) / high.true), under = Math.min(4.6, (s.b - s.y(0) - 16) / high.false);
		n.clear();
		for (const b of rows) {
			const key = `${b.up}${b.at}`, i = n.get(key) ?? 0;
			n.set(key, i + 1);
			mark(g, s.x(b.at), b.up ? s.y(1) - 11 - i * over : s.y(0) + 11 + i * under, r, s.c[SP_TONE[b.k]], s.c.paper, SP_MARK[b.k]);
		}
	}
	function sCurve(g: CanvasRenderingContext2D, s: Scale) {
		g.beginPath();
		for (let a = s.l; a <= s.r; a += 2) { const v = s.y(sigmoid(score(J.task, f, [s.ix(a)]))); if (a === s.l) g.moveTo(a, v); else g.lineTo(a, v); }
	}
	function curve(g: CanvasRenderingContext2D, s: Scale) {
		const seg = (x0: number, y0: number, x1: number, y1: number, color: string, w: number, dash: number[] = []) => { g.strokeStyle = color; g.lineWidth = w; g.setLineDash(dash); g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); g.setLineDash([]); };
		seg(s.l, s.y(0), s.r, s.y(0), s.c.rule2, 1); seg(s.l, s.y(1), s.r, s.y(1), s.c.rule2, 1); seg(s.l, s.y(0.5), s.r, s.y(0.5), s.c.ink3, 1, [4, 4]);
		if (s.w > 560) text(g, `50%를 넘으면 ${J.who === '젠투' ? '젠투라고' : '턱끈이라고'} 답한다`, J.who === '젠투' ? s.l + 8 : s.r - 8, s.y(0.5) - 11, s.c.ink3, { align: J.who === '젠투' ? 'left' : 'right' });
		stacks(g, s);
		const px = s.x(x), py = s.y(p), next = s.x(x + STEP);
		if (straight && J.rule) {
			/* 0과 1 사이는 먹색, 벗어난 곳은 자홍 */
			const { slope, at0 } = J.rule, Y = (v: number) => s.y(slope * v + at0), a = Math.max(s.xd[0], Math.min(-at0 / slope, (1 - at0) / slope)), b = Math.min(s.xd[1], Math.max(-at0 / slope, (1 - at0) / slope));
			g.save(); g.beginPath(); g.rect(s.l, s.t, s.r - s.l, s.b - s.t); g.clip();
			seg(s.x(s.xd[0]), Y(s.xd[0]), s.x(s.xd[1]), Y(s.xd[1]), s.c.paper, 6);
			seg(s.x(s.xd[0]), Y(s.xd[0]), s.x(a), Y(a), s.c.err, 3); seg(s.x(a), Y(a), s.x(b), Y(b), s.c.ink2, 2); seg(s.x(b), Y(b), s.x(s.xd[1]), Y(s.xd[1]), s.c.err, 3);
			g.restore();
		}
		seg(px, s.b, px, straight ? Math.min(py, s.y(ruler)) : py, s.c.hand, 1.5, [3, 4]);
		if (!straight) seg(px, py, s.l, py, s.c.model, 1.5, [3, 4]);
		sCurve(g, s); g.strokeStyle = s.c.paper; g.lineWidth = 6; g.stroke();
		sCurve(g, s); g.strokeStyle = s.c.model; g.lineWidth = 2.5; g.stroke();
		if (straight) mark(g, px, s.y(ruler), 6, ruler < 0 || ruler > 1 ? s.c.err : s.c.ink2, s.c.paper);
		else { seg(px, py, next, py, s.c.hand, 2); seg(next, py, next, s.y(q), s.c.model, 6); } // 3mm 를 늘렸을 때 확률이 바뀌는 만큼
	}
	/* 두 특징을 함께 볼 때: 평면의 자리마다 확률을 색의 짙기로 */
	const back = keep();
	function field(g: CanvasRenderingContext2D, s: Scale) {
		back(g, s, f.join(), (c) => paintField(c, s, (u, v) => rgba(s.c.model, 0.3 * sigmoid(way.w[0] * u + way.w[1] * v + way.b)), 3, true));
	}
	function levels(g: CanvasRenderingContext2D, s: Scale) {
		for (const lv of [0.1, 0.5, 0.9]) {
			const at = (v: number) => (Math.log(lv / (1 - lv)) - way.b - way.w[1] * v) / way.w[0], u = at(s.yd[1]);
			g.save(); g.beginPath(); g.rect(s.l, s.t, s.r - s.l, s.b - s.t); g.clip();
			g.strokeStyle = s.c.model; g.lineWidth = lv === 0.5 ? 2.5 : 1.8; g.setLineDash(lv === 0.5 ? [] : [6, 5]);
			g.beginPath(); g.moveTo(s.x(at(s.yd[0])), s.b); g.lineTo(s.x(u), s.t); g.stroke();
			g.restore();
			if (u > s.xd[0] && u < s.xd[1]) text(g, pct(lv), s.x(u), s.t - 9, s.c.ink, { align: 'center', weight: 600 });
		}
	}
	const bell = $derived(Array.from({ length: 121 }, (_, i) => { const v = 172 + i / 2; return [v, 100 * (ask(v + STEP) - ask(v))] as const; }));
	const rise = $derived(100 * (q - p));
</script>

<Sim
	legend={[...speciesLegend(), { tone: 'hand', text: '새 펭귄 (끌어서 옮기기)', mark: 'ring' }, { tone: 'model', text: two ? '젠투일 확률이 같은 자리' : `${J.who}일 확률`, mark: 'line' }, ...(straight ? [{ tone: 'ink2' as const, text: '직선의 답', mark: 'line' as const }, { tone: 'err' as const, text: '0%보다 작거나 100%보다 큰 답', mark: 'line' as const }] : [])]}
	predict={{
		ask: '날개가 똑같이 3mm 더 길다면, 젠투일 확률은 어떤 펭귄에게서 가장 많이 오를까요?',
		options: ['확률이 1%쯤인 펭귄', '확률이 50%쯤인 펭귄', '확률이 99%쯤인 펭귄', '어느 펭귄이나 똑같이 오른다'],
		answer: 1,
		because: '206mm인 펭귄은 날개가 3mm 더 길면 34%에서 77%로 뜁니다. 200mm인 펭귄은 1.2%에서 7.4%로, 215mm인 펭귄은 99.3%에서 99.9%로 조금만 오릅니다. S자 곡선은 가운데가 가파르고 양 끝이 평평합니다.',
		check: '새 펭귄을 왼쪽 끝에서 오른쪽 끝까지 끌면서 굵은 파란 막대의 길이를 보세요. 날개가 3mm 더 길 때 확률이 바뀌는 만큼입니다.'
	}}
	change={{ from: 'knn', text: '펭귄을 모두 기억해 두고 이웃에게 묻는 대신, 배운 숫자 두 개로 확률을 계산합니다.' }}
	tries={[
		{ title: '날개가 206mm인 펭귄', look: '경계에 걸친 펭귄입니다. 34%인 확률이 날개가 3mm만 더 길면 77%로 뜁니다. 자로 조금만 잘못 재도 답이 바뀌는 자리입니다.', run: () => begin('gentoo', 206) },
		{ title: '날개가 228mm인 펭귄을 직선으로', look: '직선은 젠투일 확률이 116%라고 답합니다. 날개가 189mm보다 짧은 펭귄에게는 0%보다 작은 답을 냅니다. S자 곡선은 아무리 멀리 가도 0%와 100% 사이에 머뭅니다.', run: () => begin('gentoo', 228, true) },
		{ title: '날개와 몸무게를 함께 보기', look: 'S자 곡선을 쓰지만 답이 갈리는 파란 선은 곧습니다. 확률이 10%인 자리와 90%인 자리도 나란한 직선입니다. 바탕이 짙을수록 젠투일 확률이 높은데, 이 선들을 가로지를 때만 빠르게 짙어집니다.', run: () => { begin('both', 206); m = 4600; } },
		{ title: '날개로 턱끈 찾기', look: '거의 평평한 선이 나옵니다. 턱끈의 날개는 세 종 가운데 중간쯤이라 왼쪽에도 오른쪽에도 다른 종이 있습니다. S자 곡선은 한쪽으로만 오르거나 내려서 가운데만 골라내지 못합니다.', run: () => begin('chin', 200) }
	]}
	data={PENGUIN_SOURCE}
>
	{#snippet intro()}
		<p>젠투펭귄은 다른 두 종보다 날개가 깁니다. 그래도 205mm쯤에는 세 종이 섞여 있어, 딱 잘라 답하기보다 확률로 말하는 편이 낫습니다. 종을 아는 펭귄 가운데 젠투는 100% 선 위에, 나머지는 0% 선 아래에 점으로 쌓았습니다.</p>
	{/snippet}

	{#snippet stage()}
		{#if two}
			<Scatter x={FLIPPER} y={MASS} under={field} over={levels} maxHeight={428} aspect={1.8} r={4} label="날개 길이와 몸무게를 함께 본 그림. 바탕이 짙을수록 젠투일 확률이 높다">
				{#snippet children(s)}
					<text class="say" x={s.x(x) + 20} y={s.y(m) + 5}><tspan class="b">젠투일 확률 {said(p)}</tspan></text>
					<Newcomer {s} {x} y={m} {kind} text="" onmove={(v) => { x = Math.round(v.x); m = Math.round(v.y / 10) * 10; }} />
				{/snippet}
			</Scatter>
		{:else}
			<Plot x={FLIPPER.range} y={[-0.52, 1.28]} yticks={[0, 0.25, 0.5, 0.75, 1]} fy={(v) => pct(v)} xlabel="날개 길이 (mm)" ylabel="{J.who}일 확률" label="날개 길이에 따라 {J.who}일 확률이 어떻게 바뀌는지 보인 그림" draw={curve} maxHeight={428} aspect={1.8}>
				{#snippet children(s)}
					{const low = $derived(p < 0.5)}
					{const wish = $derived(low === way.w[0] > 0)}
					{const left = $derived(wish ? s.x(x) - 146 > s.l : s.x(x) + 146 > s.r)}
					{const tight = $derived(s.w < 460)}
					<!-- 글자는 곡선이 지나지 않는 쪽에 둔다. 좁은 화면에서는 늘 비어 있는 왼쪽 위에 -->
					{const at = $derived(tight ? { x: s.l + 6, y: s.y(0.86), end: false } : straight ? { x: s.x(x) > s.r - 136 ? s.x(x) - 14 : s.r - 6, y: s.y(0.4), end: true } : { x: s.x(x) + (left ? -16 : 16), y: s.y(p) + (low ? -38 : 34), end: left })}
					<text class="say" text-anchor={at.end ? 'end' : 'start'} x={at.x} y={at.y}><tspan class="b">{straight ? '곡선의 답' : `${J.who}일 확률`} {said(p)}</tspan><tspan x={at.x} dy="1.45em">{straight ? `직선의 답 ${pct(ruler)}` : `${STEP}mm 더 길면 ${said(q)}`}</tspan></text>
					<Newcomer {s} {x} y={p} {kind} text="" axis="x" bx={[172, 231]} onmove={(v) => (x = Math.round(v.x))} />
				{/snippet}
			</Plot>
		{/if}
	{/snippet}

	{#snippet controls()}
		<Slider label="새 펭귄의 날개 길이" bind:value={x} min={172} max={231} f={(v) => `${v}mm`} ends={['짧다', '길다']} />
		<Player {run} play="처음부터 학습" step="한 걸음" always />
		<Toggle label="직선과 견주기" bind:checked={straight} disabled={two} />
	{/snippet}

	{#snippet now()}
		{#if steps > 0 && !run.done}
			<p>평평한 곡선에서 시작해 <b class="num">{int(steps)}</b>걸음 배웠습니다. 맞힌 펭귄은 342마리 가운데 <b class="num">{hits}</b>마리입니다.</p>
			<p>곡선이 가팔라지면서 새 펭귄의 확률도 {said(p)}로 바뀌었습니다.</p>
		{:else if straight}
			<p>날개가 {x}mm인 새 펭귄이 {J.who}일 확률을 S자 곡선은 <b class="num">{said(p)}</b>, 직선은 <b class="num">{per(ruler)}</b>라고 답합니다.</p>
			{#if ruler > 1}<p>확률은 100%를 넘을 수 없으니 직선의 답은 확률로 읽을 수 없습니다.</p>{:else if ruler < 0}<p>확률은 0%보다 작을 수 없으니 직선의 답은 확률로 읽을 수 없습니다.</p>{:else}<p>직선은 어디서나 3mm에 {fmt(300 * Math.abs(J.rule?.slope ?? 0), 1)}%포인트씩 똑같이 바뀝니다.</p>{/if}
		{:else if two}
			<p>날개가 {x}mm이고 몸무게가 {int(m)}g인 새 펭귄이 젠투일 확률은 <b class="num">{said(p)}</b>입니다.</p>
			<p>같은 몸무게라면 날개가 {fmt(mid, 1)}mm보다 길 때 젠투라고 답합니다. 이렇게 답하면 342마리 가운데 <b class="num">{hits}</b>마리를 맞힙니다.</p>
		{:else}
			<p>날개가 {x}mm인 새 펭귄이 {J.who}일 확률은 <b class="num">{said(p)}</b>입니다. 3mm 더 길었다면 <b class="num">{said(q)}</b>입니다.</p>
			{#if job === 'chin'}
				<p>342마리 가운데 가장 높은 확률도 {per(top)}라서 아무에게도 턱끈이라고 답하지 않습니다. 턱끈 68마리를 모두 놓칩니다.</p>
			{:else}
				<p>날개가 {fmt(mid, 1)}mm보다 길면 확률이 50%를 넘어 젠투라고 답합니다. 이렇게 답하면 342마리 가운데 <b class="num">{hits}</b>마리를 맞힙니다.</p>
			{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>먼저 날개 길이로 <b>점수</b>를 매깁니다. 길이가 기준보다 얼마나 긴지에 가파르기를 곱한 값입니다. 점수는 끝없이 크거나 작을 수 있어서 S자 모양의 <b>시그모이드 함수</b>에 넣어 0%와 100% 사이로 눌러 줍니다. 점수가 0이면 확률은 50%입니다.</p>
		<p>배우는 것은 기준이 되는 자리와 가파르기, 두 숫자입니다. 평평한 곡선에서 시작해 젠투에게는 더 높은 확률을, 아닌 펭귄에게는 더 낮은 확률을 주는 쪽으로 두 숫자를 조금씩 고칩니다. 위아래의 두 무리가 겹치지 않을수록 곡선은 가팔라집니다.</p>
	{/snippet}

	{#snippet formula()}
		{#if two}
			<Formula html={tex`\model{z}=\live{w}{0}\times\hand{\live{x}{0}}+\live{u}{0}\times\hand{\live{m}{0}}-\live{b}{0}=\model{\live{z}{0}}`} live={{ w: fmt(way.w[0], 4), x, u: fmt(way.w[1], 6), m: int(m), b: fmt(-way.b, 2), z: fmt(score(J.task, f, [x, m])) }} say="점수 z는 날개 길이와 몸무게에 저마다 가중치를 곱해 더하고 기준을 뺀 값">
				<span class="k-hand">새 펭귄</span>의 날개 길이와 몸무게에 저마다 정해진 수를 곱해 더하고, 기준이 되는 수를 뺍니다. 점수가 0인 자리를 모두 이으면 곧은 직선이 됩니다.
			</Formula>
		{:else}
			<Formula html={tex`\model{z}=\live{w}{0}\times(\hand{\live{x}{0}}-\live{c}{0})=\model{\live{z}{0}}`} live={{ w: fmt(way.w[0], 3), x, c: fmt(mid, 2), z: fmt(score(J.task, f, [x])) }} say="점수 z는 가파르기에 새 펭귄의 날개 길이와 기준의 차이를 곱한 값">
				<span class="k-hand">새 펭귄</span>의 점수입니다. 맨 앞의 수가 가파르기이고, 괄호 안의 뒤쪽 수가 확률이 50%가 되는 날개 길이입니다.
			</Formula>
		{/if}
		<Formula html={tex`\model{p}=\frac{1}{1+e^{-\model{z}}}=\model{\live{p}{0}}`} live={{ p: fmt(p, 3) }} say="확률 p는 1 나누기, 1 더하기 e의 마이너스 z제곱">
			점수를 확률로 바꾸는 시그모이드 함수입니다. e는 약 2.718인 수입니다. 점수가 클수록 분모가 1에 가까워져 확률도 1에 다가갑니다. 점수가 0보다 한참 작으면 분모가 아주 커져 확률은 0에 다가갑니다.
		</Formula>
		<Formula html={tex`L=-\frac{1}{342}\sum_{i=1}^{342}\ln \model{p_i}=\live{L}{0}`} live={{ L: fmt(loss(J.task, f), 3) }} say="손실 L은 펭귄마다 정답에 준 확률의 로그를 평균 내어 부호를 바꾼 값">
			<span class="k-model">p<sub>i</sub></span>는 i번째 펭귄의 정답에 준 확률입니다. 자연로그(ln)는 확률이 1이면 0이고, 0에 가까울수록 끝없이 작아집니다. 그래서 정답을 모두 확신하면 L은 0이고, 엉뚱한 답을 확신할수록 L이 크게 늘어납니다. 배운다는 것은 이 값을 줄이는 일입니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="날개가 3mm 더 길 때 확률이 바뀌는 만큼" height={290} y={job === 'chin' ? [-8, 54] : [0, 54]} xlabel="날개 길이 (mm)" ylabel="3mm 더 길 때 바뀌는 확률 (%포인트)" fy={(v) => fmt(v, 0)} vline={{ at: x, text: `${x}mm에서 ${rise > 0 ? '+' : ''}${fmt(rise, 1)}` }}
			series={[...(J.rule ? [{ name: '직선', data: [[172, 100 * J.rule.slope * STEP], [232, 100 * J.rule.slope * STEP]] as const, tone: 'ink3' as const, dash: true }] : []), { name: 'S자 곡선', data: bell, tone: 'model' as const }]} />
	{/snippet}

	{#snippet limit()}
		<p>특징이 커질 때 확률은 한쪽으로만 움직입니다. ‘중간쯤일 때만 맞다’ 같은 답은 내지 못합니다. 특징이 둘이어도 경계는 곧은 직선이라, 한 무리가 다른 무리를 둥글게 감싸고 있으면 가르지 못합니다. 날개 길이를 제곱한 값처럼 새 특징을 사람이 만들어 넣어 주면 휜 경계도 낼 수 있습니다.</p>
		<p>여기서 말하는 확률은 이 342마리에서 배운 것입니다. 날개를 다르게 잰 자료나 다른 곳에서 온 펭귄에게는 맞지 않을 수 있습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>S자 곡선은 1838년 벨기에의 수학자 베르훌스트(Verhulst)가 인구가 끝없이 늘지 못하고 멈추는 모습을 나타내려고 썼습니다. 로지스틱이라는 이름도 그가 붙였습니다. 1944년 미국의 통계학자 조지프 버크슨은 약의 농도에 따라 죽는 비율을 이 곡선으로 맞추었습니다. 1958년 영국의 데이비드 콕스가 0과 1로 나뉘는 결과의 확률이 하나 또는 여러 값에 따라 어떻게 달라지는지 계산하는 방법으로 정리했습니다.</p>
	{/snippet}
</Sim>

<style>
	.say { font-size: 15px; fill: var(--ink2); paint-order: stroke; stroke: var(--paper); stroke-width: 5px; stroke-linejoin: round; pointer-events: none; }
	.b { fill: var(--ink); font-weight: 650; }
</style>
