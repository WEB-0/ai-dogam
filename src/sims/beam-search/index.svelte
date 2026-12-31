<script lang="ts">
	import { onMount } from 'svelte';
	import { Sim, Player, Slider, Toggle, Choice, Tokens, Chart, Formula, Runner, openSvg, tex, fmt, int, josa } from '#kit';
	import { EOS, STORY_SOURCE, begin, decode, loadGpt, piece, tokenize, type Gpt } from '../../worlds/story/model';
	import { Pen } from '../../worlds/nextword/pen';
	import { START, beam, best, each, route, tree, type Next, type Node, type Path } from './algo';
	import { HOME, HOME_NEXT, MISS, MISS_N } from './first';

	/** head 는 앞에서 끝난 문장, lead 는 나무의 줄기에 적을 앞말의 끝 */
	const PROMPTS = [
		{ value: HOME, label: '생신 선물', lead: '선물로' },
		{ value: '숲에 거북이 한 마리가 살았다. 어느 날 거북이는', label: '거북이', lead: '거북이는' },
		{ value: '지우는', label: '지우는', lead: '지우는' },
		{ value: '오늘은 할머니의 생신이었다.', label: '할머니 생신', lead: '' }
	];
	const WIDTHS = [1, 2, 3, 4, 5], ALL = 99, stop = (id: number) => id === EOS || piece(id) === '.';

	let prompt = $state(HOME), width = $state(2), fair = $state(false), shown = $state(ALL);
	/** 누른 조각까지의 길 */
	let picked = $state<string | null>(null), focus = $state('');
	const here = $derived(PROMPTS.find((x) => x.value === prompt)!);

	/* 모델은 화면이 보인 뒤에 받는다. 첫 화면에 쓸 확률은 미리 담아 두었다 */
	let gpt = $state.raw<Gpt | null>(null), fail = $state(false);
	onMount(() => { loadGpt().then((g) => (gpt = g), () => (fail = true)); });
	const next = $derived.by((): Next | null => {
		if (!gpt) return prompt === HOME ? (ids) => HOME_NEXT[ids.join()] ?? [] : null;
		const pen = new Pen(gpt), head = begin(prompt), memo = new Map<string, ReturnType<Next>>();
		return (ids) => {
			const k = ids.join();
			let v = memo.get(k);
			if (!v) memo.set(k, (v = pen.next([...head, ...ids]).map((p, id) => [id, p] as const).sort((a, b) => b[1] - a[1])));
			return v;
		};
	});

	/* 후보 1–5개로 찾은 것을 모두 겹쳐 나무 하나를 만들어 둔다. 그래야 후보 수를 바꾸어도 가지가 제자리에 있다 */
	const runs = $derived(next && [false, true].map((e) => WIDTHS.map((w) => beam(next, stop, w, e))));
	const top = $derived(next && best(next, stop));
	const wood = $derived(next && runs && top ? tree(next, [...runs.flat(2).flatMap((s) => s.keep), top]) : { nodes: [], rows: 1 });
	const steps = $derived(runs ? runs[+fair][width - 1] : []), last = $derived(steps.length), at = $derived(Math.min(shown, last)), over = $derived(last > 0 && at === last);
	const keep = $derived(at ? steps[at - 1].keep : [START]), lead = $derived(keep[0]), cut = $derived(at ? steps[at - 1].cut : null);
	const greedy = $derived(runs ? runs[0][0].at(-1)!.keep[0] : START);
	/** 전체 1등을 버린 걸음. 끝까지 들고 갔으면 0 */
	const lost = $derived(top ? steps.findIndex((s) => !s.keep.some((h) => h.ids.every((id, i) => id === top.ids[i]))) + 1 : 0);
	const same = (a: Path | null, b: Path | null) => !!a && !!b && a.ids.join() === b.ids.join();

	const run = new Runner({
		rate: 1.2,
		step() {
			if (!last) return !fail;
			shown = over ? 1 : at + 1;
			if (shown < last) return;
			shown = ALL; queueMicrotask(() => { run.count = 0; run.done = false; }); // 다 이으면 바로 다시 볼 수 있게 둔다
			return false;
		},
		reset() { shown = 0; }
	});
	const rest = () => { run.pause(); run.count = 0; run.done = false; shown = ALL; };
	function set(o: { prompt: string; width: number; fair?: boolean }) { rest(); prompt = o.prompt; width = o.width; fair = o.fair ?? false; picked = null; focus = ''; }

	const NTH = ['', '첫째', '둘째', '셋째', '넷째', '다섯째', '여섯째', '일곱째', '여덟째', '아홉째', '열째', '열한째', '열두째'], nth = (n: number) => NTH[n] ?? `${n}번째`;
	const pct = (v: number) => `${fmt(v * 100, v < 0.01 ? 2 : 1)}%`;
	const say = (h: Path, n = h.ids.length) => decode(h.ids.slice(0, n));

	/* ---------- 나무 그리기 ---------- */
	let W = $state(828);
	const tight = $derived(W < 560), FS = $derived(tight ? 13 : 15), H = $derived(tight ? 318 : 352), TRUNK = $derived(tight ? 34 : 44);
	const thick = (v: number) => Math.max(1.5, v * TRUNK), long = (t: string) => [...t].reduce((s, c) => s + (c === '.' ? 0.45 : 0.89), 0) * FS;
	/** 곱을 조각 밑에 적을 자리인가. 확률이 거의 1이라 곱이 그대로인 조각에는 적지 않는다 */
	const forks = (n: Node) => n.p < 0.97 && !n.end && (!tight || n.depth === 1);
	const rootText = $derived(tight ? '' : here.lead || '새 문장');
	const size = (n: Node) => (n.depth ? Math.max(long(piece(n.id)), forks(n) ? 38 : 0) : Math.max(tight ? 16 : 40, long(rootText)));
	const place = $derived.by(() => {
		const col: number[] = [];
		for (const n of wood.nodes) col[n.depth] = Math.max(col[n.depth] ?? 0, size(n));
		const side = tight && col.length > 8 ? 12 : tight ? 58 : 66, gap = (W - side - col.reduce((a, b) => a + b, 0)) / Math.max(1, col.length - 1);
		let x = 0;
		const X = col.map((w) => { const v = x; x += w + gap; return v; }), y0 = TRUNK / 2 + FS + 10;
		return { X, gap, side, y0, pitch: Math.min(46, (H - y0 - 24) / Math.max(1, wood.rows - 1)) };
	});
	const X = (n: Node) => place.X[n.depth], Y = (n: Node) => place.y0 + n.row * place.pitch, end = (n: Node) => X(n) + size(n) + 3;
	/* 가지의 굵기는 거기까지의 곱이다. 어미 가지의 굵기를 나누어 갖도록 위에서부터 차례로 붙인다 */
	const wires = $derived.by(() => {
		const line = new Map<string, string>(), twigs: { d: string; w: number }[] = [];
		for (const n of wood.nodes) {
			if (!n.depth) line.set('', `M0 ${Y(n)}H${end(n)}`);
			const w = thick(n.all), kids = n.kids.reduce((s, k) => s + thick(k.all), 0), all = kids + n.rest.reduce((s, v) => s + thick(v), 0), squeeze = Math.min(1, w / Math.max(all, 1e-9));
			let c = Y(n) - w / 2;
			for (const k of n.kids) {
				const t = thick(k.all) * squeeze, a = c + t / 2, x = end(n), dx = Math.max(6, X(k) - x);
				c += t;
				line.set(k.key, `M${x.toFixed(1)} ${a.toFixed(1)}C${(x + dx * 0.6).toFixed(1)} ${a.toFixed(1)} ${(x + dx * 0.35).toFixed(1)} ${Y(k).toFixed(1)} ${(x + dx).toFixed(1)} ${Y(k).toFixed(1)}H${end(k).toFixed(1)}`);
			}
			n.rest.slice(0, 10).forEach((v, i) => { const t = thick(v) * squeeze, a = c + t / 2, L = Math.min(24, place.gap * 0.8); c += t; twigs.push({ w: thick(v), d: `M${end(n).toFixed(1)} ${a.toFixed(1)}q${(L * 0.7).toFixed(1)} 0 ${(L - i).toFixed(1)} ${(9 + i * 3).toFixed(1)}` }); });
		}
		return { line, twigs };
	});
	const lit = $derived({ lead: new Set(route(lead)), keep: new Set(keep.flatMap((h) => route(h))), greedy: new Set(route(greedy, over ? ALL : at)), top: new Set(top ? route(top) : []), pick: new Set(picked === null ? [] : wood.nodes.filter((n) => picked === n.key || picked!.startsWith(n.key + ',') || !n.key).map((n) => n.key)) });
	const look = (n: Node) => (lit.lead.has(n.key) ? 'lead' : lit.keep.has(n.key) ? 'keep' : lit.greedy.has(n.key) ? 'greedy' : 'idle');
	const layer = (name: 'keep' | 'greedy' | 'lead') => wood.nodes.filter((n) => lit[name].has(n.key));
	/** 바로 이어지는 문장 끝에 거의 같은 수가 적히는가 */
	const told = (n: Node): boolean => n.kids.some((k) => k.all > n.all * 0.97 && (tip(k) || told(k)));
	/** 조각 밑에 곱을 적을까: 두 길의 갈림길과, 아직 끝나지 않은 후보의 끝 */
	const tag = (n: Node) => n.depth > 0 && !n.end && !told(n) && ((forks(n) && (lit.lead.has(n.key) || lit.greedy.has(n.key) || (over && lit.top.has(n.key)))) || (!over && keep.some((h) => h.ids.join() === n.key)));
	const tip = (n: Node): boolean => n.end && (keep.some((h) => h.ids.join() === n.key) || (over && (same(greedy, { ids: n.key.split(',').map(Number) } as Path) || n.key === top?.ids.join())));

	const name = (n: Node) => (n.depth ? decode(n.key.split(',').map(Number)) : '앞말');
	function key(e: KeyboardEvent, n: Node) {
		const col = wood.nodes.filter((m) => m.depth === n.depth).sort((a, b) => a.row - b.row), i = col.indexOf(n);
		const to = { ArrowRight: n.kids[0], ArrowLeft: n.up, ArrowDown: col[i + 1], ArrowUp: col[i - 1] }[e.key];
		if (to?.depth) { e.preventDefault(); focus = to.key; (e.currentTarget as SVGElement).ownerSVGElement?.querySelector<SVGElement>(`[data-key="${to.key}"]`)?.focus(); }
		else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(n); }
	}
	const choose = (n: Node) => { focus = n.key; picked = picked === n.key ? null : n.key; };
	const first = $derived(focus || (wood.nodes[1]?.key ?? ''));

	/* 식에 넣을 길: 누른 조각까지, 누르지 않았으면 지금 1위 */
	const shownPath = $derived.by((): Path => {
		const n = picked === null ? null : wood.nodes.find((x) => x.key === picked);
		if (!n) return lead;
		const p: number[] = [];
		for (let m: Node | null = n; m?.depth; m = m.up) p.unshift(m.p);
		return { ids: n.key.split(',').map(Number), p, all: n.all, end: n.end };
	});
	const factors = $derived(shownPath.p.filter((p) => p < 0.995).map((p) => fmt(p, 3)));
	const sentences = $derived([
		{ how: '매번 1등만', tone: 'ink2', h: over ? greedy : ({ ...greedy, ids: greedy.ids.slice(0, at), end: greedy.ids.length <= at, all: greedy.p.slice(0, at).reduce((a, b) => a * b, 1) } as Path) },
		{ how: `후보 ${width}개`, tone: 'model', h: lead },
		...(top ? [{ how: '전체 1등', tone: 'good', h: top }] : [])
	]);
	const given = $derived.by(() => { const i = prompt.lastIndexOf('. ') + 1 || (prompt.endsWith('.') ? prompt.length : 0); return { past: prompt.slice(0, i), now: tokenize(prompt.slice(i)) }; });
</script>

<Sim
	legend={[{ tone: 'model', text: '고른 문장 (굵기는 거기까지의 확률)', mark: 'line' }, ...(width > 1 ? [{ tone: 'model', text: '함께 들고 간 후보', mark: 'area' }] as const : []), { tone: 'ink2', text: '매번 1등만 고른 길', mark: 'line' }, { tone: 'good', text: '전체 1등', mark: 'dot' }]}
	predict={{
		ask: '‘지우는’ 다음을 이어 쓰게 합니다. 들고 가는 후보를 1개에서 5개로 늘리면, 뽑히는 문장은 어떻게 달라질까요?',
		options: ['더 길고 자세해진다', '더 짧고 뻔해진다', '거의 그대로이다'],
		answer: 1,
		because: '문장의 확률은 조각마다의 확률을 모두 곱한 값이라, 조각이 많을수록 작아집니다. 후보가 적을 때는 짧은 문장이 첫 조각에서 버려져 나오지 못했을 뿐입니다. 이름 열두 개로 해 보면 1개일 때는 모두 9조각, 5개일 때는 모두 4조각짜리 문장이 나옵니다.',
		check: '앞말을 ‘지우는’으로 바꾸고 후보를 2개에서 3개로 늘려 보세요.'
	}}
	change={{ from: 'sampling', text: '샘플링은 한 조각을 정하면 돌아보지 않습니다. 빔 서치는 여러 갈래를 함께 이어 쓰면서 문장 전체의 확률로 고릅니다.' }}
	tries={[
		{ title: '후보를 하나로 줄이기', look: '‘새’가 23.7%로 1등이라 21.3%인 ‘꽃’을 버립니다. 그런데 ‘새’ 다음은 우산, 장갑, 책으로 갈라져 3.8%까지 가늘어집니다. 버린 ‘꽃’은 별로 갈라지지 않아 15.0%로 끝나는 길이었습니다.', run: () => set({ prompt: HOME, width: 1 }) },
		{ title: '후보를 늘렸더니 짧아진 문장', look: '후보가 2개일 때는 ‘할머니와 함께 텃밭에 감자를 심었다.’였는데, 3개부터 ‘도서관에 갔다.’로 바뀝니다. 조각이 4개뿐이라 곱이 덜 작아졌습니다. 확률은 훨씬 높지만 더 나은 글은 아닙니다.', run: () => set({ prompt: '지우는', width: 3 }) },
		{ title: '조각 평균으로 견주기', look: '같은 앞말, 같은 후보 3개입니다. 문장의 확률 대신 조각 하나의 평균으로 견주면 9조각짜리 문장이 50.5%로, 4조각짜리의 48.7%를 앞섭니다.', run: () => set({ prompt: '지우는', width: 3, fair: true }) },
		{ title: '후보 5개로도 놓치기', look: '다섯 자리가 이름만 다르고 모두 ‘선물로 새’로 이어지는 문장으로 찹니다. 그래서 다섯째 조각에서 ‘꽃’을 버립니다. 후보를 늘려도 서로 닮은 것만 남으면 소용이 없습니다.', run: () => set({ prompt: PROMPTS[3].value, width: 5 }) }
	]}
	data="{STORY_SOURCE}."
	pre="이야기 GPT의 가중치, 첫 화면의 확률, 식 옆의 그래프(앞말 {int(MISS_N)}개에서 센 것)"
>
	{#snippet intro()}
		<p>모델은 다음에 올 조각마다 확률을 내며 글을 한 조각씩 이어 씁니다. 매번 1등만 고르면 길은 하나뿐입니다. 빔 서치는 후보 몇 개를 함께 이어 쓰다가 문장 전체의 확률로 고릅니다. 후보 수를 움직이면 파란 길이 바뀝니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="ask"><span>앞말</span><Choice label="앞말" hideLabel value={prompt} options={PROMPTS.map(({ value, label }) => ({ value, label }))} onchange={(v) => set({ prompt: v, width, fair })} /></div>
		<div class="given">{#if given.past}<span>{given.past}</span>{/if}<Tokens label="앞말의 조각" items={[...given.now.map((t) => ({ text: t.text, tone: 'hand' as const, w: 0.16 })), { text: '?', off: true }]} /></div>
		<div class="wood" bind:clientWidth={W}>
			{#if wood.nodes.length}
				<svg role="img" aria-label="앞말 다음에 올 조각들이 갈라지는 나무. 가지가 굵을수록 거기까지의 확률이 높다. 고른 문장은 ‘{say(lead)}’, {pct(lead.all)}" width={W} height={H} viewBox="0 0 {W} {H}">
					<g class="idle">
						{#each wires.twigs as t, i (i)}<path class="twig" d={t.d} stroke-width={t.w} />{/each}
						{#each wood.nodes as n (n.key)}<path d={wires.line.get(n.key)} stroke-width={thick(n.all)} />{/each}
					</g>
					{#each ['keep', 'greedy', 'lead'] as const as k (k)}
						<g class={k}>{#each layer(k) as n (n.key)}<path class="on" d={wires.line.get(n.key)} stroke-width={thick(n.all)} pathLength="1" style:animation-delay="{n.depth * 45}ms" />{/each}</g>
					{/each}
					{#if over && top && !same(top, lead)}<g class="top">{#each wood.nodes.filter((n) => lit.top.has(n.key) && !lit.lead.has(n.key)) as n (n.key)}<path d={wires.line.get(n.key)} />{/each}</g>{/if}
					{#if picked !== null}<g class="pick">{#each wood.nodes.filter((n) => lit.pick.has(n.key)) as n (n.key)}<path d={wires.line.get(n.key)} />{/each}</g>{/if}
					{#each wood.nodes as n (n.key)}
						{const x = $derived(X(n)), y = $derived(Y(n)), t = $derived(thick(n.all) / 2), k = $derived(look(n))}
						{#if !n.depth}
							<path class="trunk" d={wires.line.get('')} stroke-width={t * 2} />
							<text class="word lead" x={x} y={y - t - 6} font-size={FS}>{rootText}</text>
							{#if !tight}<text class="full" x={end(n) / 2} y={y + 5} font-size="13" text-anchor="middle">100%</text>{/if}
						{:else}
							<g class="node" role="button" tabindex={n.key === first ? 0 : -1} data-key={n.key} aria-pressed={picked === n.key} aria-label="{name(n)} {pct(n.all)}" onclick={() => choose(n)} onkeydown={(e) => key(e, n)} {@attach openSvg}>
								<rect x={x - 5} y={y - t - FS - 7} width={size(n) + 10} height={FS + t * 2 + (tag(n) ? 24 : 12)} />
								<text class={['word', k, { sel: picked === n.key }]} x={x} y={y - t - 5} font-size={n.end ? FS + 7 : FS}>{piece(n.id)}</text>
							</g>
							<g class="nums" aria-hidden="true">
								{#if tag(n)}<text class={['num', k]} x={x} y={y + t + 13} font-size={tight ? 12 : 13}>{pct(n.all)}</text>{/if}
								{#if tip(n)}
									{#if n.key === top?.ids.join() && over}<circle cx={end(n) + 6} cy={y} r="5" />{/if}
									{#if place.side > 40}<text class={['num', 'tip', k]} x={end(n) + (n.key === top?.ids.join() && over ? 15 : 6)} y={y + 5} font-size={tight ? 13 : 15}>{pct(n.all)}</text>
									{:else if end(n) + 60 < W}<text class={['num', 'tip', k]} x={end(n) + (n.key === top?.ids.join() && over ? 15 : 6)} y={y + 5} font-size="13">{pct(n.all)}</text>
									{:else}<text class={['num', 'tip', k]} x={W - 2} y={y + 15} font-size="13" text-anchor="end">{pct(n.all)}</text>{/if}
								{/if}
							</g>
						{/if}
					{/each}
				</svg>
			{:else}
				<p class="wait" role="status" style:height="{H}px">{fail ? '모델 파일을 받지 못해 다른 앞말로 바꿀 수 없습니다. 연결을 확인하고 이 쪽을 새로 고쳐 주세요.' : '모델을 받는 중입니다.'}</p>
			{/if}
		</div>
		{#if wood.nodes.length}
			<table class="tbl ends">
				<thead><tr><th>찾는 법</th><th>문장</th><th class="n">조각</th><th class={['n', { by: !fair }]}>확률</th><th class={['n', { by: fair }]}>조각 평균</th></tr></thead>
				<tbody>
					{#each sentences as r (r.tone)}
						<tr><th scope="row"><i style:background="var(--{r.tone})"></i>{r.how}</th><td>{#if here.lead}<span>{here.lead}</span>{' '}{/if}{say(r.h)}{r.h.end ? '' : ' …'}</td><td class="n num">{r.h.ids.length}</td><td class={['n num', { by: !fair }]}>{pct(r.h.all)}</td><td class={['n num', { by: fair }]}>{pct(each(r.h))}</td></tr>
					{/each}
				</tbody>
			</table>
		{/if}
	{/snippet}

	{#snippet controls()}
		<Player {run} play={over || !last ? '처음부터 잇기' : '이어 쓰기'} step="한 조각" reset="앞말만" always />
		<div class="wide"><Slider label="들고 갈 후보 수" bind:value={width} min={1} max={5} f={(v) => `${v}개`} ends={['매번 1등만', '여러 갈래']} onchange={rest} /></div>
		<Toggle label="조각 평균으로 견주기" bind:checked={fair} onchange={rest} />
	{/snippet}

	{#snippet now()}
		{#if !last || !top}
			<p>{fail ? '모델을 받지 못했습니다.' : '모델을 받고 있습니다.'}</p>
		{:else if !at}
			<p>아직 한 조각도 잇지 않았습니다. 이제 조각마다 {width}개씩만 남기며 갑니다.</p>
		{:else if !over}
			<p>{nth(at)} 조각까지 이었습니다. 지금 1위는 ‘{say(lead)}’이고 {fair ? '조각 평균은' : '여기까지의 확률은'} <b class="num">{pct(fair ? each(lead) : lead.all)}</b>입니다.</p>
			{#if keep.length > 1}<p>함께 남긴 것은 {keep.slice(1).map((h) => `‘${say(h)}’`).join(', ')}입니다.</p>{/if}
			{#if cut && cut.all > 0.0005}<p>‘{say(cut)}’{josa(say(cut), '은').slice(say(cut).length)} {pct(fair ? each(cut) : cut.all)}라서 버렸습니다.</p>{/if}
		{:else}
			{#if width === 1}<p>후보가 하나면 매번 1등만 고르는 것과 같습니다. ‘{say(lead)}’의 확률은 <b class="num">{pct(lead.all)}</b>입니다.</p>
			{:else if fair}<p>조각 하나의 평균으로 견주어 ‘{say(lead)}’를 골랐습니다. 평균은 <b class="num">{pct(each(lead))}</b>, 문장의 확률은 {pct(lead.all)}입니다.</p>
			{:else}<p>후보 {width}개를 들고 가서 ‘{say(lead)}’를 골랐습니다. 확률은 <b class="num">{pct(lead.all)}</b>로, 매번 1등만 고른 문장{same(lead, greedy) ? '과 같습니다' : `의 ${fmt(lead.all / greedy.all, lead.all / greedy.all < 10 ? 1 : 0)}배입니다`}.</p>{/if}
			{#if same(lead, top)}<p>빠짐없이 뒤져 찾은 전체 1등과 같은 문장입니다.</p>
			{:else if lost}<p>전체 1등 ‘{say(top)}’({pct(top.all)})는 {nth(lost)} 조각에서 버렸습니다.</p>
			{:else}<p>전체 1등 ‘{say(top)}’({pct(top.all)})도 끝까지 들고 갔지만, 평균은 {pct(each(top))}로 더 낮습니다.</p>{/if}
		{/if}
		{#if picked !== null}<p>누른 길 ‘{say(shownPath)}’까지의 확률은 <b class="num">{pct(shownPath.all)}</b>입니다.</p>{/if}
	{/snippet}

	{#snippet how()}
		<p>후보마다 다음 조각을 모두 붙여 보고, 그때까지의 확률을 곱합니다. 곱이 큰 것부터 정한 수만 남기고 나머지는 버립니다. 마침표에 닿은 문장은 자리 하나를 차지한 채 남은 후보들과 계속 견줍니다. 후보가 모두 끝나면 곱이 가장 큰 문장을 고릅니다. 한 번에 들고 가는 이 후보 묶음을 <b>빔</b>이라고 부릅니다.</p>
		<p>비교해 보려고 <b>전체 1등</b>도 따로 찾았습니다. 곱은 이을수록 작아지기만 하니, 이미 찾은 문장보다 작아진 갈래는 더 볼 필요가 없습니다. 곱이 큰 갈래부터 이어 가면 ‘지우는’ 뒤의 문장 하나는 모델에 8번만 물어도 찾지만, 두 문장이면 118번, 세 문장이면 879번을 물어야 합니다. 글이 길어질수록 이렇게 뒤질 수는 없어서 후보 몇 개만 들고 갑니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`P=p_1\times p_2\times\cdots\times p_n=\live{f}{0.213\times 0.704}=\model{\live{p}{0.150}}`} live={{ f: factors.join(' × ') || '1', p: fmt(shownPath.all, shownPath.all < 0.01 ? 4 : 3) }} say="문장의 확률 피는 조각마다의 확률을 모두 곱한 값">
			p는 조각마다의 확률입니다. {#if shownPath.ids.length}‘{say(shownPath)}’의 값을 넣었고, 곱해도 거의 그대로인 조각(0.995 이상)은 뺐습니다.{/if} 나무에서 조각을 누르면 그 길의 식으로 바뀝니다.
		</Formula>
		<Formula html={tex`\text{조각 평균}=P^{\,1/n}=\live{p}{0.150}^{\,1/\live{n}{4}}=\model{\live{e}{0.622}}`} live={{ p: fmt(shownPath.all, shownPath.all < 0.01 ? 4 : 3), n: Math.max(1, shownPath.ids.length), e: fmt(each(shownPath), 3) }} say="조각 평균은 문장의 확률을 조각 수 엔으로 엔제곱근한 값">
			n은 조각 수입니다. 똑같은 수를 n번 곱해 P가 되려면 얼마여야 하는지 구한 것이라, 긴 문장과 짧은 문장을 나란히 견줄 수 있습니다. ‘조각 평균으로 견주기’를 켜면 이 값이 큰 문장을 고릅니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="들고 간 후보 수에 따라 전체 1등 문장을 놓친 앞말의 비율" series={[{ name: '전체 1등을 놓친 앞말', tone: 'err', data: MISS }]} x={[1, 10]} y={[0, 10]} height={240} xlabel="들고 간 후보 수" ylabel="전체 1등을 놓친 앞말 (%)" fx={(v) => fmt(v, 0)} fy={(v) => fmt(v, 0)} vline={{ at: width, text: `지금 ${width}개` }} />
	{/snippet}

	{#snippet limit()}
		<p>빔 서치가 찾는 것은 모델이 가장 그럴듯하게 여기는 문장입니다. 그 문장이 좋은 글이라는 뜻은 아닙니다. 2019년 케임브리지대학교 연구팀이 번역 모델에서 전체 1등을 빠짐없이 찾아 보니, 절반 넘는 문장에서 한 낱말도 쓰지 않은 빈 번역이 1등이었습니다. 그래서 후보는 적당히만 들고 가고, 조각 평균처럼 길이에 덜 휘둘리는 점수로 견줍니다.</p>
		<p>답이 거의 정해진 번역이나 받아쓰기에 주로 쓰고, 이야기나 대화처럼 여러 말이 어울리는 글에는 샘플링을 씁니다. 여기 나온 확률은 직접 만든 짧은 이야기만 배운 작은 모델의 것입니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1976년 카네기멜런대학교의 브루스 로어가 박사 논문에서 음성 인식 시스템 ‘하피’를 다루며 처음 썼습니다. 들은 소리에 맞는 문장을 모두 살피기에는 갈래가 너무 많았기 때문입니다. 처음에는 ‘로커스 탐색 모델’이라고 불렸고, 1977년 무렵 ‘빔 서치’라는 이름이 자리 잡았습니다.</p>
	{/snippet}
</Sim>

<style>
	.ask { display: flex; align-items: center; gap: 12px; margin-bottom: 10px; }
	.ask > span { flex: none; font-size: 15px; font-weight: 600; }
	.given { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; min-height: 34px; font-size: 15px; }
	.given > span { color: var(--ink2); }
	.given :global(.tokens) { gap: 4px 2px; }
	.given :global(.tok) { min-height: 32px; min-width: 24px; padding: 2px 6px; font-size: 15px; }
	.wood { margin-top: 6px; }
	svg { display: block; overflow: visible; }
	path { fill: none; }
	.idle path { stroke: var(--rule2); opacity: 0.62; }
	.idle .twig { opacity: 0.4; }
	.keep path { stroke: color-mix(in srgb, var(--model) 45%, var(--paper)); }
	.greedy path { stroke: var(--ink2); }
	.lead path { stroke: var(--model); }
	.on { stroke-dasharray: 1; animation: draw 0.32s ease-out backwards; }
	@keyframes draw { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
	.top path { stroke: var(--good); stroke-width: 2.5px; stroke-dasharray: 6 4; }
	.trunk { stroke: var(--ink3); }
	.full { fill: var(--paper); stroke: none; font-weight: 600; }
	.pick path { stroke: var(--hand); stroke-width: 3px; }
	.node { cursor: pointer; outline: none; }
	.node rect { fill: transparent; }
	.node:focus-visible rect { stroke: var(--hand); stroke-width: 2px; }
	.nums { pointer-events: none; }
	.nums circle { fill: var(--good); stroke: var(--paper); stroke-width: 1.5px; }
	text { fill: var(--ink); paint-order: stroke; stroke: var(--paper); stroke-width: 3.5px; stroke-linejoin: round; }
	.word.lead { font-weight: 700; }
	.word.idle { fill: var(--ink3); }
	.word.greedy { fill: var(--ink2); font-weight: 600; }
	.num { font-variant-numeric: tabular-nums; }
	text.num { fill: var(--ink2); }
	text.tip.lead { fill: var(--ink); font-weight: 700; }
	.node:hover .word, .word.sel { text-decoration: underline; text-decoration-color: var(--hand); text-decoration-thickness: 2px; }
	.ends { width: 100%; margin-top: 4px; }
	.ends th, .ends td { padding-block: 5px; }
	.ends tr > :last-child { padding-right: 0; }
	.ends thead th, .ends tbody th { white-space: nowrap; }
	.ends tbody tr:last-child > * { border-bottom: 0; }
	.ends i { display: inline-block; width: 16px; height: 4px; margin-right: 7px; vertical-align: 0.25em; }
	.ends td span { color: var(--ink3); }
	.ends td.by { font-weight: 700; }
	.ends thead .by { color: var(--ink); text-decoration: underline; text-underline-offset: 0.3em; }
	.wait { display: grid; place-items: center; margin: 0; color: var(--ink2); }
	.wide { flex: 1 1 200px; min-width: 0; max-width: 320px; }
	.wide :global(> *) { width: 100%; }
	@media (max-width: 640px) {
		.ask > span { display: none; }
		.wide { flex-basis: 100%; }
		.ends { font-size: 14px; }
		.ends th, .ends td { padding-right: 8px; }
		.ends i { width: 10px; margin-right: 5px; }
		.ends td span { display: none; }
	}
</style>
