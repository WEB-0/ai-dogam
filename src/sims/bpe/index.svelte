<script lang="ts">
	import { flip } from 'svelte/animate';
	import { Sim, Player, Slider, Choice, Chart, Formula, Runner, tex, fmt, int, josa } from '#kit';
	import { STORIES, STORY_SOURCE } from '../../worlds/story/corpus';
	import { cells, cut, learn, left, show, split, tally, trace, type Book, type Unit } from './algo';

	const MAX = 600, HOME = '도윤이는 집에 갔다. 냉장고 앞에 펭귄이 있었다.';
	const WORDS = tally(STORIES.map((s) => s.text));
	/* 글자부터 합친 것은 바로, 바이트부터 합친 것은 처음 고를 때 배운다 */
	const books: Partial<Record<Unit, Book>> = { char: learn(WORDS, 'char', MAX) };

	let unit = $state<Unit>('char'), n = $state(0), text = $state(HOME);
	/** 누른 조각 [낱말, 조각] */
	let pick = $state.raw<readonly [number, number] | null>(null);
	const book = $derived((books[unit] ??= learn(WORDS, unit, MAX)));
	const name = (p: string) => show(p, unit);

	const run = new Runner({
		rate: 1.4,
		step() { n++; run.rate = n < 10 ? 1.4 : n < 40 ? 6 : 40; return n < MAX; },
		reset() { n = 0; run.rate = 1.4; }
	});
	function jump() { run.pause(); run.count = n; run.done = n >= MAX; }
	function set(o: { text?: string; unit?: Unit; n: number }) { run.reset(); pick = null; text = o.text ?? HOME; unit = o.unit ?? 'char'; n = o.n; jump(); }

	const last = $derived(n ? book.merges[n - 1] : null);
	const line = $derived(split(text).map((w) => { const pieces = cut(w.word, book, n); return { ...w, n: WORDS.get(w.word) ?? 0, pieces, cells: cells(w.word, pieces, unit) }; }));
	/* 부호는 앞 낱말과 한 덩어리로 묶어 줄이 갈리지 않게 한다 */
	const groups = $derived(line.reduce<{ w: (typeof line)[number]; i: number }[][]>((g, w, i) => { if (w.space || !i) g.push([]); g[g.length - 1].push({ w, i }); return g; }, []));
	const size = $derived(line.reduce((s, w) => s + w.pieces.length, 0)), before = $derived(n ? line.reduce((s, w) => s + cut(w.word, book, n - 1).length, 0) : size);
	const letters = $derived(line.reduce((s, w) => s + Array.from(w.word).length, 0));
	const fresh = (p: string) => !!last && p === last.a + last.b;
	const touched = $derived(line.find((w) => w.pieces.some(fresh)));
	const own = $derived(pick ? line[pick[0]]?.pieces[pick[1]] : undefined);
	const path = $derived(own ? trace(own, book) : []);

	const next = $derived(book.next[n]);
	/* 길이가 같은 낱말끼리 견주려고 세 글자 낱말만 모은다 */
	const THREE = ([['10번 이상', 10, 1e9], ['4–9번', 4, 9], ['2–3번', 2, 3], ['한 번', 1, 1]] as const).map(([label, lo, hi]) => ({ label, words: [...WORDS].filter(([w, k]) => Array.from(w).length === 3 && k >= lo && k <= hi).map(([w]) => w) }));
	const three = $derived(THREE.map((g) => ({ label: g.label, v: g.words.reduce((s, w) => s + left(book.words.get(w)!, n), 0) / g.words.length })));
	const full = $derived(unit === 'char' ? 3 : 9);

	/* 끝까지 합쳤을 때 견줄 두 낱말: 통째로 남은 흔한 말, 가장 잘게 남은 드문 말 */
	const common = $derived([...line].filter((w) => w.pieces.length === 1 && w.word.length > 1).sort((a, b) => b.n - a.n)[0]);
	const scarce = $derived([...line].sort((a, b) => a.n - b.n || b.pieces.length - a.pieces.length)[0]);
	const jo = (w: string, j: Parameters<typeof josa>[1]) => josa(w, j).slice(w.length);
	const quick = $derived(run.playing && run.rate > 8);
</script>

<Sim
	legend={[{ tone: 'rule2', text: unit === 'char' ? '글자 하나' : '바이트 하나', mark: 'ring' }, { tone: 'model', text: '합쳐진 조각', mark: 'area' }, { tone: 'model', text: '방금 합친 조각', mark: 'square' }]}
	predict={{
		ask: '이야기 200편으로 조각을 만들었습니다. 이야기에 한 번도 안 나온 ‘펭귄이’를 만나면 어떻게 자를까요?',
		options: ['모르는 말로 표시하고 건너뛴다', '비슷한 낱말로 바꾸어 읽는다', '글자 하나하나로 잘라 읽는다'],
		answer: 2,
		because: '‘펭’과 ‘귄’, ‘귄’과 ‘이’는 이야기에서 붙어 나온 적이 없으니 합쳐 둔 짝이 없습니다. 그래서 글자마다 한 조각으로 남습니다. 조각이 많아질 뿐, 모르는 말이라고 건너뛰지는 않습니다.',
		check: '끝까지 합친 뒤 ‘펭귄이’와 ‘도윤이는’을 견주어 보세요.'
	}}
	tries={[
		{ title: '처음 보는 말 넣기', look: '600번을 합쳤는데도 ‘티라노사우루스가’와 ‘롤러코스터를’은 글자마다 한 조각입니다. 이야기에 6번 나온 ‘탔다’만 붙었습니다.', run: () => set({ text: '티라노사우루스가 롤러코스터를 탔다.', n: MAX }) },
		{ title: '같은 ‘우산’을 네 번 쓰기', look: '‘우산을’과 ‘우산이’는 서로 다른 한 조각이고, ‘우산도’와 ‘우산처럼’은 ‘우산’부터 갈라집니다. 뜻을 보지 않고 붙어 나온 횟수만 따랐기 때문입니다.', run: () => set({ text: '우산을 우산이 우산도 우산처럼', n: MAX }) },
		{ title: '영어로 적어 보기', look: '한국어 이야기만 보고 합쳐서 알파벳은 하나도 붙지 않습니다. 영어 글로 합친 GPT-2는 거꾸로 이 문장의 ‘umbrella’를 한 조각으로, ‘우산’을 6조각으로 자릅니다.', run: () => set({ text: 'Doyun has an umbrella.', n: MAX }) },
		{ title: '바이트부터 합치기', look: '바이트는 컴퓨터가 글자를 적는 단위로, 한글 한 글자에 세 개가 듭니다. ‘EB’나 ‘83’처럼 적은 것이 바이트 하나입니다. 200번을 합쳐도 ‘냉장고’의 ‘냉’은 아직 세 조각입니다. GPT의 토크나이저는 이렇게 바이트에서 시작합니다.', run: () => set({ unit: 'byte', n: 200 }) }
	]}
	data="{STORY_SOURCE}. 200편."
	pre="GPT 토크나이저의 조각 수(‘해 보기’와 표). 공개된 토크나이저로 직접 잘라서 셌습니다"
>
	{#snippet intro()}
		<p>챗봇은 글을 그대로 읽지 않고, 먼저 조각으로 잘라 조각마다 번호를 붙입니다. 낱말을 모두 사전에 올리자니 새 낱말이 끝없이 나오고, 글자마다 자르자니 조각이 너무 많습니다. 합친 횟수를 늘리며 글자가 붙는 모습을 보세요.</p>
	{/snippet}

	{#snippet stage()}
		<div class={['line', { quick }]}>
			{#each groups as g (g[0].i)}<div class="chunk">{#each g as { w, i } (i)}
				<div class="word">
					<div class="row">
						{#each w.cells as c, j (j)}
							{const p = $derived(w.pieces[c.piece])}
							{const many = $derived(w.cells.filter((x) => x.piece === c.piece && !x.gone).length)}
							<span class={['cell', { hex: c.hex && unit === 'byte', gone: c.gone, head: c.head, tail: c.tail, first: j === 0, made: p.length > 1, fresh: fresh(p), on: pick?.[0] === i && pick[1] === c.piece }]}>
								<span aria-hidden="true">{c.text}</span>
								{#if c.head}<button type="button" style:--n={many} aria-label="조각 {name(p)}" aria-pressed={pick?.[0] === i && pick[1] === c.piece} onclick={() => (pick = pick?.[0] === i && pick[1] === c.piece ? null : [i, c.piece])}></button>{/if}
							</span>
						{/each}
					</div>
					<small class="num">{#if /[\p{L}\p{N}]/u.test(w.word)}{#if unit === 'byte'}{w.word}&ensp;{/if}{w.n}번{/if}</small>
				</div>
			{/each}</div>{/each}
		</div>
		<div class="ask">
			<label for="line">자를 문장</label>
			<input id="line" type="text" bind:value={text} oninput={() => (pick = null)} maxlength="44" spellcheck="false" autocomplete="off" placeholder="아무 문장이나 적어 보세요" />
			<span class="num">{int(letters)}글자 → <b>{int(size)}조각</b></span>
		</div>
		<p class="tip">낱말 아래의 수는 이야기 200편에 나온 횟수입니다. 조각을 누르면 붙은 차례가 나옵니다.</p>

		<div class="two">
			<div>
				<p class="cap">가장 많이 붙어 나온 짝<small>맨 위의 짝을 다음에 합칩니다</small></p>
				<ol class="ranks">
					{#each next.slice(0, 6) as r, i (r.a + '\0' + r.b)}
						<li class={{ top: i === 0 }} animate:flip={{ duration: quick ? 0 : 380 }}>
							<span class="pair">{name(r.a)}<i>+</i>{name(r.b)}</span>
							<span class="lane"><i style:width="{((r.n / next[0].n) * 100).toFixed(1)}%"></i></span>
							<b class="num">{r.n}번</b>
						</li>
					{/each}
				</ol>
			</div>
			<div>
				<p class="cap">세 글자 낱말은 지금 몇 조각일까<small>이야기에 나온 횟수별 평균</small></p>
				<ul class="ranks three">
					{#each three as r (r.label)}
						<li><span>{r.label}</span><span class="lane"><i style:width="{((r.v / full) * 100).toFixed(1)}%"></i></span><b class="num">{fmt(r.v, 1)}</b></li>
					{/each}
				</ul>
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="끝까지" step="한 번 합치기" />
		<Slider label="합친 횟수" bind:value={n} min={0} max={MAX} f={(v) => `${v}번`} onchange={jump} />
		<Choice label="처음 조각" bind:value={unit} options={[{ value: 'char', label: '글자' }, { value: 'byte', label: '바이트' }]} onchange={() => (pick = null)} />
	{/snippet}

	{#snippet now()}
		{#if own}
			{#if path.length}<p>‘{name(own)}’{jo(name(own), '이')} 붙은 차례: {#each path as t, i (t.at)}{i ? ', ' : ''}{name(t.a)}+{name(t.b)} <b class="num">{t.at}번째</b>{/each}.</p>
			{:else}<p>‘{name(own)}’{jo(name(own), '은')} 아직 어디에도 붙지 않은 {unit === 'char' ? '글자' : '바이트'}입니다.</p>{/if}
		{/if}
		{#if !line.length}
			<p>자를 문장이 비어 있습니다.</p>
		{:else if !last}
			<p>{unit === 'char' ? '글자' : '바이트'} 하나가 조각 하나입니다. {letters}글자짜리 문장이 <b class="num">{size}조각</b>에서 시작합니다.</p>
			<p>이야기에서는 ‘{name(next[0].a)}’{jo(name(next[0].a), '과')} ‘{name(next[0].b)}’{jo(name(next[0].b), '이')} 가장 많이 붙어 나왔습니다. <b class="num">{next[0].n}번</b>입니다.</p>
		{:else}
			{#if n >= MAX}<p>{MAX}번 합쳤습니다. 문장은 {letters}글자이고 <b class="num">{size}조각</b>입니다.</p>
			{:else}<p>방금 ‘{name(last.a)}’{jo(name(last.a), '과')} ‘{name(last.b)}’{jo(name(last.b), '을')} 합쳤습니다. 이야기에서 <b class="num">{last.n}번</b> 붙어 나온 짝입니다. {#if touched}문장의 ‘{touched.word}’에도 있어 {before}조각이 {size}조각으로 줄었습니다.{:else}이 문장에는 없는 짝이라 문장은 {size}조각 그대로입니다.{/if}</p>{/if}
			{#if n >= 100}<p>{#if common?.n}이야기에 {common.n}번 나온 ‘{common.word}’{jo(common.word, '은')} 한 조각입니다. {/if}{' '}{#if scarce !== common}{scarce.n ? `${scarce.n}번 나온` : '한 번도 안 나온'} ‘{scarce.word}’{jo(scarce.word, '은')} {scarce.pieces.length}조각입니다.{/if}</p>{/if}
		{/if}
	{/snippet}

	{#snippet how()}
		<p>글을 조각으로 자르는 프로그램을 <b>토크나이저</b>, 자른 조각을 <b>토큰</b>이라고 합니다. 처음에는 글자를 모두 떼어 놓고, 붙어 있는 두 조각의 짝을 빠짐없이 셉니다. 가장 많이 나온 짝을 한 조각으로 합칩니다. 합치고 나면 짝이 달라지니 다시 세고, 또 합칩니다. 정한 횟수만큼 되풀이하면서 합친 차례를 적어 둡니다.</p>
		<p>새 문장이 오면 더 세지 않고 적어 둔 차례대로 합치기만 합니다. 자주 나온 말은 앞쪽 차례에서 통째로 붙고, 드문 말은 붙을 짝이 없어 잘게 남습니다. 낱말과 낱말 사이의 빈칸을 넘어서는 합치지 않습니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\underset{a,\,b}{\arg\max}\ \mathrm{count}(a\,b)=\model{\live{a}{\text{었}}}\,\model{\live{b}{\text{다}}}`} live={{ a: name(next[0].a), b: name(next[0].b) }} say="붙어 나온 횟수가 가장 큰 두 조각 에이와 비를 고른다">
			count는 두 조각이 붙어 나온 횟수입니다. 모든 짝 가운데 이 횟수가 가장 큰 짝을 고릅니다. 지금은 ‘{name(next[0].a)}’{jo(name(next[0].a), '과')} ‘{name(next[0].b)}’입니다.
		</Formula>
		<Formula html={tex`\underbrace{\live{all}{14840}}_{\text{지금 조각 수}}-\underbrace{\live{c}{367}}_{\text{짝이 나온 횟수}}=\model{\live{after}{14473}}`} live={{ all: int(book.total[n]), c: int(next[0].n), after: int(book.total[n] - next[0].n) }} say="지금 조각 수에서 짝이 나온 횟수를 빼면 합친 뒤의 조각 수">
			짝 하나를 합칠 때마다 조각이 하나씩 줄어듭니다. 그래서 가장 많이 나온 짝을 합치면 이야기 200편의 조각 수가 가장 많이 줄어듭니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="합친 횟수에 따른 이야기 200편의 조각 수" series={[{ name: '이야기 200편의 조각 수', data: book.total, tone: 'model' }]} x={[0, MAX]} y={[0, book.total[0]]} height={230} xlabel="합친 횟수" ylabel="조각 수" fy={(v) => int(v)} vline={{ at: n, text: `지금 ${n}번` }} />
	{/snippet}

	{#snippet limit()}
		<p>조각마다 뜻이 있는 것은 아닙니다. 이야기에서 두 번째로 생긴 조각은 ‘이는’이고, ‘우산’은 73번째에야 생깁니다.</p>
		<p>글자부터 합칠 때, 이야기에 없던 ‘펭’ 같은 글자에는 원래 붙일 번호가 없습니다. 이 화면은 그런 글자도 조각 하나로 세었습니다. GPT는 글자 대신 256가지뿐인 바이트에서 시작하므로 처음 보는 글자도 빠짐없이 조각낼 수 있습니다.</p>
		<p>이 화면은 짧은 이야기 200편으로 600번을 합쳤지만, GPT-2는 웹에서 모은 글로 5만 번을 합쳤습니다. 영어가 아닌 웹페이지를 거의 뺀 자료여서 한국어는 글자보다 잘게 잘립니다. 뒤에 나온 토크나이저에서는 차이가 줄었습니다.</p>
		<table class="tbl">
			<caption>처음 화면의 글과 영어 번역을 자른 조각 수</caption>
			<thead><tr><th scope="col">토크나이저</th><th scope="col">한국어</th><th scope="col">영어</th></tr></thead>
			<tbody class="num">
				<tr><th scope="row">GPT-2 (2019)</th><td>57</td><td>17</td></tr>
				<tr><th scope="row">GPT-4 (2023)</th><td>30</td><td>17</td></tr>
				<tr><th scope="row">GPT-4o (2024)</th><td>21</td><td>17</td></tr>
			</tbody>
		</table>
		<p>영어 번역은 ‘Doyun went home. There was a penguin in front of the fridge.’입니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1994년 필립 게이지가 자료를 압축하는 방법으로 프로그래밍 잡지에 발표했습니다. 2015년 젠리히, 해도, 버치가 드문 낱말도 번역할 수 있도록 이 방법을 낱말 쪼개기에 썼습니다.</p>
	{/snippet}
</Sim>

<style>
	.ask { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; font-size: 15px; }
	.ask label { font-weight: 600; }
	.ask b { font-weight: 650; color: var(--model-ink); }
	input { flex: 1 1 300px; min-width: 0; height: 42px; padding: 0 12px; border: 1px solid var(--rule2); border-radius: 3px; background: var(--paper); font-size: 17px; font-weight: 500; }
	input:hover, input:focus { border-color: var(--hand); }

	.line { --w: 31px; --h: 24px; display: flex; flex-wrap: wrap; align-content: flex-start; gap: 12px 15px; margin: 14px 0 10px; }
	.chunk { display: flex; gap: 4px; }
	.row { display: flex; }
	.cell { position: relative; display: flex; align-items: center; justify-content: center; box-sizing: border-box; width: var(--w); height: 42px; margin-left: 0; border: solid var(--rule2); border-width: 1px 0; background: var(--paper); font-size: 20px; font-weight: 500; transition: margin 0.3s ease, width 0.3s ease, background-color 0.3s; }
	.quick .cell { transition: none; }
	.head { margin-left: 4px; border-left-width: 1px; border-radius: 3px 0 0 3px; }
	.first { margin-left: 0; }
	.tail { border-right-width: 1px; border-top-right-radius: 3px; border-bottom-right-radius: 3px; }
	.hex { width: var(--h); font-size: 13px; font-weight: 450; }
	.gone { width: 0; border-width: 0; overflow: hidden; }
	.made { background: var(--model-wash); border-color: var(--model); }
	.fresh { background: var(--model); color: var(--paper); }
	.on { box-shadow: 0 3px 0 var(--hand), 0 -3px 0 var(--hand); }
	.cell button { position: absolute; z-index: 1; left: 0; top: -1px; width: calc(var(--n) * var(--w)); height: 42px; padding: 0; border: 0; border-radius: 3px; background: none; cursor: pointer; }
	.hex button { width: calc(var(--n) * var(--h)); }
	.cell button:hover { outline: 2px solid var(--hand); }
	.word small { display: block; margin-top: 3px; min-height: 18px; font-size: 13px; line-height: 18px; color: var(--ink2); white-space: nowrap; }
	.tip { margin: 6px 0 16px; font-size: 14px; color: var(--ink2); }

	.two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 10px 40px; padding-top: 14px; border-top: 1px solid var(--rule); }
	.cap { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 8px; margin: 0 0 8px; font-size: 15px; font-weight: 600; line-height: 1.4; }
	.cap small { font-size: 13px; font-weight: 400; color: var(--ink2); }
	.ranks { list-style: none; margin: 0; padding: 0; font-size: 15px; line-height: 1.3; }
	.ranks li { display: grid; grid-template-columns: 7.4em minmax(30px, 1fr) 3.4em; align-items: center; gap: 10px; height: 27px; }
	.ranks b { text-align: right; font-weight: 500; color: var(--ink2); }
	.pair { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.pair i { font-style: normal; color: var(--ink3); margin: 0 5px; }
	.top .pair, .ranks .top b { font-weight: 700; color: var(--ink); }
	.lane { height: 14px; background: linear-gradient(var(--rule2), var(--rule2)) left / 1px 100% no-repeat; }
	.lane i { display: block; height: 100%; background: var(--model); opacity: 0.4; transition: width 0.3s ease; }
	.top .lane i, .three .lane i { opacity: 1; }
	.three li { grid-template-columns: 5.2em minmax(30px, 1fr) 2em; height: 32px; }
	.three b { color: var(--ink); font-weight: 600; }
	.tbl { margin-top: 10px; }
	.tbl + p { margin-top: 12px; }
	caption { caption-side: top; white-space: nowrap; text-align: left; padding: 0 0 6px; font-size: 15px; font-weight: 600; }
	@media (max-width: 640px) {
		.line { --w: 25px; --h: 21px; gap: 9px 11px; }
		.chunk { gap: 3px; }
		.cell, .cell button { height: 38px; }
		.cell { font-size: 18px; }
		.head { margin-left: 3px; }
		.hex { font-size: 12px; }
		.two { grid-template-columns: minmax(0, 1fr); gap: 18px; }
		input { flex-basis: 220px; }
	}
</style>
