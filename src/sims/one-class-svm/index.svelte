<script lang="ts">
	import { Sim, Plot, Handle, Player, Slider, Formula, Runner, tex, fmt, pct, alpha, contours, text, type Scale } from '#kit';
	import DayMap from '../../worlds/verdict/DayMap.svelte';
	import DayNote from '../../worlds/verdict/DayNote.svelte';
	import Duo from '../../worlds/bike/Duo.svelte';
	import { BIKE_SOURCE, DAYS, find, short, YR, type Day } from '../../worlds/verdict/days.ts';
	import { cells, tint } from '../../worlds/verdict/paint.ts';
	import { edge, height, outside, solve, surface, type Fence } from './algo.ts';
	import Tally from './Tally.svelte';

	/* 비가 5mm 이상 온 날을 뺀 303일이 ‘마른 날’. 하루 걸러 하루씩 배우고 나머지는 시험할 때만 쓴다 */
	const dry = DAYS.filter((q) => !q.wet);
	const SETS = { half: dry.filter((_, k) => k % 2 === 0), spring: dry.filter((q) => q.d.date < '2018-06-01') };
	const SIGMA = [1, 1.5, 2, 3, 4, 6, 8, 12], HOME = 6;

	let set = $state<keyof typeof SETS>('half');
	let nu = $state(0.1);
	let shape = $state(HOME);
	/* 지금까지 시험한 날의 수 */
	let t = $state(0);
	let pick = $state(-1);
	/* 울타리를 아직 끌어 보지 않았다. 그림 속 도움말을 보일지 정한다 */
	let fresher = $state(true);

	const learned = $derived(SETS[set]), X = $derived(learned.map((q) => q.x)), Y = $derived(learned.map((q) => q.y));
	const known = $derived(new Set(learned.map((q) => q.i)));
	const tests = $derived(DAYS.filter((q) => !known.has(q.i)));
	const sigma = $derived(SIGMA[shape]);
	const fence = $derived(solve(X, Y, nu, sigma));
	const h = $derived(DAYS.map((q) => height(fence, q.x, q.y)));
	const out = (q: Day) => outside(h[q.i]);
	const met = $derived(new Set(tests.slice(0, t).map((q) => q.i)));
	const done = $derived(t >= tests.length);

	const lost = $derived(learned.filter(out).length);
	const fresh = $derived(tests.filter((q) => !q.wet)), rainy = $derived(tests.filter((q) => q.wet).sort((a, b) => b.d.rain - a.d.rain || a.i - b.i));
	const count = (v: readonly Day[]) => { const m = v.filter((q) => met.has(q.i)); return { n: m.length, out: m.filter(out).length }; };
	const cf = $derived(count(fresh)), cr = $derived(count(rainy)), heavy = $derived(rainy.filter((q) => q.d.rain >= 20));
	const byHeight = (v: readonly Day[]) => [...v].sort((a, b) => h[a.i] - h[b.i]);
	const groups = $derived([
		{ name: '배운 마른 날', note: set === 'half' ? '마른 날을 하루 걸러 하루씩' : '12월부터 5월까지', days: byHeight(learned).map(out) },
		{ name: '처음 보는 마른 날', days: [...byHeight(fresh.filter((q) => met.has(q.i))).map(out), ...fresh.filter((q) => !met.has(q.i)).map(() => null)] },
		{ name: '비 온 날', note: '비가 많이 온 차례', days: rainy.map((q) => (met.has(q.i) ? out(q) : null)) }
	]);

	const run = new Runner({
		rate: 16,
		step() { pick = tests[t].i; t++; if (t >= tests.length && run.playing) pick = -1; return t < tests.length; },
		reset() { set = 'half'; nu = 0.1; shape = HOME; t = 0; pick = -1; fresher = true; }
	});
	/** 시험을 모두 마친 상태로 바로 간다 */
	function finish(which: keyof typeof SETS, v: number, wide: number, day = -1) { run.pause(); fresher = false; set = which; nu = v; shape = wide; t = SETS[which].length ? DAYS.length - SETS[which].length : 0; pick = day; run.count = t; run.done = true; }

	/* 울타리를 손으로 끌기. 기온 18℃에서 울타리의 아래쪽 변을 잡아 위아래로 옮기면, 그 자리를 지나는 비율을 찾는다 */
	const GRIP = 18, foot = (f: Fence) => {
		let top = 0, best = 0;
		for (let y = YR[0]; y <= YR[1]; y += 0.5) { const v = height(f, GRIP, y); if (v > best) { best = v; top = y; } }
		return best >= 1 ? edge(f, GRIP, top, YR[0]) : null;
	};
	const NUS = Array.from({ length: 46 }, (_, k) => (5 + k) / 100), tables = new Map<string, (number | null)[]>();
	const grip = $derived(sigma >= 6 ? foot(fence) : null);
	function pull(y: number) {
		fresher = false;
		const id = `${set} ${shape}`; let v = tables.get(id);
		if (!v) tables.set(id, (v = NUS.map((q) => foot(solve(X, Y, q, sigma)))));
		let b = -1, best = Infinity; v.forEach((e, k) => { if (e === null) return; const d = Math.abs(e - y) + 2 * Math.abs(NUS[k] - nu); if (d < best) { best = d; b = k; } });
		if (b >= 0) nu = NUS[b];
	}

	const key = $derived(`${set} ${shape} ${nu}`);
	const strange = $derived.by(() => { const f = fence; return { key, paint(g: CanvasRenderingContext2D, s: Scale) { const q = cells(s, 5); tint(g, s, q, surface(f, q.nx, q.ny, q.x, q.y).map((v) => 1 - v), { smooth: true }); contours(g, s, (x, y) => height(f, x, y), [1], s.c.model, 2.75, 5); } }; });
	/* 울타리를 정하는 날의 고리. 많아지면 가늘게 두른다 */
	function rings(g: CanvasRenderingContext2D, s: Scale) {
		const many = fence.sv.length > 40, k = s.w < 460 ? 0.82 : 1;
		g.strokeStyle = many ? alpha(s.c.model, 0.75) : s.c.model; g.lineWidth = many ? 1 : 2;
		for (const i of fence.sv) { g.beginPath(); g.arc(s.x(X[i]), s.y(Y[i]), (many ? 6.5 : 8) * k, 0, 7); g.stroke(); }
	}
	const labels = $derived(pick >= 0 && !run.playing ? [{ x: DAYS[pick].x, y: DAYS[pick].y, text: `${short(DAYS[pick])} ${out(DAYS[pick]) ? '밖' : '안'}`, tone: 'hand' as const }] : []);

	/* 기온 18℃를 따라 위아래로 자른 언덕 */
	function slice(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, m = 160, at = (k: number) => YR[0] + ((YR[1] - YR[0]) * k) / m, g2 = 1 / (2 * sigma * sigma);
		const total = new Float64Array(m + 1);
		g.save(); g.beginPath(); g.rect(s.l, s.t, s.r - s.l, s.b - s.t); g.clip();
		g.strokeStyle = alpha(c.model, 0.4); g.lineWidth = 1;
		for (const i of fence.sv) {
			const w = (fence.a[i] / fence.rho) * Math.exp(-g2 * (fence.x[i] - GRIP) ** 2); if (w < 0.004 && sigma > 2) continue;
			g.beginPath();
			for (let k = 0; k <= m; k++) { const v = w * Math.exp(-g2 * (fence.y[i] - at(k)) ** 2); if (k) g.lineTo(s.x(at(k)), s.y(v)); else g.moveTo(s.x(at(k)), s.y(v)); }
			g.stroke();
		}
		for (let k = 0; k <= m; k++) total[k] = height(fence, GRIP, at(k));
		g.fillStyle = alpha(c.model, 0.16); g.beginPath(); g.moveTo(s.x(at(0)), s.y(1));
		for (let k = 0; k <= m; k++) g.lineTo(s.x(at(k)), s.y(Math.max(1, total[k]))); g.lineTo(s.x(at(m)), s.y(1)); g.fill();
		g.strokeStyle = c.model; g.lineWidth = 2.5; g.beginPath(); for (let k = 0; k <= m; k++) if (k) g.lineTo(s.x(at(k)), s.y(total[k])); else g.moveTo(s.x(at(k)), s.y(total[k])); g.stroke();
		g.strokeStyle = c.ink; g.lineWidth = 1.5; g.setLineDash([6, 4]); g.beginPath(); g.moveTo(s.l, s.y(1)); g.lineTo(s.r, s.y(1)); g.stroke(); g.setLineDash([]);
		g.restore();
		text(g, '울타리 높이 ρ', s.l + 6, s.y(1) - 10, c.ink, { size: 13, weight: 600, halo: c.paper });
	}
	const share = $derived(fence.a.length * nu);
</script>

<Sim
	legend={[{ tone: 'ink', text: '배운 마른 날' }, { tone: 'ink3', text: '처음 보는 마른 날' }, { tone: 'ink', text: '비 5mm 이상 온 날', mark: 'ring' }, { tone: 'model', text: '울타리', mark: 'line' }, { tone: 'model', text: '울타리를 정하는 날', mark: 'ring' }, { tone: 'model', text: '짙을수록 이상한 자리', mark: 'area' }]}
	predict={{
		ask: '울타리는 마른 날만 보고 쳤습니다. 비에 대해서는 아무것도 알려 주지 않았습니다. 비가 20mm 이상 온 19일 가운데 울타리 밖에 놓이는 날은 얼마나 될까요?',
		options: ['거의 없다', '절반쯤', '대부분'],
		answer: 2,
		because: '19일 가운데 16일이 밖에 놓입니다. 비가 많이 오면 같은 기온의 마른 날보다 자전거를 훨씬 덜 빌려 가서, 배운 날들이 모인 자리를 벗어납니다. 비라는 까닭은 모르지만 평소와 다르다는 것은 알아챕니다.',
		check: '‘시험하기’를 누르고 ‘비 온 날’의 점을 보세요. 비가 많이 온 날부터 늘어놓았습니다.'
	}}
	change={{ from: 'lof', text: '새 날이 올 때마다 이웃을 찾아 견주지 않습니다. 정상인 날만 모아 미리 쳐 둔 울타리의 안인지 밖인지만 봅니다.' }}
	tries={[
		{ title: '울타리를 절반까지 조이기', look: '밖에 놓인 비 온 날이 49일 가운데 27일에서 37일로 늘어납니다. 대신 멀쩡한 마른 날도 151일 가운데 79일이 밖으로 밀려납니다. 이상한 날을 놓치는 일과 멀쩡한 날을 의심하는 일 가운데 무엇이 더 곤란한지에 따라 조일 만큼이 달라집니다.', run: () => finish('half', 0.5, HOME) },
		{ title: '겨울과 봄만 보고 배우기', look: '5월까지의 마른 날 161일로 친 울타리는 더운 날을 본 적이 없습니다. 6월부터의 마른 날은 142일 가운데 115일이 밖에 놓입니다. 이상한 날이 아니라 처음 보는 날입니다.', run: () => finish('spring', 0.1, HOME) },
		{ title: '언덕을 아주 좁게 하기', look: '울타리가 배운 날 둘레의 작은 섬으로 조각납니다. 배운 날은 모두 안에 있는데, 처음 보는 마른 날은 151일 가운데 123일이 밖입니다. 정상이 어떤 모습인지 배우지 못하고 배운 날만 외웠습니다.', run: () => finish('half', 0.1, 0) },
		{ title: '가장 많이 빌려 간 날 보기', look: '6월 13일은 비가 오지 않은 지방선거일입니다. 한 해에서 자전거를 가장 많이 빌려 간 탓에 울타리 밖에 놓였습니다. 밖이라고 해서 나쁜 날은 아닙니다.', run: () => finish('half', 0.1, HOME, find('2018-06-13')) }
	]}
	data={BIKE_SOURCE}
>
	{#snippet intro()}
		<p>자전거를 빌려준 날 가운데 비가 거의 오지 않은 ‘마른 날’만 골라 보여 줍니다. 비 온 날이 어떤 모습인지는 가르치지 않습니다. 마른 날들 둘레에 울타리를 쳐 두고, 처음 보는 날이 그 안에 드는지 봅니다.</p>
	{/snippet}

	{#snippet stage()}
		<Duo>
			{#snippet main()}
				<DayMap {strange} {labels} over={rings} tone={(q) => (known.has(q.i) || q.wet ? 'ink' : 'ink3')} faint={(q) => !known.has(q.i) && !met.has(q.i)} picked={pick >= 0 ? pick : undefined} onpick={(i) => { run.pause(); pick = i; }} label="기온과 하루 대여 수로 찍은 352일. 마른 날 {learned.length}일을 배워 친 울타리가 둘러져 있다">
					{#snippet children(s)}
						{#if grip !== null}<Handle {s} x={GRIP} y={grip} axis="y" r={10} label="울타리의 아래쪽 변. 위로 끌면 조여진다" onmove={(p) => pull(p.y)} />{#if fresher}<text class="pull" x={s.x(GRIP - 6.5)} y={s.y(grip - 7.5)}>끌어서 조이기</text>{/if}{/if}
					{/snippet}
				</DayMap>
			{/snippet}
			{#snippet side()}<Tally {groups} />{/snippet}
		</Duo>
		<div class="note">
			{#if pick >= 0 && !run.playing}<DayNote i={pick}><span>{out(DAYS[pick]) ? '울타리 밖' : '울타리 안'}</span></DayNote>{:else if run.playing}<p>날짜 차례로 하루씩 넣어 보고 있습니다.</p>{:else}<p>그림에서 아무 날이나 누르면 그날의 기록이 여기에 나옵니다.</p>{/if}
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="시험하기" step="하루 더" />
		<Slider label="밖에 두어도 되는 비율" bind:value={nu} min={0.05} max={0.5} step={0.01} f={(v) => pct(v)} />
		<Slider label="언덕의 폭" bind:value={shape} min={0} max={SIGMA.length - 1} f={(v) => String(SIGMA[v])} ends={['구불구불', '매끈']} />
	{/snippet}

	{#snippet now()}
		{#if !t}
			<p>마른 날 {learned.length}일만 보고 울타리를 쳤습니다. 많아야 {Math.floor(share)}일까지 밖에 둘 수 있는데, 지금은 <b class="num">{lost}</b>일이 밖에 남았습니다.</p>
			<p>‘시험하기’를 누르면 울타리를 칠 때 쓰지 않은 {tests.length}일이 날짜 차례로 들어옵니다.</p>
		{:else if !done}
			<p>{short(tests[t - 1])}은 {tests[t - 1].wet ? `비가 ${tests[t - 1].d.rain}mm 온 날입니다.` : '마른 날입니다.'} 울타리 <b>{out(tests[t - 1]) ? '밖' : '안'}</b>에 놓였습니다.</p>
			<p>지금까지 비 온 날은 {cr.n}일 가운데 <b class="num">{cr.out}</b>일, 처음 보는 마른 날은 {cf.n}일 가운데 <b class="num">{cf.out}</b>일이 밖입니다.</p>
		{:else}
			<p>비 온 날은 {cr.n}일 가운데 <b class="num">{cr.out}</b>일, 처음 보는 마른 날은 {cf.n}일 가운데 <b class="num">{cf.out}</b>일이 밖입니다.</p>
			<p>비가 20mm 이상 온 {heavy.length}일만 보면 <b class="num">{heavy.filter(out).length}</b>일이 밖입니다.{sigma >= 6 && nu < 0.3 ? ' 주황 점을 위로 끌어 울타리를 조여 보세요.' : ''}</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>배운 날마다 둥근 언덕을 쌓습니다. 겹치는 곳은 높이를 더합니다. 높이가 정해 둔 선을 넘는 땅이 울타리 안입니다. 새 날이 들어오면 그 자리의 높이만 재면 됩니다.</p>
		<p>언덕의 크기는 되도록 덜 겹치게 나누어 줍니다. 그러면 많이 겹치는 한가운데의 언덕은 크기가 0이 되고, 주로 가장자리의 날들이 남습니다. 파란 고리를 두른 이 날들이 <b>서포트 벡터</b>이고, 지금은 배운 {learned.length}일 가운데 {fence.sv.length}일입니다.</p>
		<p>하루가 맡을 수 있는 크기에는 한도가 있습니다. 밖에 두어도 되는 비율을 높이면 한도가 작아져 더 많은 날이 언덕을 나누어 맡고, 울타리는 안쪽으로 물러납니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`f(x)=\sum_i \alpha_i\,e^{-\lVert x-x_i\rVert^2/2\sigma^2}-\model{\rho}`} say="f x는 배운 날마다 알파 곱하기 폭 시그마인 언덕의 높이를 모두 더하고 로를 뺀 값">
			x는 시험하는 날, x<sub>i</sub>는 배운 날입니다. e가 붙은 항이 폭 σ인 언덕 하나이고 α가 그 크기입니다. <span class="k-model">ρ</span>는 울타리의 높이라서, f가 0보다 작으면 울타리 밖입니다.{#if pick >= 0}{' '}지금 고른 {short(DAYS[pick])}은 높이가 울타리의 <b class="num">{fmt(h[pick], 2)}</b>배입니다.{/if}
		</Formula>
		<Formula html={tex`\min_{\alpha}\ \frac12\sum_{i,j}\alpha_i\alpha_jK_{ij},\quad 0\le\alpha_i\le\frac{1}{\hand{\nu}n}=\frac{1}{\hand{\live{nu}{0.00}}\times\live{n}{000}}`} live={{ nu: fmt(nu), n: learned.length }} say="알파 i와 알파 j와 두 날의 가까운 정도 K를 곱해 모두 더한 값을 가장 작게 한다. 알파는 0 이상이고 뉴 곱하기 n 분의 1 이하다">
			K는 두 날의 언덕이 겹치는 정도로, 같은 자리면 1이고 멀수록 0에 가깝습니다. α를 모두 더하면 1이 되게 합니다. 울타리 밖에 남는 날은 모두 α가 한도 1/νn에 닿은 날이라서, νn = {fmt(share, 1)}일보다 많아질 수 없습니다. <span class="k-hand">ν</span>가 바로 밖에 두어도 되는 비율입니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<p class="cap">기온 18℃를 따라 위아래로 자른 언덕</p>
		<Plot x={YR} y={[0, 1.42]} aspect={1.6} maxHeight={280} yticks={[0, 0.5, 1]} xlabel="하루 대여 수 (천 회)" ylabel="높이 (울타리 = 1)" draw={slice} label="기온 18℃에서 자른 언덕의 단면. 가는 선이 언덕 하나하나이고 굵은 선이 모두 더한 높이다" />
	{/snippet}

	{#snippet limit()}
		<p>울타리 밖이라고 고장이나 사고는 아닙니다. 배운 날들과 다르다는 뜻일 뿐이라 처음 보는 정상도 밖에 놓입니다. 왜 다른지는 그날의 기록을 사람이 살펴야 합니다.</p>
		<p>비가 조금 온 날은 기온과 대여 수가 마른 날과 비슷해서 안에 남는 일이 많습니다. 이 두 가지만 보는 울타리로는 가려낼 길이 없습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1999년 쇨코프와 동료들은 이름표가 없는 자료에서 대부분이 모여 있는 영역을 찾고, 그 밖의 낯선 자료를 가려내려고 서포트 벡터 방법을 넓혔습니다. 자세한 내용을 담은 논문은 2001년에 학술지에 실렸습니다.</p>
	{/snippet}
</Sim>

<style>
	.note { margin-top: 10px; min-height: 26px; }
	.note p { margin: 0; font-size: 15px; line-height: 1.6; color: var(--ink2); }
	.pull { font-size: 14px; font-weight: 600; fill: var(--hand-ink); paint-order: stroke; stroke: var(--paper); stroke-width: 4px; pointer-events: none; }
	.cap { margin: 0 0 4px; font-size: 14px; font-weight: 600; line-height: 1.5; }
	@media (max-width: 640px) { .note { min-height: 50px; } }
</style>
