<script lang="ts">
	import { Sim, Player, Choice, Btn, Chart, Formula, M, Runner, tex, itex, argmax, fmt, pct, josa } from '#kit';
	import Line from '../../worlds/memory/Line.svelte';
	import { check, COVER, cut, LONG, say, SHORT, slots, upper, type Clause } from '../../worlds/memory/translate';
	import Lines, { type Left, type Right } from './Lines.svelte';
	import { ALL, FULL, LAST, RATES, role, sure } from './algo';

	type Eye = 'all' | 'last';
	/** 배운 적이 없는 세 마디 문장: 유나는 꽃을 샀고 하준이는 모자를 그렸고 아빠는 공을 팔았다 */
	const THREE: Clause[] = [[2, null, null, null, 5, 0], [3, null, null, null, 2, 6], [5, null, null, null, 0, 1]];
	let n = $state<6 | 9 | 12>(6), at = $state(0), eye = $state<Eye>('all'), cover = $state(-1), picked = $state(1), three = $state(false);
	const pair = $derived(say(three ? THREE : cut(FULL[at], n)));
	const net = $derived(eye === 'all' ? ALL : LAST);
	const given = $derived(pair.ko.map((w, j) => (j === cover ? COVER : w)));
	const rows = $derived(net.read(given)), out = $derived(net.write(rows.at(-1)!, rows, 32));
	/* 92번의 모델은 어느 낱말을 쓰든 마지막 줄만 본다 */
	const looks = $derived(eye === 'all' ? out.looks : out.words.map(() => rows.map((_, j) => (j === rows.length - 1 ? 1 : 0))));
	const seen = $derived(slots(out.words, pair.en)), ok = $derived(check(seen, pair)), good = $derived(ok.filter(Boolean).length);

	const run = new Runner({ rate: 1.6, step() { picked = run.count; return run.count + 1 < out.words.length; } });
	const shown = $derived(run.count === 0 ? Infinity : run.count), whole = $derived(run.count === 0 || run.done);
	const t = $derived(Math.min(picked, out.words.length - 1));
	const left = $derived<Left[]>(pair.ko.map((word, j) => ({ word, h: rows[j], cover: j === cover, bad: whole && !ok[j] && j !== cover })));
	const right = $derived.by(() => {
		const list: Right[] = [];
		for (const s of seen) {
			if (s.got) list.push(...out.words.slice(s.got.from, s.got.to).map((text, k) => ({ text: s.got!.from + k ? text : upper(text), t: s.got!.from + k, bad: !s.ok && whole, note: !s.ok && k === 0 && whole ? (s.want?.text ?? '없던 말') : undefined })));
			else if (whole) { const p = list.at(-1); if (p && p.t === null) p.note += ' ' + s.want!.text; else list.push({ text: '빠짐', t: null, bad: true, note: s.want!.text }); }
		}
		return list;
	});
	const look = $derived(looks[t]), top = $derived(argmax(look)), what = $derived(role(out.words, seen, pair, t)), word = $derived(out.words[t]);
	const mixed = $derived(eye === 'all' ? out.mixed[t] : rows.at(-1)!);
	/** 가렸을 때 바뀐 말. 가리지 않고 쓴 것과 견준다 */
	const plain = $derived.by(() => { if (cover < 0) return []; const r = net.read(pair.ko); return net.write(r.at(-1)!, r, 32).words; });
	const changed = $derived(cover < 0 ? [] : slots(out.words, plain).filter((s) => s.got?.text !== s.want?.text).map((s) => `${s.want?.text ?? '없던 자리'} → ${s.got?.text ?? '빠짐'}`));
	const chunk = $derived(out.words.slice(t - what.k, t - what.k + what.of).join(' '));

	const again = () => { cover = -1; run.reset(); };
	function set(o: { n?: 6 | 9 | 12; at?: number; eye?: Eye; cover?: number; picked?: number; three?: boolean }) { three = o.three ?? false; n = o.n ?? 6; at = o.at ?? 0; eye = o.eye ?? 'all'; cover = o.cover ?? -1; picked = o.picked ?? 1; run.reset(); }
	const quote = (w: string, j: Parameters<typeof josa>[1]) => josa(`‘${w}’`, j);
	const nth = (k: number) => (k === 1 ? '첫' : `${k}번째`);
</script>

<Sim
	legend={[{ tone: 'model', text: '본 비율 (굵을수록 많이 봄)', mark: 'line' }, { tone: 'hand', text: '고른 영어, 가린 한국어', mark: 'ring' }, { tone: 'model', text: '0보다 큰 칸', mark: 'square' }, { tone: 'err', text: '0보다 작은 칸', mark: 'square' }, { tone: 'err', text: '원문과 뜻이 달라진 말', mark: 'line' }, { tone: 'good', text: '바른 번역', mark: 'dot' }]}
	predict={{
		ask: '한국어에는 a와 an이 없습니다. ‘낡은 시계를’을 옮기다가 a와 an 가운데 하나를 써야 할 때, 원문의 어느 낱말을 보아야 할까요?',
		options: ['볼 필요가 없다', '시계를', '낡은', '그렸다'],
		answer: 2,
		because: 'a와 an은 바로 뒤에 오는 말의 첫소리로 정해집니다. clock 앞이면 a지만 old가 먼저 오니 an입니다. 그래서 모델은 아직 쓰지 않은 말의 자리를 미리 봅니다.',
		check: '오른쪽의 an을 눌러 보세요. 굵은 줄이 ‘낡은’으로 갑니다.'
	}}
	tries={[
		{ title: '‘낡은’을 가리기', look: '무엇인지 모르게 되자 small로 짐작해 씁니다. 뒤에 올 말이 old가 아니게 되어 an도 a로 바뀌었습니다. 다른 말은 그대로입니다.', run: () => set({ cover: 3, picked: 3 }) },
		{ title: '마지막 줄만 보고 쓰기', look: 'Seq2Seq 모델입니다. 어느 낱말을 쓰든 줄이 한곳에 모이고, 열두 낱말 가운데 둘을 틀립니다. ‘모든 줄’로 되돌리면 둘 다 바르게 씁니다.', run: () => set({ n: 12, eye: 'last' }) },
		{ title: '굵은 줄이 엉뚱한 곳으로 가는 낱말', look: 'Sunday를 쓰면서 ‘일요일에’가 아니라 ‘팔았다’를 봅니다. 이 모델이 아는 말 가운데 on 뒤에 올 것은 Sunday뿐이라 원문을 보지 않아도 정해집니다. ‘팔았다’를 가려도 Sunday는 그대로입니다.', run: () => set({ at: 1, picked: 9 }) },
		{ title: '배우지 않은 세 마디 문장', look: '마디가 하나나 둘인 문장만 배웠습니다. 셋을 이으니 가운데의 ‘하준이는 모자를 그렸고’를 통째로 빠뜨립니다. 모두 다시 볼 수 있어도 어디를 볼지는 배운 만큼만 압니다.', run: () => set({ n: 9, three: true }) }
	]}
	change={{ from: 'seq2seq', text: '마지막 한 줄만 넘기지 않고, 읽으며 만든 줄을 모두 남겨 두었다가 쓸 때마다 다시 봅니다.' }}
	pre="두 모델의 가중치, 그래프(배우지 않은 문장을 길이마다 1,000개씩, 3낱말은 124개 옮겨 잰 값), 글에 적은 69%, 100%, 0%(여기 모델과, 싣지 않은 두 모델로 같은 문장 6,483개를 옮겨 잰 값)"
	data="한국어와 영어 문장 (낱말과 틀을 정해 직접 만듦, CC0)"
>
	{#snippet intro()}
		<p>긴 문장은 숫자 한 줄에 다 담기지 않습니다. 사람은 옮길 때 원문을 덮어 두지 않고, 지금 쓰려는 말에 맞는 곳을 다시 들여다봅니다. 신경망에도 원문을 다시 볼 길을 내어 줍니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="top"><p><b>영어</b>를 누르면 그 낱말을 쓸 때 본 곳이 짙어지고, <b>한국어</b>를 누르면 가려집니다.</p>{#if !three}<Btn onclick={() => { at = (at + 1) % FULL.length; again(); }}>다른 문장</Btn>{/if}</div>
		<Lines {left} {right} {looks} picked={t} {shown} onpick={(i) => { picked = i; if (run.count) run.reset(); }} oncover={(j) => { cover = cover === j ? -1 : j; run.reset(); }} />
		<div class="mix"><span class="name">{eye === 'all' ? '섞은 한 줄' : '넘긴 한 줄'}</span><Line cells={mixed} h={30} frame="ink" /><p>{#if eye === 'all'}<b>{word}</b> 자리에서 본 비율만큼 위의 줄들을 섞었습니다. 쓰는 쪽은 이 줄을 보고 말을 고릅니다. 낱말마다 새로 섞습니다.{:else}어느 말을 쓰든 이 줄 하나만 봅니다.{/if}</p></div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="차례로 쓰기" reset="다 쓴 모습" />
		<Choice label="쓸 때 보는 것" bind:value={eye} options={[{ value: 'all', label: '모든 줄' }, { value: 'last', label: '마지막 줄만' }]} onchange={() => run.reset()} />
		<Choice label="문장의 길이" bind:value={n} options={[{ value: 6, label: '6낱말' }, { value: 9, label: '9낱말' }, { value: 12, label: '12낱말' }]} onchange={() => { three = false; again(); }} />
	{/snippet}

	{#snippet now()}
		{#if eye === 'last'}
			<p>Seq2Seq 모델입니다. <b>{word}</b> 자리에서도 다른 자리에서도 마지막 줄 하나만 봅니다. {pair.ko.length}낱말 가운데 <b class="num">{good}</b>낱말의 뜻{good === pair.ko.length ? '을 모두' : '만'} 제대로 옮겼습니다.</p>
		{:else}
			<p><b>{word}</b> 자리에서는 {top === cover ? '가린 ' : ''}{quote(pair.ko[top], '을')} 가장 많이 봅니다(<b class="num">{pct(look[top])}</b>).
				{#if top === cover}무엇인지 보이지 않아 짐작해서 썼습니다.
				{:else if sure(out.words, t)}{out.words[t - 1]} 뒤에 올 말은 {word}뿐이라 원문을 보지 않아도 정해집니다.
				{:else if top !== what.head}뜻이 같은 자리가 아닌 곳을 보았습니다.
				{:else if what.kind === 'and'}‘–고’가 and와 같은 일을 합니다.
				{:else if what.kind === 'a'}바로 뒤에 올 말인 {out.words[t + 1]}의 자리입니다.
				{:else if what.of > 1}{chunk}{what.of > 2 ? ' 세 낱말' : ' 두 낱말'}이 모두 여기서 나옵니다.
				{:else if what.kind === 'did'}영어에서는 ‘누가’ 바로 뒤에, 한국어에서는 마디 맨 끝에 오는 말이라 줄이 엇갈립니다.
				{:else if t === top}영어에서도 한국어에서도 {nth(t + 1)} 낱말입니다.
				{:else}영어에서는 {nth(t + 1)}, 한국어에서는 {nth(top + 1)} 낱말입니다.{/if}</p>
		{/if}
		{#if cover >= 0}<p>{quote(pair.ko[cover], '을')} 가렸습니다. {changed.length ? `바뀐 말은 ${changed.join(', ')}입니다.` : '짐작해서 쓴 말이 마침 원래와 같습니다.'}</p>
		{:else if three && eye === 'all'}<p>9낱말 가운데 <b class="num">{good}</b>낱말의 뜻만 옮겼습니다.</p>{/if}
	{/snippet}

	{#snippet how()}
		<p>읽는 쪽은 Seq2Seq와 같지만 마지막 줄만 남기지 않고 낱말마다 만든 줄을 모두 남겨 둡니다. 쓰는 쪽은 말을 하나 쓸 때마다 지금 기억으로 <b>물음</b>을 만들어, 줄마다 붙은 <b>이름표</b>와 맞대고 점수를 냅니다. 점수를 비율로 바꾸고 그 비율만큼 줄들을 섞은 다음, 섞은 한 줄을 보고 말을 고릅니다.</p>
		<p>한 줄에 문장 전체를 눌러 담을 필요가 없습니다. 칸 수는 Seq2Seq와 같은 16개이고 배운 횟수는 3분의 1인데도, 배우지 않은 문장 9,124개를 하나도 틀리지 않았습니다. 어느 낱말이 어느 낱말의 짝인지는 알려 주지 않았습니다. 한국어 문장과 영어 문장만 보고 배우면서 짝을 찾는 법까지 익혔습니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\text{점수}_j=\hand{q}\cdot\model{k_j}=\live{s}{0.0}\qquad a_j=\frac{e^{\,\text{점수}_j}}{\sum_i e^{\,\text{점수}_i}}=\live{a}{100\%}`} live={{ s: eye === 'all' ? fmt(out.scores[t][top], 1) : '–', a: eye === 'all' ? pct(look[top]) : '–' }} say="점수는 물음 q와 이름표 k를 칸끼리 곱해 더한 것, 비율 a는 점수를 소프트맥스에 넣은 것">
			<M t={itex`\hand{q}`} />는 <span class="k-hand">물음</span>, <M t={itex`\model{k_j}`} />는 원문 <M t={itex`j`} />번째 낱말의 <span class="k-model">이름표</span>입니다. 둘 다 숫자 8개씩이고, 칸끼리 곱해 더하면 점수입니다. <M t={itex`a_j`} />는 그 점수들을 소프트맥스에 넣어 합이 1이 되게 바꾼 비율입니다. {#if eye === 'all'}등호 뒤의 숫자는 <b>{word}</b> 자리의 물음과 ‘{pair.ko[top]}’의 이름표로 계산한 값입니다.{:else}마지막 줄만 볼 때는 점수를 내지 않습니다.{/if}
		</Formula>
		<Formula html={tex`\model{c_t}=\sum_j a_j\,h_j`} say="t번째 말을 쓸 때 볼 줄 c t는 비율 a와 기억 h를 곱해 모두 더한 것">
			<M t={itex`h_j`} />는 원문을 <M t={itex`j`} />번째 낱말까지 읽은 기억이고, 비율만큼 더한 <M t={itex`\model{c_t}`} />가 그림 아래의 섞은 한 줄입니다. Seq2Seq에서는 이 줄이 문장마다 하나였고 여기서는 쓰는 말마다 하나입니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="문장 길이마다 제대로 옮긴 낱말의 비율" y={[0, 1.1]} height={260} xlabel="한국어 문장의 길이 (낱말)" ylabel="제대로 옮긴 낱말" fy={(v) => pct(v)} x={[SHORT, LONG]} series={[{ name: '모든 줄 (어텐션)', data: RATES.all.map((v, k) => [k + SHORT, v] as [number, number]), tone: 'model' }, { name: '마지막 줄만 (Seq2Seq)', data: RATES.last.map((v, k) => [k + SHORT, v] as [number, number]), tone: 'ink3', dash: true }]} vline={three ? undefined : { at: pair.ko.length, text: '지금' }} />
	{/snippet}

	{#snippet limit()}
		<p>굵은 줄은 어디를 보았는지 알려 줄 뿐, 왜 그렇게 썼는지는 말해 주지 않습니다. 똑같이 생긴 모델을 처음 값과 배우는 차례만 달리해 셋 가르쳤더니 셋 다 시험 문장을 하나도 틀리지 않았습니다. 그런데 and를 쓸 때 ‘–고’를 가장 많이 본 문장은 여기 모델이 69%이고, 싣지 않은 두 모델은 100%와 0%였습니다. 줄을 모두 남겨 두고 쓰는 말마다 맞대어 보므로 문장이 길수록 저장할 것과 계산할 것도 늘어납니다.</p>
		<p>여기 모델은 Seq2Seq 모델과 같은 낱말과 문장 틀만 배웠습니다. 2014년의 모델은 원문을 앞뒤 두 방향으로 읽었고, 점수도 곱셈이 아니라 작은 신경망으로 냈습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2014년 바다나우, 조경현, 벤지오가 문장 전체를 길이가 정해진 벡터 하나에 눌러 담아야 하는 번역 신경망의 한계를 풀려고 발표했습니다. 이들은 낱말을 옮길 때마다 원문에서 관련 있는 부분을 찾아보게 했습니다. 이들이 이어받아 고친 것은 같은 해 6월에 나온 조경현 등의 인코더-디코더였습니다.</p>
	{/snippet}
</Sim>

<style>
	.top { display: flex; justify-content: space-between; align-items: center; gap: 20px; margin-bottom: 6px; }
	.top p { margin: 0; font-size: 14.5px; line-height: 1.5; color: var(--ink2); }
	.top b { color: var(--ink); }
	.top :global(button) { flex: none; }
	.mix { display: grid; grid-template-columns: 80px 232px minmax(0, 1fr); column-gap: 8px; align-items: center; margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--rule); }
	.name { text-align: right; font-size: 14.5px; font-weight: 700; }
	.mix p { margin: 0 0 0 10px; font-size: 14.5px; line-height: 1.5; color: var(--ink2); }
	@media (max-width: 720px) { .mix { grid-template-columns: 58px minmax(0, 1fr); padding-right: 4px; } .mix p { grid-column: 1 / -1; margin: 8px 0 0; } .name { font-size: 13px; } }
</style>
