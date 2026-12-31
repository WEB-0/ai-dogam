<script lang="ts">
	import { Sim, Player, Toggle, Choice, Btn, Matrix, Formula, Runner, tex, int, josa } from '#kit';
	import { NOTES, VILLAGE_SOURCE, knit, pieces, turn, type Piece } from '../../worlds/lookup/village';
	import { lm } from '../../worlds/lookup/lm';
	import { Agent, TOOLS, day, judge, parts, real, short, wording, type Ask, type Line, type Tool } from './algo';
	import RATES from './rates.json';

	const FIRST: Ask = { kind: 'total', place: '수영장', a: 2, b: 3 };
	const SHOW: Ask[] = [FIRST, { kind: 'due', place: '도서관' }, { kind: 'total', place: '과학관', a: 2, b: 3 }, { kind: 'price', place: '영화관' }];

	let q = $state.raw<Ask>(FIRST), today = $state(3), on = $state<Record<Tool, boolean>>({ 찾기: true, 계산기: true, 달력: true }), max = $state(5);
	/** 독자가 바꿔치기한 도구의 결과. 몇 번째 되풀이인가 → 글 */
	let swap = $state.raw<Readonly<Record<number, string>>>({});
	/** 이 물음에서 써 본 도구의 짝 */
	let tried = $state.raw<string[]>([TOOLS.join(' ')]);

	/* 같은 물음을 같은 도구로 다시 풀 때는 앞의 결과를 쓴다 */
	const memo = new Map<string, Agent>();
	function solve(ask: Ask, tools: string, most: number, day: number, change: Readonly<Record<number, string>> = {}): Agent {
		const key = JSON.stringify([ask, tools, most, day, change]);
		if (!memo.has(key)) { if (memo.size > 60) memo.clear(); memo.set(key, new Agent(wording(ask), TOOLS.filter((t) => tools.includes(t)), most, change, day).run()); }
		return memo.get(key)!;
	}
	const key = $derived(TOOLS.filter((t) => on[t]).join(' ')), agent = $derived(solve(q, key, max, today, swap)), goal = $derived(real(q, today)), swapped = $derived(Object.keys(swap).length > 0);

	/* 모델이나 도구를 부른 차례. 한 단계가 한 번 부르기다 */
	interface Call { who: 'model' | 'tool' | 'stop'; turn: number; lines: Line[] }
	const calls = $derived.by(() => { const out: Call[] = []; for (const l of agent.log) { const who = l.kind === '결과' ? 'tool' : l.kind === '멈춤' ? 'stop' : 'model', last = out.at(-1); if (who === 'model' && last?.who === who && last.turn === l.turn) last.lines.push(l); else out.push({ who, turn: l.turn, lines: [l] }); } return out; });
	const run = new Runner({ rate: 0.8, step: () => run.count + 1 < calls.length });
	const seen = $derived(run.count || calls.length), whole = $derived(seen >= calls.length), cur = $derived(calls[seen - 1]), live = $derived(run.count > 0 && !whole ? cur : null);
	const past = $derived(calls.slice(0, seen)), asked = $derived(past.filter((c) => c.who === 'model').length);
	const used = (t: Tool) => past.filter((c) => c.who === 'tool' && c.lines[0].tool === t).length;
	const ok = $derived(judge(q, agent.answer, today)), stopped = $derived(calls.at(-1)?.who === 'stop');

	/* 도구를 달리해 물은 결과. 써 본 것만 채운다 */
	const base = [TOOLS.join(' '), ...TOOLS.map((t) => TOOLS.filter((u) => u !== t).join(' '))];
	const nameOf = (k: string) => { const off = TOOLS.filter((t) => !k.includes(t)); return off.length === 3 ? '모두 끔' : off.length ? `${off.join('·')} 끔` : '모두 켬'; };
	const table = $derived([...base, ...tried.filter((k) => !base.includes(k))].slice(0, 5).map((k) => { const a = tried.includes(k) ? solve(q, k, max, today) : null; return { k, name: nameOf(k), says: a && short(a.answer), ok: a && judge(q, a.answer, today) }; }));

	function fresh() { run.reset(); swap = {}; }
	function touch() { fresh(); tried = [...new Set([...tried, key])]; }
	function ask(next: Ask) { fresh(); q = next; tried = [key]; }
	function other() { const i = SHOW.findIndex((s) => s.kind === q.kind && s.place === q.place); ask(SHOW[(i + 1) % SHOW.length]); }
	function use(k: string) { for (const t of TOOLS) on[t] = k.includes(t); touch(); }
	function set(next: Ask, o: { off?: Tool; max?: number; swap?: Record<number, string> } = {}) { for (const t of TOOLS) on[t] = t !== o.off; max = o.max ?? 5; today = 3; ask(next); swap = o.swap ?? {}; }

	/* 도구의 결과에서 누르면 바뀌는 값 */
	const bits = (l: Line, text = l.text): Piece[] => (l.tool === '계산기' && /\d/.test(text) ? [{ text, kind: 'won' }] : pieces(text));
	function edit(l: Line, i: number) { const b = bits(l); b[i] = { ...b[i], text: turn(b[i]) }; run.reset(); swap = { ...Object.fromEntries(Object.entries(swap).filter(([t]) => Number(t) < l.turn)), [l.turn]: b.map((p) => p.text).join('') }; }

	const jo = (w: string, j: Parameters<typeof josa>[1]) => josa(w, j).slice(w.length);
	const off = $derived(TOOLS.filter((t) => !on[t])), sizes = $derived(agent.sizes), calc = $derived(calls.find((c) => c.who === 'tool' && c.lines[0].tool === '계산기')?.lines[0].text);
	const need = $derived(({ total: '계산기', due: '달력', open: '달력', price: '찾기' } as const)[q.kind]);
</script>

<Sim
	legend={[{ tone: 'model', text: '모델이 이어 쓴 줄', mark: 'line' }, { tone: 'ink3', text: '도구가 돌려준 줄', mark: 'line' }, { tone: 'hand', text: '누르면 바뀌는 곳', mark: 'dash' }]}
	predict={{
		ask: '계산기를 꺼도 찾기는 켜 둡니다. 요금을 알아낸 모델은 합을 어떻게 할까요?',
		options: ['계산기가 없어 답할 수 없다고 한다', '스스로 셈해서 맞힌다', '비슷해 보이는 값을 적는다'],
		answer: 2,
		because: '이 모델은 셈하는 법이 아니라 다음에 올 만한 글자를 배웠습니다. 요금이 얼마쯤이면 합도 얼마쯤이라는 감은 배웠지만 정확한 값은 나오지 않습니다.',
		check: '조작부에서 계산기를 끄고 마지막 줄을 보세요.'
	}}
	change={{ from: 'rag', text: '한 번 찾은 글로 바로 답하지 않습니다. 결과를 읽고 다음에 할 일을 다시 정합니다.' }}
	tries={[
		{ title: '두 번 찾아야 하는 물음', look: '과학관 안내문에는 ‘미술관과 같습니다’라고만 적혀 있습니다. 모델은 결과를 읽고 찾을 곳을 미술관으로 바꿉니다. 모델을 4번 불러 22,500원을 냅니다.', run: () => set({ kind: 'total', place: '과학관', a: 2, b: 3 }) },
		{ title: '도구가 엉뚱한 값을 돌려주면', look: '찾기가 돌려준 어른 요금 4,500원을 9,500원으로 바꿔 놓았습니다. 모델은 그대로 계산기에 넣고 27,100원이라고 답합니다.', run: () => set(FIRST, { swap: { 1: NOTES.find((n) => n.place === '수영장' && n.topic === '요금')!.text.replace('4,500', '9,500') } }) },
		{ title: '서로 미루는 안내문', look: '천문대 안내문은 식물원을, 식물원 안내문은 천문대를 보라고 합니다. 모델은 두 곳을 번갈아 찾기만 하고, 5번을 채운 프로그램이 멈춥니다.', run: () => set({ kind: 'price', place: '천문대' }) },
		{ title: '도구가 다 맞아도 틀리는 물음', look: '찾기는 쉬는 날이 월요일이라고, 달력은 그날이 월요일이라고 바르게 알려 줍니다. 모델은 두 요일을 나란히 적어 놓고도 문을 연다고 답합니다. 두 요일을 견주는 일은 도구가 아니라 모델이 했습니다.', run: () => set({ kind: 'open', place: '미술관', d: 18 }) }
	]}
	data="{VILLAGE_SOURCE}. 달력은 2026년 것입니다."
	pre="모델의 가중치(지어낸 풀이 기록으로 미리 배움), 식 옆의 표, ‘여기까지만 된다’의 숫자"
>
	{#snippet intro()}
		<p>물음 하나에 답하려면 요금을 찾고, 곱하고, 더해야 합니다. 다음 말을 잇는 모델에게 도구 이름을 알려 주고, 모델이 적은 대로 프로그램이 도구를 불러 결과를 돌려줍니다.</p>
	{/snippet}

	{#snippet stage()}
		<div class="ask">
			<p class="q">{#each knit(parts(q, today), (p) => !!p.to) as p, i (i)}{#if p.to}<span class="nb"><button type="button" class="v" aria-label="{p.text} 바꾸기" onclick={() => ask(p.to!)}>{p.text}</button>{p.tail}</span>{:else}{p.text}{/if}{/each}</p>
			<Btn onclick={other}>다른 물음</Btn>
		</div>
		<p class="note">물음과 함께 모델에게 알려 주는 것: 오늘은 5월 <span class="nb"><button type="button" class="v" aria-label="{today} 다음 날로 바꾸기" onclick={() => { today = (today % 28) + 1; ask(q); }}>{today}</button>일</span> {day(today).split(' ')[2]}, 쓸 수 있는 도구는 {key ? key.split(' ').join(', ') : '없음'}</p>

		<div class="two">
			<ol class="trace" aria-label="지금까지 쌓인 글">
				{#each calls as c, i (i)}
					<li class={[c.who, { hidden: i >= seen, cur: live === c }]} aria-hidden={i >= seen}>
						{#each c.lines as l, j (j)}
							<div class={{ row: true, final: l.kind === '답' }}>
								<span class="k">{l.kind}</span>
								<span class="t">{#if l.kind === '결과' && l.tool}{const b = $derived(bits(l)), o = $derived(bits(l, l.raw))}{#each knit(b, (p) => !!p.kind) as p, n (n)}{#if p.kind}<span class="nb"><button type="button" class={{ v: true, moved: o[n].text !== p.text }} aria-label="{p.text} 바꾸기" onclick={() => edit(l, n)}>{p.text}</button>{p.tail}</span>{:else}{p.text}{/if}{/each}{#if l.note !== undefined}&nbsp;<small>{NOTES[l.note].n}번 안내문</small>{/if}{:else if l.kind === '행동'}<b>{l.text.split(' ')[0]}</b>{l.text.slice(l.text.indexOf(' '))}{:else}{l.text}{/if}{#if l.kind === '답' && ok !== null}<b class={['verdict', ok ? 'k-good' : 'k-err']}>{ok ? '맞음' : `틀림 (${q.kind === 'open' ? (goal === '네' ? '문을 여는 날' : '쉬는 날') : goal})`}</b>{/if}</span>
							</div>
						{/each}
					</li>
				{/each}
			</ol>

			<div class="side">
				<svg class="loop" viewBox="0 0 270 206" role="img" aria-label="프로그램이 모델을 {asked}번 불렀고, 도구를 찾기 {used('찾기')}번, 계산기 {used('계산기')}번, 달력 {used('달력')}번 불렀다">
					<g class={{ box: true, blue: true, act: live?.who === 'model' }}><rect x="75" y="1" width="120" height="42" /><text x="135" y="19">모델</text><text class="s" x="135" y="36">{asked}번 부름</text></g>
					<g class={{ wire: true, act: live?.who === 'model' }}><path d="M118 84V49m-4.500 6.500l4.500-7 4.500 7" /><path d="M152 43v35m-4.500-6.500l4.500 7 4.500-7" /><text class="s" x="110" y="67" text-anchor="end">지금까지의 글</text><text class="s" x="160" y="67" text-anchor="start">생각과 행동</text></g>
					<g class={{ box: true, act: live?.who === 'stop', red: stopped && whole }}><rect x="55" y="84" width="160" height="42" /><text x="135" y="102">프로그램</text><text class="s" x="135" y="119">되풀이 {past.at(-1)?.turn ?? 0} / {max}번</text></g>
					{#each TOOLS as t, i (t)}
						{const x = $derived(42 + i * 93), act = $derived(live?.who === 'tool' && live.lines[0].tool === t)}
						<g class={{ wire: true, act, cut: !on[t] }}><path d="M{135 + (i - 1) * 46} 126L{x} 163" /></g>
						<g class={{ box: true, act, cut: !on[t] }}><rect x={x - 41} y="163" width="82" height="42" /><text {x} y="181">{t}</text><text class="s" {x} y="198">{on[t] ? `${used(t)}번` : '꺼짐'}</text></g>
					{/each}
				</svg>
				<p class="cap">도구를 달리해 물으면{#if swapped}<small>값을 바꾸기 전</small>{/if}</p>
				<ul class="table">
					{#each table as r (r.k)}
						<li><button type="button" aria-pressed={r.k === key} onclick={() => use(r.k)}><span>{r.name}</span>{#if r.says}<b class="num">{r.says}</b><span class={r.ok === null ? '' : r.ok ? 'k-good' : 'k-err'}>{r.ok === null ? '' : r.ok ? '맞음' : '틀림'}</span>{:else}<span class="blank">아직 안 물음</span>{/if}</button></li>
					{/each}
				</ul>
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} step="한 번 부르기" />
		<div class="tools" role="group" aria-label="모델이 쓸 수 있는 도구"><span>모델이 쓸 수 있는 도구</span>{#each TOOLS as t (t)}<Toggle label={t} bind:checked={on[t]} onchange={touch} />{/each}</div>
		<Choice label="되풀이할 횟수" bind:value={max} options={[{ value: 2, label: '2번' }, { value: 3, label: '3번' }, { value: 5, label: '5번' }]} onchange={fresh} />
	{/snippet}

	{#snippet now()}
		{#if live?.who === 'model'}
			<p>{live.turn}번째 되풀이입니다. 프로그램이 지금까지의 글을 통째로 건네자 모델이 뒤를 이어 썼습니다. 모델이 한 일은 글을 쓴 것뿐입니다.</p>
		{:else if live}
			<p>프로그램이 ‘행동’ 줄을 읽고 <b>{live.lines[0].tool ?? '없는 도구'}</b>{jo(live.lines[0].tool ?? '도구', '을')} 불렀습니다. 돌려받은 글을 뒤에 붙이고 모델을 다시 부릅니다.</p>
		{:else if stopped}
			<p>{#if goal === null}두 안내문이 서로를 가리켜 같은 일을 되풀이했습니다.{:else}답이 나오기 전에 횟수가 다했습니다.{/if} 프로그램이 정해 둔 <b class="num">{max}번</b>을 채우고 멈췄습니다. 모델이 스스로 그만둔 것은 아닙니다.</p>
		{:else if swapped}
			<p>도구가 돌려준 값을 바꿔 놓았습니다. 모델은 의심하지 않고 그 값으로 이어 써서 {ok ? '같은 답을 냈습니다.' : '틀린 답을 냈습니다.'}{#if calc}&nbsp;계산기는 받은 대로 <b class="num">{calc}</b>{jo(calc, '을')} 돌려주었습니다.{/if}</p>
		{:else}
			<p>프로그램이 모델을 <b class="num">{asked}번</b>, 도구를 <b class="num">{past.filter((c) => c.who === 'tool').length}번</b> 불렀습니다. {#if off.includes('찾기')}찾기가 없으니 모델은 {q.kind === 'due' ? '기간' : q.kind === 'open' ? '쉬는 날' : '요금'}을 배울 때 흔했던 값으로 지어냈습니다.{#if ok}&nbsp;그 값이 이번에는 마침 맞았습니다.{/if}{:else if off.includes(need)}{need}{jo(need, '이')} 없으니 모델이 {q.kind === 'total' ? '합을 어림해' : q.kind === 'due' ? '날짜를 짐작해' : '요일을 짐작해'} 적었습니다.{#if ok}&nbsp;이번에는 마침 맞았습니다.{/if}{:else if ok === false}도구가 돌려준 값은 모두 맞습니다. {q.kind === 'open' ? '두 요일이 같은지 견주는' : '그 값을 읽는'} 마지막 판단을 모델이 틀렸습니다.{:else if q.kind === 'total' && calc}요금은 안내문에서, {calc}{jo(calc, '은')} 계산기에서 왔습니다.{:else}답에 든 값은 모두 도구가 돌려준 줄에서 왔습니다.{/if}</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>프로그램이 물음을 건네면 모델은 뒤를 이어 <b>생각</b>과 <b>행동</b>을 적습니다. ‘찾기 [ 수영장 요금 ]’처럼 도구 이름과 넣을 말을 적는 것이 행동입니다. 글일 뿐이라 그것만으로는 아무 일도 일어나지 않습니다.</p>
		<p>프로그램은 이 줄을 읽어 진짜 도구를 부르고, 돌려받은 <b>결과</b>를 글 뒤에 붙여 모델을 다시 부릅니다. 모델이 ‘답’을 적거나 정해 둔 횟수를 채우면 끝납니다.</p>
		<p>모델은 RAG 편과 같은 것으로, 지어낸 마을의 풀이 기록을 보고 이렇게 쓰는 법을 배웠습니다. 찾기와 계산기와 달력은 정해 둔 규칙대로 움직이는 보통 프로그램입니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\text{글}_{n+1}=\text{글}_n+\model{(\text{생각},\,\text{행동})_n}+\text{결과}_n`} say="다음 글은 지금 글 뒤에 모델이 쓴 생각과 행동, 도구가 돌려준 결과를 붙인 것">
			더하기는 뒤에 이어 붙인다는 뜻입니다. 고리가 하는 일은 이것이 전부입니다.
		</Formula>
		{#if sizes.length > 2}
			<Formula html={tex`\live{a}{26}+\model{\live{b}{17}}+\live{c}{22}=\live{d}{65}`} live={{ a: int(sizes[0]), b: int(sizes[1] - sizes[0]), c: int(sizes[2] - sizes[1]), d: int(sizes[2]) }} say="처음 글의 조각 수에 모델이 쓴 조각과 도구가 돌려준 조각을 더한 값">
				지금 물음에서 첫 번째 되풀이의 글 길이입니다. 낱말이나 조사 하나를 한 조각으로 셉니다. 두 번째에는 모델이 {sizes[2]}조각을 보고 이어 쓰고, 끝날 때는 {sizes.at(-1)}조각이 됩니다. 되풀이할수록 읽을 글이 길어져 시간이 더 듭니다.
			</Formula>
		{/if}
	{/snippet}

	{#snippet graph()}
		<p class="gcap">도구를 껐을 때 맞힌 물음의 비율(%). 물음 {RATES.counts.reduce((a, b) => a + b, 0)}개</p>
		<Matrix label="쓸 수 있는 도구와 물음의 갈래마다 맞힌 비율" data={RATES.data} rows={RATES.rows} cols={RATES.cols} rowTitle="도구" colTitle="물음" max={100} digits={0} />
		<p class="gcap under">어른 요금만 물으면 찾기로 충분합니다. ‘모두 얼마’는 찾기와 계산기가, ‘돌려줄 날’은 찾기와 달력이 있어야 맞힙니다. 찾기를 꺼도 맞힌 {RATES.data[1][0]}%는 박물관입니다. 요금이 마침 배울 때 가장 흔했던 값과 같습니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>도구가 틀린 값을 주어도 모델은 알아채지 못합니다. 도구가 맞는 값을 주어도 마지막 판단은 모델이 합니다. 이 모델은 두 요일을 견주는 데 서툴러서, 도구를 모두 켜도 ‘그날 문을 여나요?’ {RATES.open[0]}개 가운데 {RATES.open[1]}개를 틀립니다. 보내기나 지우기처럼 되돌릴 수 없는 도구를 쥐여 줄 때는 사람이 확인하는 단계를 넣어야 합니다.</p>
		<p>이 모델은 가중치 {Math.round(lm.count / 1000) / 10}만 개짜리 아주 작은 언어 모델이라, 배운 것과 비슷한 꼴의 물음에만 답합니다. 원래 논문은 이미 배운 큰 모델에게 풀이 보기 몇 편만 보여 주고 이렇게 쓰게 했습니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2022년 10월 프린스턴대학교와 구글의 야오 연구팀이 발표했습니다. 생각만 이어 가면 틀린 내용을 지어내기 쉬운 문제를 줄이려고, 생각과 행동을 번갈아 하며 위키백과 같은 바깥 정보를 찾아보게 했습니다. 이름 ReAct는 추론(Reasoning)과 행동(Acting)을 합친 말입니다.</p>
	{/snippet}
</Sim>

<style>
	.ask { display: flex; align-items: center; justify-content: space-between; gap: 14px; }
	.ask > :global(button) { flex: none; white-space: nowrap; }
	.q { margin: 0; font-size: 20px; font-weight: 600; line-height: 1.5; }
	.note { margin: 2px 0 0; font-size: 14px; line-height: 1.5; color: var(--ink2); }
	.nb { white-space: nowrap; }
	.v { padding: 4px 2px; margin: -4px 0; border: 0; background: none; font: inherit; font-weight: 600; line-height: 1.3; color: inherit; cursor: pointer; text-decoration: underline dotted var(--hand) 2px; text-underline-offset: 0.22em; }
	.v:hover { color: var(--hand-ink); }
	.v.moved { color: var(--hand-ink); text-decoration-style: solid; }
	.two { display: grid; grid-template-columns: minmax(0, 1fr) 270px; gap: 32px; margin-top: 14px; }
	.trace { list-style: none; margin: 0; padding: 0; min-height: 350px; font-size: 16px; line-height: 1.5; }
	.trace li { padding: 4px 0 4px 12px; border-left: 3px solid var(--model); }
	.trace li.tool { border-left-color: var(--ink3); background: var(--panel, color-mix(in oklab, var(--ink) 4%, transparent)); }
	.trace li.stop { border-left-color: var(--err); }
	.trace li.cur { box-shadow: 0 0 0 1px var(--rule2); }
	.hidden { visibility: hidden; }
	.row { display: grid; grid-template-columns: 40px minmax(0, 1fr); gap: 8px; padding: 1px 0; }
	.k { font-size: 14px; line-height: 1.75; font-weight: 600; color: var(--model-ink); }
	.tool .k { color: var(--ink2); }
	.stop .k { color: var(--err-ink); }
	.t small { font-size: 13px; color: var(--ink2); }
	.final .t { font-size: 18px; font-weight: 600; }
	.verdict { margin-left: 10px; font-size: 15px; white-space: nowrap; }
	.tools { display: flex; flex-wrap: wrap; align-items: center; gap: 0 20px; }
	.tools > span { flex-basis: 100%; font-size: 15px; font-weight: 550; line-height: 1.4; }
	.loop { display: block; width: 100%; max-width: 300px; height: auto; margin: 0 auto; overflow: visible; }
	.box rect { fill: var(--paper); stroke: var(--ink3); stroke-width: 1.5; }
	.box text { font-size: 15px; font-weight: 600; text-anchor: middle; fill: var(--ink); }
	.loop text.s { font-size: 13px; font-weight: 400; fill: var(--ink2); }
	.box.blue rect { stroke: var(--model); }
	.box.act rect { stroke-width: 3; fill: color-mix(in oklab, var(--ink) 9%, var(--paper)); }
	.box.blue.act rect { fill: color-mix(in oklab, var(--model) 16%, var(--paper)); }
	.box.red rect { stroke: var(--err); stroke-width: 2.5; }
	.box.cut rect { stroke-dasharray: 4 4; }
	.box.cut text { fill: var(--ink3); font-weight: 400; }
	.wire path { fill: none; stroke: var(--ink3); stroke-width: 1.5; }
	.wire.act path { stroke: var(--ink); stroke-width: 2.5; }
	.wire.cut path { stroke-dasharray: 3 5; }
	.cap { margin: 16px 0 4px; font-size: 15px; font-weight: 600; }
	.cap small { margin-left: 8px; font-size: 13px; font-weight: 400; color: var(--ink2); }
	.table { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--rule); }
	.table button { display: grid; grid-template-columns: 7.3em minmax(0, 1fr) 2.2em; align-items: center; gap: 6px; width: 100%; height: 36px; padding: 0 6px; border: 0; border-bottom: 1px solid var(--rule); background: none; font-size: 15px; text-align: left; color: var(--ink); cursor: pointer; }
	.table button:hover { background: color-mix(in oklab, var(--ink) 4%, transparent); }
	.table button[aria-pressed='true'] { box-shadow: inset 3px 0 0 var(--hand); font-weight: 600; }
	.table b { text-align: right; font-weight: 600; }
	.blank { grid-column: 2 / -1; text-align: right; font-weight: 400; color: var(--ink3); }
	.gcap { margin: 0 0 8px; font-size: 14px; line-height: 1.5; color: var(--ink2); }
	.gcap.under { margin-top: 10px; }
	@media (max-width: 640px) {
		.q { font-size: 18px; line-height: 1.7; }
		.v { padding: 7px 5px; margin: -7px -3px; }
		.note .v { padding: 9px 6px; margin: -9px -4px; }
		.two { grid-template-columns: minmax(0, 1fr); gap: 20px; }
		.trace { min-height: 0; }
	}
</style>
