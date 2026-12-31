<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { Sim, Player, Slider, Choice, Tokens, Chart, Formula, Runner, tex, fmt, rng } from '#kit';
	import { STORY_SOURCE, begin, decode, glued, loadGpt, piece, tokenize } from '../../worlds/story/model';
	import { Pen } from '../../worlds/nextword/pen';
	import { LONG, Writer, ended, kept, soften, type How, type Line } from './algo';
	import { HOME, HOME_CURVE, HOME_LINES, HOME_SCORES, HOME_SEED } from './first';

	const ROWS = 9, LINES = 10, RARE = 0.01;
	const APPLES = '바구니에 사과가 다섯 개 있었다. 유나는 동생에게 두 개를 주었다. 이제 사과는', UMBRELLA = '민수는 노란 우산을 잃어버렸다. 방을 찾아보았지만';
	/** lead 는 열 줄 앞에 보일 앞말의 끝, right 는 맞는 첫 조각 */
	const PROMPTS = [{ value: HOME, label: '할머니가', lead: '할머니가', right: '' }, { value: UMBRELLA, label: '우산 찾기', lead: '…찾아보았지만', right: '' }, { value: APPLES, label: '사과 세기', lead: '…이제 사과는', right: '세' }, { value: '', label: '앞말 없이', lead: '', right: '' }];
	type Mode = 'none' | 'k' | 'p';

	let prompt = $state(HOME), T = $state(1), mode = $state<Mode>('none'), k = $state(5), p = $state(0.9), seed = $state(HOME_SEED);
	/** 줄마다 보일 조각 수 */
	let shown = $state(LONG);
	/** 누른 막대 */
	let sel = $state<number | null>(null);
	const top = $derived(mode === 'k' ? k : 0), upto = $derived(mode === 'p' ? p : 1), rule = $derived<How>({ T, k: top, p: upto });
	const here = $derived(PROMPTS.find((x) => x.value === prompt)!), cutting = $derived(mode !== 'none' && T > 0);

	/* 모델은 화면이 보인 뒤에 받는다. 첫 화면의 점수와 열 줄은 미리 담아 두었다 */
	let pens = $state.raw<Pen[] | null>(null), fail = $state(false);
	onMount(() => { loadGpt().then((g) => { pens = Array.from({ length: LINES * 2 }, () => new Pen(g)); }, () => { fail = true; }); });
	const writer = $derived(pens ? new Writer(pens, begin(prompt)) : null), home = $derived(prompt === HOME && seed === HOME_SEED && mode === 'none');

	const scores = $derived(writer ? writer.at(writer.prompt).s : prompt === HOME ? HOME_SCORES : null);
	/* 온도를 끄는 동안 화면이 멈추지 않게, 열 줄에 들 계산을 조금씩 해 두고 다 되면 한꺼번에 바꾼다. used 는 열 줄에 쓴 뽑는 법 */
	let used = $state.raw<How>({ T: 1, k: 0, p: 1 });
	const late = $derived(used !== rule);
	$effect(() => {
		if (!late) return;
		const w = writer;
		return untrack(() => {
			if (!w) { used = rule; return; }
			let want = rule, i = 0, id = 0;
			const work = () => {
				for (const t = performance.now(); i < LINES && performance.now() - t < 6; i++) w.line(rng(seed * LINES + i), want, shown, i);
				if (i === LINES) { used = want; want = rule; i = 0; if (used === want) return; }
				id = requestAnimationFrame(work);
			};
			work();
			return () => cancelAnimationFrame(id);
		});
	});
	const lines = $derived.by((): Line[] | null => {
		if (writer) return Array.from({ length: LINES }, (_, i) => writer.line(rng(seed * LINES + i), used, shown, i));
		return home && T === 1 && shown === LONG ? HOME_LINES : null;
	});
	const full = $derived(!!lines?.every(ended));

	/* 왼쪽: 온도를 건 확률. 높은 아홉과 나머지를 모두 더한 것. C 는 1등부터 차례로 더한 값이다 */
	const add = (a: Float64Array) => { const c = new Float64Array(a.length + 1); a.forEach((v, i) => (c[i + 1] = c[i] + v)); return c; };
	const q = $derived(scores ? soften(scores.z, T) : new Float64Array(1)), q1 = $derived(scores ? soften(scores.z, 1) : q), n = $derived(kept(q, rule));
	const C = $derived(add(q)), C1 = $derived(add(q1)), count = $derived(scores ? scores.z.filter((v) => v > -Infinity).length : 0);
	/** 이 등수부터는 온도 1에서 1%도 안 되던 드문 조각이다 */
	const rare = $derived(q1.findIndex((v) => v < RARE));
	const name = (id: number) => piece(id).replace(/[<>]/g, '');
	const rows = $derived.by(() => {
		if (!scores) return [];
		const first = lines?.flatMap((l) => l.ids.slice(0, 1)) ?? [], chain = cutting && mode === 'p';
		const out = Array.from({ length: ROWS + 1 }, (_, a) => {
			const b = a < ROWS ? a + 1 : count, id = a < ROWS ? scores.order[a] : -1, part = (from: number, to: number) => ({ at: C[from] - (chain ? 0 : C[a]), w: to > from ? C[to] - C[from] : 0 });
			/* 남은 것과 걸러진 것, 흔한 것과 드문 것으로 많아야 네 토막 */
			const parts = [part(a, Math.min(b, rare, n)), part(Math.max(a, n), Math.min(b, rare)), part(Math.max(a, rare), Math.min(b, n)), part(Math.max(a, rare, n), b)];
			return { id, label: id < 0 ? `그 밖의 ${count - ROWS}개` : name(id), q: C[b] - C[a], was: C1[b] - C1[a], off: a >= n, parts, hit: first.filter((x) => x === id).length };
		});
		out[ROWS].hit = first.length - out.reduce((s, r) => s + r.hit, 0);
		return out;
	});
	const pct = (v: number) => `${fmt(v * 100, 1)}%`;

	/* 오른쪽: 열 줄. 드문 조각은 따로 칠한다 */
	const words = (l: Line) => {
		const out: { text: string; rare: boolean }[] = [{ text: '', rare: false }], plain = (t: string) => { const z = out[out.length - 1]; if (z.rare) out.push({ text: t, rare: false }); else z.text += t; };
		l.ids.forEach((id, i) => { plain(glued(id) || (!i && !here.lead) ? '' : ' '); if (l.p[i] < RARE) out.push({ text: name(id), rare: true }); else plain(name(id)); });
		return out;
	};
	const stat = (L: Line[]) => ({ kinds: new Set(L.map((l) => decode(l.ids))).size, odd: L.filter((l) => l.p.some((v) => v < RARE)).length });
	const got = $derived(lines ? stat(lines) : { kinds: 0, odd: 0 }), hits = $derived(lines?.filter((l) => l.ids.length && name(l.ids[0]) === here.right).length ?? 0);

	const run = new Runner({
		rate: 5,
		step() {
			if (!lines) return !fail;
			if (full) { seed++; shown = 0; }
			shown++;
			if (!full) return;
			shown = LONG; queueMicrotask(() => { run.count = 0; run.done = false; }); // 다 쓰면 바로 다시 뽑을 수 있게 둔다
			return false;
		},
		reset() { shown = 0; }
	});
	function set(o: { prompt: string; T: number; mode?: Mode; k?: number; p?: number; seed?: number }) {
		run.pause(); run.count = 0; run.done = false; shown = LONG; sel = null;
		prompt = o.prompt; T = o.T; mode = o.mode ?? 'none'; k = o.k ?? 5; p = o.p ?? 0.9; seed = o.seed ?? HOME_SEED;
		used = rule; // 앞말이 함께 바뀌므로 기다리지 않고 바로 쓴다
	}

	/* 그래프: 온도를 0부터 2까지 바꾸어 가며 같은 씨앗으로 열 줄씩 쓴다. 화면이 끊기지 않게 조금씩 나누어 센다 */
	type Dot = readonly [kinds: number, odd: number];
	let drawn = $state.raw<readonly Dot[]>([]);
	const curve = $derived<readonly Dot[]>(home ? HOME_CURVE : drawn);
	$effect(() => {
		if (!writer || home) return;
		const w = writer, s = seed, cut = { k: top, p: upto }, out: Dot[] = [];
		let at: Line[] = [], id = 0;
		const work = () => {
			for (const t = performance.now(); out.length < 11 && performance.now() - t < 5; ) {
				at.push(w.line(rng(s * LINES + at.length), { ...cut, T: out.length / 5 }, LONG, LINES + at.length));
				if (at.length === LINES) { const g = stat(at); out.push([g.kinds, g.odd]); drawn = [...out]; at = []; }
			}
			if (out.length < 11) id = requestAnimationFrame(work);
		};
		id = requestAnimationFrame(work);
		return () => cancelAnimationFrame(id);
	});

	const chosen = $derived(sel ?? 1), z = $derived(scores ? scores.z[chosen] : 0), who = $derived(scores ? name(scores.order[chosen]) : '');
</script>

<Sim
	legend={[{ tone: 'model', text: '뽑힐 확률', mark: 'square' }, cutting ? { tone: 'model', text: '걸러진 것', mark: 'area' } : { tone: 'ink', text: '온도 1일 때', mark: 'line' }, { tone: 'c4', text: '드문 조각', mark: 'square' }]}
	predict={{
		ask: '사과 다섯 개에서 두 개를 준 이야기를 열 번 이어 쓰게 합니다. 온도는 0, 곧 늘 1등 조각만 고릅니다. 남은 사과는 몇 개라고 쓸까요?',
		options: ['열 번 모두 맞게 세 개라고 쓴다', '맞을 때도 있고 틀릴 때도 있다', '열 번 모두 똑같이 틀린다'],
		answer: 2,
		because: '이 모델이 ‘이제 사과는’ 다음에 1등으로 꼽는 조각은 ‘세’가 아니라 ‘네’입니다. 온도 0은 1등만 고르므로 틀린 답도 똑같이 되풀이합니다. 온도는 얼마나 고르게 뽑을지만 정하고, 모델이 아는 것은 바꾸지 않습니다.',
		check: '앞말을 ‘사과 세기’로 바꾸고 온도를 0까지 내려 보세요.'
	}}
	change={{ from: 'gpt', text: 'GPT 편에서는 모델이 낸 확률 그대로 뽑았습니다. 여기서는 같은 모델을 그대로 두고, 뽑기 직전에 확률의 모양만 바꿉니다.' }}
	tries={[
		{ title: '온도 0으로 내리기', look: '열 줄이 모두 똑같습니다. ‘다시 뽑기’를 눌러도 그대로입니다. 늘 1등만 고르면 모델이 쓸 줄 아는 여러 문장 가운데 하나만 되풀이합니다.', run: () => set({ prompt: HOME, T: 0 }) },
		{ title: '온도 2로 올리기', look: '1등은 18.8%에서 8.2%로 줄고, 드문 조각 669개는 모두 합쳐 2.7%에서 28.9%로 늘어납니다. 그래서 일곱 줄에 노란 조각이 섞여 말이 어그러집니다. ‘위에서 k개’를 누르면 노란 조각이 거의 사라집니다.', run: () => set({ prompt: HOME, T: 2 }) },
		{ title: 'p와 k개를 견주기', look: '글의 첫 조각은 여럿이 어울려서 90%를 채우는 데 36개가 필요합니다. 앞말을 ‘우산 찾기’로 바꾸면 1등이 99.9%라서 하나만 남습니다. ‘위에서 k개’는 두 곳에서 똑같이 다섯 개를 남깁니다.', run: () => set({ prompt: '', T: 1, mode: 'p' }) },
		{ title: '온도 0으로 사과 세기', look: '열 줄 모두 똑같이 ‘네 개’라고 틀립니다. 온도를 1로 올리면 맞는 줄도 나오지만, 맞는 조각 ‘세’의 확률은 29.2%뿐입니다.', run: () => set({ prompt: APPLES, T: 0 }) }
	]}
	data="{STORY_SOURCE}."
	pre="이야기 GPT의 가중치, 첫 화면, ‘여기까지만 된다’의 두 비율"
>
	{#snippet intro()}
		<p>모델은 다음에 올 조각마다 확률을 내고, 샘플링은 그 가운데 하나를 뽑습니다. 온도는 그 확률을 얼마나 고르게 펼지 정하는 값입니다. 온도를 움직이면 같은 앞말로 쓴 열 줄이 함께 바뀝니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="ask"><span>앞말</span><Choice label="앞말" hideLabel value={prompt} options={PROMPTS.map(({ value, label }) => ({ value, label }))} onchange={(v) => set({ prompt: v, T, mode, k, p, seed })} /></div>
		<div class="given"><Tokens label="앞말의 조각" items={[...tokenize(prompt).map((t) => ({ text: t.text, tone: 'hand' as const, w: 0.16 })), { text: '?', off: true }]} /></div>
		<div class="two">
			<section>
				<p class="cap grid"><span>다음 조각</span><small>{!scores ? '' : T === 0 ? '1등만 남음' : !cutting ? `${count}개 가운데 하나` : mode === 'k' ? `${n}개만 남음` : `${Math.round(p * 100)}%까지 ${n}개 남음`}</small><small>확률</small><small>뽑힘</small></p>
				<ol class="bars">
					{#each rows as r, i (r.id)}
						<li class={{ off: r.off, last: cutting && mode === 'k' && i === n - 1, on: sel === i }}>
							<button type="button" class="grid" disabled={r.id < 0} aria-pressed={sel === i} onclick={() => (sel = sel === i ? null : i)}>
								<span class="l">{r.label}</span>
								<span class="lane">
									{#each r.parts as s, j (j)}<i class={{ odd: j > 1, pale: j % 2 === 1 }} style:left="{(s.at * 100).toFixed(2)}%" style:width="{(s.w * 100).toFixed(2)}%"></i>{/each}
									{#if !cutting}<u style:left="{(r.was * 100).toFixed(2)}%"></u>{/if}
								</span>
								<span class="v num">{pct(r.q)}</span>
								<span class="n num">{r.hit ? `${r.hit}번` : ''}</span>
							</button>
						</li>
					{/each}
					{#if cutting && mode === 'p' && rows.length}<li class="grid limit" aria-hidden="true"><span></span><span class="lane"><s style:left="{p * 100}%"></s></span></li>{/if}
				</ol>
			</section>
			<section>
				<p class="cap"><span>같은 앞말로 쓴 열 줄</span><small>{#if lines && full}{#if here.right}맞은 줄 <b class="num">{hits}줄</b>{:else}서로 다른 줄 <b class="num">{got.kinds}가지</b>{/if}{/if}</small></p>
				{#if lines}
					<ol class="lines">
						{#each lines as l, i (i)}
							<li class={{ mine: sel !== null && l.ids.length > 0 && l.ids[0] === rows[sel]?.id }}><span class="t"><span class="lead">{here.lead}</span>{#each words(l) as w, j (j)}{#if w.rare}<mark>{w.text}</mark>{:else}{w.text}{/if}{/each}</span>{#if here.right && l.ids.length}<em class={name(l.ids[0]) === here.right ? 'good' : 'bad'}>{name(l.ids[0]) === here.right ? '맞음' : '틀림'}</em>{/if}</li>
						{/each}
					</ol>
				{:else}
					<p class="wait" role="status">{fail ? '모델 파일을 받지 못해 새로 쓸 수 없습니다. 연결을 확인하고 이 쪽을 새로 고쳐 주세요.' : '모델을 받는 중입니다.'}</p>
				{/if}
			</section>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play={full || !lines ? '다시 뽑기' : '이어 쓰기'} step="한 조각" reset="앞말만" always />
		<div class={['temp', { tight: mode !== 'none' }]}><Slider label="온도" bind:value={T} min={0} max={2} step={0.1} f={(v) => fmt(v, 1)} ends={['1등만', '고르게']} /></div>
		<Choice label="거르개" hideLabel bind:value={mode} options={[{ value: 'none', label: '그대로' }, { value: 'k', label: '위에서 k개' }, { value: 'p', label: '더해서 p까지' }]} />
		{#if mode === 'k'}<Slider label="남길 개수 k" bind:value={k} min={1} max={20} f={(v) => `${v}개`} />
		{:else if mode === 'p'}<Slider label="더할 확률 p" bind:value={p} min={0.1} max={0.95} step={0.05} f={(v) => `${Math.round(v * 100)}%`} />{/if}
	{/snippet}

	{#snippet now()}
		{#if !scores}
			<p>{fail ? '모델을 받지 못했습니다.' : '모델을 받고 있습니다.'}</p>
		{:else}
			{#if T === 0}<p>온도 0에서는 뽑지 않고 1등 ‘{rows[0].label}’만 고릅니다.</p>
			{:else}
				<p>1등 ‘{rows[0].label}’의 확률은 <b class="num">{pct(rows[0].q)}</b>입니다.{#if T !== 1}{' '}온도 1일 때의 {pct(rows[0].was)}에서 {T < 1 ? '올랐습니다' : '내렸습니다'}.{/if}</p>
				{#if cutting}<p>{mode === 'k' ? `위에서 ${n}개만 남겼습니다. 남은 확률의 합은` : `큰 것부터 더해 ${Math.round(p * 100)}%에 닿을 때까지 ${n}개를 남겼습니다. 합은`} <b class="num">{pct(C[n])}</b>입니다. 이것을 100%로 맞춘 뒤 뽑습니다.</p>
				{:else}<p>온도 1에서 1%도 안 되던 드문 조각 {count - rare}개는 다 더해 <b class="num">{pct(C[count] - C[rare])}</b>입니다.</p>{/if}
			{/if}
			{#if lines && full}<p>{#if here.right}열 줄 가운데 세 개라고 맞힌 것은 <b class="num">{hits}줄</b>입니다.{:else}열 줄 가운데 서로 다른 것은 <b class="num">{got.kinds}가지</b>이고, 드문 조각이 든 것은 <b class="num">{got.odd}줄</b>입니다.{/if}</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>모델이 내는 것은 조각마다의 점수입니다. 점수를 온도로 나눈 뒤 확률로 바꿉니다. 온도가 1보다 낮으면 점수 차이가 벌어져 1등에 몰리고, 높으면 차이가 줄어 고르게 퍼집니다. 온도 0에서는 뽑지 않고 1등을 고르기로 약속합니다.</p>
		<p>온도를 높이면 드문 조각 수백 개의 확률이 모여 무시할 수 없게 됩니다. 그래서 확률이 낮은 꼬리를 자릅니다. 위에서 k개만 남기는 방법이 <b>톱케이</b>(top-k), 확률을 큰 것부터 더해 p에 닿을 때까지 남기는 방법이 <b>톱피</b>(top-p)입니다. 톱피는 1등이 확실한 자리에서는 적게, 여러 말이 어울리는 자리에서는 많이 남깁니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`p=\frac{e^{\,z/T}}{\sum_j e^{\,z_j/T}}=\frac{e^{\,\live{z}{-0.37}/\hand{\live{t}{1.0}}}}{\live{s}{5.32}}=\model{\live{p}{0.130}}`} live={{ z: fmt(z, 2), t: fmt(T, 1), s: fmt(1 / q[0], 2), p: fmt(q[chosen], 3) }} say="조각의 확률은 점수를 온도로 나눈 값의 지수를, 모든 조각에서 그렇게 구한 값의 합으로 나눈 것">
			z는 모델이 낸 점수입니다. 1등을 0으로 맞추면 ‘{who}’의 점수는 {fmt(z, 2)}입니다. 이것을 온도 T로 나누고, 분모에서 모든 조각의 값을 더합니다. {T === 0 ? '0으로는 나눌 수 없어서 온도 0은 1등의 확률을 1로 정합니다.' : '막대를 누르면 그 조각으로 바뀝니다.'}
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="온도에 따라 열 줄이 어떻게 달라지는지" series={[{ name: '서로 다른 줄의 가짓수', tone: 'model', data: curve.map((c, i) => [i / 5, c[0]] as const) }, { name: '드문 조각이 든 줄', tone: 'c4', data: curve.map((c, i) => [i / 5, c[1]] as const) }]} x={[0, 2]} y={[0, 11.5]} height={240} xlabel="온도" ylabel="열 줄 가운데" fx={(v) => fmt(v, 1)} fy={(v) => fmt(v, 0)} vline={curve.length ? { at: T, text: `지금 ${fmt(T, 1)}` } : undefined} empty="모델을 받으면 여기에 그려집니다" />
	{/snippet}

	{#snippet limit()}
		<p>온도를 바꾸거나 꼬리를 잘라도 확률의 모양만 달라질 뿐, 모델이 잘못 아는 것은 고치지 못합니다. ‘사과 세기’처럼 덜어 내는 셈 180문제에서 1등으로 꼽은 답은 59%만 맞았고, 온도 1로 뽑을 때 맞힐 확률은 평균 43%로 더 낮습니다. 이 모델은 직접 만든 짧은 이야기만 배워서, 다른 글에 알맞은 온도는 이 화면에서 알 수 없습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2018년 앤절라 팬 연구팀은 이야기를 짓는 신경망에 가능성이 높은 몇 개 가운데서 뽑는 톱케이 방식을 썼습니다. 2019년 4월 홀츠먼 연구팀은 가장 그럴듯한 말만 고르면 글이 단조로워지는 문제를 풀려고 톱피 방식을 발표했습니다.</p>
	{/snippet}
</Sim>

<style>
	.ask { display: flex; align-items: center; gap: 12px; margin-bottom: 10px; }
	.ask > span { flex: none; font-size: 15px; font-weight: 600; }
	.given { min-height: 34px; padding-bottom: 12px; border-bottom: 1px solid var(--rule); }
	.given :global(.tokens) { gap: 4px 2px; }
	.given :global(.tok) { min-height: 32px; min-width: 24px; padding: 2px 6px; font-size: 15px; }
	.two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.08fr); gap: 18px 36px; padding-top: 12px; }
	.cap { display: flex; align-items: baseline; justify-content: space-between; margin: 0 0 4px; font-size: 15px; font-weight: 600; line-height: 1.6; }
	.cap small { font-size: 14px; font-weight: 400; color: var(--ink2); white-space: nowrap; }
	.cap b { font-weight: 650; color: var(--ink); }
	.grid { display: grid; grid-template-columns: 6.3em minmax(50px, 1fr) 3.2em 2.5em; column-gap: 8px; width: 100%; font-size: 15px; }
	.grid small:nth-child(n + 3), .v, .n { text-align: right; white-space: nowrap; }

	.bars, .lines { position: relative; list-style: none; margin: 0; padding: 0; font-size: 15px; line-height: 1.3; }
	.bars button { align-items: center; height: 30px; padding: 0; border: 0; background: none; text-align: left; }
	.bars button:not(:disabled) { cursor: pointer; }
	.bars button:disabled { color: inherit; }
	.bars button:hover:not(:disabled) .l, .on .l { text-decoration: underline; text-decoration-color: var(--hand); text-decoration-thickness: 2px; text-underline-offset: 0.25em; }
	.l { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.lane { position: relative; height: 16px; background: linear-gradient(var(--rule2), var(--rule2)) left / 1px 100% no-repeat; }
	.lane i { position: absolute; top: 0; bottom: 0; background: var(--model); transition: left 0.25s ease, width 0.25s ease; }
	.lane .odd { background: var(--c4); }
	.lane .pale { opacity: 0.28; }
	.lane u { position: absolute; top: -3px; bottom: -3px; width: 2px; margin-left: -1px; background: var(--ink); }
	.off .l, .off .v { color: var(--ink3); }
	.bars .last { border-bottom: 2px dashed var(--hand); }
	.limit { position: absolute; inset: 0; pointer-events: none; }
	.limit .lane { height: 100%; background: none; }
	.limit s { position: absolute; top: 0; bottom: 0; border-left: 2px dashed var(--hand); text-decoration: none; }

	.lines li { display: flex; align-items: center; justify-content: space-between; gap: 10px; height: 30px; border-bottom: 1px solid var(--rule); }
	.lines li:last-child { border-bottom: 0; }
	.t { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.lead { color: var(--ink3); }
	mark { color: inherit; background: color-mix(in srgb, var(--c4) 34%, transparent); }
	.lines em { flex: none; padding: 1px 7px; font-size: 14px; font-style: normal; background: color-mix(in srgb, var(--err) 18%, transparent); }
	.lines .good { background: color-mix(in srgb, var(--good) 24%, transparent); }
	.mine { box-shadow: inset 3px 0 var(--hand); padding-left: 8px; }
	.wait { margin: 40px 0; color: var(--ink2); }
	/* 재생 단추의 글자 수가 바뀌어도 조작부가 늘 한 줄에 놓이게 온도 막대가 줄어든다 */
	.temp { flex: 1 1 170px; min-width: 0; max-width: 340px; }
	.temp :global(> *) { width: 100%; }
	@media (max-width: 640px) {
		.ask > span, .tight :global(.ends) { display: none; }
		.temp { flex-basis: 100%; }
		.tight { margin-bottom: -6px; }
		.two { grid-template-columns: minmax(0, 1fr); padding-top: 8px; }
		.bars button { height: 34px; }
		.given :global(.tok) { min-height: 34px; }
		.lines li { height: auto; min-height: 34px; padding-block: 4px; }
		.t { white-space: normal; }
	}
</style>
