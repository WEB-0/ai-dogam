<script lang="ts">
	import { Sim, Player, Slider, Choice, Btn, Chart, Formula, M, Runner, tex, itex, int, pct, josa, screen } from '#kit';
	import English from '../../worlds/memory/English.svelte';
	import Line from '../../worlds/memory/Line.svelte';
	import { check, cut, LONG, say, SHORT, slots } from '../../worlds/memory/translate';
	import { blend, erase, FULL, judged, KINDS, NETS, origin, RATES, SIZES, type Size } from './algo';

	let n = $state(6), size = $state<Size>(16), at = $state(0), off = $state.raw<ReadonlySet<number>>(new Set()), two = $state<number | null>(null), share = $state(50);
	const pair = $derived(say(cut(FULL[at], two === null ? n : 6))), next = $derived(two === null ? null : say(cut(FULL[two], 6)));
	const net = $derived(NETS[size]);
	const rows = $derived(net.read(pair.ko)), rows2 = $derived(next ? net.read(next.ko) : []);
	/** 넘기는 한 줄 */
	const line = $derived(erase(next ? blend(rows.at(-1)!, rows2.at(-1)!, share / 100) : rows.at(-1)!, off));
	const out = $derived(net.write(line));
	const seen = $derived(slots(out.words, pair.en)), ok = $derived(check(seen, pair)), good = $derived(ok.filter(Boolean).length);
	const parts = $derived(next ? origin(out.words, pair.en, next.en) : judged(seen));

	/* 차례로 보기: 낱말을 하나씩 읽고, 다 읽은 뒤 한 낱말씩 쓴다. 0 이면 다 끝난 화면 */
	const L = $derived(next ? 0 : pair.ko.length), W = $derived(out.words.length);
	const run = new Runner({ rate: 1.8, step: () => run.count + 1 < L + W });
	const read = $derived(run.count === 0 ? pair.ko.length : next ? pair.ko.length : Math.min(run.count, L)), wrote = $derived(run.count === 0 ? Infinity : run.count - L);
	const reading = $derived(run.count > 0 && run.count < L + 1 && !next);
	const table = $derived([...pair.ko.map((w, i) => ({ w, h: i < read ? rows[i] : null, last: i === pair.ko.length - 1, now: reading && i === read - 1, bad: !next && (run.count === 0 || run.done) && !ok[i], two: false })), ...(next ? next.ko.map((w, i) => ({ w, h: rows2[i], last: i === next.ko.length - 1, now: false, bad: false, two: i === 0 })) : [])]);
	const bad = $derived(pair.ko.map((w, i) => ({ w, i })).filter((q) => !ok[q.i]).map((q) => { const s = seen.find((s) => s.want && s.want.from <= pair.at[q.i] && pair.at[q.i] < s.want.to)!; return { ...q, got: s.got?.text ?? null, want: s.want!.text }; }));

	/** 두 문장 어디에도 없던 말, 확률이 가장 낮았던 말의 자리 */
	const fresh = $derived(next ? parts.filter((p) => p.note === '없던 말').map((p) => p.words.join(' ')) : []);
	const shy = $derived(out.p.indexOf(Math.min(...out.p)));

	const again = () => { off = new Set(); run.reset(); };
	function set(o: { n?: number; size?: Size; at?: number; off?: number[]; two?: number; share?: number }) { n = o.n ?? 6; size = o.size ?? 16; at = o.at ?? 0; two = o.two ?? null; share = o.share ?? 50; off = new Set(o.off ?? []); run.reset(); }
	function flip(i: number) { const s = new Set(off); if (s.has(i)) s.delete(i); else s.add(i); off = s; run.reset(); }
	const many = $derived(KINDS[(next ? 6 : n) - SHORT]);
	const count = (v: number) => (v >= 1e8 ? `약 ${int(Math.round(v / 1e8))}억` : v >= 1e4 ? `약 ${int(Math.round(v / 1e4))}만` : int(v));
</script>

<Sim
	legend={[{ tone: 'model', text: '0보다 큰 칸', mark: 'square' }, { tone: 'err', text: '0보다 작은 칸', mark: 'square' }, { tone: 'err', text: next ? '어느 문장에도 없던 말' : '원문과 뜻이 달라진 말', mark: 'line' }, ...(next ? [] : [{ tone: 'good' as const, text: '바른 번역', mark: 'dot' as const }])]}
	predict={{
		ask: '이 모델은 여섯 낱말까지는 거의 틀리지 않습니다. 배운 것 가운데 가장 긴 열두 낱말짜리 문장을 넣으면 어떤 영어가 나올까요?',
		options: ['바르게 옮긴 영어', '중간에서 끊긴 영어', '낱말이 뒤죽박죽인 영어', '문법은 맞는데 뜻이 다른 영어'],
		answer: 3,
		because: '영어의 어순과 문법은 어느 문장에서나 같아서 쓰는 쪽이 이미 익혔습니다. 숫자 줄에 실어 보내야 하는 것은 이 문장에만 있는 내용입니다. 그 자리가 모자라면 같은 갈래의 다른 말이 대신 나옵니다.',
		check: '‘한국어 문장의 길이’를 12낱말까지 늘리고 밑줄 친 말을 읽어 보세요.'
	}}
	tries={[
		{ title: '열두 낱말짜리 문장 옮기기', look: '‘도서관에서’가 at the store로, ‘빨간’이 small로 바뀌었습니다. 영어만 읽으면 이상한 데가 없습니다. 원문을 모르는 사람은 틀린 줄 알기 어렵습니다.', run: () => set({ n: 12 }) },
		{ title: '숫자를 32칸으로 늘리기', look: '같은 문장을 모두 바르게 옮깁니다. 배운 문장과 횟수는 16칸 모델과 똑같습니다. 넘기는 칸이 두 배가 되니 칸에 딸린 가중치도 7,151개에서 1만 6,799개로 늘었습니다.', run: () => set({ n: 12, size: 32 }) },
		{ title: '숫자 한 칸 지우기', look: '9번째 칸 하나를 0으로 바꾸자 ‘도서관에서’와 ‘아침에’가 함께 틀립니다. 칸 하나가 낱말 하나를 맡지 않습니다. 여러 칸이 문장 하나를 나누어 적습니다.', run: () => set({ off: [8] }) },
		{ title: '두 문장의 숫자를 반씩 섞기', look: '엄마가 그렸다는 문장과 아빠가 팔았다는 문장을 섞었더니 하준이가 모자를 샀다고 합니다. 두 줄의 한가운데에는 두 문장과 다른 새 문장이 있습니다.', run: () => set({ two: 1 }) }
	]}
	change={{ from: 'lstm', text: '읽으며 만든 기억을 다른 신경망에 넘겨, 새 문장을 처음부터 쓰게 합니다.' }}
	pre="세 모델의 가중치와 그래프(배우지 않은 문장을 길이마다 1,000개씩, 3낱말은 124개 옮겨 잰 값). 화면의 문장은 맞힌 비율이 평균에 가까운 것부터 놓았습니다"
	data="한국어와 영어 문장 (낱말과 틀을 정해 직접 만듦, CC0)"
>
	{#snippet intro()}
		<p>한국어와 영어는 낱말의 수도 차례도 다릅니다. 그래서 낱말을 하나씩 바꿔 끼워서는 옮길 수 없습니다. 문장을 끝까지 읽어 숫자 몇 개로 줄여 두고, 원문은 덮은 채 그 숫자만 보고 영어를 써 봅니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="flow">
			<div class="top"><p class="note"><b>읽는 쪽</b>낱말을 하나 읽을 때마다 숫자 {size}칸을 모두 고쳐 씁니다.</p>{#if !next}<Btn onclick={() => { at = (at + 1) % FULL.length; again(); }}>다른 문장</Btn>{/if}</div>
			<ol class="rows" style:--k={table.length} aria-label="읽은 낱말과 그때까지의 기억">
				{#each table as r, i (i)}
					<li class={{ now: r.now, two: r.two }}><span class={['word', { bad: r.bad, wait: !r.h }]}>{r.w}</span><span class="cells"><Line cells={r.h} n={size} gap={size > 16 ? 1 : 2} frame={r.last && r.h ? 'ink' : undefined} /></span></li>
				{/each}
			</ol>
			<div class="bridge"><span class="word">{next ? '섞은 한 줄' : reading ? '지금 기억' : '넘긴 한 줄'}</span><Line cells={reading ? rows[read - 1] : line} h={screen.wide ? 58 : 46} gap={size > 16 ? 1 : 2} digits={size < (screen.wide ? 32 : 16)} {off} onpick={flip} /></div>
			<p class="note mid"><b>쓰는 쪽</b>원문은 보지 못하고 위의 {size}칸만 봅니다. 칸을 누르면 0으로 지워집니다.</p>
			<div class="out"><span class="word">쓴 영어</span><English {parts} shown={wrote} /></div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="차례로 보기" reset="다 쓴 모습" />
		{#if next}
			<Slider label="아래 문장의 몫" bind:value={share} min={0} max={100} step={10} f={(v) => v + '%'} onchange={() => run.reset()} />
			<Btn onclick={() => set({ at })}>한 문장으로 돌아가기</Btn>
		{:else}
			<Slider label="한국어 문장의 길이" bind:value={n} min={SHORT} max={LONG} f={(v) => v + '낱말'} onchange={again} />
			<Choice label="넘기는 숫자" bind:value={size} options={SIZES.map((value) => ({ value, label: value + '칸' }))} onchange={again} />
		{/if}
	{/snippet}

	{#snippet now()}
		{#if next}
			<p>두 줄을 칸마다 {100 - share} 대 {josa(share, '으로')} {off.size ? `섞고 ${off.size}칸을 지워 ` : '섞어 '}넘겼습니다. {#if fresh.length}<b>{fresh.join(', ')}</b>{fresh.length > 1 ? ' 모두' : ' 하나가'} 어느 문장에도 없던 말입니다.{:else}쓴 말은 모두 두 문장에 있던 것입니다.{/if}</p>
		{:else if reading}
			<p>{josa(`‘${pair.ko[read - 1]}’`, '을')} 읽고 숫자 {size}칸을 고쳐 썼습니다.{read > 1 ? ` 앞에서 읽은 ${read - 1}낱말도 같은 ${size}칸 안에 있어야 합니다.` : ''}</p>
		{:else if run.count > 0 && wrote < W}
			<p>넘겨받은 {size}칸{wrote > 1 ? '과 방금 쓴 낱말' : ''}만 보고 다음 낱말을 골랐습니다. <b>{out.words[wrote - 1]}</b>의 확률은 <b class="num">{pct(out.p[wrote - 1])}</b>입니다.</p>
		{:else}
			<p>한국어 {n}낱말을 숫자 {size}칸에 {off.size ? `담고 ${off.size}칸을 지운 뒤 ` : '담아 '}넘겼습니다. {n}낱말 {#if good === n}모두 제대로 옮겼습니다.{:else}가운데 <b class="num">{good}</b>낱말의 뜻만 제대로 옮겼습니다.{/if}</p>
			{#if bad.length}<p>달라진 낱말은 {#each bad.slice(0, 3) as b, i (b.i)}{i ? ', ' : ''}‘{b.w}’({b.got ?? '빠짐'}){/each}{bad.length > 3 ? ` 등 ${bad.length}개` : ''}입니다.</p>{/if}
			<p>이 틀로 만들 수 있는 {n}낱말 문장은 {count(many)} 가지입니다. 문장이 짧든 길든 넘기는 칸은 {size}개입니다.</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>신경망 둘이 이어져 있습니다. 읽는 쪽(인코더)은 한국어 낱말을 하나 읽을 때마다 앞의 숫자 줄과 새 낱말을 합쳐 숫자 줄을 고쳐 씁니다. 마지막 낱말까지 읽고 난 줄 하나만 쓰는 쪽(디코더)에 넘깁니다. 쓰는 쪽은 그 줄과 방금 쓴 낱말을 보고 다음 낱말을 고릅니다. 끝났다는 표시를 고를 때까지 되풀이하므로 두 문장의 길이가 달라도 됩니다.</p>
		<p>세 낱말을 읽든 열두 낱말을 읽든 넘기는 줄의 크기는 같습니다. 긴 문장의 내용이 그 칸에 다 들어가지 않으면 무언가를 버려야 합니다. 16칸 모델은 열두 낱말 문장에서 ‘누가’와 ‘했다’는 거의 틀리지 않고 ‘어떤’은 열에 여섯꼴로 틀립니다. 무엇을 버릴지는 사람이 정하지 않았고 배우는 동안 정해졌습니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{h_t}=\operatorname{GRU}(\model{h_{t-1}},\,x_t)\qquad \model{c}=\model{h_{\live{n}{6}}}`} live={{ n: pair.ko.length }} say="t번째 기억은 앞의 기억과 t번째 낱말로 만들고, 마지막 기억을 c로 넘긴다">
			<M t={itex`x_t`} />는 <M t={itex`t`} />번째 한국어 낱말, <M t={itex`\model{h_t}`} />는 그때까지의 기억입니다. GRU는 기억에서 남길 것과 고칠 것을 가려 다음 기억을 만드는 신경망입니다. 마지막 낱말까지 읽은 기억이 넘길 한 줄 <M t={itex`\model{c}`} />입니다.
		</Formula>
		<Formula html={tex`\model{s_t}=\operatorname{GRU}(\model{s_{t-1}},\,y_{t-1},\,\model{c})\qquad p(y_t)=\operatorname{softmax}(W\model{s_t})`} say="쓰는 쪽의 기억 s t는 앞의 기억과 방금 쓴 낱말과 c로 만들고, 다음 낱말의 확률은 거기에 가중치를 곱해 소프트맥스로 구한다">
			<M t={itex`\model{s_t}`} />는 쓰는 쪽의 기억이고 <M t={itex`y_{t-1}`} />은 방금 쓴 영어 낱말입니다. 여기서는 넘긴 줄 <M t={itex`\model{c}`} />를 쓸 때마다 다시 넣지만, 2014년 구글의 모델은 처음에 한 번만 넣었습니다. <M t={itex`W`} />는 기억을 영어 낱말마다의 점수로 바꾸는 가중치이고, 소프트맥스(softmax)는 그 점수들을 합이 1인 확률로 바꿉니다. 확률이 가장 큰 낱말을 씁니다. 지금 문장에서 가장 망설인 말은 <b>{out.words[shy]}</b>이고 확률은 <b class="num">{pct(out.p[shy])}</b>입니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="문장 길이마다 제대로 옮긴 낱말의 비율" y={[0, 1.1]} height={260} xlabel="한국어 문장의 길이 (낱말)" ylabel="제대로 옮긴 낱말" fy={(v) => pct(v)} x={[SHORT, LONG]} series={SIZES.map((c) => ({ name: `숫자 ${c}칸`, data: RATES[c].map((v, k) => [k + SHORT, v] as [number, number]), tone: c === size ? 'model' : 'ink3', dash: c === SIZES.find((v) => v !== size) }))} vline={{ at: next ? 6 : n, text: '지금' }} />
	{/snippet}

	{#snippet limit()}
		<p>숫자 칸의 수는 배우기 전에 정합니다. 칸을 늘리면 틀리기 시작하는 길이가 뒤로 밀리지만, 문장이 길다고 칸이 따라 늘지는 않습니다. 2014년 구글의 모델은 문장 하나를 숫자 8,000개에 담았습니다. 여기 모델은 한국어 낱말 63개, 영어 낱말 62개와 문장 틀 하나만 배워서 다른 글은 옮기지 못합니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2014년 구글의 수츠케버, 비니알스, 레가 길이가 서로 다른 문장을 신경망으로 번역하려고 발표했습니다. 이들은 LSTM 하나로 문장을 읽어 벡터로 바꾸고, 다른 LSTM으로 번역문을 만들었습니다. 석 달 앞서 조경현 등은 짧은 구절을 숫자 한 줄로 줄였다가 다시 푸는 신경망을 냈습니다.</p>
	{/snippet}
</Sim>

<style>
	.top { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
	.top :global(button) { flex: none; }
	.note { margin: 0; font-size: 14.5px; line-height: 1.5; color: var(--ink2); }
	.note b { color: var(--ink); margin-right: 8px; }
	.rows { --h: 228px; list-style: none; margin: 0 0 8px; padding: 0; min-height: var(--h); display: grid; align-content: end; grid-auto-rows: min(32px, calc(var(--h) / var(--k))); }
	li, .bridge, .out { display: grid; grid-template-columns: 92px minmax(0, 1fr); align-items: center; column-gap: 10px; }
	.cells { height: calc(100% - 4px); }
	.two .cells { height: calc(100% - 8px); }
	.word { font-size: 15.5px; line-height: 1; white-space: nowrap; text-align: right; }
	.wait { color: var(--ink3); }
	.now .word { font-weight: 700; }
	.bad { text-decoration: underline 2px var(--err); text-underline-offset: 3px; }
	.bridge { padding: 8px 0; background: var(--paper2); }
	.bridge .word, .out .word { font-weight: 700; font-size: 14.5px; }
	.mid { margin-top: 12px; }
	.out { margin-top: 8px; align-items: start; min-height: 92px; }
	.out .word { line-height: 25px; }
	@media (max-width: 720px) {
		.rows { --h: 208px; }
		.bad { text-decoration-thickness: 1.5px; text-underline-offset: 2px; }
		li, .bridge, .out { grid-template-columns: 66px minmax(0, 1fr); column-gap: 6px; padding-right: 4px; }
		.word { font-size: 13px; }
		.rows { min-height: min(var(--h), calc(var(--k) * 30px)); grid-auto-rows: min(30px, calc(var(--h) / var(--k))); }
		.bridge .word, .out .word { font-size: 13px; }
	}
</style>
