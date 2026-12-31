<script lang="ts">
	import { Sim, Chart, Player, Slider, Toggle, Formula, Runner, tex, fmt, josa, clamp } from '#kit';
	import { BOOKS, RATING_SOURCE } from '../../data/ratings';
	import Table, { type Geo } from '../../worlds/taste/Table.svelte';
	import { average, BOOK_MEAN, miss, N_BOOKS, READERS, SEEN, star } from '../../worlds/taste/table';
	import { alike, guess, nearest, rank, trust } from './algo';

	/* 처음에 적어 둔 내 별점: 마법사의 돌 4, 아즈카반 4, 트와일라잇 1, 오만과 편견 2, 1984 5 */
	const START: readonly number[] = [4, 0, 4, 0, 1, 0, 0, 0, 2, 0, 0, 0, 5, 0, 0, 0];
	let me = $state.raw(START);
	let k = $state(5);
	let careful = $state(false);
	let chosen = $state<number | null>(null); // 고른 책. 없으면 예상 별점이 가장 높은 책
	/* null 이면 다 견준 결과를, 숫자이면 거기까지만 견준 중간을 보여 준다 */
	let at = $state<number | null>(null);
	const run = new Runner({ rate: 3, step() { at = (at ?? 0) + 1; return at < READERS; }, reset() { at = null; } });

	const over = $derived(at === null || run.done);
	const sims = $derived(SEEN.map((row) => alike(me, row)));
	const list = $derived(rank(me, SEEN, careful));
	const near = $derived(over ? nearest(list, k) : []);
	const order = $derived(over ? list.map((p) => p.v) : undefined);
	const holes = $derived(BOOKS.map((_, i) => (me[i] || !over ? null : guess(me, SEEN, near, i))));
	const best = $derived(holes.reduce<number | null>((b, g, i) => (g && (b === null || g.value > holes[b]!.value) ? i : b), null));
	const focus = $derived(chosen ?? best);
	const look = $derived(focus !== null && holes[focus] ? focus : best); // 식에 넣을 책
	const g = $derived(look === null ? null : holes[look]);
	const mean = $derived(average(me));
	const tenth = (v: number) => Math.round(v * 10) / 10;
	const gap = $derived(g ? tenth(g.value) - tenth(mean) : 0); // 화면의 덧셈이 맞아떨어지게 보이는 자리에서 뺀다
	const rated = $derived(me.filter(Boolean).length);
	const one = $derived(over ? null : at! - 1); // 지금 견주는 독자
	const bands = $derived(me.map(Boolean));
	const top = $derived(near[0] ?? null);

	function rate(i: number, s: number) { me = me.map((v, j) => (j === i ? s : v)); run.reset(); }
	function set(m: readonly number[], n: number, c = false) { me = m; k = n; careful = c; chosen = null; run.reset(); }

	/* 내 별점 칸: 누르거나 위아래로 끈다. 같은 자리를 다시 누르면 지운다 */
	const ABOVE = 126, STEP = 21;
	const ly = (t: Geo, s: number) => t.a + 13 + (5 - s) * STEP;
	let hold: { i: number; s: number; moved: boolean } | null = null;
	function spot(t: Geo, e: MouseEvent) {
		const box = (e.currentTarget as SVGElement).ownerSVGElement!.getBoundingClientRect();
		return { i: t.book(e.clientX - box.left), s: clamp(Math.round(5 - (e.clientY - box.top - t.a - 13) / STEP), 1, 5) };
	}
	function down(t: Geo, e: PointerEvent) {
		if (e.pointerType === 'touch') { hold = null; return; }
		const p = spot(t, e);
		hold = { ...p, moved: false };
		(e.currentTarget as Element).setPointerCapture(e.pointerId);
	}
	function drag(t: Geo, e: PointerEvent) {
		if (!hold || !(e.buttons & 1)) return;
		const { s } = spot(t, e);
		if (s === hold.s && !hold.moved) return;
		hold.moved = true;
		if (me[hold.i] !== s) rate(hold.i, s);
	}
	function tap(t: Geo, e: MouseEvent) {
		e.stopPropagation();
		if (hold?.moved) { hold = null; return; }
		const p = spot(t, e);
		hold = null;
		rate(p.i, me[p.i] === p.s ? 0 : p.s);
		if (chosen !== null || matchMedia('(max-width: 640px)').matches) chosen = p.i;
	}
	function key(i: number, e: KeyboardEvent) {
		const s = /^[1-5]$/.test(e.key) ? +e.key : e.key === 'ArrowUp' ? Math.min(5, me[i] + 1) : e.key === 'ArrowDown' ? Math.max(0, me[i] - 1) : ['0', 'Delete', 'Backspace'].includes(e.key) ? 0 : null;
		if (s === null) return;
		e.preventDefault();
		rate(i, s);
	}

	/* 가린 칸 154개로 재 본 틀린 정도. 한 사람씩 ‘나’의 자리에 놓고 나머지 스물세 명에게 묻는다 */
	const KS = Array.from({ length: 23 }, (_, i) => i + 1);
	const curve = (c: boolean) => {
		const orders = SEEN.map((row, u) => rank(row, SEEN, c, u));
		return KS.map((n) => [n, miss((u, i) => guess(SEEN[u], SEEN, nearest(orders[u], n), i)?.value ?? average(SEEN[u]))] as const);
	};
	const plain = curve(false), wary = curve(true), byMean = miss((_, i) => BOOK_MEAN[i]);
	const who = (v: number) => `독자 ${v + 1}`;
</script>

{#snippet overlay(t: Geo)}
	{const L = $derived(t.small ? 11 : 34)}
	{const zero = $derived(t.r + (t.small ? 5 : 10) + L)}
	<!-- 내 별점 -->
	<text class="me" x={t.small ? t.r + 6 : 2} y={t.a + 20}>나</text>
	{#each [1, 2, 3, 4, 5] as s (s)}<text class="tick" x={t.l - 7} y={ly(t, s)} dy="0.36em" text-anchor="end">{s}</text>{/each}
	{#each BOOKS as _, i (i)}
		{#each [1, 2, 3, 4, 5] as s (s)}<circle class="slot" cx={t.cx(i)} cy={ly(t, s)} r="2" />{/each}
	{/each}
	{#if rated}
		<path class="mean" d="M{t.l} {ly(t, mean)}H{t.r}" />
		<text class="tick" x={t.r + 6} y={ly(t, mean)} dy="0.36em">{t.small ? '' : '내 '}평균 {fmt(mean, 1)}</text>
	{/if}
	<!-- 표의 오른쪽: 닮은 정도 -->
	<text class="tick" x={zero - (t.small ? L : 0)} y={t.t - 7} text-anchor={t.small ? 'start' : 'middle'}>닮은 정도</text>
	{#if !t.small}<text class="tick" x={t.w - 6} y={t.t - 7} text-anchor="end">겹친 책</text>{/if}
	<path class="axis" d="M{zero} {t.t}V{t.h}" />
	{#each SEEN as _, v (v)}
		{const { n, r } = $derived(sims[v])}
		{const big = $derived(t.big(v))}
		{const known = $derived(over || v < at!)}
		<g class={{ faint: over && !near.some((p) => p.v === v) }} transform="translate(0 {t.cy(v)})">
			<text class="who" x={t.l - (t.small ? 6 : 8)} dy="0.36em" text-anchor="end" style:font-size="{big ? 13 : 11}px">{t.small ? v + 1 : who(v)}</text>
			{#if known && r !== null}
				{const w = $derived(careful ? r * trust(n) : r)}
				{const half = $derived(Math.min(5, t.rh(v) * 0.32))}
				{#if careful}<rect class="ghost" x={r < 0 ? zero + r * L : zero} y={-half} width={Math.abs(r) * L} height={2 * half} />{/if}
				<rect class={{ bar: true, minus: r < 0 }} x={r < 0 ? zero + w * L : zero} y={-half} width={Math.max(1, Math.abs(w) * L)} height={2 * half} />
				{#if big}<text class="num r" x={t.small ? t.w - 4 : zero + L + 38} dy="0.36em" text-anchor="end">{fmt(w, 2)}</text>{/if}
			{/if}
			{#if known && big && !t.small}<text class="num n" x={t.w - 8} dy="0.36em" text-anchor="end">{n}권</text>{/if}
		</g>
	{/each}
	{#if near.length}<rect class="group" x="1" y={t.t} width={t.w - 2} height={t.block} />{/if}
	{#if one !== null}<rect class="one" x="1" y={t.y(one)} width={t.w - 2} height={t.rh(one)} />{/if}
	{#if focus !== null}<rect class="focus" x={t.x(focus) - 1} y={t.a} width={t.cw + 2} height={(near.length ? t.t + t.block : t.t - 18) - t.a} />{/if}
	<!-- 어림한 별점과 내가 준 별점 -->
	{#each BOOKS as b, i (i)}
		{const h = $derived(holes[i])}
		{#if h}
			<g class="pill" style:transform="translate({t.cx(i)}px, {ly(t, star(h.value))}px)"><rect x={-Math.min(15, t.cw / 2 - 0.5)} y="-9" width={Math.min(30, t.cw - 1)} height="18" rx="2" /><text class="num" dy="0.36em" text-anchor="middle" style:font-size="{t.small ? 11 : 13}px" style:letter-spacing={t.small ? '-0.06em' : undefined}>{fmt(star(h.value), 1)}</text></g>
		{/if}
		{#if me[i]}<g class="mine" transform="translate({t.cx(i)} {ly(t, me[i])})"><circle r={t.small ? 8 : 10} /><text dy="0.36em" text-anchor="middle">{me[i]}</text></g>{/if}
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<rect class="key" x={t.x(i)} y={t.a} width={t.cw} height={ABOVE - 20} role="slider" tabindex="0" aria-label="{b.title}에 내가 주는 별점" aria-valuemin="0" aria-valuemax="5" aria-valuenow={me[i]} aria-valuetext={me[i] ? `${me[i]}점` : '읽지 않음'} onkeydown={(e) => key(i, e)} />
	{/each}
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
	<rect class="pad" x={t.l - 2} y={t.a - 4} width={t.r - t.l + 4} height={ABOVE - 18} onpointerdown={(e) => down(t, e)} onpointermove={(e) => drag(t, e)} onclick={(e) => tap(t, e)} />
{/snippet}

<Sim
	data={RATING_SOURCE}
	change={{ from: 'knn', text: '거리가 가까운 점 대신, 별점이 함께 오르내리는 사람을 이웃으로 고릅니다.' }}
	legend={[{ tone: 'hand', text: '내가 매긴 별점 (눌러서 바꿈)' }, { tone: 'model', text: '나와 닮은 이웃', mark: 'ring' }, { tone: 'model', text: '어림한 내 별점', mark: 'square' }, { tone: 'ink', text: '독자가 준 별점. 또렷할수록 높음', mark: 'area' }]}
	predict={{
		ask: '내 빈칸을 가장 잘 맞히려면 누구의 별점을 보아야 할까요?',
		options: ['나와 가장 닮은 한 명', '나와 닮은 여덟 명쯤', '한 명이든 여덟 명이든 비슷하다'],
		answer: 1,
		because: `가려 둔 별점 154개를 맞혀 보면, 가장 닮은 한 명만 따라 했을 때는 ${fmt(plain[0][1], 2)}점쯤 빗나갑니다. 책마다 평균을 적어 넣는 것(${fmt(byMean, 2)}점)보다도 많이 틀립니다. 닮은 여덟 명을 섞으면 ${fmt(plain[7][1], 2)}점으로 줄어듭니다.`,
		check: '이웃 수를 1과 8로 바꾸어 파란 별점을 견주어 보세요. 틀린 정도는 아래 그래프에 있습니다.'
	}}
	tries={[
		{ title: '트와일라잇과 1984의 별점 맞바꾸기', look: '별점 두 개만 바꾸었는데 이웃 다섯 명 가운데 네 명이 바뀝니다. 파리대왕은 4.9에서 2.4로 떨어지고, 이클립스는 2.0에서 3.8로 올라갑니다.', run: () => { set(START, 5); setTimeout(() => { me = START.map((v, i) => (i === 4 ? 5 : i === 12 ? 1 : v)); }, 700); } },
		{ title: '가장 닮은 한 명만 따라 하기', look: '독자 13과 겹친 책은 두 권뿐인데 닮은 정도가 1.00입니다. 이 사람만 따라 하면 트와일라잇에 1점을 준 나에게 같은 시리즈인 이클립스와 브레이킹 던도 가장 높은 3.9점으로 권합니다. ‘겹친 책이 적으면 덜 믿기’를 켜면 독자 13이 뒤로 밀려납니다.', run: () => set(START, 1) },
		{ title: '별점을 모두 지우기', look: '견줄 별점이 없으니 닮은 정도도, 파란 별점도 모두 사라집니다. 처음 온 사람에게는 이 방법으로 추천할 책이 없습니다. 별점을 두 개 넘게 매겨 보세요.', run: () => set(START.map(() => 0), 5) }
	]}
>
	{#snippet intro()}
		<p>읽지 않은 책이 마음에 들지 미리 알고 싶습니다. 실제 독자 24명이 책 16권에 준 별점이 있습니다. 맨 위 ‘나’의 줄에 별점을 매기면 나머지 칸은 다른 사람들의 별점으로 채워집니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="rate">
			<p>{#if focus === null}책 이름을 눌러 고르면 별점을 매길 수 있습니다.{:else}<b>{BOOKS[focus].title}</b>에 내가 주는 별점{/if}</p>
			{#if focus !== null}{#each [1, 2, 3, 4, 5] as s (s)}<button type="button" class={{ on: me[focus] === s }} aria-label="{s}점 주기" onclick={() => { chosen = focus; rate(focus, s); }}>{s}</button>{/each}<button type="button" disabled={!me[focus]} onclick={() => { chosen = focus; rate(focus, 0); }}>지움</button>{/if}
		</div>
		<Table label="독자 24명이 책 16권에 준 별점과 내 별점" value={(v, i) => SEEN[v][i]} {order} lead={near.length} above={ABOVE} left={[58, 25]} right={[150, 60]} {bands} picked={focus} onpick={(i) => (chosen = chosen === i ? null : i)}>{#snippet children(t)}{@render overlay(t)}{/snippet}</Table>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="한 명씩 견주기" step="한 명" />
		<Slider label="이웃 수" bind:value={k} min={1} max={24} f={(v) => v + '명'} onchange={() => run.reset()} />
		<Toggle label="겹친 책이 적으면 덜 믿기" bind:checked={careful} onchange={() => run.reset()} />
	{/snippet}

	{#snippet now()}
		{#if one !== null}
			{const { n, r } = $derived(sims[one])}
			<p>{josa(who(one), '과')} 내가 함께 읽은 책은 <b class="num">{n}</b>권입니다.</p>
			<p>{#if r === null}{n < 2 ? '두 권은 겹쳐야 견줄 수 있어서 닮은 정도를 구하지 못합니다.' : '한쪽이 똑같은 별점만 주어서 닮은 정도를 구하지 못합니다.'}{:else}닮은 정도는 <b class="num">{fmt(r, 2)}</b>입니다. {r > 0.5 ? '별점이 대체로 함께 오르내립니다.' : r < -0.5 ? '내가 좋아한 책을 이 사람은 낮게 주었습니다.' : '뚜렷하게 닮지도 반대이지도 않습니다.'}{/if}</p>
		{:else if !top}
			<p>{rated < 2 ? `별점을 매긴 책이 ${rated ? rated + '권뿐' : '없'}` : '나와 닮은 독자가 없'}{rated < 2 && rated ? '입니다' : '습니다'}. {rated < 2 ? '두 권은 매겨야 다른 독자와 견줄 수 있습니다.' : '별점을 다르게 매겨 보세요.'}</p>
		{:else}
			<p>나와 가장 닮은 사람은 <b>{who(top.v)}</b>입니다. {#if careful}닮은 정도는 {fmt(top.r!, 2)}인데, 겹친 책이 {top.n}권이라 <b class="num">{josa(fmt(top.w, 2), '으로')}</b> 낮추어 봅니다.{:else}닮은 정도는 <b class="num">{fmt(top.r!, 2)}</b>이고, 겹친 책은 {top.n}권입니다.{/if}{near.length < k ? ` 닮은 정도가 0보다 큰 사람은 ${near.length}명입니다.` : ''}</p>
			{#if g && look !== null && best !== null}
				<p>{look === best ? '예상 별점이 가장 높은 책은' : '고른 책은'} <b>{BOOKS[look].title}</b>, <b class="num">{fmt(star(g.value), 1)}</b>점입니다. 이 책을 읽은 이웃 {g.parts.length}명은 {Math.abs(gap) < 0.05 ? '자기 평균만큼' : `자기 평균보다 ${fmt(Math.abs(gap), 1)}점 ${gap > 0 ? '높게' : '낮게'}`} 주었습니다.</p>
			{/if}
			{#if focus !== null && focus !== look}<p>{josa(BOOKS[focus].title, '은')} {me[focus] ? `내가 ${me[focus]}점을 준 책입니다.` : '읽은 이웃이 없어서 어림하지 못합니다.'}</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>먼저 나와 독자 한 명이 함께 읽은 책만 봅니다. 별점을 짜게 주는 사람도 있고 후하게 주는 사람도 있으니, 각자의 평균을 빼고 견줍니다. 내가 높게 준 책에 그 사람도 높게 주고 낮게 준 책에 낮게 주었으면 <b>닮은 정도</b>가 1에 가깝습니다. 반대로 주었으면 −1에 가깝습니다.</p>
		<p>닮은 정도가 높은 차례로 <b>이웃</b>을 고릅니다. 내가 읽지 않은 책마다, 이웃들이 자기 평균보다 얼마나 더 주었는지 모읍니다. 더 닮은 사람의 의견을 더 크게 쳐서 섞고 내 평균에 더하면 예상 별점입니다. 책의 장르나 줄거리는 계산에 들어가지 않습니다.</p>
		<p>얼마나 잘 맞히는지는 미리 가려 둔 진짜 별점 154개로 잽니다. 틀린 만큼을 제곱해 평균 내고 제곱근을 씌운 값이 그래프의 <b>틀린 정도</b>입니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\text{예상 별점}=\hand{\bar x}+\frac{\sum_v r_v\,(y_v-\bar y_v)}{\sum_v r_v}=\hand{\live{m}{3.6}}+\live{d}{1.2}=\model{\live{p}{4.8}}`} live={{ m: rated ? fmt(mean, 1) : '–', d: g ? (gap < 0 ? `(${fmt(gap, 1)})` : fmt(gap, 1)) : '–', p: g ? fmt(g.value, 1) : '–' }} say="예상 별점은 내 평균에, 이웃들이 자기 평균보다 더 준 만큼을 닮은 정도로 섞어 더한 값">
			<span class="k-hand">x̄는 내 평균</span>입니다. v는 {look === null ? '이 책을' : `『${BOOKS[look].title}』을`} 읽은 이웃 한 명, y는 그가 준 별점, ȳ는 그의 평균, r은 나와 닮은 정도입니다. 1보다 작거나 5보다 크게 나오면 1과 5로 자릅니다.
		</Formula>
		<Formula html={tex`r=\frac{\sum_i (x_i-\bar x)(y_i-\bar y)}{\sqrt{\sum_i (x_i-\bar x)^2}\ \sqrt{\sum_i (y_i-\bar y)^2}}=\live{r}{1.00}`} live={{ r: top ? fmt(top.r!, 2) : '–' }} say="닮은 정도는 평균을 뺀 두 별점 줄이 함께 오르내리는 정도">
			i는 {top ? `나와 ${josa(who(top.v), '이')} 함께 읽은 ${top.n}권` : '함께 읽은 책'}입니다. 여기서는 평균도 그 책들만으로 냅니다. 겹친 책이 두 권뿐이면 r은 1 아니면 −1로만 나옵니다. 그래서 ‘덜 믿기’를 켜면 r에 겹친 책 수 ÷ (겹친 책 수 + 5)를 곱합니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="이웃 수에 따라 가린 별점에서 틀린 정도" height={280} x={[1, 23]} y={[0.9, 1.42]} xlabel="이웃 수" ylabel="가린 별점 154개에서 틀린 정도 (점)" hline={{ at: byMean, text: `책 평균으로 채우면 ${fmt(byMean, 2)}` }} vline={{ at: Math.min(k, 23), text: `지금 ${k}명` }}
			series={[{ name: '그대로 믿기', tone: 'model', data: plain }, { name: '겹친 책이 적으면 덜 믿기', tone: 'ink3', dash: true, data: wary }]} />
	{/snippet}

	{#snippet limit()}
		<p>아무도 별점을 주지 않은 새 책은 추천하지 못합니다. 별점을 하나도 매기지 않은 새 손님에게는 아무 책도 추천하지 못합니다. 왜 좋아할지도 말해 주지 않습니다. 닮은 사람들이 높게 주었다는 것이 까닭의 전부입니다.</p>
		<p>여기 24명은 16권을 모두 읽은 사람들 가운데 뽑았고, 별점의 40%를 일부러 가렸습니다. 이들을 뽑아 온 원래 표에는 독자 5만여 명과 책 1만 권이 있는데, 칸의 99%가 비어 있습니다. 빈칸이 그렇게 많으면 겹친 책이 적은 이웃을 더 조심해야 합니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1992년 제록스 연구소의 데이비드 골드버그와 동료들은 쏟아지는 전자우편과 문서 가운데 필요한 것만 골라 보려고 태피스트리라는 시스템을 발표했습니다. 누군가 문서를 읽고 남긴 의견을 다른 사람이 문서를 고를 때 쓰게 했고, 이것을 협업 필터링이라고 불렀습니다.</p>
	{/snippet}
</Sim>

<style>
	.rate { display: none; }
	.me { font-size: 20px; font-weight: 700; fill: var(--hand-ink); }
	.tick { font-size: 13px; fill: var(--ink3); }
	.slot { fill: var(--rule2); }
	.mean { stroke: var(--ink3); stroke-width: 1.5; stroke-dasharray: 4 4; }
	.axis { stroke: var(--rule2); }
	.who { fill: var(--ink); }
	.faint .who, .faint text.num { fill: var(--ink3); }
	.faint .bar { opacity: 0.4; }
	.bar { fill: var(--model); }
	.minus { fill: var(--err); }
	.ghost { fill: none; stroke: var(--rule2); }
	text.num { font-size: 13px; font-variant-numeric: tabular-nums; }
	text.r { font-weight: 650; }
	text.n { fill: var(--ink2); }
	.group { fill: none; stroke: var(--model); stroke-width: 2; }
	.one { fill: none; stroke: var(--ink); stroke-width: 2.5; }
	.focus { fill: none; stroke: var(--ink); stroke-width: 2; pointer-events: none; }
	.pill { transition: transform 0.45s cubic-bezier(0.3, 0.7, 0.3, 1); }
	.pill rect { fill: var(--model); }
	.pill text { fill: var(--paper); font-weight: 650; }
	.mine circle { fill: var(--hand); stroke: var(--paper); stroke-width: 1.5; }
	.mine text { font-size: 13px; font-weight: 700; fill: var(--paper); }
	.pad { fill: transparent; cursor: ns-resize; touch-action: pan-y; }
	.key { fill: transparent; outline-offset: -2px; }
	@media (prefers-reduced-motion: reduce) { .pill { transition: none; } }
	@media (max-width: 640px) {
		.tick { font-size: 12px; }
		text.num { font-size: 12px; }
		.me { font-size: 16px; }
		.rate { display: grid; grid-template-columns: repeat(5, 1fr) 1.3fr; gap: 6px; margin-bottom: 14px; }
		.rate p { grid-column: 1 / -1; margin: 0; font-size: 15px; line-height: 1.5; }
		.rate button { min-height: 44px; border: 1px solid var(--rule2); border-radius: 3px; background: none; font-size: 16px; font-weight: 600; color: var(--ink); }
		.rate button:disabled { color: var(--ink3); border-color: var(--rule); }
		.rate .on { background: var(--hand-ink); border-color: var(--hand-ink); color: var(--paper); }
	}
</style>
