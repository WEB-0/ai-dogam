<script lang="ts">
	import { Sim, Chart, Choice, Formula, M, diverge, fmt, int, itex, josa, openSvg, pct, tex, theme } from '#kit';
	import { apart, away, closest, FRAMES, LINES, loadReader, made, MEASURED, label, overlap, pairs, parts, Reader, same, shared, SHOWN, tags, TOPICS, turn, type Point, type Topic, type Way } from './algo';

	let reader = $state.raw<Reader | null>(null), lost = $state(false);
	$effect(() => { loadReader().then((r) => (reader = r), () => (lost = true)); });

	/* ---- 기준 문장(소재의 첫 문장)과 바꾼 문장 ---- */
	/** 소재를 고르면 처음 보이는 바꾼 문장 */
	const START: Record<Topic, number[]> = { 밥: [1], 영화: [1, 2], 비: [1, 1], 시험: [1], 시합: [2] };
	let topic = $state<Topic>('밥'), pick = $state.raw<number[]>(START.밥), b = $state(made('밥', START.밥)), other = $state<'words' | 'before'>('words');
	const a = $derived(made(topic, FRAMES[topic].map(() => 0))), on = $derived(made(topic, pick) === b);
	/** 기준 문장과 닮은 정도. 모델을 받기 전에는 모두 0 */
	const like = $derived((way: Way) => (i: number) => (i === a ? 1 : way === 'words' ? overlap(a, i) : (reader?.like(way, a, i) ?? 0)));
	const left = $derived(other === 'words' || reader ? like(other)(b) : null), right = $derived(reader ? like('after')(b) : null);
	const hits = $derived(shared(a, b)), truth = $derived(same(a, b)), akin = $derived(LINES[a].topic === LINES[b].topic);

	function put(p: number[]) { pick = p; b = made(topic, p); }
	function set(t: Topic, p = START[t], w: 'words' | 'before' = 'words') { topic = t; other = w; put(p); }
	/** 지도에서 고른 문장. 바꿔 끼워 만들 수 있는 문장이면 그 말들도 고른 것으로 한다 */
	function choose(i: number) {
		b = i;
		const s = FRAMES[topic], all = s[0].flatMap((_, x) => (s[1] ? s[1].map((_, y) => [x, y]) : [[x]])), p = all.find((q) => made(topic, q) === i);
		if (p) pick = p;
	}

	/* ---- 지도 두 장 ---- */
	let wide = $state(396), over = $state<{ way: Way; i: number } | null>(null);
	const W = $derived(Math.max(140, wide || 0)), small = $derived(W < 260), ring = $derived(Math.min(170, W / 2 - (small ? 8 : 15))), H = $derived(Math.round(2 * ring + (small ? 18 : 30))), R = $derived(small ? 3.4 : 5), fs = $derived(small ? 11.5 : 13.5);
	const DOTS = LINES.slice(0, SHOWN).map((_, i) => i);
	const spread = $derived((way: Way) => apart(LINES.map((_, i) => { const r = away(like(way)(i)) * ring, t = turn(way, topic, i); return { x: W / 2 + (r ? r * Math.cos(t) : 0), y: H / 2 - (r ? r * Math.sin(t) : 0) }; }), DOTS, { x: W / 2, y: H / 2 }, 2 * R + 1));
	const maps = $derived(([other, 'after'] as const).map((way) => {
		const at = spread(way), known = way === 'words' || !!reader, top = closest(like(way), a).i, kin = DOTS.filter((i) => i !== a && same(a, i));
		/* 눈금은 점이 없는 쪽에 적는다 */
		const spot = (t: number) => [0.5, 0].map((s) => ({ s, r: away(s) * ring, x: W / 2 + away(s) * ring * Math.cos(t), y: H / 2 + away(s) * ring * Math.sin(t) })), room = (t: number) => Math.min(18, ...spot(t).flatMap((q) => DOTS.map((i) => Math.hypot(at[i].x - q.x, at[i].y - q.y))));
		const marks = spot([90, 60, 120, 30, 150, 270, 0, 180, 210, 330, 240, 300].map((d) => (d * Math.PI) / 180).reduce((p, t) => (room(t) > room(p) + 1 ? t : p)));
		/* 이름을 적을 문장: 기준, 바꾼 것, 가장 닮은 것, 같은 뜻. 뜻으로 놓은 지도가 넓으면 뜻이 반대인 것 하나와 소재마다 하나씩 더 */
		const heads = DOTS.filter((i) => !DOTS.some((j) => j < i && LINES[j].topic === LINES[i].topic && (LINES[i].topic !== topic || same(i, j))));
		const want = [...new Set([a, b, ...(known ? [top, ...kin, ...(way === 'after' && !small ? heads : [])] : [])])];
		return { way, at, marks, tags: tags(at, want, { W, H, fs, r: R + 1.5, a, b, top: known ? top : -1, dots: b < SHOWN ? DOTS : [...DOTS, b], keep: marks.map((q) => ({ x: q.x - 12, y: q.y - 8, w: 24 })) }) };
	}));
	/** 누른 자리에서 가장 가까운 점. 점이 촘촘해서 누르는 자리가 서로 겹친다. 자판이나 낭독기로 누르면 자리가 없으니 그 점 그대로 */
	function nearby(e: MouseEvent, at: readonly Point[], i: number): number {
		if (e.type === 'click' && !e.detail) return i;
		const s = (e.currentTarget as SVGElement).ownerSVGElement!.getBoundingClientRect(), far = (k: number) => Math.hypot(at[k].x - e.clientX + s.left, at[k].y - e.clientY + s.top);
		return DOTS.reduce((p, k) => (far(k) < far(p) ? k : p), i);
	}
	function keys(e: KeyboardEvent, i: number) {
		if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); return choose(i); }
		const to = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key] ?? 0) + i;
		if (to === i || to < 0 || to >= SHOWN) return;
		e.preventDefault(); choose(to);
		(e.currentTarget as Element).parentElement?.querySelectorAll<SVGElement>('.dot')[to]?.focus();
	}

	const J = (w: string, j: Parameters<typeof josa>[1]) => josa(w, j).slice(w.length);
	const list = (w: string[]) => w.map((x) => `‘${x}’`).join(', ');
	/** 숫자 목록 한 줄을 색으로. 가장 큰 수를 가장 짙게 */
	const strip = $derived((i: number) => { const v = reader?.vec(i); if (!v) return []; const top = Math.max(...v.map(Math.abs)); return Array.from(v, (x) => diverge(theme.c, x / top)); });
	const strips = $derived([strip(a), strip(b)]), near = $derived(reader ? { left: closest(like(other), a), right: closest(like('after'), a) } : null);
	/** 1만, 5,000만, 50억 처럼 앞 두 자리만 */
	const big = (n: number) => { const [d, u] = n < 9999 ? [1, ''] : n < 99_990_000 ? [1e4, '만'] : [1e8, '억']; return int(Number((n / d).toPrecision(2))) + u; };
	const target = $derived(truth ? 1 : akin ? 0.4 : 0), COUNT = Array.from({ length: 41 }, (_, i) => 1 + i / 10);
	const HIT = [['낱말 겹침', MEASURED.hit.words], ['BERT 그대로', MEASURED.hit.before], ['문장 임베딩', MEASURED.hit.after]] as const, COS = MEASURED.cos.after;
</script>

{#snippet map(m: (typeof maps)[number], name: string)}
	{const B = $derived(m.at[b])}{const see = $derived(over?.way === m.way && !m.tags.some((t) => t.i === over!.i) ? over.i : null)}
	<svg width={W} height={H} viewBox="0 0 {W} {H}" role="img" aria-label="{name}으로 놓은 지도. 가운데가 기준 문장, 점 하나가 문장 하나" class={m.way}>
		{#each m.marks as q (q.s)}<circle class="ring" cx={W / 2} cy={H / 2} r={q.r} />{/each}
		<line class="tie" x1="0" y1="0" x2="1" y2="0" vector-effect="non-scaling-stroke" style:transform="translate({W / 2}px, {H / 2}px) rotate({Math.atan2(B.y - H / 2, B.x - W / 2).toFixed(4)}rad) scaleX({Math.hypot(B.x - W / 2, B.y - H / 2).toFixed(1)})" />
		{#each m.marks as q (q.s)}<text class="scale" x={q.x} y={q.y + 4} text-anchor="middle">{q.s}</text>{/each}
		{#each DOTS as i (i)}
			<g class={['dot', { same: i !== a && same(a, i), base: i === a, over: over?.way === m.way && over.i === i }]} style:transform="translate({m.at[i].x.toFixed(1)}px, {m.at[i].y.toFixed(1)}px)" role="button" aria-label={LINES[i].text} aria-pressed={i === b} tabindex={i === (b < SHOWN ? b : a) ? 0 : -1} {@attach openSvg}
				onclick={(e) => choose(nearby(e, m.at, i))} onkeydown={(e) => keys(e, i)} onpointermove={(e) => { if (e.pointerType === 'mouse') over = { way: m.way, i: nearby(e, m.at, i) }; }} onpointerleave={() => (over = null)}>
				<circle class="hit" r="12" />
				{#if i === a}<circle r={R + 1.5} />{:else if same(a, i)}<rect x={-R} y={-R} width={2 * R} height={2 * R} />{:else}<circle r={R} />{/if}
			</g>
		{/each}
		<circle class="top" cx={W / 2} cy={H / 2} r={R + 1.5} />
		<circle class="now" r={R + 4} style:transform="translate({B.x.toFixed(1)}px, {B.y.toFixed(1)}px)" />
		{#each m.tags as t (t.i)}<text class={['tag', { base: t.i === a, b: t.i === b && t.i !== a, same: t.i !== a && t.i !== b && same(a, t.i) }]} x={t.x + 2} y={t.y + fs} style:font-size="{fs}px">{LINES[t.i].text}</text>{/each}
		{#if see !== null}{const p = $derived(m.at[see])}<text class="tag tip" x={Math.min(Math.max(p.x, 60), W - 60)} y={p.y < 26 ? p.y + 24 : p.y - 11} text-anchor="middle" style:font-size="{fs}px">{LINES[see].text}</text>{/if}
	</svg>
{/snippet}

{#snippet line(i: number, cls: string, name: string)}
	<p class={cls}><i></i><span>{name}</span><b>{#each parts(i) as p, k (k)}<em>{k && !p.glue ? ' ' : ''}<u class={{ hit: a !== b && p.word && hits.includes(p.word) }}>{p.text}</u></em>{/each}</b></p>
{/snippet}

<Sim
	legend={[{ tone: 'ink', text: '가운데가 기준 문장, 가까울수록 닮음', mark: 'dot' }, { tone: 'good', text: '뜻이 같은 문장', mark: 'square' }, { tone: 'ink3', text: '뜻이 다른 문장', mark: 'dot' }, { tone: 'ink3', text: '고리에 적은 수는 닮은 정도', mark: 'ring' }]}
	predict={{
		ask: '‘이 영화 안 좋다’는 ‘이 영화 좋다’와 뜻이 반대입니다. 문장 임베딩 지도에서는 어디에 놓일까요?',
		options: ['날씨나 시험 이야기보다 더 먼 곳', '날씨나 시험 이야기보다는 가까운 곳', '‘이 영화 재미있다’와 같은 자리'],
		answer: 1,
		because: '둘 다 영화 이야기를 합니다. 뜻이 반대여도 소재가 같으면 딴 이야기보다 가깝게 놓입니다. 그래서 가깝다는 것만 보고 같은 뜻이라고 하면 틀립니다.',
		check: '기준 문장에서 ‘영화’를 고르고, 바꾼 문장을 ‘이 영화 안 좋다’로 만들어 보세요.'
	}}
	tries={[
		{ title: '‘안’ 한 글자 넣기', look: '낱말로는 0.91로 거의 같은 문장입니다. 뜻으로는 0.63입니다. 뜻이 같은 문장들보다 멀지만 소재가 다른 문장보다는 훨씬 가깝습니다.', run: () => set('영화', [0, 3]) },
		{ title: '언니와 동생 맞바꾸기', look: '낱말이 똑같아서 왼쪽 지도에서는 두 문장이 한자리에 겹칩니다. 이긴 사람이 바뀌었으므로 오른쪽 지도에서는 0.60으로 떨어집니다.', run: () => set('시합', [2]) },
		{ title: '문장쌍을 배우기 전의 BERT', look: '빈칸 채우기만 배운 BERT에게는 뜻이 같은 ‘만점을 받았다’가 0.44, 뜻이 반대인 ‘시험을 못 봤다’가 0.87입니다. 말의 생김새가 비슷한 문장을 더 가깝게 봅니다.', run: () => set('시험', [1], 'before') },
		{ title: '배운 적 없는 ‘안 지루하다’', look: '‘좋다’와 같은 뜻인데 0.55에 그치고 영화가 나쁘다는 문장들 곁에 놓입니다. 영화 이야기를 배울 때 ‘안’은 ‘안 좋다’에만 나왔습니다.', run: () => set('영화', [0, 5]) }
	]}
	change={{ from: 'bert', text: '빈칸을 채우던 BERT에게 문장을 둘씩 보여 주며, 뜻이 같은 문장끼리 숫자가 비슷해지도록 더 가르칩니다.' }}
	data="문장 (직접 만듦, CC0)"
	pre="가중치, 지도에서 점이 놓이는 방향, 문장쌍을 배우기 전 BERT의 숫자, 안 배운 문장에서 잰 비율(20번 평균), 새로 쓴 문장에서 잰 비율"
>
	{#snippet intro()}
		<p>‘밥 먹었어?’와 ‘식사하셨어요?’는 같은 물음인데 겹치는 낱말이 없습니다. 문장을 통째로 숫자 64개로 바꾸고, 뜻이 같으면 숫자도 비슷해지게 가르칩니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="lines">{@render line(a, 'a', '기준 문장')}{@render line(b, 'b', '바꾼 문장')}</div>
		<div class="two">
			{#each maps as m, k (k)}
				{const v = $derived(k ? right : left)}
				<section class={m.way} aria-label={k ? '문장 임베딩' : other === 'words' ? '낱말 겹침' : 'BERT 그대로'}>
					<div class="head">
						{#if k}<b>문장 임베딩</b>{:else}<span class="tabs" role="group" aria-label="왼쪽 지도를 놓는 법"><button type="button" aria-pressed={other === 'words'} onclick={() => (other = 'words')}>낱말 겹침</button><button type="button" aria-pressed={other === 'before'} onclick={() => (other = 'before')}>BERT 그대로</button></span>{/if}
						<span class="deg">닮은 정도 <b class="num">{v === null ? '–' : fmt(v, 2)}</b></span>
					</div>
					<div bind:clientWidth={wide}>{@render map(m, k ? '문장 임베딩' : other === 'words' ? '낱말 겹침' : 'BERT 그대로')}</div>
				</section>
			{/each}
		</div>
	{/snippet}

	{#snippet controls()}
		<Choice label="기준 문장" value={topic} options={TOPICS} onchange={(t) => set(t, undefined, other)} />
		<div class="slots">
			<span class="cap" aria-hidden="true">바꾼 문장</span>
			{#each FRAMES[topic] as words, s (topic + s)}<Choice label={FRAMES[topic].length > 1 ? (s ? '뒷말 바꾸기' : '앞말 바꾸기') : '문장 바꾸기'} hideLabel value={on ? pick[s] : -1} options={words.map((w, k) => ({ value: k, label: label(w) }))} onchange={(k) => put(pick.map((p, q) => (q === s ? k : p)))} />{/each}
		</div>
	{/snippet}

	{#snippet now()}
		{#if !reader || right === null || !near}
			<p>{lost ? '모델을 불러오지 못했습니다. 쪽을 새로 고쳐 보세요.' : '모델을 불러오고 있습니다.'}</p>
		{:else if a === b}
			<p>두 문장이 같습니다. 아래에서 다른 말을 고르거나 지도의 점을 눌러 문장을 바꿔 보세요.</p>
		{:else}
			{#if other === 'before'}<p>‘{LINES[b].text}’{J(LINES[b].text, '은')} 문장쌍을 배우기 전의 BERT로 재면 {fmt(left ?? 0, 2)}, 배운 뒤에는 <b class="num">{fmt(right, 2)}</b>입니다.</p>
			{:else if hits.length}<p>{list(hits)}{J(hits.at(-1)!, '이')} 두 문장에 모두 들어 있어 낱말로 재면 {fmt(left ?? 0, 2)}입니다. 뜻으로 재면 <b class="num">{fmt(right, 2)}</b>입니다.</p>
			{:else}<p>겹치는 낱말이 하나도 없어 낱말로 재면 0.00입니다. 뜻으로 재면 <b class="num">{fmt(right, 2)}</b>입니다.</p>{/if}
			{#if truth && right < 0.8}<p>사람이 읽으면 같은 뜻인데 모델은 그만큼 닮았다고 보지 않았습니다.</p>
			{:else if !truth && akin}<p>뜻은 다르지만 같은 {topic} 이야기라서 가장자리의 딴 이야기들보다는 가깝습니다.</p>
			{:else if !akin}<p>{topic} 이야기가 아니라서 닮은 데가 별로 없다고 보았습니다.</p>{/if}
			<p>기준 문장과 가장 닮은 문장은 {other === 'words' ? '낱말로는' : '배우기 전에는'} ‘{LINES[near.left.i].text}’, {other === 'words' ? '뜻으로는' : '배운 뒤에는'} ‘{LINES[near.right.i].text}’입니다.</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>문장을 낱말과 조사로 조각내어 BERT에 넣으면 조각마다 숫자 64개가 나옵니다. 이 숫자들을 평균 내면 문장 하나가 숫자 64개, 곧 벡터 하나가 됩니다. 이 벡터를 문장 임베딩이라고 합니다. 두 문장을 같은 BERT에 따로 넣고, 두 벡터가 얼마나 비슷한 방향을 가리키는지 잽니다.</p>
		<div class="twin" role="img" aria-label="두 문장을 같은 BERT에 따로 넣어 숫자 64개씩을 얻고, 두 줄을 견주어 닮은 정도 {right === null ? '' : fmt(right, 2)}{right === null ? '' : J(fmt(right, 2), '을')} 얻는 그림">
			<span class="s">{LINES[a].text}</span><span class="net">같은<br />BERT</span><span class="strip">{#each strips[0] as c, i (i)}<i style:background={c}></i>{/each}</span>
			<span class="s to">{LINES[b].text}</span><span class="strip">{#each strips[1] as c, i (i)}<i style:background={c}></i>{/each}</span>
			<span class="c">닮은 정도 <b class="num">{right === null ? '–' : fmt(right, 2)}</b></span>
			<span class="c">칸 하나가 숫자 하나입니다. 파랑은 양수, 자홍은 음수입니다.</span>
		</div>
		<p>가르칠 때는 문장쌍마다 점수를 매겨 둡니다. 여기서는 뜻이 같으면 1, 소재만 같으면 0.4, 딴 이야기면 0으로 했습니다. 모델이 낸 닮은 정도가 그 점수에 가까워지도록 가중치를 고칩니다. 화면의 문장은 가르칠 때 하나도 보여 주지 않았습니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\cos(u,v)=\frac{u\cdot v}{\lVert u\rVert\,\lVert v\rVert}=\model{\live{c}{0.99}}`} live={{ c: right === null ? '–' : fmt(right, 2) }} say="두 문장의 숫자를 같은 자리끼리 곱해 더하고, 두 목록의 길이로 나눈 값">
			<M t={itex`u`} />는 기준 문장의 숫자 64개, <M t={itex`v`} />는 바꾼 문장의 숫자 64개입니다. 같은 자리끼리 곱해 모두 더하고 두 벡터의 길이로 나눕니다. 방향이 똑같으면 1, 직각이면 0입니다. 이 값을 코사인 유사도라고 합니다. 지도에서 가운데와의 거리는 1에서 이 값을 뺀 수의 제곱근이고, 방향은 닮은 문장끼리 모이게 정했을 뿐 다른 뜻이 없습니다. ‘낱말 겹침’은 같은 식에 숫자 64개 대신 낱말마다 매긴 TF-IDF 점수(나온 횟수에 드문 정도를 곱한 것)를 넣은 값입니다.
		</Formula>
		<Formula html={tex`L=\bigl(\cos(u,v)-\good{y}\bigr)^2=(\live{c}{0.99}-\good{\live{y}{1}})^2=\err{\live{l}{0.000}}`} live={{ c: right === null ? '–' : fmt(right, 2), y: String(target), l: right === null ? '–' : fmt((right - target) ** 2, 3) }} say="모델이 잰 닮은 정도에서 미리 매겨 둔 점수를 빼고 제곱한 값">
			배울 때 줄이는 틀린 정도(손실)입니다. <M t={itex`y`} />는 미리 매겨 둔 점수입니다. 지금 화면의 두 문장에는 {target === 1 ? '뜻이 같으므로 1을' : target ? '소재만 같으므로 0.4를' : '소재가 다르므로 0을'} 넣었습니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<div class="meas">
			<p class="t">안 배운 문장 {MEASURED.pool}개에서, 가장 가까운 문장이 정말 같은 뜻인 비율</p>
			{#each HIT as [name, v], k (name)}<p class={['bar', { on: k === 2 }]}><span>{name}</span><span class="lane"><i style:width="{v * 100}%"></i></span><b class="num">{pct(v, 1)}</b></p>{/each}
			<p class="s">문장 임베딩의 닮은 정도는 뜻이 같은 문장끼리 평균 {fmt(COS['같은 뜻'], 2)}, 소재만 같으면 {fmt(COS['소재만 같음'], 2)}, 소재가 다르면 {fmt(COS['다른 소재'], 2)}입니다.</p>
			<p class="t">문장을 모두 서로 견주려면 모델이 몇 번 읽어야 할까</p>
			<Chart label="문장 수에 따라 모델이 읽는 횟수" height={210} x={[1, 5]} y={[1, 10]} fx={(v) => big(10 ** v)} fy={(v) => big(10 ** v)} xlabel="문장 수" ylabel="읽는 횟수" vline={{ at: 4, text: '1만 문장' }} series={[{ name: '둘씩 함께 넣기', data: COUNT.map((x) => [x, Math.log10(pairs(10 ** x))] as [number, number]), tone: 'ink2' }, { name: '따로 읽어 두기', data: COUNT.map((x) => [x, x] as [number, number]), tone: 'model' }]} />
			<p class="s">BERT에 두 문장을 함께 넣어 견주면 1만 문장에서 {int(pairs(10000))}번을 읽어야 합니다. 따로 읽어 벡터로 적어 두면 1만 번이면 되고, 나머지는 벡터끼리 곱하고 더하는 일뿐입니다.</p>
		</div>
	{/snippet}

	{#snippet limit()}
		<p>이 모델은 조각 {MEASURED.pieces}개로 쓴 짧은 문장만 알고, 모르는 낱말이 든 문장은 제대로 견주지 못합니다. {pct(HIT[2][1], 1)}는 배운 문장과 틀이 같은 문장에서 잰 값입니다. 아는 낱말만으로 틀을 벗어나게 새로 쓴 문장 {MEASURED.fresh.n}개에서는 {pct(MEASURED.fresh.hit.after, 1)}로 떨어졌습니다. 소재만 같은 문장쌍의 점수 0.4도 만든 사람이 정한 것이라, 다르게 매기면 지도가 달라집니다. 훨씬 큰 실제 모델에서도 ‘안’ 하나로 뜻이 뒤집힌 문장이 꽤 가깝게 나오는 일이 많습니다. 비슷한 글을 찾을 때는 괜찮지만, 두 문장이 정말 같은 말인지 가려낼 때는 조심해서 써야 합니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2019년 라이머스와 구레비치가 Sentence-BERT라는 이름으로 발표했습니다. BERT로 비슷한 문장을 찾으려면 두 문장씩 짝지어 넣어야 해서 시간이 너무 오래 걸렸습니다. 이들은 문장마다 벡터를 따로 만들게 해서, 문장 1만 개에서 가장 비슷한 짝을 찾는 시간이 65시간에서 5초쯤으로 줄었다고 밝혔습니다.</p>
	{/snippet}
</Sim>

<style>
	.lines p { display: grid; grid-template-columns: 16px 4.9em 1fr; align-items: center; gap: 0 8px; margin: 0; line-height: 36px; white-space: nowrap; }
	.lines span { font-size: 14px; color: var(--ink2); }
	.lines b { font-size: 23px; font-weight: 700; letter-spacing: -0.01em; }
	.lines i { width: 13px; height: 13px; border-radius: 50%; background: var(--ink); }
	.lines .b i { width: 15px; height: 15px; border: 3px solid var(--hand); background: none; }
	.lines .b b, .to { color: var(--hand-ink); }
	em { font-style: normal; }
	u { text-decoration: none; }
	u.hit { text-decoration: underline; text-decoration-color: var(--ink3); text-decoration-thickness: 2.5px; text-underline-offset: 5px; }
	.two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 0 28px; margin-top: 6px; border-top: 1px solid var(--rule); padding-top: 6px; }
	.head { display: flex; justify-content: space-between; align-items: center; gap: 0 10px; height: 42px; font-size: 15.5px; line-height: 1.6; }
	.tabs { display: inline-flex; gap: 14px; }
	.tabs button { min-height: 36px; padding: 0; border: 0; border-bottom: 2px solid transparent; background: none; color: var(--ink2); font-size: inherit; white-space: nowrap; cursor: pointer; }
	.tabs button[aria-pressed='true'] { border-color: var(--hand); color: var(--ink); font-weight: 700; }
	.tabs button:hover { color: var(--hand-ink); }
	.deg { font-size: 14px; color: var(--ink2); white-space: nowrap; }
	.deg .num { display: inline-block; min-width: 2.1em; text-align: right; font-size: 22px; line-height: 1.3; color: var(--ink); }
	.after .deg .num { color: var(--model-ink); }
	svg { display: block; overflow: visible; }
	.ring { fill: none; stroke: var(--rule2); stroke-width: 1px; }
	.scale { font-size: 12px; fill: var(--ink2); stroke: var(--paper); stroke-width: 6px; paint-order: stroke; }
	.tie { stroke: var(--ink3); stroke-width: 2.5px; }
	.after .tie { stroke: var(--model); }
	.dot { cursor: pointer; fill: var(--ink3); stroke: var(--paper); stroke-width: 1.2px; }
	.dot .hit { fill: transparent; stroke: none; }
	.dot.same { fill: var(--good); }
	.dot.base { fill: var(--ink); }
	.top { fill: var(--ink); pointer-events: none; }
	.over :not(.hit) { stroke: var(--hand); stroke-width: 2.5px; }
	.now { fill: none; stroke: var(--hand); stroke-width: 3px; pointer-events: none; }
	.dot, .now, .tie { transition: transform 0.6s cubic-bezier(0.3, 0.7, 0.3, 1); }
	.tag { fill: var(--ink2); font-weight: 500; stroke: var(--paper); stroke-width: 4px; stroke-linejoin: round; paint-order: stroke; pointer-events: none; }
	.tag.same { fill: var(--good-ink); font-weight: 600; }
	.tag.base, .tip { fill: var(--ink); font-weight: 700; }
	.tag.b { fill: var(--hand-ink); font-weight: 700; }
	.slots { display: flex; flex-wrap: wrap; gap: 6px 22px; flex-basis: 100%; }
	.cap { flex-basis: 100%; font-size: 15px; font-weight: 550; line-height: 1.4; }
	.twin { display: grid; grid-template-columns: max-content 58px minmax(0, 1fr); align-items: center; gap: 6px 12px; margin: 14px 0; font-size: 15px; }
	.twin .s { font-weight: 650; }
	.net { grid-row: 1 / 3; grid-column: 2; align-self: stretch; display: grid; place-content: center; border: 1.5px solid var(--model); color: var(--model-ink); font-size: 14px; font-weight: 650; line-height: 1.3; text-align: center; }
	.strip { grid-column: 3; display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; height: 26px; background: var(--rule); }
	.c { grid-column: 3; font-size: 14px; color: var(--ink2); }
	.c .num { color: var(--model-ink); font-size: 16px; }
	.meas .t { margin: 0 0 6px; font-size: 15px; font-weight: 600; line-height: 1.5; }
	.meas .s + .t { margin-top: 20px; }
	.meas .s { margin: 8px 0 0; font-size: 14.5px; line-height: 1.65; color: var(--ink2); }
	.bar { display: grid; grid-template-columns: 7em minmax(0, 1fr) 3.4em; align-items: center; gap: 8px; margin: 0; font-size: 14.5px; line-height: 26px; }
	.bar .num { text-align: right; font-weight: 550; }
	.lane { height: 12px; background: var(--rule); }
	.lane i { display: block; height: 100%; background: var(--ink3); }
	.on .lane i { background: var(--model); }
	.on { font-weight: 650; }
	@media (max-width: 640px) {
		.lines p { line-height: 30px; }
		.lines b { font-size: 20px; }
		.two { gap: 0 14px; }
		.head { display: block; height: auto; font-size: 13.5px; line-height: 1.5; }
		.head > b { display: block; line-height: 36px; }
		.tabs { gap: 12px; }
		.deg { font-size: 13px; }
		.deg .num { font-size: 18px; }
		.scale { font-size: 11px; }
		.slots { gap: 6px; }
		.slots :global(fieldset), .slots :global(fieldset > .row) { display: contents; }
		.slots :global(fieldset:not(:last-child) label:last-child) { margin-right: 10px; }
		.twin { grid-template-columns: 58px minmax(0, 1fr); }
		.twin .s { grid-column: 2; }
		.net { grid-column: 1; grid-row: 1 / 5; }
		.strip, .c { grid-column: 2; }
	}
</style>
