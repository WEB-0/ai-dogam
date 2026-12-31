<script lang="ts">
	import { Sim, Plot, Board, Chart, Player, Slider, Formula, Runner, openSvg, tex, fmt, pct, josa, type BoardScale, type Scale } from '#kit';
	import { ALL, apriori, count, has, ITEMS, K, parts, rule, SETS, size, SLIPS } from './algo';

	let slips = $state.raw<readonly number[]>(SLIPS);
	let min = $state(3);
	let pick = $state(1); // 고른 묶음. 처음에는 빵
	/* null 이면 다 센 결과를, 숫자이면 거기까지만 센 중간을 보여 준다.
	   처음에는 하나짜리만 세어 둔다. 모두 몇 가지를 세는지는 ‘먼저 예상하기’의 답이라서 미리 보이지 않는다 */
	let at = $state<number | null>(K);

	const all = $derived(apriori(slips, min));
	const run = new Runner({
		rate: 1.6,
		step() { at = (at ?? 0) + 1; return at < all.looks.length; },
		reset() { at = K; }
	});
	const start = $derived(at === K && !run.count);
	/** 조작을 바꾸면 끝까지 센 결과를 바로 보여 준다 */
	function whole() { run.reset(); at = null; }
	const looks = $derived(at === null ? all.looks : all.looks.slice(0, at));
	const seen = $derived(new Map(looks.map((l) => [l.s, l])));
	const poor = $derived(looks.filter((l) => !l.ok).map((l) => l.s));
	const skipped = $derived(new Set(SETS.filter((s) => poor.some((b) => b !== s && has(s, b)))));
	const good = $derived(looks.filter((l) => l.ok).length);
	const last = $derived(at === null || start || run.done || !looks.length ? null : looks[looks.length - 1]);
	const focus = $derived(last ? last.s : pick);

	const word = (s: number) => parts(s).map((i) => ITEMS[i]).join('·');
	const short = (s: number) => parts(s).map((i) => ITEMS[i][0]).join('');
	const face = (s: number) => (size(s) === 1 && !phone ? word(s) : short(s));
	let brush = true;
	function paint(r: number, c: number, first: boolean) {
		const bit = 1 << c;
		if (first) brush = !(slips[r] & bit);
		slips = slips.map((s, i) => (i === r ? (brush ? s | bit : s & ~bit) : s));
		whole();
	}
	const same = $derived(slips.every((s, i) => s === SLIPS[i]));

	/* 격자: 왼쪽에서 오른쪽으로 갈수록 물건이 하나씩 늘어난다 */
	let width = $state(0);
	const phone = $derived(width > 0 && width < 480);
	const rows = Array.from({ length: K }, (_, k) => SETS.filter((s) => size(s) === k + 1));
	const place = new Map(rows.flatMap((col, k) => col.map((s, i) => [s, [k, col.length === 1 ? 4.5 : col.length === K ? 0.5 + i * 2 : i]] as const)));
	const f = $derived(phone ? 12 : 14);
	/** 상자의 자리와 크기(px) */
	const boxes = $derived.by(() => {
		const W = width || 620, pad = phone ? 5 : 9, w = rows.map((_, k) => Math.max(phone ? 1 : 2, k + 1) * f + 2 * pad + 4 + 0.62 * f * (k ? 1 : 2)), gap = (W - 6 - w.reduce((a, b) => a + b, 0)) / (K - 1);
		return new Map(SETS.map((s) => { const [k, i] = place.get(s)!; return [s, { x: 3 + w.slice(0, k).reduce((a, b) => a + b + gap, 0), w: w[k], row: i }]; }));
	});
	const wires = SETS.flatMap((b) => (size(b) > 1 ? parts(b).map((i) => ({ a: b & ~(1 << i), b, i })) : []));
	const rowH = 36, H = 10 * rowH + 24;
	const y = (row: number) => 24 + (row + 0.5) * rowH;
	function wire(a: number, b: number) {
		const p = boxes.get(a)!, q = boxes.get(b)!, x0 = p.x + p.w, x1 = q.x, m = (x1 - x0) * 0.5;
		return `M${x0} ${y(p.row)}C${x0 + m} ${y(p.row)} ${x1 - m} ${y(q.row)} ${x1} ${y(q.row)}`;
	}
	const look = (s: number) => (skipped.has(s) ? 'skip' : !seen.has(s) ? 'wait' : seen.get(s)!.ok ? 'good' : 'poor');
	/** 건너뛴 묶음을 막은, 그 안의 가장 작은 모자란 묶음 */
	const blame = $derived(poor.find((b) => b !== pick && has(pick, b)));

	/* 고른 묶음을 산 손님이 또 무엇을 샀나 */
	const rules = $derived(ITEMS.flatMap((name, i) => (pick & (1 << i) ? [] : [{ name, ...rule(slips, pick, 1 << i) }])));
	const base = $derived(count(slips, pick));
	/* 식에 넣을 규칙: 향상도가 가장 큰 것 */
	const top = $derived(rules.length ? rules.reduce((a, b) => ((b.lift || 0) > (a.lift || 0) ? b : a)) : null);
	const sweep = $derived(Array.from({ length: 8 }, (_, i) => { const r = apriori(slips, i + 1); return { n: r.looks.length, ok: r.looks.filter((l) => l.ok).length }; }));
	function home() { slips = SLIPS; pick = 1; run.rate = 1.6; whole(); }
</script>

{#snippet dots(s: BoardScale)}
	{#each slips as b, r (r)}
		{const hit = $derived(has(b, focus))}
		<text class={{ who: true, hit }} x="-8" y={s.cy(r)} dy="0.36em" text-anchor="end">{r + 1}</text>
		{#each ITEMS as name, c (name)}
			{#if b & (1 << c)}<circle class={{ dot: true, hit: hit && focus & (1 << c) }} cx={s.cx(c)} cy={s.cy(r)} r={s.cell * 0.25} />{/if}
		{/each}
	{/each}
{/snippet}

{#snippet lattice(s: Scale)}
	{#each rows as col, k (k)}
		{const b = $derived(boxes.get(col[0])!)}
		<text class="col" x={k === 0 ? b.x : k === K - 1 ? b.x + b.w : b.x + b.w / 2} y="12" text-anchor={k === 0 ? 'start' : k === K - 1 ? 'end' : 'middle'}>{['한', '두', '세', '네', '다섯'][k]} 개{phone || k ? '' : '짜리'}</text>
	{/each}
	{#each wires as w (`${w.a}-${w.b}`)}
		<path class={{ wire: true, gone: skipped.has(w.b), lit: w.a === focus && !skipped.has(w.b) }} d={wire(w.a, w.b)} />
	{/each}
	{#each SETS as v (v)}
		{const b = $derived(boxes.get(v)!)}
		{const st = $derived(look(v))}
		{const n = $derived(seen.get(v)?.n)}
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<g {@attach openSvg} class={['box', st]} transform="translate({b.x} {y(b.row)})" role="button" tabindex="0" aria-pressed={pick === v} aria-label="{face(v)}{n === undefined ? '' : ` ${n}`}. {word(v)}, {st === 'skip' ? '세지 않고 건너뜀' : st === 'wait' ? '아직 세지 않음' : `영수증 ${n}장`}"
			onclick={() => (pick = v)} onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick = v; } }}>
			{#if pick === v}<rect class="halo" x="-4" y="-17.5" width={b.w + 8} height="35" rx="5" />{/if}
			<rect class="body" y="-13.5" width={b.w} height="27" rx="3" />
			{#if st === 'poor' && v !== ALL}<path class="stop" d="M{b.w + 5} -13.5v27" />{/if}
			{#if last?.s === v}<rect class="cur" x="-2" y="-15.5" width={b.w + 4} height="31" rx="4" />{/if}
			<text x={b.w / 2} dy="0.36em" text-anchor="middle" style:font-size="{f}px">{face(v)}{#if n !== undefined}{' '}<tspan class="n">{n}</tspan>{/if}</text>
		</g>
	{/each}
{/snippet}

<Sim
	legend={[{ tone: 'model', text: `${min}번 이상 나온 묶음`, mark: 'square' }, { tone: 'ink2', text: '세어 보니 모자라 멈춘 묶음', mark: 'ring' }, { tone: 'rule2', text: '세지 않고 건너뛴 묶음', mark: 'dash' }, { tone: 'hand', text: '고른 묶음 (눌러서 고름)', mark: 'ring' }]}
	predict={{
		ask: '물건 다섯 가지로 만들 수 있는 묶음은 하나짜리까지 넣어 31가지입니다. 영수증 12장에서 3번 이상 나온 묶음을 빠짐없이 찾으려면 몇 가지를 세어 보아야 할까요?',
		options: ['31가지 모두', '17가지', '물건마다 한 번씩 다섯 가지'],
		answer: 1,
		because: '빵과 라면을 함께 산 손님은 2명뿐입니다. 거기에 다른 물건까지 산 손님은 그 2명 안에 있으니 2명을 넘을 수 없습니다. 그래서 빵과 라면이 든 더 큰 묶음은 세지 않아도 됩니다. 이렇게 14가지를 건너뜁니다.',
		check: '최소 횟수를 3번에 두고 ‘한 묶음씩 세기’를 눌러 보세요.'
	}}
	tries={[
		{ title: '최소 횟수를 5번으로 올리기', look: '김밥은 네 번뿐이라 여기서 멈춥니다. 그래서 김밥이 든 더 큰 묶음 15가지를 한꺼번에 건너뜁니다. 세어 볼 묶음이 17가지에서 12가지로 줄었습니다.', run: () => { home(); min = 5; pick = 8; } },
		{ title: '라면을 산 손님 살펴보기', look: '물도 산 비율이 80%로 가장 높습니다. 그런데 손님 전체에서도 83%가 물을 샀습니다. 물은 라면을 사지 않아도 삽니다. 라면과 짝이 되는 물건은 김밥입니다. 손님 전체에서는 33%가 샀는데 라면을 산 손님은 60%가 샀습니다.', run: () => { home(); min = 3; pick = 4; } },
		{ title: '모든 손님이 다섯 가지를 다 샀다면', look: '버릴 묶음이 하나도 없어서 31가지를 모두 세어야 합니다. 드물게 나오는 묶음이 있어야 건너뛸 것도 생깁니다.', run: () => { home(); slips = SLIPS.map(() => ALL); min = 3; run.rate = 6; run.play(); } }
	]}
>
	{#snippet intro()}
		<p>편의점에서 빵 옆에 무엇을 두면 좋을지 정하려고 합니다. 영수증에서 자주 함께 팔린 물건을 찾으면 됩니다. 그런데 만들 수 있는 묶음은 물건이 다섯 가지일 때 31가지이고, 스무 가지면 백만 가지가 넘습니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="both">
			<div class="slips">
				<p class="cap">영수증 12장</p>
				<div class="heads" aria-hidden="true">{#each ITEMS as name (name)}<span><b>{name[0]}</b>{name.slice(1)}</span>{/each}</div>
				<div class="grid"><Board rows={12} cols={K} maxHeight={324} label="영수증 12장에 담긴 물건" onpaint={paint} cellText={(r, c) => `${r + 1}번 영수증의 ${ITEMS[c]}`} fill={(r) => (has(slips[r], focus) ? 'var(--model-wash)' : undefined)}>{#snippet children(s)}{@render dots(s)}{/snippet}</Board></div>
				<div class="hint">{#if same}칸을 누르면 물건을 넣고 뺍니다.{:else}<button type="button" onclick={home}>영수증 되돌리기</button>{/if}</div>
			</div>
			<div class="sets" bind:clientWidth={width}>
				<p class="cap tally">물건 묶음 {ALL}가지 <span>세어 본 묶음 <b class="num">{looks.length}</b></span> <span>건너뛴 묶음 <b class="num">{skipped.size}</b></span></p>
				<Plot x={[0, 1]} y={[0, 1]} axes={false} aspect={(width || 620) / H} maxHeight={H} label="물건 묶음의 격자. 오른쪽으로 갈수록 물건이 하나씩 늘어난다">{#snippet children(s)}{@render lattice(s)}{/snippet}</Plot>
			</div>
		</div>
		<div class="rules">
			<p class="cap">{word(pick)}{pick === ALL ? '을 모두 산 손님' : josa(ITEMS[parts(pick).at(-1)!], '을').slice(ITEMS[parts(pick).at(-1)!].length) + ' 산 손님'} {base}명은 또 무엇을 샀나</p>
			{#if pick === ALL}
				<p class="none">물건을 모두 담은 묶음이라 더 살 것이 없습니다.</p>
			{:else if !base}
				<p class="none">이 묶음을 산 손님이 없어서 견줄 수 없습니다.</p>
			{:else}
				<ul>
					{#each rules as r (r.to)}
						<li>
							<span>{r.name}</span>
							<span class="bar"><i style:width={pct(r.conf, 2)}></i><u style:left={pct(r.hit / 12, 2)}></u></span>
							<b class="num">{pct(r.conf)}</b>
							<span class="num lift">{fmt(r.lift, 2)}배</span>
						</li>
					{/each}
				</ul>
				<p class="key"><i class="bar1"></i>이 손님들 가운데 산 비율(신뢰도) <i class="tick"></i>손님 전체에서 산 비율 <span>끝의 배수는 둘을 견준 향상도입니다.</span></p>
			{/if}
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="한 묶음씩 세기" step="한 묶음" />
		<Slider label="자주 샀다고 볼 최소 횟수" bind:value={min} min={1} max={8} f={(v) => v + '번'} onchange={whole} />
	{/snippet}

	{#snippet now()}
		{#if start}
			<p>지금은 하나짜리 묶음 <b class="num">{K}</b>가지만 세었습니다. ‘한 묶음씩 세기’를 누르면 두 개짜리로 넘어갑니다.</p>
			<p>고른 묶음 {josa(word(pick), '은')} 영수증 <b class="num">{base}</b>장에 들어 있습니다.</p>
		{:else if last}
			<p><b class="num">{looks.length}</b>번째로 센 묶음은 <b>{word(last.s)}</b>입니다. {last.n ? `파랗게 칠한 영수증 ${last.n}장에 들어 있습니다.` : '모두 담은 영수증이 한 장도 없습니다.'}</p>
			{#if last.ok}<p>{min}번 이상이니 남겨 두고, 나중에 물건을 하나 더 얹어 봅니다.</p>
			{:else if last.s === ALL}<p>{min}번에 못 미칩니다.</p>
			{:else}<p>{min}번에 못 미칩니다. 그래서 여기에 물건을 더 얹은 묶음 {2 ** (K - size(last.s)) - 1}가지는 세지 않습니다.</p>{/if}
		{:else}
			<p>{min}번 이상 나온 묶음은 <b class="num">{good}</b>가지입니다. {#if skipped.size}묶음 {ALL}가지 가운데 <b class="num">{looks.length}</b>가지만 세고 <b class="num">{skipped.size}</b>가지는 건너뛰었습니다.{:else}건너뛸 묶음이 없어 {ALL}가지를 모두 세었습니다.{/if}</p>
			{#if skipped.has(pick) && blame}
				<p>고른 묶음 {josa(word(pick), '은')} 세지 않았습니다. {josa(word(blame), '이')} {count(slips, blame) ? count(slips, blame) + '번뿐이라' : '한 번도 없어서'} 더 많을 수 없기 때문입니다. 세어 보면 {base}번입니다.</p>
			{:else if pick !== ALL}
				<p>고른 묶음 {josa(word(pick), '은')} 영수증 <b class="num">{base}</b>장에 들어 있습니다.</p>
			{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>작은 묶음부터 셉니다. 먼저 물건을 하나씩 세고, 최소 횟수에 못 미친 것은 버립니다. 남은 것끼리 짝을 지어 두 개짜리를 세고, 또 버리고, 세 개짜리로 넘어갑니다. 하나라도 버린 묶음이 안에 들어 있으면 그 묶음은 세지 않습니다.</p>
		<p>이렇게 남은 묶음으로 ‘빵을 사면 우유도 산다’ 같은 <b>규칙</b>을 만듭니다. 빵을 산 손님 가운데 우유도 산 비율이 <b>신뢰도</b>입니다. 그 비율이 손님 전체에서 우유를 산 비율의 몇 배인지가 <b>향상도</b>입니다. 1배면 빵을 샀다는 사실이 아무 도움도 되지 않습니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`n(\text{빵}\cdot\text{우유}\cdot\text{물})=\live{c}{4}\ \le\ n(\text{빵}\cdot\text{우유})=\live{p}{5}`} live={{ c: count(slips, 19), p: count(slips, 3) }} say="빵, 우유, 물을 모두 산 횟수는 빵과 우유를 산 횟수보다 클 수 없다">
			n은 묶음이 나온 횟수입니다. 물건을 더 얹으면 횟수는 그대로이거나 줄어듭니다. 영수증을 어떻게 고쳐도 이 부등호는 뒤집히지 않습니다. 건너뛰어도 되는 까닭입니다.
		</Formula>
		{#if top && base}
			<Formula html={tex`\text{향상도}=\frac{\text{신뢰도}}{\text{전체 비율}}=\frac{\model{\live{b}{5}/\live{a}{6}}}{\live{h}{6}/12}=\live{l}{1.67}`} live={{ b: top.both, a: top.base, h: top.hit, l: fmt(top.lift, 2) }} say="향상도는 신뢰도를 전체에서의 비율로 나눈 값">
				고른 묶음 {word(pick)}에 {josa(top.name, '을')} 붙인 규칙입니다. 위 칸은 <span class="k-model">{word(pick)} 손님 {top.base}명 가운데 {josa(top.name, '을')} 산 {top.both}명</span>, 아래 칸은 손님 12명 가운데 {josa(top.name, '을')} 산 {top.hit}명입니다.
			</Formula>
		{/if}
	{/snippet}

	{#snippet graph()}
		<Chart label="최소 횟수에 따라 세어 보아야 하는 묶음의 수" height={260} y={[0, 36]} x={[1, 8]} xlabel="최소 횟수" ylabel="묶음의 가짓수" hline={{ at: ALL, text: `모든 묶음 ${ALL}` }} vline={{ at: min, text: `지금 ${min}번` }}
			series={[{ name: '세어 본 묶음', tone: 'model', data: sweep.map((s, i) => [i + 1, s.n] as const) }, { name: '자주 나온 묶음', tone: 'ink3', dash: true, data: sweep.map((s, i) => [i + 1, s.ok] as const) }]} />
	{/snippet}

	{#snippet limit()}
		<p>함께 팔렸다는 사실만 알려 줍니다. 빵 때문에 우유를 샀는지, 아침이라 둘 다 샀는지는 알 수 없습니다. 거의 모두가 사는 물건은 어떤 규칙에 넣어도 신뢰도가 높게 나오니 향상도를 함께 보아야 합니다.</p>
		<p>최소 횟수를 낮추면 건너뛰는 묶음이 줄고 우연히 겹친 짝까지 나옵니다. 영수증 12장은 설명하려고 지어낸 것이고, 이렇게 적으면 한두 장만 바뀌어도 규칙이 달라집니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1994년 IBM 연구소에서 라케시 아그라왈과 라마크리슈난 스리칸트가 많은 장바구니 기록에서 함께 팔리는 물건의 규칙을 더 빨리 찾으려고 이 방법을 냈습니다. 규칙을 찾는 문제 자체는 1993년 아그라왈과 동료들이 먼저 내놓았습니다.</p>
	{/snippet}
</Sim>

<style>
	.both { display: grid; grid-template-columns: 168px minmax(0, 1fr); gap: 0 26px; }
	.cap { margin: 0 0 4px; font-size: 14px; font-weight: 600; line-height: 1.5; }
	.heads { display: grid; grid-template-columns: repeat(5, 27px); margin-left: 24px; font-size: 13px; line-height: 20px; text-align: center; color: var(--ink2); }
	.heads b { font-weight: 700; color: var(--ink); }
	.grid { width: 135px; margin-left: 24px; }
	.who { font-size: 13px; fill: var(--ink3); }
	.who.hit { fill: var(--model-ink); font-weight: 700; }
	.dot { fill: var(--ink2); pointer-events: none; }
	.dot.hit { fill: var(--model); }
	.hint { display: flex; align-items: center; min-height: 40px; font-size: 13px; line-height: 1.5; color: var(--ink3); }
	.hint button { min-height: 34px; padding: 2px 12px; border: 1px solid var(--rule2); border-radius: 3px; background: none; font-size: 14px; font-weight: 550; color: var(--ink); cursor: pointer; }
	.hint button:hover { border-color: var(--ink); }
	.tally span { margin-left: 18px; font-weight: 500; color: var(--ink2); }
	.tally b { font-size: 18px; color: var(--ink); }
	.col { font-size: 13px; fill: var(--ink3); }
	.wire { fill: none; stroke: var(--rule2); stroke-width: 1; transition: opacity 0.25s; }
	.wire.lit { stroke: var(--ink); stroke-width: 1.8; }
	.wire.gone { opacity: 0.16; }
	.box { cursor: pointer; outline-offset: 3px; }
	.box text { font-weight: 600; pointer-events: none; }
	.body { fill: var(--paper); stroke: var(--rule2); stroke-width: 1.5; transition: fill 0.25s; }
	.n { font-weight: 500; font-variant-numeric: tabular-nums; }
	.good .body { fill: var(--model); stroke: var(--model); }
	.good text { fill: var(--paper); }
	.poor .body { fill: var(--paper2); stroke: var(--ink2); }
	.poor text { fill: var(--ink); }
	.stop { stroke: var(--ink); stroke-width: 3; stroke-linecap: round; }
	.skip .body { stroke-dasharray: 3 4; fill: none; }
	.skip text { fill: var(--ink3); font-weight: 500; }
	.wait text { fill: var(--ink2); }
	.box:hover .body { stroke: var(--hand); }
	.halo { fill: none; stroke: var(--hand); stroke-width: 3; }
	.cur { fill: none; stroke: var(--ink); stroke-width: 2.5; }

	.rules { margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--rule); }
	.rules ul { list-style: none; margin: 0; padding: 0; font-size: 15px; line-height: 24px; }
	.rules li { display: grid; grid-template-columns: 44px minmax(60px, 1fr) 48px 64px; gap: 10px; align-items: center; }
	.rules .num { text-align: right; }
	.lift { color: var(--ink2); }
	.bar { position: relative; height: 13px; background: var(--paper2); }
	.bar i { position: absolute; left: 0; top: 0; bottom: 0; background: var(--model); transition: width 0.25s; }
	.bar u { position: absolute; top: -4px; bottom: -4px; width: 3px; margin-left: -1.5px; background: var(--ink); box-shadow: 0 0 0 1.5px var(--paper); transition: left 0.25s; }
	.key { margin: 4px 0 0; font-size: 13px; line-height: 1.6; color: var(--ink3); }
	.key i { display: inline-block; vertical-align: -1px; margin: 0 5px 0 0; }
	.key .bar1 { width: 16px; height: 10px; background: var(--model); }
	.key .tick { width: 3px; height: 13px; margin-left: 12px; background: var(--ink); }
	.key span { margin-left: 12px; }
	.none { margin: 0; font-size: 15px; color: var(--ink2); }
	@media (max-width: 640px) {
		.both { grid-template-columns: minmax(0, 1fr); gap: 18px; }
		.tally span { margin-left: 10px; }
		.rules li { grid-template-columns: 38px minmax(60px, 1fr) 42px 58px; gap: 8px; }
	}
</style>
