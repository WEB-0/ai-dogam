<script lang="ts">
	import { onMount } from 'svelte';
	import { Sim, Player, Choice, Tokens, Bars, Chart, Formula, Runner, tex, fmt, int, rng, josa, type Tone } from '#kit';
	import { BOS, EOS, MEASURED, STORY_SOURCE, begin, decode, glued, piece } from '../../worlds/story/model';
	import { Pen, STEPS, loadHeard, loadStage, sentences } from './algo';
	import { FIRST, FIRST_OLD, HOME, HOME_SEED } from './first';
	import { COPY, PATH, SHIPPED, WINDOW } from './measured';

	const MAX = 60;
	const NAMES = STEPS.map((n) => (n ? `${int(n)}걸음` : '배우기 전'));
	const LOSS = [PATH[0][1], SHIPPED[100][0], SHIPPED[400][0], PATH[PATH.length - 1][1]];
	const APPLES = '바구니에 사과가 다섯 개 있었다. 유나는 동생에게 두 개를 주었다. 이제';
	const PROMPTS = [{ value: HOME, label: '우산을 잃어버렸다' }, { value: '서연이는 초록 장갑을 잃어버렸다.', label: '장갑을 잃어버렸다' }, { value: '할머니가', label: '할머니가' }, { value: APPLES, label: '사과 다섯 개' }, { value: '', label: '앞말 없이' }];

	interface Row { ids: readonly number[]; /** 독자가 막대에서 고른 자리 */ hand: number[] }
	let prompt = $state(HOME), who = $state(3), rows = $state.raw<Row[]>(FIRST.map((ids) => ({ ids, hand: [] })));
	/** 막대를 보일 자리. 비어 있으면 글의 끝을 따라간다 */
	let at = $state<number | null>(28);

	/* 모델은 화면이 보인 뒤에 받는다. 그동안은 미리 써 둔 글을 보인다 */
	let pens = $state.raw<Pen[] | null>(null), heard = $state.raw<(s: string) => boolean>((s) => FIRST_OLD.includes(s)), fail = $state(false), loading: Promise<void> | undefined;
	const load = () => (loading ??= Promise.all([Promise.all([0, 1, 2, 3].map(loadStage)), loadHeard()]).then(([g, h]) => { pens = g.map((m) => new Pen(m)); heard = h; }, () => { fail = true; }));
	onMount(() => { load(); });

	let seed = HOME_SEED, gens = NAMES.map((_, i) => rng(seed * 4 + i));
	const ended = (r: Row) => r.ids[r.ids.length - 1] === EOS || r.ids.length >= MAX;
	const full = $derived(rows.every(ended));
	const grow = (i: number, r: Row): Row => ({ ...r, ids: [...r.ids, gens[i].weighted(pens![i].next(r.ids))] });
	function finish(i: number, r: Row) { while (!ended(r)) r = grow(i, r); return r; }
	function blank(s: number) { seed = s; gens = NAMES.map((_, i) => rng(seed * 4 + i)); rows = NAMES.map(() => ({ ids: begin(prompt), hand: [] })); at = null; }
	const run = new Runner({
		rate: 8,
		step() {
			if (!pens) return !fail;
			if (full) blank(seed + 1);
			rows = rows.map((r, i) => (ended(r) ? r : grow(i, r))); at = null;
			if (!rows.every(ended)) return;
			queueMicrotask(() => { run.count = 0; run.done = false; }); // 다 쓰면 바로 새로 쓸 수 있게 둔다
			return false;
		},
		reset() { blank(seed + 1); }
	});
	async function set(o: { prompt: string; seed: number; who: number; at?: number }) {
		await load();
		if (!pens) return;
		run.pause(); run.count = 0; run.done = false; prompt = o.prompt; who = o.who;
		blank(o.seed); rows = rows.map((r, i) => finish(i, r)); at = o.at ?? begin(prompt).length;
	}

	const ids = $derived(rows[who].ids), given = $derived(begin(prompt).length);
	const pos = $derived(at !== null && at < ids.length ? at : ended(rows[who]) ? ids.length - 1 : ids.length);
	const drawn = $derived(pos < ids.length ? ids[pos] : -1);
	const dist = $derived.by(() => { if (!pens) return null; const c = ids.slice(0, pos); return { all: pens[who].next(c), two: pens[who].near(c) }; });
	const name = (k: number) => piece(k).replace(/[<>]/g, '');
	/* 높은 것 여섯. 실제로 뽑힌 조각이 그 안에 없으면 맨 아래에 넣는다 */
	function six(q: readonly number[]) {
		const o = q.map((_, k) => k).sort((a, b) => q[b] - q[a]).slice(0, 6);
		if (drawn >= 0 && !o.includes(drawn)) o[5] = drawn;
		return o.map((id) => ({ id, label: name(id), value: q[id] }));
	}
	const all = $derived(dist ? six(dist.all) : []), two = $derived(dist ? six(dist.two) : []);
	/** 앞말을 모두 볼 때의 첫째가, 두 조각만 볼 때 받는 확률 */
	const lost = $derived(dist ? dist.two[all[0].id] : 0);
	const pct = (v: number) => `${fmt(v * 100, 1)}%`;
	const jo = (w: string, j: Parameters<typeof josa>[1]) => josa(w, j).slice(w.length);
	/** 그 자리 앞의 말 몇 조각 */
	const tail = $derived.by(() => { let a = Math.max(1, pos - 3); while (a > 1 && glued(ids[a])) a--; return (a > 1 ? '…' : '') + decode(ids.slice(a, pos)); });

	function choose(i: number) {
		const cut = { ids: [...ids.slice(0, pos), all[i].id], hand: [...rows[who].hand.filter((h) => h < pos), pos] }, whole = full, here = pos;
		run.pause();
		rows = rows.map((r, j) => (j !== who ? r : whole ? finish(j, cut) : cut));
		at = whole ? here : null;
	}

	/* 조각마다: 독자가 준 말, 배운 글에 없던 문장, 배운 글에 있던 문장, 아직 끝나지 않은 문장 */
	type Kind = 'hand' | 'fresh' | 'old' | 'open';
	const TONE: Record<Kind, { tone: Tone; w: number }> = { hand: { tone: 'hand', w: 0.16 }, fresh: { tone: 'model', w: 0.24 }, old: { tone: 'ink3', w: 0.24 }, open: { tone: 'ink', w: 0 } };
	const lines = $derived(rows.map((r) => {
		const kind: Kind[] = r.ids.map(() => 'open'), S = sentences(r.ids).filter((s) => s.whole && s.b > given), text: { kind: Kind; text: string }[] = [];
		let fresh = 0;
		for (const s of S) { const k = heard(s.text) ? 'old' : 'fresh'; if (k === 'fresh') fresh++; for (let i = s.a; i < s.b; i++) kind[i] = k; }
		for (let i = 0; i < given; i++) kind[i] = 'hand';
		for (const i of r.hand) kind[i] = 'hand';
		r.ids.forEach((id, i) => {
			if (id === BOS || id === EOS) return;
			const last = text[text.length - 1], gap = last && !glued(id) ? ' ' : '';
			if (last && last.kind === kind[i]) last.text += gap + piece(id); else { if (gap) last.text += gap; text.push({ kind: kind[i], text: piece(id) }); }
		});
		return { kind, text, fresh, all: S.length };
	}));
	const chips = $derived([...ids.slice(1).map((id, i) => ({ text: name(id), ...TONE[lines[who].kind[i + 1]], off: id === EOS })), ...(ended(rows[who]) ? [] : [{ text: '?', off: true }])]);

	/* 걸음은 뒤로 갈수록 뜸하게 재어서 열 배마다 같은 폭으로 벌린다. 0 은 맨 왼쪽(1)에 둔다 */
	const X = (n: number) => (n ? Math.log10(n) : 1), series = ([['받침에 맞는 조사', 3, 'c1'], ['다음 조각', 2, 'model'], ['앞에 나온 물건', 4, 'ink']] as const).map(([name, k, tone]) => ({ name, tone, data: PATH.map((p) => [X(p[0]), p[k]] as const) }));
	const p1 = $derived(dist ? dist.all[drawn >= 0 ? drawn : all[0].id] : 0.986), came = $derived(drawn >= 0 ? name(drawn) : all.length ? all[0].label : '우산');
</script>

<Sim
	legend={[{ tone: 'hand', text: '직접 준 말', mark: 'area' }, { tone: 'model', text: '새 문장', mark: 'area' }, { tone: 'ink3', text: '배운 문장', mark: 'area' }]}
	predict={{
		ask: '8,000걸음 배운 모델에게 이야기 1,000편을 쓰게 했습니다. 배운 글에 없던 문장이 든 이야기는 얼마나 될까요?',
		options: ['한 편도 없다', '네 편에 한 편쯤', '거의 모두'],
		answer: 1,
		because: `끝까지 쓴 ${COPY.stories}편 가운데 ${COPY.fresh}편에 새 문장이 있었습니다. 배운 이야기와 통째로 같은 것은 ${COPY.same}편이었습니다. 문장을 통째로 꺼내 쓰지 않고 조각을 하나씩 뽑아 잇기 때문에 배운 적 없는 문장도 나옵니다.`,
		check: '‘새로 쓰기’를 여러 번 눌러 8,000걸음 줄에 파란 문장이 몇 번이나 나오는지 보세요.'
	}}
	change={{ from: 'n-gram', text: '바로 앞 몇 조각이 같았던 자리를 세는 대신, 앞말 전체를 보고 확률을 계산합니다.' }}
	tries={[
		{ title: '100걸음 모델의 속 보기', look: '‘여행’ 다음의 첫째는 ‘을’ 50.4%이고, 받침 없는 말에 붙는 ‘를’은 2.1%입니다. 그런데 바로 앞의 ‘여행’을 누르면 첫째도 2.3%뿐입니다. 조사는 익혔지만 어떤 낱말을 쓸지는 아직 모릅니다.', run: () => set({ prompt: HOME, seed: HOME_SEED, who: 1, at: 30 }) },
		{ title: '우산을 장갑으로 바꾸기', look: '같은 자리의 첫째가 ‘우산’에서 ‘장갑’으로 바뀌고 99.5%입니다. 바로 앞 두 조각만 보면 무엇을 잃어버렸는지 알 수 없어서 ‘장갑’이 0.0%입니다.', run: () => set({ prompt: PROMPTS[1].value, seed: HOME_SEED, who: 3, at: 28 }) },
		{ title: '앞말 없이 쓰게 하기', look: '‘엄마와’ 다음에서 색깔 다섯 가지가 비슷하게 9–12%였고, 그 가운데 ‘초록’이 뽑혀 배운 글에 없던 문장이 되었습니다. 100걸음 모델의 문장은 모두 새 문장이지만 뜻이 통하지 않습니다.', run: () => set({ prompt: '', seed: 12, who: 3, at: 12 }) },
		{ title: '사과 세어 보기', look: '다섯 개에서 두 개를 주면 세 개가 남습니다. 그런데 첫째는 ‘네’ 36.9%이고 ‘세’는 29.2%입니다. 문장은 매끄러워도 계산은 틀립니다.', run: () => set({ prompt: APPLES, seed: 3, who: 3, at: 21 }) }
	]}
	data="{STORY_SOURCE}. 배운 이야기 {int(COPY.learned)}편."
	pre="100·400·8,000걸음 모델의 가중치, 배운 문장 {int(COPY.known)}가지를 줄여 담은 표(없던 문장을 있던 문장으로 잘못 볼 때가 100번에 한 번쯤 있습니다), 그래프와 글 속의 비율"
>
	{#snippet intro()}
		<p>이 GPT는 다음에 올 조각, 곧 낱말이나 조사를 맞혀 보고 조금 고치는 일만 했습니다. 그 한 번이 한 걸음입니다. 배우기 전부터 8,000걸음까지 네 모델에게 똑같은 앞말을 이어 쓰게 했습니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="ask"><span>앞말</span><Choice label="앞말" hideLabel value={prompt} options={PROMPTS} onchange={(v) => set({ prompt: v, seed: seed + 1, who })} /></div>
		<div class="rows">
			{#each lines as l, i (i)}
				{#if i === who}
					<div class="row on">
						<span class="name">{NAMES[i]}<small>{#if l.all}새 문장 <span class="num">{l.fresh}/{l.all}</span>{:else}문장 없음{/if}</small></span>
						<Tokens items={chips} label="{NAMES[i]} 모델이 쓴 글" picked={pos - 1} onpick={(k) => (at = k + 1 < ids.length ? k + 1 : null)} />
					</div>
				{:else}
					<button type="button" class="row" onclick={() => (who = i)}>
						<span class="name">{NAMES[i]}<small>{#if l.all}새 문장 <span class="num">{l.fresh}/{l.all}</span>{:else}문장 없음{/if}</small></span>
						<span class="text">{#each l.text as t, j (j)}<span class={t.kind}>{t.text}</span>{/each}</span>
					</button>
				{/if}
			{/each}
		</div>
		<div class="next">
			<p class="where">{#if pos > 1}‘{tail}’ 다음에 올 조각{:else}첫 조각{/if}<small>조각을 누르면 자리가 바뀌고, 막대를 누르면 그 조각으로 이어 씁니다</small></p>
			{#if dist}
				<div class="two">
					<div><p class="cap">앞말을 모두 넣을 때</p><Bars items={all} max={1} f={pct} label="앞말을 모두 볼 때 다음 조각의 확률" labelWidth="5em" picked={all.findIndex((d) => d.id === drawn)} onpick={choose} /></div>
					<div class="near"><p class="cap">N-gram처럼 앞의 두 조각만 넣을 때</p><Bars items={two} max={1} f={pct} label="바로 앞 두 조각만 볼 때 다음 조각의 확률" labelWidth="5em" picked={two.findIndex((d) => d.id === drawn)} /></div>
				</div>
			{:else}
				<p class="wait" role="status">{fail ? '모델 파일을 받지 못했습니다. 연결을 확인하고 이 쪽을 새로 고쳐 주세요. 위의 글은 미리 써 둔 것입니다.' : '모델을 받는 중입니다. 위의 글은 미리 써 둔 것입니다.'}</p>
			{/if}
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play={full ? '새로 쓰기' : '이어 쓰기'} step="한 조각" reset="앞말만" always />
		<Choice label="배운 걸음" bind:value={who} options={STEPS.map((n, value) => ({ value, label: n ? int(n) : '배우기 전' }))} />
	{/snippet}

	{#snippet now()}
		{#if !dist}
			<p>{fail ? '모델을 받지 못해 미리 써 둔 글만 보입니다.' : '모델을 받고 있습니다.'}</p>
		{:else}
			<p>{pos > 1 ? `‘${tail}’ 다음 조각으로` : '첫 조각으로'} {who ? `${NAMES[who]} 배운` : '배우기 전'} 모델은 ‘{all[0].label}’{jo(all[0].label, '을')} <b class="num">{pct(all[0].value)}</b>로 가장 높게 봅니다.{#if drawn >= 0 && drawn !== all[0].id}{' '}{rows[who].hand.includes(pos) ? '직접 고른' : '뽑힌'} 것은 {pct(p1)}인 ‘{came}’입니다.{/if}</p>
			{#if who === 0}<p>689조각에 확률을 거의 고르게 나누어 주어서 아무 조각이나 뽑힙니다.</p>
			{:else if two[0].id === all[0].id}<p>바로 앞 두 조각만 보아도 첫째는 같고, 확률은 <b class="num">{pct(two[0].value)}</b>입니다.</p>
			{:else}<p>바로 앞 두 조각만 보면 첫째가 ‘{two[0].label}’{jo(two[0].label, '으로')} 바뀌고, ‘{all[0].label}’{jo(all[0].label, '은')} <b class="num">{lost < 0.001 ? '0.1%' : pct(lost)}</b>{lost < 0.001 ? '도 안 됩니다' : '입니다'}.</p>{/if}
			{#if lines[who].all}<p>이 모델이 쓴 문장 {lines[who].all}개{#if lines[who].fresh === lines[who].all}{lines[who].all > 1 ? '는 모두' : '는'} 배운 글에 없던 <b>새 문장</b>입니다.{:else if !lines[who].fresh}{lines[who].all > 1 ? '는 모두' : '는'} 배운 글에 똑같이 있던 문장입니다.{:else}{' '}가운데 <b class="num">{lines[who].fresh}개</b>가 배운 글에 없던 새 문장입니다.{/if}</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>배울 때는 트랜스포머가 이야기의 앞부분을 읽고 다음 조각의 확률을 냅니다. 그리고 실제로 온 조각의 확률이 조금 오르도록 가중치를 고칩니다. 64조각짜리 글 32토막으로 한 번 고치는 것이 한 걸음입니다. 조사나 문장 쓰는 법을 따로 가르친 적은 없습니다. 조사도 맞혀야 할 다음 조각이라서 함께 익힙니다.</p>
		<p>쓸 때는 가중치를 그대로 두고, 확률대로 조각 하나를 뽑아 앞말에 붙입니다. 길어진 앞말을 다시 넣어 그다음 조각을 묻습니다. ‘끝’이라는 조각이 뽑히면 멈춥니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`L=-\ln \model{\live{p}{0.986}}=\err{\live{l}{0.01}}`} live={{ p: fmt(p1, 3), l: fmt(-Math.log(p1), 2) }} say="손실 엘은 실제로 온 조각에 준 확률 피의 로그에 음의 부호를 붙인 값">
			p는 실제로 온 조각에 주었던 확률입니다. 1에 가까울수록 손실 L은 0에 가까워지고, 낮을수록 커집니다. 지금은 고른 자리의 ‘{came}’{jo(came, '으로')} 계산했습니다.
		</Formula>
		<p class="more">학습은 이 손실의 평균을 줄이는 일입니다. 배우지 않은 이야기에서 잰 평균은 배우기 전 {fmt(LOSS[0], 2)}, 100걸음 {fmt(LOSS[1], 2)}, 400걸음 {fmt(LOSS[2], 2)}, 8,000걸음 {fmt(LOSS[3], 2)}입니다.</p>
	{/snippet}

	{#snippet graph()}
		<Chart label="배운 걸음에 따라 맞힌 비율" {series} x={[1, 4]} y={[0, 1.13]} height={260} xlabel="배운 걸음 (열 배마다 같은 폭)" ylabel="맞힌 비율" fx={(v) => (v <= 1 ? '0' : int(Math.round(10 ** v)))} fy={(v) => `${Math.round(v * 100)}%`} vline={{ at: X(STEPS[who]), text: NAMES[who] }} />
		<p class="more">조사 줄은 ‘은’과 ‘는’ 같은 둘 가운데 받침에 맞는 쪽이 뽑힐 확률입니다. 100걸음이면 {Math.round(PATH[3][3] * 100)}%에 이르지만, 앞에 나온 물건은 1,000걸음 무렵에야 기억합니다. 아무렇게나 골라도 조사는 절반, 물건은 열두 번에 한 번 맞습니다. 앞의 두 조각이 같았던 자리를 세는 N-gram은 물건을 {Math.round(WINDOW.item.count * 100)}%밖에 맞히지 못합니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>이 GPT는 조각 689개로 쓴 짧은 이야기만 배워서 그 밖의 말은 읽지도 쓰지도 못합니다. 앞말은 64조각까지만 봅니다. 2018년의 GPT는 가중치가 1억 1,700만 개였고, 이 모델은 {Math.round(MEASURED.gpt.params / 1e4)}만 개입니다. 100걸음과 400걸음 모델은 파일을 줄이려고 숫자를 거칠게 눌러 담아서, 그래프에 나온 것보다 조금 서툽니다.</p>
		<p>그럴듯한 조각을 고를 뿐 맞는 말인지는 따지지 않습니다. 배우지 않은 이야기에서 잃어버린 물건은 {Math.round(WINDOW.item.full * 100)}% 맞혔지만, 남은 개수를 말하는 자리에서는 {Math.round(MEASURED.gpt.count * 100)}%에 그쳤습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2018년 6월 오픈AI의 래드퍼드, 나라심한, 살리먼스, 수츠케버가 발표했습니다. 정답을 붙인 자료가 모자란 문제를 풀려고, 많은 글로 먼저 학습한 뒤 과제마다 조금 더 학습시키는 방법을 썼습니다.</p>
	{/snippet}
</Sim>

<style>
	.ask { display: flex; align-items: center; gap: 12px; margin-bottom: 10px; }
	.ask > span { flex: none; font-size: 15px; font-weight: 600; }
	.rows { border-bottom: 1px solid var(--rule); }
	.row { display: grid; grid-template-columns: 88px minmax(0, 1fr); gap: 0 14px; width: 100%; padding: 8px 0; border: 0; border-top: 1px solid var(--rule); background: none; text-align: left; }
	button.row { cursor: pointer; }
	button.row:hover .name { text-decoration: underline; text-underline-offset: 0.2em; }
	.name { font-size: 15px; font-weight: 600; line-height: 1.5; }
	.name small { display: block; font-size: 13px; font-weight: 400; color: var(--ink2); }
	.on .name { color: var(--hand-ink); }
	.text { min-height: 3.1em; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; font-size: 16px; line-height: 1.55; }
	.text .hand { color: var(--ink3); }
	.text .fresh { background: var(--model-wash); }
	.text .old { background: var(--rule); }
	.on :global(.tokens) { gap: 4px 3px; min-height: 104px; align-content: flex-start; }
	.on :global(.tok) { min-height: 32px; min-width: 26px; padding: 2px 7px; font-size: 16px; }

	.next { min-height: 250px; padding-top: 10px; }
	.where { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 12px; margin: 0 0 6px; font-size: 16px; font-weight: 600; line-height: 1.45; }
	.where small { font-size: 13px; font-weight: 400; color: var(--ink2); }
	.two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px 40px; }
	.cap { margin: 0; font-size: 14px; color: var(--ink2); line-height: 1.5; }
	.two :global(.bars button), .near :global(.bars div) { min-height: 29px; padding: 0; }
	.wait { margin: 40px 0; color: var(--ink2); }
	.more { margin: 10px 0 0; font-size: 15px; line-height: 1.65; color: var(--ink2); }
	@media (max-width: 640px) {
		.ask { align-items: flex-start; }
		.ask > span { padding-top: 9px; }
		.row { grid-template-columns: minmax(0, 1fr); padding: 6px 0; }
		.name { display: flex; align-items: baseline; gap: 10px; }
		.text { min-height: 0; -webkit-line-clamp: 1; line-clamp: 1; }
		.on :global(.tokens) { margin-top: 4px; min-height: 186px; }
		.on :global(.tok) { min-height: 34px; }
		.two :global(.bars button), .near :global(.bars div) { min-height: 34px; }
		.two { grid-template-columns: minmax(0, 1fr); }
	}
</style>
