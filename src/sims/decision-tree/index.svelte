<script lang="ts">
	import { Sim, Plot, Handle, Chart, Player, Slider, Choice, Formula, Runner, tex, fmt, int, pct, text, type Scale } from '#kit';
	import { PENGUIN_SOURCE } from '#data/penguins.ts';
	import Plane from '../../worlds/trees/Plane.svelte';
	import TreeView from '../../worlds/trees/TreeView.svelte';
	import { dots, frame, slash, wash } from '../../worlds/trees/paint';
	import { ALL, FRESH, LEARN, MASS, SEX, WING, WORLD } from '../../worlds/trees/sexed';
	import { best, gini, grow, isLeaf, leafOf, nodes, says, split, sweep, wrong, type Node } from '../../worlds/trees/tree';

	const NAME = ['몸무게', '날개 길이'], UNIT = ['g', 'mm'], MORE = ['무거운', '날개가 긴'], LESS = ['가벼운', '날개가 짧은'];
	const val = (f: number, t: number) => (f ? fmt(t, Number.isInteger(t) ? 0 : 1) : int(Math.floor(t))) + '\u00a0' + UNIT[f];

	/* 자를 수 있는 모든 자리의 섞인 정도. 첫 질문은 배운 200마리를 모두 놓고 고른다 */
	const curve = [0, 1].map((f) => sweep(ALL, LEARN, f)), low = [0, 1].map((f) => best(ALL, LEARN, [f])!), top = best(ALL, LEARN, [0, 1])!;
	const MIX: [number, number] = [0.335, 0.51];
	const START = 4600;

	let f = $state(0);
	let at = $state.raw([START, 197]); // 특징마다 마지막으로 놓은 기준값
	const t = $derived(at[f]);
	const first = $derived(split(ALL, LEARN, f, t));
	const root = $derived(grow(ALL, LEARN, { first: { f, t }, box: WORLD }));
	const every = $derived(nodes(root));
	const total = $derived(every.filter((a) => a.cut).length);

	let upto = $state(1);
	const upTo = (d: number) => every.filter((a) => a.cut && a.depth < d).length;
	const level = $derived(Math.max(...every.filter((a) => a.cut && a.q <= upto).map((a) => a.depth)) + 1);
	const run = new Runner({ rate: 2.2, step() { upto++; return upto < total; }, reset() { upto = 1; } });
	function show(d: number) { run.pause(); upto = upTo(d); run.count = upto - 1; run.done = upto >= total; }
	const LIMIT: [number, number][] = [[MASS[0] + 30, MASS[1] - 30], [WING[0] + 1, WING[1] - 1]];
	/** 첫 질문을 옮긴다. 이미 자란 나무라면 같은 깊이까지 다시 기른다 */
	function put(g: number, v: number, d = level) {
		const [a, b] = LIMIT[g], q = g ? Math.round(v * 2) / 2 : Math.round(v / 12.5) * 12.5;
		f = g; at = at.map((o, k) => (k === g ? Math.min(b, Math.max(a, q)) : o));
		show(d);
	}

	const boxes = $derived(nodes(root, upto).filter((a) => isLeaf(a, upto)));
	const miss = $derived(wrong(root, ALL, LEARN, upto)), fresh = $derived(1 - wrong(root, ALL, FRESH, upto) / FRESH.length);
	const lone = $derived(boxes.filter((a) => a.rows.length === 1).length);

	let picked = $state<string | null>(null);
	const spot = $derived(picked ? (every.find((a) => a.id === picked) ?? null) : null);

	/* 깊이마다 맞힌 비율 */
	const depths = $derived.by(() => {
		const D = Math.max(...every.map((a) => a.depth));
		return Array.from({ length: D }, (_, i) => { const u = upTo(i + 1); return { d: i + 1, a: 1 - wrong(root, ALL, LEARN, u) / LEARN.length, b: 1 - wrong(root, ALL, FRESH, u) / FRESH.length }; });
	});

	function draw(g: CanvasRenderingContext2D, s: Scale) {
		for (const a of boxes) wash(g, s, a.box, says(a), a.rows.length ? 0.1 + 0.16 * Math.abs(a.n0 - a.n1) / a.rows.length : 0);
		text(g, '젠투', s.x(5930), s.y(212.5), s.c.ink2, { weight: 600 });
		text(g, '아델리, 턱끈', s.x(2680), s.y(173), s.c.ink2, { weight: 600 });
		for (const a of every) if (a.cut && a.q > 1 && a.q <= upto) slash(g, s, a.box, a.cut.f, a.cut.t, s.c.model, a.q === upto && !run.done ? 3 : 1.5);
		dots(g, s, LEARN, { r: 4, wrong: (i) => says(leafOf(root, (k) => ALL.x[k][i], upto)) !== ALL.y[i] });
		if (spot) frame(g, s, spot.box, s.c.ink, 2.5);
	}
	function drawCurve(g: CanvasRenderingContext2D, s: Scale, k: number) {
		g.strokeStyle = k === f ? s.c.model : s.c.rule2; g.lineWidth = 2; g.lineJoin = 'round'; g.beginPath();
		curve[k].forEach((c, i) => (i ? g.lineTo(s.x(c.t), s.y(c.mix)) : g.moveTo(s.x(c.t), s.y(c.mix)))); g.stroke();
	}
	const parts = (a: Node) => [{ n: a.n0, tone: 'c1' as const }, { n: a.n1, tone: 'c2' as const }];
	const counts = (a: Node) => (level === 1 ? `암컷 ${a.n0}, 수컷 ${a.n1}` : level < 4 ? `${a.n0} : ${a.n1}` : undefined);
	const same = (a: number, b: number) => Math.abs(a - b) < 1e-9;
</script>

<Sim
	legend={[{ tone: 'c1', text: '암컷' }, { tone: 'c2', text: '수컷', mark: 'tri' }, { tone: 'hand', text: '첫 질문 (끌어서 옮길 수 있음)', mark: 'line' }, { tone: 'model', text: '나무가 이어서 고른 질문', mark: 'line' }, { tone: 'err', text: '틀린 펭귄', mark: 'ring' }]}
	predict={{
		ask: '한 마리에 두 번까지만 물을 수 있습니다. 첫 질문으로 무엇을 고르면 마지막에 덜 틀릴까요?',
		options: ['몸무게. 이 질문 하나로도 암수가 꽤 갈린다', '날개 길이. 이 질문만으로는 암수가 거의 갈리지 않는다', '무엇부터 물어도 결과는 같다'],
		answer: 1,
		because: '날개 207mm를 기준으로 물으면 암수는 갈리지 않지만 몸집이 큰 젠투가 다른 두 종에서 떨어져 나옵니다. 그러면 두 번째 질문에서 종마다 알맞은 몸무게를 기준으로 삼을 수 있습니다. 나무는 눈앞의 질문만 견주므로 이 길을 놓칩니다.',
		check: '해 보기의 ‘날개 길이부터 묻기’를 누르고 틀린 수를 견주어 보세요.'
	}}
	change={{ from: 'knn', text: '새 펭귄이 올 때마다 이웃을 찾는 대신, 미리 만들어 둔 질문 몇 개에 답하면 끝납니다.' }}
	tries={[
		{ title: '나무가 고르는 첫 질문 보기', look: '아래 두 곡선을 통틀어 가장 낮은 자리가 몸무게 3,712g입니다. 가벼운 쪽은 67마리 가운데 59마리가 암컷이라 거의 한 가지로 모였습니다. 무거운 쪽에는 암컷 46마리가 아직 섞여 있어 질문을 더 이어 가야 합니다.', run: () => { run.reset(); put(0, top.t, 1); } },
		{ title: '첫 질문을 5,500g으로 밀기', look: '오른쪽에는 수컷 16마리만 남아 하나도 섞이지 않습니다. 그런데 왼쪽이 거의 그대로여서 섞인 정도는 별로 내려가지 않습니다.', run: () => { run.reset(); put(0, 5500, 1); } },
		{ title: '날개 길이부터 묻기', look: '207mm는 두 쪽이 모두 반반에 가까워 첫눈에는 나쁜 질문입니다. 그래도 두 번째 질문까지 마치면 27마리만 틀립니다. 두 번만 묻는 나무를 모두 견주어도 이보다 덜 틀리는 것은 없습니다. 몸무게 3,712g부터 물으면 54마리를 틀립니다.', run: () => put(1, 207, 2) },
		{ title: '끝까지 자라게 두기', look: '한 마리만 든 네모가 여럿 생기고 배운 펭귄은 거의 다 맞힙니다. 하지만 나무를 기를 때 쓰지 않은 133마리 가운데서는 77%만 맞힙니다. 깊이 3일 때의 81%보다 낮습니다.', run: () => { put(0, top.t); run.reset(); run.skip(200); } }
	]}
	data={PENGUIN_SOURCE}
>
	{#snippet intro()}
		<p>펭귄은 암컷과 수컷의 생김새가 거의 같아서, 이 펭귄들의 암수는 핏속 DNA로 가렸습니다. 여기서는 ‘몸무게가 4,600g보다 무거운가?’처럼 예와 아니요로 답하는 질문만 이어 가며 암수를 맞혀 봅니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="four">
			<div class="map">
				<Plane {draw} label="펭귄의 몸무게와 날개 길이를 찍은 그림. 질문이 평면을 네모로 나눈다" aspect={1.42} maxHeight={345} axes="y" onpress={(p) => put(f, f ? p.y : p.x)}>
					{#snippet children(s)}
						{#if f === 0}
							<line class="first" x1={s.x(t)} x2={s.x(t)} y1={s.t} y2={s.b} />
							<Handle {s} x={t} y={s.iy(s.t + 14)} axis="x" bx={LIMIT[0]} label="첫 질문의 기준 몸무게" onmove={(p) => put(0, p.x)} />
						{:else}
							<line class="first" y1={s.y(t)} y2={s.y(t)} x1={s.l} x2={s.r} />
							<Handle {s} y={t} x={s.ix(s.r - 14)} axis="y" by={LIMIT[1]} label="첫 질문의 기준 날개 길이" onmove={(p) => put(1, p.y)} />
						{/if}
					{/snippet}
				</Plane>
			</div>
			{#each [0, 1] as k (k)}
				<div class={k ? 'wing' : 'mass'}>
					<Plot x={k ? WING : MASS} y={MIX} aspect={k ? 2 : 3.2} maxHeight={156} xlabel={k ? '날개 길이 (mm)' : '몸무게 (g)'} ylabel="{NAME[k]}로 물을 때 섞인 정도" xticks={k ? [180, 200, 220] : [3000, 4000, 5000, 6000]} yticks={[0.4, 0.5]} fx={int} label="{NAME[k]}의 기준값에 따라 두 쪽이 섞인 정도" draw={(g, s) => drawCurve(g, s, k)} onpress={(p) => put(k, p.x)} cursor="pointer">
						{#snippet children(s)}
							<circle class={['low', { off: k !== f }]} cx={s.x(low[k].t)} cy={s.y(low[k].mix)} r="5.5" />
							<!-- 주황 선이 오른쪽에 바짝 오면 글자를 왼쪽으로 비킨다 -->
							{const near = $derived(k === f && t > low[k].t && s.x(t) - s.x(low[k].t) < 80)}
							<text class="lowt" text-anchor={near ? 'end' : 'start'} x={s.x(low[k].t) + (k ? 5 : 11) * (near ? -1 : 1)} y={s.y(low[k].mix) + (k ? 20 : 9)}>{val(k, low[k].t)}</text>
							{#if k === f}
								<line class="first thin" x1={s.x(t)} x2={s.x(t)} y1={s.t} y2={s.b} />
								<Handle {s} x={t} y={first.mix} axis="x" bx={LIMIT[k]} label="{NAME[k]} 기준값" onmove={(p) => put(k, p.x)} />
							{/if}
						{/snippet}
					</Plot>
				</div>
			{/each}
			<div class="tree">
				<TreeView {root} {upto} {parts} height={345} hand title={f ? `날개가 ${val(1, t)}보다 긴가?` : `몸무게가 ${val(0, t)}보다 무거운가?`} label="지금까지 자란 나무" ask={(a) => `${a.cut!.f ? '날개' : '몸무게'} ${val(a.cut!.f, a.cut!.t)}`} leaf={(a) => ({ tone: says(a) ? 'c2' : 'c1', tri: says(a) === 1, text: level === 1 ? `${SEX[says(a)]}이라고 답함` : undefined })} note={counts} {picked} onpick={(id) => (picked = id)} levels={3} />
				{#if upto === 1}<p class="hint">‘나무 키우기’를 누르면 두 쪽에서 질문이 이어집니다.</p>{/if}
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="나무 키우기" step="질문 하나 더" />
		<Slider label="이어서 묻는 횟수 (깊이)" value={level} min={1} max={12} f={(v) => v + '번'} ends={['첫 질문만', '끝까지']} onchange={show} />
		<Choice label="첫 질문으로 물을 것" value={f} options={[{ value: 0, label: '몸무게' }, { value: 1, label: '날개 길이' }]} onchange={(k) => put(k, at[k])} />
	{/snippet}

	{#snippet now()}
		{#if upto === 1}
			<p>{LESS[f]} 쪽에는 암컷 {first.l0}, 수컷 {first.l1}마리, {MORE[f]} 쪽에는 암컷 {first.r0}, 수컷 {first.r1}마리가 있습니다. 두 쪽의 섞인 정도는 평균 <b class="num">{fmt(first.mix, 3)}</b>입니다.</p>
			{#if same(first.mix, top.mix)}
				<p>두 곡선을 통틀어 가장 낮은 자리입니다. 나무는 이 질문을 첫 질문으로 고릅니다.</p>
			{:else if same(first.mix, low[f].mix)}
				<p>날개 길이로 물을 때는 가장 낮지만, 몸무게 곡선에는 {fmt(top.mix, 3)}까지 내려가는 자리가 있습니다. 나무는 그쪽을 고릅니다.</p>
			{:else}
				<p>이 곡선에서 가장 낮은 자리는 {val(f, low[f].t)}이고, 거기서는 {fmt(low[f].mix, 3)}입니다.</p>
			{/if}
		{:else}
			<p>질문 <b class="num">{upto}</b>개로 평면을 네모 {boxes.length}개로 나누었습니다. 네모마다 더 많은 쪽을 답으로 삼으면 배운 200마리 가운데 <b class="num">{miss}</b>마리를 틀립니다.</p>
			<p>나무를 기를 때 쓰지 않은 {FRESH.length}마리 가운데서는 <b class="num">{pct(fresh)}</b>{'\u2060'}를 맞힙니다.{#if lone > 1}&ensp;한 마리만 든 네모가 {lone}개 있습니다.{/if}</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>질문 하나는 평면을 둘로 가릅니다. 좋은 질문은 갈라진 두 쪽이 저마다 <b>한 가지로 모이게</b> 하는 질문입니다. 그래서 자를 수 있는 자리를 모두 대어 보고, 두 쪽의 섞인 정도가 가장 낮은 자리를 고릅니다.</p>
		<p>갈라진 두 쪽에서도 같은 일을 되풀이합니다. 새 질문은 자기 네모 안의 펭귄만 보고 고르므로 평면이 점점 작은 네모로 나뉩니다. 새 펭귄이 오면 위에서부터 질문에 답하며 내려가고, 마지막에 닿은 네모에 더 많은 쪽을 답으로 삼습니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`G=1-\ca{p_{\text{암}}}^2-\cb{p_{\text{수}}}^2`} say="섞인 정도 G는 1에서 암컷 비율의 제곱과 수컷 비율의 제곱을 뺀 값">
			한쪽의 섞인 정도입니다. p는 그쪽에 있는 암컷과 수컷의 비율입니다. 한 가지만 있으면 0, 반반이면 0.5입니다. ‘지니 불순도’라고 부릅니다.
		</Formula>
		<Formula html={tex`\frac{\live{nl}{000}\times \live{gl}{0.000}\;+\;\live{nr}{000}\times \live{gr}{0.000}}{200}=\hand{\live{mix}{0.000}}`} live={{ nl: first.l0 + first.l1, gl: fmt(gini(first.l0, first.l1), 3), nr: first.r0 + first.r1, gr: fmt(gini(first.r0, first.r1), 3), mix: fmt(first.mix, 3) }} say="왼쪽 마릿수 곱하기 왼쪽의 섞인 정도에 오른쪽 마릿수 곱하기 오른쪽의 섞인 정도를 더해 전체 마릿수 200으로 나눈 값">
			첫 질문으로 갈라진 두 쪽의 G를 <b>마릿수가 많은 쪽을 그만큼 크게 쳐서</b> 평균했습니다. 곡선 위 <span class="k-hand">주황 점</span>의 높이가 이 값입니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="깊이에 따라 맞힌 비율" height={250} xlabel="이어서 묻는 횟수 (깊이)" ylabel="맞힌 비율" fy={(v) => pct(v)} fx={(v) => String(Math.round(v))} x={[1, 12]} y={[0.45, 1]} series={[{ name: '배운 200마리', data: depths.map((d) => [d.d, d.a] as const), tone: 'ink3', dash: true }, { name: '떼어 둔 133마리', data: depths.map((d) => [d.d, d.b] as const), tone: 'model' }]} vline={{ at: level, text: '지금' }} />
	{/snippet}

	{#snippet limit()}
		<p>그때그때 눈앞에서 가장 나은 질문만 고르므로, 다 자란 나무가 가장 좋은 나무라는 보장은 없습니다. 가능한 나무를 모두 견주려 해도 질문이 몇 개만 늘면 경우의 수가 너무 많아집니다.</p>
		<p>배운 자료가 조금만 바뀌어도 위쪽 질문이 달라지고, 그 아래가 통째로 바뀌기도 합니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1963년 미시간 대학교의 모건과 손퀴스트가 설문 조사 자료를 묶음으로 자꾸 갈라 가며 살피는 방법을 내놓았습니다. 1984년에는 브라이먼, 프리드먼, 올셴, 스톤이 《분류와 회귀 나무》라는 책에서, 나무를 일부러 크게 기른 다음 쓸모없는 가지를 쳐 내는 방법까지 정리했습니다.</p>
	{/snippet}
</Sim>

<style>
	.four { display: grid; grid-template-columns: minmax(0, 1.62fr) minmax(0, 1fr); gap: 6px 30px; align-items: start; }
	.first { stroke: var(--hand); stroke-width: 3; pointer-events: none; }
	.thin { stroke-width: 1.5; }
	.low { fill: var(--paper); stroke: var(--model); stroke-width: 2.5; pointer-events: none; }
	.low.off { stroke: var(--ink3); }
	.lowt { font-size: 13px; font-weight: 500; paint-order: stroke; stroke: var(--paper); stroke-width: 4px; pointer-events: none; }
	.map { grid-area: 1 / 1; }
	.tree { grid-area: 1 / 2; position: relative; }
	.mass { grid-area: 2 / 1; }
	.wing { grid-area: 2 / 2; }
	.hint { position: absolute; left: 0; right: 0; top: 218px; margin: 0; font-size: 14px; line-height: 1.6; color: var(--ink3); }
	@media (max-width: 640px) {
		.four { grid-template-columns: minmax(0, 1fr); gap: 14px; }
		.map, .tree, .mass, .wing { grid-area: auto; }
	}
</style>
