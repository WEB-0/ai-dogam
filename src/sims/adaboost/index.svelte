<script lang="ts">
	import { Sim, Plot, Chart, Player, Slider, Btn, Formula, Runner, rng, tex, alpha, fmt, int, josa, mark, pct, text, type Scale } from '#kit';
	import { PENGUIN_SOURCE } from '#data/penguins.ts';
	import { add, presort, record, signs, start, type Line } from './algo';
	import { BILL, CHIN, FRESH, LEARN, MASS } from './chin';
	import Lines from './Lines.svelte';

	const MOST = 100, WHAT = ['부리', '몸무게'];
	const truth = signs(CHIN.y), sorted = presort(CHIN, LEARN);
	/* 이름표를 바꾼 펭귄. 배우는 200마리에서만 바꾼다 */
	let flipped = $state.raw<readonly number[]>([]);
	let n = $state(1);
	const y = $derived.by(() => { const v = Int8Array.from(truth); for (const i of flipped) v[i] = -v[i]; return v; });
	const teach = (v: Int8Array) => { let p = start(truth.length, LEARN); const all = [p]; for (let t = 0; t < MOST; t++) all.push((p = add(CHIN, v, LEARN, sorted, p))); return all; };
	const course = $derived(teach(y));
	const lines = $derived(course[n].lines), w = $derived(course[n].w), last = $derived(lines[n - 1]);
	const miss = (ls: readonly Line[], v: Int8Array, rows: readonly number[]) => record(ls, CHIN, v, rows).map((a) => Math.round(rows.length * (1 - a)));
	const seen = $derived(miss(course[MOST].lines, y, LEARN)), fresh = $derived(miss(course[MOST].lines, truth, FRESH));
	const clean = miss(teach(truth)[MOST].lines, truth, FRESH);

	let reach = $state(1); // 지금까지 가 본 선의 수. 그래프는 여기까지만 그려 앞날을 미리 보이지 않는다
	const run = new Runner({ rate: 3, step() { n++; reach = Math.max(reach, n); return n < MOST; }, reset() { n = reach = 1; flipped = []; } });
	function set(k: number) { run.pause(); n = k; reach = Math.max(reach, k); run.count = k - 1; run.done = k >= MOST; }

	/* 선은 저마다 한쪽 축만 보므로, 합은 가로축의 합과 세로축의 합으로 갈라진다 */
	const rays = $derived([0, 1].map((f) => {
		const at = [...new Set(lines.filter((l) => l.f === f).map((l) => l.t))].sort((a, b) => a - b);
		const mid = [at.length ? at[0] - 1 : 0, ...at.map((t, i) => (i + 1 < at.length ? (t + at[i + 1]) / 2 : t + 1))];
		return { at, sum: mid.map((v) => lines.reduce((s, l) => s + (l.f === f ? l.a * (v > l.t ? l.s : -l.s) : 0), 0)) };
	}));
	const loud = $derived(lines.reduce((s, l) => s + l.a, 0));
	const says = $derived((i: number) => (lines.reduce((s, l) => s + l.a * (CHIN.x[l.f][i] > l.t ? l.s : -l.s), 0) > 0 ? 1 : -1));
	const top = $derived(LEARN.reduce((b, i) => (w[i] > w[b] ? i : b), LEARN[0]));
	const size = (i: number) => Math.min(26, Math.max(1.8, 3.4 * Math.sqrt(w[i] * LEARN.length)));
	const byWeight = $derived([...LEARN].sort((a, b) => w[b] - w[a]));
	const word = (l: Line) => `${l.f ? '몸무게' : '부리 길이'} ${l.f ? int(l.t) + 'g' : fmt(l.t, 1) + 'mm'}보다 ${l.f ? (l.s > 0 ? '무거우면' : '가벼우면') : l.s > 0 ? '길면' : '짧으면'} 턱끈`;
	/* 한쪽에 거의 모두가 몰린 선은 모두에게 같은 답을 하는 셈이다 */
	const small = $derived.by(() => { const k = LEARN.filter((i) => CHIN.x[last.f][i] > last.t).length; return Math.min(k, LEARN.length - k); });

	function draw(g: CanvasRenderingContext2D, s: Scale) {
		const [a, b] = rays, X = [s.l, ...a.at.map(s.x), s.r].map((v) => Math.max(s.l, Math.min(s.r, v))), Y = [s.b, ...b.at.map(s.y), s.t].map((v) => Math.max(s.t, Math.min(s.b, v)));
		a.sum.forEach((p, i) => b.sum.forEach((q, j) => {
			const v = p + q;
			g.fillStyle = alpha(v > 0 ? s.c.c2 : s.c.c1, 0.08 + 0.34 * Math.min(1, (1.6 * Math.abs(v)) / loud));
			g.fillRect(X[i], Y[j + 1], X[i + 1] - X[i], Y[j] - Y[j + 1]);
		}));
		g.strokeStyle = s.c.model; g.lineWidth = 2.25; g.lineCap = 'round'; g.beginPath();
		a.sum.forEach((p, i) => b.sum.forEach((q, j) => {
			if (i && p + q > 0 !== a.sum[i - 1] + q > 0) { g.moveTo(X[i], Y[j]); g.lineTo(X[i], Y[j + 1]); }
			if (j && p + q > 0 !== p + b.sum[j - 1] > 0) { g.moveTo(X[i], Y[j]); g.lineTo(X[i + 1], Y[j]); }
		}));
		g.stroke();
		if (n > 1) { g.lineWidth = 1.75; g.setLineDash([3, 5]); g.beginPath(); if (last.f) { g.moveTo(s.l, s.y(last.t)); g.lineTo(s.r, s.y(last.t)); } else { g.moveTo(s.x(last.t), s.t); g.lineTo(s.x(last.t), s.b); } g.stroke(); g.setLineDash([]); }
		for (const i of byWeight) {
			const r = size(i), x = s.x(CHIN.x[0][i]), q = s.y(CHIN.x[1][i]), chin = y[i] > 0, wrong = says(i) !== y[i];
			mark(g, x, q, r, s.c[chin ? 'c2' : 'c1'], s.c.paper, chin ? 'tri' : 'dot');
			if (wrong) { g.strokeStyle = s.c.err; g.lineWidth = 1.75; g.beginPath(); g.arc(x, q, r + 3, 0, 7); g.stroke(); }
			if (flipped.includes(i)) { g.strokeStyle = s.c.hand; g.lineWidth = 2.5; g.beginPath(); g.arc(x, q, r + (wrong ? 6.5 : 4), 0, 7); g.stroke(); }
		}
		for (const [t, x, q] of [['아델리', 34.5, 4950], ['젠투', 42.7, 5950], ['턱끈', 56.5, 3050]] as const) text(g, t, s.x(x), s.y(q), s.c.ink2, { size: 14, weight: 600, align: 'center', halo: s.c.paper });
	}
	/** 누른 자리에서 가장 가까운 배우는 펭귄의 이름표를 바꾼다 */
	function flip(p: { x: number; y: number }) {
		const far = (i: number) => Math.hypot(((CHIN.x[0][i] - p.x) / 30) * 440, ((CHIN.x[1][i] - p.y) / 3900) * 330) - size(i);
		const i = LEARN.reduce((b, k) => (far(k) < far(b) ? k : b), LEARN[0]);
		if (far(i) > 10) return;
		flipped = flipped.includes(i) ? flipped.filter((k) => k !== i) : [...flipped, i];
	}
	const spoil = (k: number) => rng(78).shuffle(LEARN).slice(0, k);

	const curve = Array.from({ length: 99 }, (_, i) => { const e = 0.005 + i * 0.005; return [e, 0.5 * Math.log((1 - e) / e)] as const; });
	function drawSay(g: CanvasRenderingContext2D, s: Scale) {
		g.strokeStyle = s.c.ink3; g.lineWidth = 2; g.beginPath(); let pen = false;
		for (const [e, a] of curve) { if (a > s.yd[1]) continue; if (pen) g.lineTo(s.x(e), s.y(a)); else g.moveTo(s.x(e), s.y(a)); pen = true; }
		g.stroke();
		lines.forEach((l, k) => { if (k < n - 1) mark(g, s.x(l.err), s.y(l.a), 4, alpha(s.c.model, 0.35), undefined); });
		mark(g, s.x(last.err), s.y(last.a), 7, s.c.model, s.c.paper);
		text(g, '방금 더한 선', s.x(last.err) - 12, s.y(last.a) + 14, s.c.ink, { align: 'right', weight: 650, halo: s.c.paper });
		text(g, '동전 던지기', s.x(0.5), s.y(0) - 40, s.c.ink2, { align: 'right', halo: s.c.paper });
		g.strokeStyle = s.c.ink3; g.lineWidth = 1; g.beginPath(); g.moveTo(s.x(0.485), s.y(0) - 30); g.lineTo(s.x(0.499), s.y(0) - 4); g.stroke();
	}
</script>

<Sim
	legend={[{ tone: 'c2', text: '턱끈', mark: 'tri' }, { tone: 'c1', text: '나머지' }, { tone: 'model', text: '모두 더한 답의 경계', mark: 'line' }, { tone: 'model', text: '방금 더한 선', mark: 'dash' }, { tone: 'err', text: '틀린 펭귄', mark: 'ring' }, ...(flipped.length ? [{ tone: 'hand' as const, text: '이름표를 바꾼 펭귄', mark: 'ring' as const }] : [])]}
	predict={{
		ask: '가로나 세로로 선 하나만 그어 턱끈펭귄을 가려내면 200마리 가운데 35마리를 틀립니다. 이런 선을 다섯 개까지 더하면 몇 마리를 틀릴까요?',
		options: ['35마리쯤 그대로다', '8마리쯤으로 준다', '한 마리도 틀리지 않는다'],
		answer: 1,
		because: '둘째 선부터는 앞에서 틀린 펭귄을 더 크게 칩니다. 그래서 같은 자리에 또 긋지 않고 앞의 선이 놓친 쪽을 맡습니다. 세로선과 가로선의 말을 더하면 선 하나로는 못 만드는 모서리 모양이 됩니다.',
		check: '‘선 하나 더’를 네 번 누르며 파란 경계를 보세요. 틀린 수는 넷째 선에서 늘었다가 다섯째 선에서 확 줄어듭니다.'
	}}
	change={{ from: 'random-forest', text: '따로따로 배워 한 표씩 던지는 대신, 앞에서 틀린 점을 더 크게 치며 차례로 배우고 발언권도 다르게 가집니다.' }}
	tries={[
		{ title: '선 다섯 개로 모서리 만들기', look: '틀린 펭귄이 35마리에서 8마리로 줄어듭니다. 턱끈이라고 답하는 자리가 부리가 길고 가벼운 쪽 모서리에만 남습니다.', run: () => { flipped = []; set(5); } },
		{ title: '이름표 한 장을 잘못 붙이기', look: '아델리 무리 속 한 마리에 턱끈 이름표를 붙였습니다. 선 열다섯 개 만에 이 한 마리가 전체 비중의 20%를 차지합니다.', run: () => { flipped = [50]; set(15); } },
		{ title: '이름표 서른 장을 잘못 붙이기', look: '새 펭귄에서 틀리는 수가 선 스무 개일 때는 8마리인데 백 개에서는 12마리입니다. 잘못 붙은 이름표까지 맞히려고 경계가 갈라집니다.', run: () => { flipped = spoil(30); set(MOST); } },
		{ title: '바른 이름표로 선 백 개 더하기', look: '배운 펭귄은 하나도 틀리지 않습니다. 새 펭귄에서 틀리는 수는 스무 개일 때와 같은 5마리입니다.', run: () => { flipped = []; set(MOST); } }
	]}
	data={PENGUIN_SOURCE}
>
	{#snippet intro()}
		<p>턱끈펭귄은 부리가 길고 몸이 가볍습니다. 부리만 보면 젠투펭귄이, 몸무게만 보면 아델리펭귄이 섞여 들어옵니다. 선 하나만 그을 줄 아는 모델을 차례로 이어 붙여 턱끈을 가려내 봅니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="two">
			<div>
				<p class="cap">선 {n}개를 더한 답 <span>선들이 많이 틀린 점일수록 큽니다. 누르면 이름표가 바뀝니다.</span></p>
				<Plot x={BILL} y={MASS} aspect={1.2} maxHeight={425} xlabel="부리 길이 (mm)" ylabel="몸무게 (g)" xticks={[35, 40, 45, 50, 55, 60]} yticks={[3000, 4000, 5000, 6000]} fy={int} {draw} onpress={flip} cursor="pointer" label="부리 길이와 몸무게로 본 펭귄 200마리. 선 {n}개를 더한 답은 {seen[n]}마리를 틀린다" />
			</div>
			<div>
				<p class="cap">선마다 하는 답과 발언권 {#if n > 12}<span>마지막 12개</span>{/if}</p>
				<Lines {lines} x={BILL} y={MASS} label="더한 선 {n}개. 마지막은 {word(last)}, 발언권 {fmt(last.a)}" />
				<Chart label="선의 수에 따라 틀린 비율" height={178} xlabel="더한 선의 수" ylabel="틀린 비율" x={[1, MOST]} y={[0, 0.32]} fy={(v) => pct(v)} fx={(v) => String(Math.round(v))} series={[{ name: '배운 200마리', data: seen.map((v, i) => [i, v / LEARN.length] as const).slice(1, reach + 1), tone: 'ink3', dash: true }, { name: '새 142마리', data: fresh.map((v, i) => [i, v / FRESH.length] as const).slice(1, reach + 1), tone: 'model' }]} vline={{ at: n, text: '' }} />
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="선 더하기" step="선 하나 더" />
		<Slider label="더한 선의 수" value={n} min={1} max={MOST} f={(v) => v + '개'} onchange={set} />
		<Btn onclick={() => (flipped = [])} disabled={!flipped.length}>이름표 되돌리기</Btn>
	{/snippet}

	{#snippet now()}
		<p>{n === 1 ? '선 하나로는' : `선 ${josa(n + '개', '을')} 더하면`} 배운 200마리 가운데 <b class="num">{seen[n]}</b>마리, 처음 보는 142마리 가운데 <b class="num">{fresh[n]}</b>마리를 틀립니다.</p>
		{#if w[top] > 0.05}
			<p>가장 큰 점 하나가 전체 비중의 <b class="num">{pct(w[top])}</b>{'\u2060'}를 차지합니다. 고르게 나눈 몫의 {Math.round(w[top] * LEARN.length)}배입니다.{#if flipped.includes(top)}&ensp;이름표를 바꾼 바로 그 펭귄입니다.{/if}</p>
		{:else if n > 1 && seen[n] > seen[n - 1] + 4}
			<p>방금 더한 선 때문에 틀린 수가 {seen[n - 1]}마리에서 늘었습니다.{#if small < 10}&ensp;거의 모두에게 같은 답을 하는 선이라 합 전체를 한쪽으로 밀었습니다.{:else}&ensp;선이 몇 개 안 될 때는 하나에 답이 크게 흔들립니다.{/if}</p>
		{:else}
			<p>방금 더한 선은 ‘{word(last)}’{'\u2060'}입니다. {n > 1 ? '큰 점일수록 크게 쳐서 ' : ''}{pct(last.err)}{'\u2060'}를 틀리므로 발언권은 {fmt(last.a)}입니다.</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>처음에는 200마리의 <b>비중</b>이 모두 같습니다. 비중은 그 펭귄을 틀렸을 때 얼마나 크게 치는지를 나타냅니다. 선 하나를 긋고, 틀린 펭귄의 비중은 키우고 맞힌 펭귄의 비중은 줄입니다. 다음 선은 이 비중으로 쳐서 가장 적게 틀리는 자리에 긋습니다. 그러면 앞의 선이 놓친 펭귄을 맡게 됩니다.</p>
		<p>답할 때는 선들의 말을 모두 더합니다. 적게 틀린 선일수록 <b>발언권</b>이 커서 합에 크게 들어갑니다. 합이 턱끈 쪽으로 기울면 턱끈이라고 답합니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{\alpha}=\frac12\ln\frac{1-\err{\varepsilon}}{\err{\varepsilon}}=\frac12\ln\frac{\live{r}{0.000}}{\err{\live{e}{0.000}}}=\model{\live{a}{0.00}}`} live={{ r: fmt(1 - last.err, 3), e: fmt(last.err, 3), a: fmt(last.a) }} say="발언권 알파는 2분의 1 곱하기, 맞힌 비중 나누기 틀린 비중의 자연로그">
			<span class="k-err">ε</span>은 방금 더한 선이 틀린 펭귄의 비중을 모두 더한 값이고, <span class="k-model">α</span>가 그 선의 발언권입니다. ln은 자연로그로, 안의 수가 1이면 0이고 커질수록 함께 커집니다.
		</Formula>
		<Formula html={tex`w_i\;\leftarrow\;\frac{w_i}{Z}\times\begin{cases}e^{\model{\alpha}}&\text{틀렸으면}\\e^{-\model{\alpha}}&\text{맞혔으면}\end{cases}`} say="틀린 펭귄의 비중에는 e의 알파 제곱을, 맞힌 펭귄의 비중에는 e의 마이너스 알파 제곱을 곱하고 합이 1이 되게 나눈다">
			비중 w를 고치는 식입니다. e는 약 2.718인 수입니다. 비중이 같던 두 펭귄 가운데 방금 틀린 쪽이 맞힌 쪽의 <b class="num">{fmt((1 - last.err) / last.err, 1)}</b>배가 되었습니다. Z는 비중의 합을 다시 1로 맞추는 수입니다.
		</Formula>
		<Formula html={tex`H(x)=\operatorname{sign}\Big(\sum_{t}\model{\alpha_t}\,h_t(x)\Big)`} say="H x는 알파 t 곱하기 h t x를 모두 더한 값의 부호">
			h<sub>t</sub>는 t번째 선의 답입니다. 턱끈이면 1, 나머지면 −1입니다. sign은 부호만 보라는 뜻이라, 합이 0보다 크면 턱끈이라고 답합니다. 큰 그림의 바탕이 짙을수록 이 합이 0에서 멉니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Plot x={[0, 0.52]} y={[0, 2.2]} aspect={1.5} maxHeight={300} xticks={[0, 0.1, 0.2, 0.3, 0.4, 0.5]} yticks={[0, 0.5, 1, 1.5, 2]} fx={(v) => pct(v)} xlabel="비중으로 잰 틀린 비율 ε" ylabel="발언권 α" draw={drawSay} label="틀린 비율에 따른 발언권. 절반을 틀리면 발언권이 0이다" />
		<p class="note">점 하나가 지금까지 더한 선 하나입니다. 절반을 틀리는 선은 동전 던지기와 같아서 발언권이 없습니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>이름표가 잘못 붙은 펭귄인지 원래 가려내기 어려운 펭귄인지 구별하지 못합니다. 둘 다 틀릴 때마다 비중만 커집니다.</p>
		<p>앞의 선이 무엇을 틀렸는지 알아야 다음 선을 그으므로, 랜덤 포레스트처럼 여럿이 동시에 배울 수 없습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1988년 마이클 컨스와 레슬리 밸리언트는 동전 던지기보다 조금 나은 모델을 원하는 만큼 정확한 모델로 바꿀 수 있는지 물었습니다. 로버트 샤피어가 1990년 논문에서 그렇다고 증명했고, 1995년 요아브 프로인드와 함께 에이다부스트를 내놓았습니다. ‘에이다’는 틀린 정도에 맞추어(adaptive) 발언권을 정한다는 뜻입니다.</p>
	{/snippet}
</Sim>

<style>
	.two { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); gap: 6px 28px; align-items: start; }
	.cap { margin: 0 0 6px; font-size: 14px; font-weight: 600; line-height: 1.5; }
	.cap span { margin-left: 6px; font-weight: 400; color: var(--ink2); }
	.note { margin: 4px 0 0; font-size: 14px; line-height: 1.6; color: var(--ink2); }
	@media (max-width: 640px) { .two { grid-template-columns: minmax(0, 1fr); gap: 14px; } }
</style>
