<script lang="ts">
	import { Sim, Plot, Handle, Player, Slider, Choice, Formula, Runner, tex, fmt, int, alpha, mark, text, type Scale } from '#kit';
	import DayMap from '../../worlds/verdict/DayMap.svelte';
	import Duo from '../../worlds/bike/Duo.svelte';
	import { BIKE_SOURCE, DAYS, facts, find, long, near, short } from '../../worlds/verdict/days.ts';
	import { cells, tint } from '../../worlds/verdict/paint.ts';
	import { field, gather, measure, own, probe, rank } from './algo.ts';
	import Around from './Around.svelte';

	const N = DAYS.length, MOST = 40, HOME = 10;
	const crowd = gather(DAYS.map((q) => q.x), DAYS.map((q) => q.y), MOST);

	/* 시험하는 두 점. 실제 날 위에 놓이면 day 가 그날의 번호, 빈자리면 −1 */
	interface Spot { x: number; y: number; day: number }
	const on = (date: string): Spot => { const day = find(date); return { x: DAYS[day].x, y: DAYS[day].y, day }; };
	/* 두 점 모두 자로 잰 평균 거리와 간격이 7.7로 같은 자리다 */
	const A: Spot = { x: -6.5, y: 14.5, day: -1 }, B: Spot = { x: 29.5, y: 4.5, day: -1 };
	let a = $state.raw(A), b = $state.raw(B);
	let k = $state(HOME);
	/* 간격을 견주어 본 이웃의 수. 0 이면 거리만 잰 것 */
	let seen = $state(0);

	const lv = $derived(measure(crowd, k));
	const look = (s: Spot) => (s.day < 0 ? probe(crowd, lv, s.x, s.y) : own(crowd, lv, s.day));
	const pa = $derived(look(a)), pb = $derived(look(b));
	const n = $derived(Math.min(seen, k)), done = $derived(seen >= k);
	const byR = $derived(rank(lv.r)), byScore = $derived(rank(lv.score));
	const top = $derived((done ? byScore : byR).slice(0, 10));
	const wet = $derived(byR.slice(0, 10).filter((i) => DAYS[i].wet).length);
	const over = (v: number) => lv.score.filter((s) => s > v).length;

	const run = new Runner({
		rate: 3,
		step() { run.rate = Math.max(3, k / 3.5); seen++; return seen < k; },
		reset() { a = A; b = B; k = HOME; seen = 0; }
	});
	/** 거리만 잰 처음과, 이웃을 모두 견준 끝 사이를 바로 오간다 */
	function to(all: boolean) { run.pause(); seen = all ? k : 0; run.count = seen; run.done = all; }
	function put(which: 'a' | 'b', p: { x: number; y: number }) {
		const q = DAYS[near(p.x, p.y)], hit = Math.hypot(q.x - p.x, q.y - p.y) < 0.45;
		const s = hit ? { x: q.x, y: q.y, day: q.i } : { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, day: -1 };
		if (which === 'a') a = s; else b = s;
		if (seen) to(true);
	}
	function set(p: Spot, q: Spot, many = HOME) { a = p; b = q; k = many; to(true); }

	/* 바탕은 이웃의 수마다 한 번만 계산한다 */
	const kept = new Map<string, ReturnType<typeof field>>();
	const strange = $derived.by(() => {
		const v = lv, all = done, mid = [...v.r].sort((p, q) => p - q)[N >> 1], far = Math.max(...v.r);
		return {
			key: `${v.k} ${all}`,
			paint(g: CanvasRenderingContext2D, s: Scale) {
				const q = cells(s, 5), id = [v.k, q.nx, q.ny].join();
				let f = kept.get(id); if (!f) kept.set(id, (f = field(crowd, v, q.nx, q.ny, q.x, q.y)));
				tint(g, s, q, all ? f.score.map((w) => (w - 1.15) / 1.6) : f.r.map((w) => (w - mid) / (far - mid)), { smooth: true });
			}
		};
	});

	function under(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, px = s.x(1) - s.x(0), ring = (x: number, y: number, r: number) => { g.beginPath(); g.arc(x, y, r * px, 0, 7); };
		g.save(); g.beginPath(); g.rect(s.l, s.t, s.r - s.l, s.b - s.t); g.clip();
		for (const [p, q] of [[a, pa], [b, pb]] as const) {
			const x = s.x(p.x), y = s.y(p.y);
			q.near.slice(0, n).forEach((o, j) => {
				const now = !done && j === n - 1;
				ring(s.x(DAYS[o].x), s.y(DAYS[o].y), lv.r[o]); if (now) { g.fillStyle = alpha(c.ink, 0.1); g.fill(); }
				g.strokeStyle = alpha(c.ink, now ? 1 : 0.55 - Math.min(0.37, k * 0.0095)); g.lineWidth = now ? 2 : 1; g.stroke();
			});
			g.strokeStyle = alpha(c.hand, k > 20 ? 0.4 : 0.65); g.lineWidth = 1.2; g.beginPath();
			for (const o of q.near) { g.moveTo(x, y); g.lineTo(s.x(DAYS[o].x), s.y(DAYS[o].y)); }
			g.stroke();
			g.strokeStyle = c.hand; g.lineWidth = 2.5; ring(x, y, q.r); g.stroke();
		}
		g.restore();
	}
	/* 두 점이 가까우면 어느 쪽의 글인지 헷갈리므로 이름을 함께 적는다 */
	const by = $derived(Math.hypot(a.x - b.x, a.y - b.y) < 14);
	const say = (name: string, q: { r: number; score: number }) => (by ? name + ' ' : '') + (done ? `이웃의 ${fmt(q.score, 1)}배` : `간격 ${fmt(q.r, 1)}`);
	const labels = $derived([{ x: a.x, y: a.y, text: say('A', pa), tone: 'hand' as const }, { x: b.x, y: b.y, text: say('B', pb), tone: 'hand' as const }]);
	/* 이웃의 동네 안에 들어 있어 실제보다 멀게 친 이웃의 수(inside)와, 자로 잰 그대로 평균한 거리(plain) */
	const raw = (s: Spot, q: { r: number; near: number[] }) => { const d = q.near.map((o) => Math.hypot(DAYS[o].x - s.x, DAYS[o].y - s.y)); return { r: q.r, plain: d.reduce((t, v) => t + v, 0) / d.length, inside: d.filter((v, j) => v < lv.last[q.near[j]]).length }; };
	const both = $derived([{ name: 'A', ...raw(a, pa) }, { name: 'B', ...raw(b, pb) }]);
	const wider = $derived(both.filter((q) => fmt(q.plain, 1) !== fmt(q.r, 1)));
	const rows = $derived([{ name: 'A', r: pa.r, each: pa.near.map((o) => lv.r[o]) }, { name: 'B', r: pb.r, each: pb.near.map((o) => lv.r[o]) }]);
	const part = (q: { r: number; near: number[] }) => { let s = 0; for (let j = 0; j < n; j++) s += q.r / lv.r[q.near[j]]; return s / Math.max(1, n); };
	const same = $derived(fmt(pa.r, 1) === fmt(pb.r, 1));

	/* 352일의 점수를 높은 차례로 늘어놓은 것 */
	const sorted = $derived(byScore.map((i) => lv.score[i]));
	const high = $derived(Math.max(2.6, sorted[0], ...(done ? [pa.score, pb.score] : [])) * 1.06);
	function slope(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c;
		g.strokeStyle = c.ink3; g.lineWidth = 1.5; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(s.l, s.y(1)); g.lineTo(s.r, s.y(1)); g.stroke(); g.setLineDash([]);
		g.beginPath(); sorted.forEach((v, i) => (i ? g.lineTo(s.x(i + 1), s.y(v)) : g.moveTo(s.x(1), s.y(v)))); g.strokeStyle = c.model; g.lineWidth = 2.5; g.stroke();
		text(g, '1이면 이웃만큼 모인 것', s.x(8), s.y(1) + 14, c.ink2, { size: 13 });
		if (done) for (const [name, v] of [['B', pb.score], ['A', pa.score]] as const) { const x = s.x(1 + sorted.filter((w) => w > v).length), y = s.y(v); mark(g, x, y, 6, c.hand, c.paper); text(g, `${name} ${fmt(v, 1)}`, x + 11, y - 8, c.ink, { size: 14, weight: 650, halo: c.paper }); }
	}
</script>

{#snippet row(name: string, s: Spot)}
	<p class="note"><b class="who">{name}</b>{#if s.day < 0}<span>지어낸 하루</span><span>{fmt(s.x, 1)}℃</span><span>대여 {int(s.y * 1000)}회</span>{:else}<b>{long(DAYS[s.day])}</b>{#each facts(DAYS[s.day]) as f (f)}<span>{f}</span>{/each}{/if}</p>
{/snippet}

<Sim
	legend={[{ tone: 'ink', text: '하루' }, { tone: 'ink', text: '비 5mm 이상 온 날', mark: 'ring' }, { tone: 'hand', text: '시험하는 점 (끌기)' }, ...(n ? [{ tone: 'ink', text: '이웃들의 간격', mark: 'line' }] as const : []), { tone: 'model', text: done ? '짙을수록 이상한 자리' : '짙을수록 드문 자리', mark: 'area' }, { tone: 'model', text: done ? '점수가 높은 10일' : '간격이 넓은 10일', mark: 'ring' }]}
	predict={{
		ask: 'A와 B는 가까운 10일까지의 평균 거리가 7.7로 같습니다. 이웃들에게도 같은 거리를 재게 해서 견주면 어느 쪽이 더 이상할까요?',
		options: ['A: 추운 날들 위쪽의 점', 'B: 비 온 날들 옆의 점', '둘이 똑같다'],
		answer: 0,
		because: 'A의 이웃인 추운 날들은 저희끼리 2.3쯤 떨어져 촘촘히 모여 있습니다. A만 그 세 배 넘게 떨어져 있습니다. B의 이웃인 비 온 날들은 저희끼리도 6이 넘게 떨어져 있으니, B는 그 사이에서 평범한 점입니다.',
		check: '‘견주기’를 누르면 이웃들의 간격이 검은 원으로 하나씩 그려집니다. 두 쪽의 원 크기를 견주어 보세요.'
	}}
	change={{ from: 'isolation-forest', text: '전체에서 얼마나 외딴지를 보지 않고, 바로 옆의 이웃들만큼 모여 있는지를 봅니다.' }}
	tries={[
		{ title: '실제 두 날로 해 보기', look: '12월 24일과 5월 18일은 간격이 3.7로 같습니다. 12월 24일은 이웃의 2.1배로 352일 가운데 점수가 가장 높고, 5월 18일은 1.0배로 평범합니다. 12월 24일에는 비가 20mm 왔습니다.', run: () => set(on('2017-12-24'), on('2018-05-18')) },
		{ title: '외딴 날의 점수 보기', look: '7월 1일은 간격이 352일 가운데 넷째로 넓은 외딴 날입니다. 비가 81mm 왔습니다. 그런데 이웃인 비 온 날들도 모두 그만큼 듬성해서 점수는 1.0입니다. 드문 곳에 있다고 모두 이상한 날은 아닙니다.', run: () => set(on('2018-07-01'), B) },
		{ title: '이웃을 3일만 보기', look: '우연히 바짝 붙은 날 두셋에 점수가 휘둘립니다. 평범하던 B가 3.4배로 뜁니다. 이웃 10일로 재면 1.1배인 6월 9일은 2.3배가 되어 352일 가운데 1위로 올라섭니다. 점수가 1.4를 넘는 날은 10일에서 30일로 늘어납니다.', run: () => set(A, B, 3) },
		{ title: '이웃을 40일로 늘리기', look: '둘레의 비 온 날만으로는 40일이 차지 않아, 멀리 있는 촘촘한 날들까지 B의 이웃이 됩니다. B는 이웃의 1.7배로 올라 A의 2.0배와 비슷해집니다.', run: () => set(A, B, 40) }
	]}
	data={BIKE_SOURCE}
>
	{#snippet intro()}
		<p>점 하나가 서울 공공자전거를 빌려준 하루입니다. 추운 날들은 왼쪽 아래에 촘촘히 모여 있고, 비 온 날들은 오른쪽 아래에 듬성듬성 흩어져 있습니다. 여기에 없던 하루 둘, A와 B를 놓아 보았습니다.</p>
	{/snippet}

	{#snippet stage()}
		<Duo>
			{#snippet main()}
				<DayMap {strange} {under} {labels} ring={top} onpick={(i) => put('a', DAYS[i])} label="기온과 하루 대여 수로 찍은 352일. 시험하는 점 둘과 그 이웃들의 간격이 원으로 그려져 있다">
					{#snippet children(s)}
						<Handle {s} x={a.x} y={a.y} r={11} inner="A" by={[0, 38]} label="시험하는 점 A" onmove={(p) => put('a', p)} />
						<Handle {s} x={b.x} y={b.y} r={11} inner="B" by={[0, 38]} label="시험하는 점 B" onmove={(p) => put('b', p)} />
					{/snippet}
				</DayMap>
			{/snippet}
			{#snippet side()}
				<Around {rows} shown={n} {k} label="A와 B의 간격을 이웃 {k}일의 간격과 견준 막대" />
			{/snippet}
		</Duo>
		<div class="notes">{@render row('A', a)}{@render row('B', b)}</div>
	{/snippet}

	{#snippet controls()}
		<Choice label="재는 방법" hideLabel value={seen ? 'near' : 'far'} options={[{ value: 'far', label: '거리만 재기' }, { value: 'near', label: '이웃과 견주기' }]} onchange={(v) => to(v === 'near')} />
		<Player {run} play="견주기" step="이웃 하나씩" />
		<Slider label="견줄 이웃 수" bind:value={k} min={3} max={MOST} f={(v) => v + '일'} onchange={() => to(seen > 0)} />
	{/snippet}

	{#snippet now()}
		{#if !n}
			<p>가까운 {k}일까지의 평균 거리를 그 점의 <b>간격</b>이라고 하겠습니다. A의 간격은 <b class="num">{fmt(pa.r, 1)}</b>, B의 간격은 <b class="num">{fmt(pb.r, 1)}</b>입니다. {same ? '거리만 재면 둘은 똑같이 이상합니다.' : `거리만 재면 ${pa.r > pb.r ? 'A' : 'B'}가 더 이상합니다.`}</p>
			{#each wider as q (q.name)}<p>{q.name}에서 이웃까지 자로 잰 평균은 {fmt(q.plain, 1)}입니다. 가까이 붙은 이웃은 더 떨어진 것으로 치는 규칙 때문에 간격은 {fmt(q.r, 1)}입니다.</p>{/each}
			<p>간격이 가장 넓은 10일은 {wet === 10 ? '모두' : `${wet}일이`} 비가 5mm 이상 온 날입니다.</p>
		{:else if !done}
			<p>A의 {n}번째 이웃은 간격이 <b class="num">{fmt(lv.r[pa.near[n - 1]], 1)}</b>, B의 {n}번째 이웃은 간격이 <b class="num">{fmt(lv.r[pb.near[n - 1]], 1)}</b>입니다.</p>
			<p>여기까지 평균하면 A는 이웃의 <b class="num">{fmt(part(pa), 1)}</b>배, B는 <b class="num">{fmt(part(pb), 1)}</b>배입니다.</p>
		{:else}
			<p>A의 간격은 이웃들의 <b class="num">{fmt(pa.score, 1)}</b>배, B의 간격은 <b class="num">{fmt(pb.score, 1)}</b>배입니다.{same && Math.abs(pa.score - pb.score) > 0.4 ? ` 간격은 ${fmt(pa.r, 1)}로 같은데 이웃들이 모인 정도가 다릅니다.` : ''}</p>
			{#if a.day >= 0}<p>{short(DAYS[a.day])}은 352일 가운데 점수로는 <b class="num">{byScore.indexOf(a.day) + 1}</b>위, 간격으로는 <b class="num">{byR.indexOf(a.day) + 1}</b>위입니다.</p>
			{:else}<p>동그라미 친 날을 누르면 A가 그리로 옮겨 가고, 그림 아래에 그날의 기록이 나옵니다.{k !== HOME ? ` 점수가 1.4를 넘는 날은 352일 가운데 ${over(1.4)}일입니다.` : ''}</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>기온 1℃ 차이와 대여 1,000회 차이를 똑같이 거리 1로 칩니다. 가까운 10일까지의 거리를 평균하면 그 점의 <b>간격</b>입니다. 원의 반지름이 바로 간격이라서, 드문 곳에 있는 점일수록 원이 큽니다.</p>
		<p>LOF는 여기서 한 번 더 잽니다. 이웃 10일에게도 저마다 간격을 재게 하고, 내 간격이 이웃의 간격보다 <b>몇 배 넓은지</b>를 평균합니다. 1에 가까우면 이웃만큼 모여 있다는 뜻이고, 클수록 혼자만 떨어져 있다는 뜻입니다. 이름은 ‘가까운 곳에서 유난한 정도’를 뜻하는 영어(Local Outlier Factor)의 머리글자입니다.</p>
		<p>우연히 딱 붙은 이웃에 휘둘리지 않도록 규칙을 하나 둡니다. 이웃에서 열째로 가까운 날까지가 그 이웃의 <b>동네</b>이고, 그 안에 들면 동네의 반지름을 거리로 씁니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\begin{aligned}\mathrm{LOF}(p)&=\frac{1}{k}\sum_{o}\frac{\hand{r(p)}}{r(o)}\\[4pt]\hand{\text{A}}:\ \live{s}{0.0}&=\frac{1}{\live{k}{00}}\Bigl(\frac{\hand{\live{r}{0.0}}}{\live{o1}{0.0}}+\frac{\hand{\live{r}{0.0}}}{\live{o2}{0.0}}+\cdots\Bigr)\end{aligned}`} live={{ k, r: fmt(pa.r, 1), o1: fmt(lv.r[pa.near[0]], 1), o2: fmt(lv.r[pa.near[1]], 1), s: done ? fmt(pa.score, 1) : '–' }} say="LOF는 이웃 k개마다 내 간격 r p를 이웃의 간격 r o로 나누어 평균한 값">
			<span class="k-hand">r(p)</span>는 시험하는 점의 간격, r(o)는 이웃 하나의 간격입니다. 이웃마다 몇 배인지 나누어 보고 k개를 평균합니다. 논문에서는 r을 뒤집은 1/r을 ‘밀도’라고 부르며, 계산한 값은 같습니다.
		</Formula>
		<Formula html={tex`r(p)=\frac{1}{k}\sum_{o}\max\bigl(d(p,o),\ d_k(o)\bigr)`} say="간격 r은 이웃까지의 거리 d를 평균한 값. 단 이웃 o에서 그의 k번째 이웃까지의 거리보다 짧으면 그 거리를 대신 넣는다">
			d는 두 날 사이의 거리이고, d<sub>k</sub>(o)는 이웃 o의 동네 반지름, 곧 o에서 k번째로 가까운 날까지의 거리입니다. 둘 가운데 큰 쪽을 넣습니다. 지금은 A의 이웃 {k}일 가운데 {both[0].inside}일, B의 이웃 가운데 {both[1].inside}일에 동네의 반지름을 넣었습니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Plot x={[0, N]} y={[0.7, high]} aspect={1.6} maxHeight={280} xticks={[1, 100, 200, 300]} xlabel="점수가 높은 차례" ylabel="점수 (이웃의 몇 배)" draw={slope} label="352일의 점수를 높은 차례로 늘어놓은 선. 맨 위 하루 말고는 뚝 끊기는 자리 없이 이어진다" />
	{/snippet}

	{#snippet limit()}
		<p>점수가 1을 넘는다고 이상한 날은 아닙니다. 그래프의 점수는 맨 위 하루 말고는 뚝 끊기는 자리 없이 이어지고, 이웃 10일로 재면 38일이 1.2를, 10일이 1.4를 넘습니다. 몇 배부터 이상하다고 할지는 사람이 정합니다.</p>
		<p>기온 1℃와 대여 1,000회를 같은 거리로 친 것도 사람이 정한 약속입니다. 이 비율을 바꾸면 이웃이 달라지고 점수도 달라집니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2000년 브로이니히와 동료들은 어떤 점이 이상한지를 전체가 아니라 가까운 이웃과 견주어 수로 나타내려고 이 방법을 냈습니다. 만든 사람 가운데 크리겔과 잔더는 DBSCAN을 만든 사람이기도 합니다.</p>
	{/snippet}
</Sim>

<style>
	.notes { display: grid; gap: 2px; margin-top: 10px; }
	.note { display: flex; flex-wrap: wrap; align-items: center; gap: 0 12px; margin: 0; font-size: 15px; line-height: 1.6; color: var(--ink2); }
	.note b { color: var(--ink); }
	.note .who { color: var(--hand-ink); }
</style>
