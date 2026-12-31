<script lang="ts">
	import { Sim, Player, Choice, Btn, Bars, Chart, Formula, M, Runner, tex, itex, fmt, pct, josa } from '#kit';
	import { NOTES, VILLAGE_SOURCE, asks, heading, holder, knit, noteAbout, pieces, say, shelf, truth, turn, understand, type What } from '../../worlds/lookup/village';
	import { reply, right, type Reply } from '../../worlds/lookup/reader';
	import { UNK, tokenize } from '../../worlds/lookup/tokens';
	import { lm } from '../../worlds/lookup/lm';
	import HITS from './hits.json';

	const ASKS = asks(), TEXTS = NOTES.map((n) => n.text), ROWS = 7;
	const about = (place: string, what: What) => ASKS.findIndex((a) => a.place === place && a.what === what), FIRST = about('수영장', 'close');
	const BLANK_REPLY: Reply = { says: '–', source: null, parts: [{ text: '–', value: false }], links: [], odds: [], read: 0 };

	let q = $state(ASKS[FIRST].text), k = $state(3);
	/** 독자가 직접 고른 안내문. null 이면 가까운 k장을 저절로 곁에 둔다 */
	let own = $state.raw<number[] | null>(null);
	/** 안내문의 글. 독자가 값을 고치면 바뀐다 */
	let texts = $state.raw<readonly string[]>(TEXTS);

	const shelved = $derived(shelf(texts)), near = $derived(shelved.rank(q)), list = $derived(near.slice(0, ROWS));
	const kept = $derived(own ?? near.slice(0, k).map((m) => m.i));
	const empty = $derived(!q.trim()), bare = $derived(empty ? BLANK_REPLY : reply(q, [])), ans = $derived(kept.length && !empty ? reply(q, kept.map((i) => ({ n: NOTES[i].n, text: texts[i] }))) : bare);
	const parts = $derived(kept.map((i) => pieces(texts[i])));

	/* 맞는지는 정해 둔 규칙으로 가린다. 고치기 전 안내문이 이 마을의 사실이다 */
	const asked = $derived(understand(q)), fact = $derived(asked && truth(asked.place, asked.what));
	/** 어른인지 어린이인지 적지 않고 요금을 물었으면 어느 쪽을 답해도 된다 */
	const either = $derived(asked?.what === 'adult' && !q.includes('어른'));
	const real = $derived(!asked || fact === null ? null : either ? `어른 ${say('adult', fact)}, 어린이 ${say('child', truth(asked.place, 'child')!)}` : say(asked.what, fact));
	const subject = (says: string): What => (either && says.includes('어린이') ? 'child' : asked!.what);
	const good = (says: string) => (asked && fact !== null ? right(says, subject(says), truth(asked.place, subject(says))!) : null);
	const strange = $derived(tokenize(q).filter((t) => t.id === UNK).map((t) => t.text));

	/* 답의 값을 정말 안내문에서 옮겨 적었는가: 가장 많이 본 자리에 같은 값이 적혀 있는가 */
	const from = $derived(ans.links.find((l) => l.at >= 0 && l.seg !== 'n' && parts[l.doc][l.seg].text === ans.parts[l.at].text) ?? null);
	const source = $derived(from && NOTES[kept[from.doc]]);
	const first = (r: Reply) => r.parts.findIndex((s) => s.value);
	/** 값에 그 답의 앞뒤 말을 붙여 읽는다: 9 → 오후 9시, 4,500 → 4,500원 */
	const dress = (r: Reply, v: string) => `${/오[전후] $/.exec(r.parts[first(r) - 1]?.text ?? '')?.[0] ?? ''}${v}${/^[시원일]/.exec(r.parts[first(r) + 1]?.text ?? '')?.[0] ?? ''}`;
	const told = (r: Reply) => (first(r) < 0 ? '' : dress(r, r.parts[first(r)].text));
	const value = $derived(told(ans)), guess = $derived(told(bare));
	const fixed = $derived(!!from && from.seg !== 'n' && pieces(TEXTS[kept[from.doc]])[from.seg].text !== ans.parts[from.at].text);
	const want = $derived(asked ? holder(asked.place, asked.what) : -1);
	const jo = (w: string, j: Parameters<typeof josa>[1]) => josa(w, j).slice(w.length);

	/* 물음 50개를 차례로 묻는다 */
	let marks = $state.raw<{ bare: boolean[]; held: boolean[] }>({ bare: [], held: [] });
	const run = new Runner({
		rate: 5,
		reset: () => { marks = { bare: [], held: [] }; },
		step: () => { ask(ASKS[run.count].text); marks = { bare: [...marks.bare, !!good(bare.says)], held: [...marks.held, !!good(ans.says)] }; return run.count + 1 < ASKS.length; }
	});
	const boards = $derived([marks.bare, marks.held].map((m) => ({ ok: m.filter(Boolean).length, miss: m.map((v, i) => (v ? '' : cell(i))).join(''), hit: m.map((v, i) => (v ? cell(i) : '')).join('') })));
	const cell = (i: number) => `M${(i % 25) * 14} ${Math.floor(i / 25) * 14}h12v12h-12z`, BLANK = ASKS.map((_, i) => cell(i)).join('');

	function ask(text: string) { q = text; own = null; }
	function other() { const i = ASKS.findIndex((a) => a.text === q); run.pause(); ask(ASKS[(i + 13) % ASKS.length].text); }
	function toggle(i: number) { const next = kept.includes(i) ? kept.filter((j) => j !== i) : [...kept, i]; own = near.map((m) => m.i).filter((j) => next.includes(j)); }
	function edit(i: number, seg: number) { own = kept; const p = pieces(texts[i]); p[seg] = { ...p[seg], text: turn(p[seg]) }; texts = texts.with(i, p.map((x) => x.text).join('')); }
	function set(place: string, what: What, notes: number[] | null, o: { k?: number; to?: [number, string] } = {}) { run.reset(); texts = TEXTS; k = o.k ?? 3; ask(ASKS[about(place, what)].text); own = notes; if (o.to) texts = TEXTS.with(o.to[0], o.to[1]); }

	/* 답의 값과 안내문의 값을 잇는 줄. 글자가 놓인 자리를 재어 그린다 */
	let box = $state<HTMLElement>(), wide = $state(0), wire = $state('');
	$effect(() => {
		void [wide, ans, parts];
		if (!box) return;
		const o = box.getBoundingClientRect(), a = from && box.querySelector(`[data-part="${from.at}"]`)?.getBoundingClientRect(), b = from && box.querySelector(`[data-seg="${from.doc}-${from.seg}"]`)?.getBoundingClientRect();
		if (!a || !b) { wire = ''; return; }
		const x = a.left + a.width / 2 - o.left, y = a.bottom - o.top + 1, u = b.left + b.width / 2 - o.left, v = b.top - o.top + 1, d = Math.max(18, (v - y) * 0.5);
		wire = `M${x.toFixed(1)} ${y.toFixed(1)}C${x.toFixed(1)} ${(y + d).toFixed(1)} ${u.toFixed(1)} ${(v - d).toFixed(1)} ${u.toFixed(1)} ${v.toFixed(1)}`;
	});

	/* 답의 첫 값 자리에 쓸 값의 확률: 두 경우에서 높은 것을 모아 같은 줄에 놓는다 */
	const p = (r: Reply, t: string) => r.odds.find((o) => o.text === t)?.p ?? 0;
	const goal = (r: Reply) => (asked && fact !== null ? truth(asked.place, subject(r.says))!.toLocaleString('en-US') : null);
	const cands = $derived([...new Set([...[...new Set([...ans.odds.slice(0, 2), ...bare.odds.slice(0, 5)].map((o) => o.text))].slice(0, 5), goal(ans)])].filter((t) => t !== null));
	const chance = $derived([bare, ans].map((r) => { const g = goal(r); return g === null ? '–' : fmt(p(r, g), 2); }));
</script>

<Sim
	legend={[{ tone: 'model', text: '모델이 쓴 값과 옮겨 온 자리', mark: 'line' }, { tone: 'hand', text: '곁에 둔 안내문', mark: 'square' }, { tone: 'hand', text: '눌러서 고치는 값', mark: 'dash' }, { tone: 'ink3', text: '맞은 답', mark: 'square' }, { tone: 'err', text: '틀린 답', mark: 'square' }]}
	predict={{
		ask: '곁에 둔 안내문의 ‘오후 9시’를 ‘오후 10시’로 고쳐 놓고 다시 물으면, 모델은 뭐라고 할까요?',
		options: ['고친 대로 오후 10시라고 한다', '그대로 오후 9시라고 한다', '안내문이 이상하다고 알려 준다'],
		answer: 0,
		because: '모델은 이 마을을 배운 적이 없어 어느 쪽이 맞는지 알 길이 없습니다. 곁에 놓인 글에서 값을 옮겨 적고 출처까지 답니다.',
		check: '수영장 안내문에서 주황 밑줄이 그어진 9를 눌러 보세요.'
	}}
	change={{ from: 'gpt', text: '물음 앞에 찾아 온 글을 붙여 줍니다. 그 뒤로 다음 말을 이어 쓰는 것은 같습니다.' }}
	tries={[
		{ title: '맞는 안내문 빼기', look: '올해 것을 빼고 지난해 이용 시간을 남겼습니다. 모델은 오후 8시를 옮겨 적고 35번을 출처로 답니다. 출처가 있어도 틀린 답입니다.', run: () => set('수영장', 'close', [noteAbout('수영장', '시간', true), noteAbout('수영장', '쉬는 날')]) },
		{ title: '찾기가 빗나가는 물음', look: '글자가 더 많이 겹친 공구방 안내문이 맨 위에 왔습니다. 모델은 공구의 5일을 책의 기간으로 옮겨 적습니다. 저절로 곁에 둘 안내문을 3장으로 늘리면 도서관 안내문이 들어와 21일로 맞힙니다.', run: () => set('도서관', 'loan', null, { k: 1 }) },
		{ title: '다른 안내문을 보라는 안내문', look: '‘미술관과 같습니다’라고만 적혀 있어 옮겨 적을 요금이 없습니다. 모델은 다시 찾지 못하고 흔한 값을 지어냅니다. 결과를 읽고 다시 찾는 방법은 에이전트 편에서 봅니다.', run: () => set('과학관', 'adult', [noteAbout('과학관', '요금')]) }
	]}
	data="{VILLAGE_SOURCE}. 물음 {ASKS.length}개도 직접 만듦."
	pre="모델의 가중치(지어낸 다른 마을의 글로 미리 배움), 식 옆의 둘째 그래프, ‘한계’의 숫자"
>
	{#snippet intro()}
		<p>이 마을은 지어낸 곳이라 모델이 배운 글 어디에도 나오지 않습니다. 그래도 물으면 모델은 무언가 답합니다. 묻기 전에 안내문 36장에서 관련 있는 것을 찾아 함께 건네 봅니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="ask">
			<label><span>물음</span><input type="text" bind:value={() => q, (v) => { run.pause(); ask(v); }} maxlength="40" spellcheck="false" autocomplete="off" placeholder="도서관은 몇 시에 여나요?" /></label>
			<Btn onclick={other}>다른 물음</Btn>
		</div>
		<p class="note">{#if empty}물음을 적거나 ‘다른 물음’을 누릅니다.{:else}{#if real === null}이 마을의 안내문으로는 맞는지 가릴 수 없는 물음입니다.{:else}이 마을의 사실: <b>{real}</b>{/if}{#if strange.length}&nbsp;(모델이 모르는 낱말: {strange.join(', ')}){/if}{/if}</p>

		<div class="grid" bind:this={box} bind:clientWidth={wide}>
			{#each [{ area: 'bare', title: '안내문 없이 물으면', r: bare }, { area: 'held', title: '같은 모델에게 안내문을 붙여 물으면', r: ans }] as c (c.area)}
				{const ok = $derived(good(c.r.says))}
				<div class="answer" style:grid-area={c.area}>
					<p class="cap">{c.title}</p>
					<p class="says">{#each c.r.parts as s, i (i)}{#if s.value}<b data-part={c.area === 'held' ? i : undefined}>{s.text}</b>{:else}{s.text}{/if}{/each}</p>
					<p class="mark">{#if ok !== null}<span class={ok ? 'k-good' : 'k-err'}>{ok ? '맞음' : '틀림'}</span>{/if}<span class="src">{c.r.source === null ? '출처 없음' : `출처 ${c.r.source}번`}</span></p>
				</div>
			{/each}

			<div class="list">
				<p class="cap">가까운 안내문<small>눌러서 곁에 두거나 뺍니다</small></p>
				<ul>
					{#each list as m (m.i)}
						<li><button type="button" aria-pressed={kept.includes(m.i)} onclick={() => toggle(m.i)}><i class="tick"></i><span class="name">{heading(NOTES[m.i])}</span><span class="lane"><i style:width="{(m.score * 100).toFixed(1)}%"></i></span><span class="num">{fmt(m.score, 2)}</span></button></li>
					{/each}
				</ul>
			</div>

			<div class="kept">
				<p class="cap">물음 앞에 붙여 준 글</p>
				{#each kept as i, d (i)}
					<p class={{ page: true, used: ans.source === NOTES[i].n }}>
						{#each knit(parts[d], (s) => !!s.kind) as s, seg (seg)}{#if s.kind}<span class="nb"><button type="button" class={{ v: true, moved: pieces(TEXTS[i])[seg].text !== s.text, seen: from?.doc === d && from.seg === seg }} data-seg="{d}-{seg}" aria-label="{s.text} 고치기" onclick={() => edit(i, seg)}>{s.text}</button>{s.tail}</span>{:else}{s.text}{/if}{/each} <small class="no">{NOTES[i].n}번</small>
					</p>
				{:else}
					<p class="none">붙여 준 글이 없습니다. 목록에서 안내문을 누르면 여기에 놓입니다.</p>
				{/each}
				{#if kept.length}<p class="hint">주황 밑줄 친 값은 누르면 바뀝니다.</p>{/if}
			</div>

			{#each boards as b, j (j)}
				<div style:grid-area={j ? 'b2' : 'b1'}>
					<p class="cap small">{j ? (k ? `안내문을 ${k}장씩 붙여` : '안내문을 붙이지 않고') : '안내문 없이'} {ASKS.length}개를 모두 물으면<span class="num">{run.count ? `${b.ok}개 맞음` : '아직 묻지 않음'}</span></p>
					<svg class="board" viewBox="0 0 348 26" role="img" aria-label="{j ? `안내문 ${k}장을 곁에 두고` : '안내문 없이'} 물은 {run.count}개 가운데 {b.ok}개 맞음"><path d={BLANK} fill="var(--rule)" /><path d={b.hit} fill="var(--ink3)" /><path d={b.miss} fill="var(--err)" /></svg>
				</div>
			{/each}
			<svg class="wires" aria-hidden="true"><path d={wire} /></svg>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play="모두 물어보기" step="하나씩" />
		<Choice label="저절로 곁에 둘 안내문" bind:value={k} options={[{ value: 0, label: '없음' }, { value: 1, label: '1장' }, { value: 3, label: '3장' }, { value: 6, label: '6장' }]} onchange={() => { run.reset(); own = null; }} />
		<Btn disabled={texts === TEXTS && !own} onclick={() => { texts = TEXTS; own = null; }}>고친 것 되돌리기</Btn>
	{/snippet}

	{#snippet now()}
		{#if empty}
			<p>물음을 적으면 모델이 두 번 답합니다. 한 번은 안내문 없이, 한 번은 안내문을 붙여서입니다.</p>
		{:else if !value}
			<p>모델이 답하지 못하는 물음입니다. 이용 시간, 요금, 쉬는 날, 빌리는 기간을 물으면 답합니다.</p>
		{:else if !kept.length}
			<p>곁에 둔 안내문이 없습니다. 모델은 모른다고 하지 않고 배울 때 가장 흔했던 <b class="num">{value}</b>{jo(value, '을')} 씁니다.</p>
		{:else if from && source}
			<p>모델은 {source.n}번 안내문에서 <b class="num">{value}</b>{jo(value, '을')} 옮겨 적었습니다. {#if good(ans.says) && good(bare.says)}안내문 없이도 맞혔지만, 가장 흔한 값이 마침 맞은 것입니다.{:else if good(ans.says)}같은 모델이 안내문 없이는 {guess}{jo(guess, '이라')}고 합니다.{:else if fixed}고쳐 놓은 값인 줄은 알지 못하고 출처까지 답니다.{:else if source.old}지난해 안내문이라 이제는 틀린 값인데도 출처까지 답니다.{:else if asked && source.place !== asked.place}{asked.place}{jo(asked.place, '이')} 아니라 {source.place}의 안내문입니다.{:else if good(ans.says) === false}물은 것과 다른 값입니다.{/if}</p>
		{:else}
			<p>붙여 준 글에서 옮겨 적을 값을 찾지 못하고 <b class="num">{value}</b>{jo(value, '을')} 지어냈습니다.{#if good(ans.says)}&nbsp;흔한 값이 마침 맞았습니다.{/if}{#if ans.source !== null}&nbsp;그래도 {ans.source}번을 출처로 달았습니다.{/if}</p>
		{/if}
		{#if run.count}
			<p>물음 {run.count}개를 물었습니다. {#if k}안내문 없이는 {boards[0].ok}개, 가까운 안내문 {k}장을 곁에 두면 <b class="num">{boards[1].ok}개</b>를 맞혔습니다.{:else}안내문 없이 맞힌 것은 <b class="num">{boards[0].ok}개</b>입니다.{/if}</p>
		{:else if !empty && want >= 0 && kept.length && !kept.includes(want)}
			<p>답이 적힌 {NOTES[want].n}번 ‘{heading(NOTES[want])}’ 안내문은 곁에 없습니다.</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p><b>찾기.</b> 물음과 안내문을 글자 한두 개짜리 조각으로 자르고, 드문 조각이 많이 겹칠수록 가깝다고 봅니다(<span class="nb">TF-IDF</span>). 가까운 것부터 정한 수만큼 고릅니다.</p>
		<p><b>붙이기.</b> 고른 안내문을 물음 앞에 그대로 붙입니다. 모델이 받는 것은 길어진 글 하나입니다.</p>
		<p><b>이어 쓰기.</b> 모델은 그 글의 다음 말을 한 조각씩 잇습니다. 가중치 {Math.round(lm.count / 1000) / 10}만 개짜리 작은 언어 모델이고, 지어낸 다른 마을들의 안내문과 물음으로 배웠습니다. 안내문 없이 묻는 글도 함께 배워서, 볼 글이 없으면 가장 흔했던 값을 씁니다. 안내문을 바꿔도 가중치는 그대로입니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\begin{aligned}P(\text{맞는 값}\mid\text{물음})&=\live{a}{0.12}\\[2pt]P(\text{맞는 값}\mid\hand{\text{안내문}},\,\text{물음})&=\model{\live{b}{0.97}}\end{aligned}`} live={{ a: chance[0], b: chance[1] }} say="물음만 보았을 때 맞는 값을 쓸 확률이, 안내문과 물음을 함께 보았을 때의 확률로 바뀐다">
			세로줄 오른쪽은 모델이 이미 읽은 글이고, <M t={itex`P`} say="피" />는 그때의 확률입니다. 같은 모델이라도 앞에 놓인 글이 달라지면 다음 말의 확률이 달라집니다. {#if real}지금 물음의 맞는 값은 {real}입니다.{:else}지금 물음은 맞는 값을 알 수 없어 비워 둡니다.{/if}
		</Formula>
		<Formula html={tex`\text{가까움}(q,d)=\sum_{t\,\in\,q\cap d} q_t\,d_t=\live{s}{0.61}`} live={{ s: fmt(near[0].score, 2) }} say="가까움은 물음과 안내문에 함께 나온 조각마다 두 점수를 곱해 모두 더한 것">
			<M t={itex`t`} say="티" />는 두 글에 함께 나온 글자 조각, <M t={itex`q_t`} say="큐 티" />와 <M t={itex`d_t`} say="디 티" />는 그 조각의 점수입니다. 드문 조각일수록 점수가 크고, 긴 글이 유리하지 않게 글마다 점수의 제곱을 모두 더하면 1이 되도록 맞춥니다. 지금 가장 가까운 것은 ‘{heading(NOTES[near[0].i])}’입니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<p class="gcap">답의 값 자리에 무엇을 쓸지, 모델이 매긴 확률</p>
		<div class="odds">
			<div><p>안내문 없이</p><Bars label="안내문 없이 물었을 때 값마다의 확률" items={cands.map((t) => ({ label: dress(bare, t), value: p(bare, t), tone: 'ink3' as const }))} max={1} f={(v) => pct(v)} labelWidth="5.2em" /></div>
			<div><p>안내문을 붙여</p><Bars label="안내문을 곁에 두고 물었을 때 값마다의 확률" items={cands.map((t) => ({ label: dress(ans, t), value: p(ans, t) }))} max={1} f={(v) => pct(v)} labelWidth="5.2em" /></div>
		</div>
		<Chart label="곁에 둔 안내문 수에 따른 맞힌 물음" series={[{ name: '답이 곁에 있는 물음', data: HITS.found, tone: 'ink3', dash: true }, { name: '맞힌 물음', data: HITS.right, tone: 'model' }]} x={[0, HITS.right.length - 1]} y={[0, 58]} height={210} xlabel="곁에 둔 안내문 수" ylabel="50개 가운데" fx={(v) => (Number.isInteger(v) ? String(v) : '')} vline={{ at: k, text: `지금 ${k}장` }} />
		<p class="gcap under">0장에서 맞힌 {HITS.right[0]}개는 흔한 값이 마침 맞은 것입니다. 답이 적힌 안내문이 들어오는 만큼 맞힌 물음도 늘어납니다. 답이 모두 곁에 있어도 {ASKS.length - HITS.right[6]}개는 틀립니다. 과학관 요금을 물은 것인데, ‘미술관과 같습니다’를 읽고 미술관 안내문으로 옮겨 가지 못합니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>곁에 둔 글이 맞는지는 모델이 따지지 않습니다. 안내문이 틀렸거나, 엉뚱한 것을 찾아 왔거나, 모델이 잘못 읽으면 출처까지 달린 틀린 답이 나옵니다. 답이 적힌 안내문을 일부러 빼고 그다음으로 가까운 3장을 붙이면, 물음 {ASKS.length}개 가운데 {HITS.cited}개에 다른 안내문이 출처로 달립니다.</p>
		<p>이 모델은 아주 작아서 이용 시간, 요금, 쉬는 날, 빌리는 기간을 묻는 말에만 답하고, ‘모릅니다’라고 답하는 글은 배우지 않았습니다. 값을 쓸 때 앞글의 어디를 볼지도 함께 배워서, 옮겨 온 자리가 보통 언어 모델보다 또렷하게 보입니다. 찾기는 글자가 겹치는 정도만 보므로 뜻이 같아도 낱말이 다르면 놓칩니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2020년 5월 패트릭 루이스 연구팀이 지식이 많이 필요한 질문에 언어 모델이 더 정확히 답하게 하려고 발표했습니다. 위키백과에서 관련 글을 찾아 온 뒤, 그 글을 보고 답을 쓰게 했습니다. 이 화면과 달리 찾기도 학습한 신경망이 맡았습니다. 이름 RAG는 찾아서(Retrieval) 보탠(Augmented) 글쓰기(Generation)의 머리글자입니다.</p>
	{/snippet}
</Sim>

<style>
	.ask { display: flex; align-items: center; gap: 10px; }
	.ask > :global(button) { flex: none; white-space: nowrap; }
	.ask label { flex: 1; display: flex; align-items: center; gap: 12px; min-width: 0; font-size: 15px; font-weight: 600; }
	input { flex: 1 1 200px; min-width: 0; height: 40px; padding: 0 12px; border: 1px solid var(--rule2); border-radius: 3px; background: var(--paper); font-size: 16px; font-weight: 500; }
	input:hover, input:focus { border-color: var(--hand); }
	.note { margin: 6px 0 0; font-size: 14px; line-height: 1.4; color: var(--ink2); }
	.note b { color: var(--ink); font-weight: 600; }
	.grid { position: relative; display: grid; grid-template-columns: minmax(0, 9fr) minmax(0, 11fr); grid-template-areas: 'bare held' 'list kept' 'b1 b2'; gap: 16px 36px; margin-top: 14px; }
	.cap { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 8px; margin: 0 0 4px; font-size: 15px; font-weight: 600; line-height: 1.4; }
	.cap small { font-size: 13px; font-weight: 400; color: var(--ink2); }
	.cap.small { justify-content: space-between; font-size: 14px; }
	.cap .num { font-weight: 500; color: var(--ink2); }
	.answer { padding-bottom: 12px; border-bottom: 1px solid var(--rule); }
	.says { margin: 0; font-size: 19px; line-height: 1.5; min-height: 1.5em; }
	.says b { padding: 0 2px; color: var(--model-ink); font-weight: 700; box-shadow: 0 2px 0 var(--model); }
	.mark { display: flex; gap: 12px; margin: 2px 0 0; font-size: 15px; line-height: 1.4; }
	/* 줄이 글자 위를 지나지 않게, 이 글자들은 종이색을 깔고 줄보다 앞에 둔다 */
	.mark, .kept .cap { position: relative; z-index: 1; width: fit-content; padding-right: 5px; background: var(--paper); }
	.src { color: var(--ink2); }
	.list { grid-area: list; }
	.list ul { list-style: none; margin: 0; padding: 0; }
	.list button { display: grid; grid-template-columns: 16px minmax(0, 1fr) 76px 2.2em; align-items: center; gap: 9px; width: 100%; height: 34px; padding: 0; border: 0; background: none; text-align: left; font-size: 15px; color: var(--ink2); cursor: pointer; }
	.list button[aria-pressed='true'] { color: var(--ink); font-weight: 600; }
	.list button:hover .name { text-decoration: underline; text-underline-offset: 0.2em; }
	.list .num { text-align: right; font-weight: 500; }
	.tick { width: 15px; height: 15px; border: 1.5px solid var(--ink3); border-radius: 2px; }
	[aria-pressed='true'] .tick { border-color: var(--hand); background: var(--hand); box-shadow: inset 0 0 0 2.5px var(--paper); }
	.lane { height: 8px; background: var(--rule); }
	.lane i { display: block; height: 100%; background: var(--model); transition: width 0.3s ease; }
	.kept { grid-area: kept; min-height: 268px; }
	/* 안내문을 여러 장 두면 줄이 그 위를 지난다. 글자가 줄보다 앞에 오게 한다 */
	.page { position: relative; z-index: 1; margin: 0 0 8px; padding: 3px 0 3px 12px; border-left: 2px solid var(--rule2); font-size: 16px; line-height: 1.7; }
	.page.used { border-left-color: var(--model); }
	.nb { white-space: nowrap; }
	.v { padding: 4px 2px; margin: -4px 0; border: 0; background: none; font: inherit; font-weight: 600; line-height: 1.3; color: inherit; cursor: pointer; text-decoration: underline dotted var(--hand) 2px; text-underline-offset: 0.22em; }
	.v:hover { color: var(--hand-ink); }
	.v.moved { color: var(--hand-ink); text-decoration-style: solid; }
	.v.seen { background: color-mix(in oklab, var(--model) 18%, transparent); }
	.no { font-size: 13px; color: var(--ink2); }
	.used .no { color: var(--model-ink); font-weight: 600; }
	.hint { margin: 0; font-size: 13px; color: var(--ink2); }
	.none { margin: 0; font-size: 15px; line-height: 1.6; color: var(--ink2); }
	.board { display: block; width: 100%; max-width: 348px; height: auto; }
	.wires { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; overflow: visible; }
	.wires path { fill: none; stroke: var(--model); stroke-width: 2; stroke-opacity: 0.6; }
	.gcap { margin: 0 0 6px; font-size: 14px; line-height: 1.6; color: var(--ink2); }
	.gcap.under { margin-top: 8px; }
	.odds { display: grid; gap: 10px; margin-bottom: 22px; }
	.odds p { margin: 0 0 2px; font-size: 14px; font-weight: 600; }
	@media (max-width: 640px) {
		.grid { grid-template-columns: minmax(0, 1fr); grid-template-areas: 'bare' 'held' 'kept' 'list' 'b1' 'b2'; gap: 12px; }
		.kept { min-height: 236px; }
		.page { line-height: 1.85; }
		.v { padding: 7px 5px; margin: -7px -3px; }
	}
</style>
