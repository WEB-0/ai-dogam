<script lang="ts">
	import { Sim, Player, Slider, Chart, Formula, M, Runner, tex, itex, fmt, int, pct, josa } from '#kit';
	import { STORY_SOURCE } from '../../worlds/story/corpus';
	import { BOS, EOS, UNK, glued, idOf, piece, tokenize } from '../../worlds/story/tokens';
	import Passage from '../../worlds/counts/Passage.svelte';
	import { LEAST } from './algo';
	import { KEPT, LEARNED, ROOM, grams as g, pen } from './pile';
	import { BAR, COPY, EXAM, FOUR, NEW } from './measured';

	/** 처음 펼쳐 둘 글의 시작과 씨앗, 표에 보일 줄의 수 */
	const HOME = '예은이는 딸기를', SEED = 1986, ROWS = 10;
	const DIGITS = ['한', '두', '세', '네'];

	let ask = $state(HOME), n = $state(3);
	/* 조사나 마침표를 띄어 적으면(딸기 를) 배운 글의 그 조사로 친다. 그냥 두면 ‘를’이 나온 적 없는 낱말이 된다 */
	const start = $derived(tokenize(ask.replace(/[^\p{L}\p{N}.\s]/gu, ' ')).map((t) => (t.id === UNK && idOf(t.text, true) >= 0 ? { ...t, id: idOf(t.text, true) } : t))), given = $derived(start.length + 1);
	const first = () => [BOS, ...start.map((t) => t.id)];

	let seed = SEED, hold = pen(SEED, 3);
	/* 쓰고 있는 글. 0번은 글의 첫머리를 나타내는 표시라 화면에 보이지 않는다 */
	let ids = $state.raw<number[]>(g.write(first(), 3, hold, first().length + ROOM)), hand = $state.raw<number[]>([]);
	/** 무엇을 셌는지 보일 자리. 비어 있으면 글의 끝을 따라간다 */
	let at = $state<number | null>(first().length);
	const full = $derived(ids[ids.length - 1] === EOS || ids.length >= given + ROOM);

	function blank(s: number) { seed = s; hold = pen(s, n); ids = first(); hand = []; at = null; }
	/** 시작하는 말 다음부터 끝까지 새로 쓴다 */
	function rewrite(s = seed) { run.pause(); run.count = 0; run.done = false; blank(s); ids = g.write(ids, n, hold, given + ROOM); at = given; }
	const run = new Runner({
		rate: 3,
		step() {
			if (full) { blank(seed + 1); run.rate = 3; }
			ids = [...ids, g.draw(ids, n, hold)]; at = null;
			if (ids.length >= given + 6) run.rate = 7; // 처음 몇 낱말은 천천히 보인다
			if (!full) return;
			queueMicrotask(() => { run.count = 0; run.done = false; }); // 다 쓰면 바로 새로 쓸 수 있게 둔다
			return false;
		},
		reset() { blank(seed + 1); run.rate = 3; }
	});
	function set(o: { ask?: string; n: number; seed: number; at: number }) { ask = o.ask ?? HOME; n = o.n; rewrite(o.seed); at = o.at; }

	const pos = $derived(at !== null && at < ids.length ? at : ids[ids.length - 1] === EOS ? ids.length - 1 : ids.length);
	const drawn = $derived(pos < ids.length ? ids[pos] : -1);
	const look = $derived(g.look(ids.slice(0, pos), n)), counts = $derived(g.tally(look.places)), total = $derived(look.places.length);
	const spans = $derived(g.copied(ids, given));
	/** 고른 자리가 든 구간. 글의 끝에서는 거기까지 이어진 구간 */
	const span = $derived(spans.find((s) => pos >= s.a && (pos < s.b || (pos === s.b && (drawn < 0 || drawn === EOS)))));

	/** 표의 줄. 열 곳까지는 모두 보이고, 넘으면 많이 온 낱말부터 한 곳씩 보인다 */
	const rows = $derived.by(() => {
		const all = total <= ROWS, own = counts.find((c) => c.id === drawn);
		const list = all || !own || counts.indexOf(own) < ROWS ? counts.slice(0, ROWS) : [...counts.slice(0, ROWS - 1), own];
		return list.flatMap((c) => { const p = look.places.filter((q) => g.flat[q] === c.id); return (all ? p : p.slice(0, 1)).map((q, k) => ({ q, id: c.id, n: c.n, head: !k, ...around(q, look.used) })); });
	});
	/** 배운 글 flat 의 [a, b) 를 글로 잇는다 */
	const join = (a: number, b: number) => { let s = ''; for (let i = a; i < b; i++) if (g.flat[i] !== BOS && g.flat[i] !== EOS) s += (s && !glued(g.flat[i]) ? ' ' : '') + piece(g.flat[i]); return s; };
	const gap = (i: number) => (g.flat[i] !== EOS && !glued(g.flat[i]) ? ' ' : '');
	function around(q: number, used: number) {
		const d = g.doc[q], head = g.head[d], end = g.head[d + 1] ?? g.flat.length, a = q - used, b = Math.max(head, a - 12);
		return { doc: d + 1, left: join(b, a) + (a > head + 1 ? gap(used ? a : q) : ''), top: used > 0 && a === head, seen: join(a, q), right: q + 1 < end ? gap(q + 1) + join(q + 1, Math.min(end, q + 10)) : '' };
	}

	/* 화면에 쓸 글자. 시작하는 말은 적은 그대로 보인다 */
	const name = (id: number) => (id === EOS ? '끝' : piece(id));
	const word = (i: number) => (i < given ? start[i - 1] : { text: name(ids[i]), glue: glued(ids[i]) });
	const say = (a: number, b: number) => { let s = ''; for (let i = Math.max(1, a); i < b; i++) { const w = word(i); s += (s && !w.glue ? ' ' : '') + w.text; } return s; };
	type Josa = Parameters<typeof josa>[1];
	const jo = (w: string, j: Josa) => josa(w, j).slice(w.length);
	const call = (id: number, j: Josa) => { const w = id === EOS ? '글의 끝' : piece(id) === '.' ? '마침표' : piece(id); return id === EOS || w === '마침표' ? josa(w, j) : `‘${w}’${jo(w, j)}`; };
	const share = (v: number) => pct(v, v < 0.0995 ? 1 : 0);

	/** 실제로 센 앞말과, 보려고 했던 앞말 */
	const phrase = $derived(say(pos - look.used, pos)), wide = $derived(say(pos - look.want, pos));
	/** 앞말을 줄인 까닭. 글의 첫머리까지 보려던 앞말이면 첫머리에 그 말이 온 적이 없는 것이다 */
	const lost = $derived.by(() => { const last = say(pos - 1, pos); return !look.used ? `배운 글에 ‘${last}’${jo(last, '이')} 나온 적이 없어 앞말을 모두 버렸습니다` : `${look.want < pos ? '배운 글에' : '글 첫머리에'} ‘${wide}’${jo(wide, '이')} 나온 적이 없어 앞말을 줄였습니다`; });
	const where = $derived(!look.used ? '배운 글 전체' : look.used < pos ? `‘${phrase}’ 다음 자리` : look.used === 1 ? '글의 첫머리' : `글 첫머리의 ‘${phrase}’ 다음 자리`);

	/* 구간마다 글 번호를 적을 자리. 조사나 마침표 밑은 좁아서, 두 글자가 넘는 덩어리가 시작하는 데에 적는다 */
	const tags = $derived(new Map(spans.map((s) => { let i = s.a; while (i < s.b - 1 && (word(i).glue || say(i, i + 1).length + (word(i + 1).glue ? 1 : 0) < 2)) i++; return [s, i]; })));
	type Kind = 'hand' | 'old' | 'fresh' | 'end';
	const items = $derived(ids.slice(1).map((id, k) => {
		const i = k + 1, s = spans.find((x) => i >= x.a && i < x.b), w = word(i);
		const kind: Kind = id === EOS ? 'end' : i < given || hand.includes(i) ? 'hand' : s ? 'old' : 'fresh';
		return { text: w.text, glue: w.glue, kind, span: s, over: i >= pos || i < pos - look.want ? 0 : i >= pos - look.used ? 1 : 2 };
	}).map((w, k, all) => {
		const next = all[k + 1], same = !!next && next.kind === w.kind && next.span === w.span, open = !!next && !next.glue;
		return { ...w, run: !same ? 0 : open ? 0.32 : 0.06, tie: same && open, bond: open && w.over > 0 && next.over === w.over, tag: w.span && tags.get(w.span) === k + 1 ? w.span.doc + 1 : 0 };
	}));

	/** 낱말의 바탕색. 같은 색이 이어지면 띄어쓰기까지 칠한다 (마침표는 좁아서 반씩 두 번 민다) */
	const wash = (w: (typeof items)[number], k: number) => {
		if (w.kind === 'end') return 'color:var(--ink3)';
		if (k + 1 === pos) return undefined;
		const c = `var(--k-${w.kind})`;
		return `background:${c};border-radius:0${w.run ? `;box-shadow:${w.run / 2}em 0 0 ${c},${w.run}em 0 0 ${c}` : ''}`;
	};

	/** 고른 자리의 구간이 나온 배운 글. 자리가 남으면 바로 옆 구간의 글도 함께 보인다. 쓴 글과 똑같은 데와 지금 자리를 나누어 둔다 */
	const sources = $derived.by(() => {
		if (!span || rows.length > 5) return [];
		const k = spans.indexOf(span), near = rows.length > 3 ? undefined : [spans[k - 1], spans[k + 1]].find((s) => s && s.doc !== span.doc);
		return spans.filter((s) => s === span || s === near).map((s) => {
			const parts: { kind: '' | 'old' | 'here'; text: string }[] = [], end = g.head[s.doc + 1] ?? g.flat.length, here = s === span ? s.at + pos - s.from : -1;
			for (let q = g.head[s.doc] + 1; q < end - 1; q++) {
				const kind = q === here ? 'here' : q >= s.at && q < s.at + s.long ? 'old' : '', last = parts[parts.length - 1], sp = last ? gap(q) : '';
				if (last && last.kind === kind) last.text += sp + piece(g.flat[q]);
				else if (last && last.kind !== 'here') { last.text += sp; parts.push({ kind, text: piece(g.flat[q]) }); }
				else { if (sp) parts.push({ kind, text: sp }); parts.push({ kind, text: piece(g.flat[q]) }); }
			}
			return { doc: s.doc + 1, plot: LEARNED[s.doc].plot, long: s.long, here: s === span, parts };
		});
	});

	const made = $derived(ids.length - given - (ids[ids.length - 1] === EOS ? 1 : 0)), old = $derived(spans.reduce((s, x) => s + x.b - x.a, 0));
	const pasted = $derived(new Set(spans.map((x) => x.doc)).size);
	const longest = $derived(spans.reduce((b, x) => (x.long > b.long ? x : b), spans[0]));
	const picked = $derived(counts.find((c) => c.id === drawn) ?? counts[0]);
	const verdict = $derived.by(() => {
		const c = picked, p = `${int(c.n)}곳, ${share(c.n / total)}`;
		if (counts.length === 1) return total === 1 ? `거기 온 ${call(c.id, '을')} 쓸 수밖에 없습니다.` : `모두 ${call(c.id, '이')} 온 자리라 다른 낱말은 나올 수 없습니다.`;
		if (drawn < 0) return `가장 많이 온 것은 ${call(c.id, '으로')} ${p}입니다.`;
		return hand.includes(pos) ? `직접 고른 ${call(c.id, '은')} ${p}입니다.` : `그 가운데 ${int(c.n)}곳에 온 ${call(c.id, '이')} ${share(c.n / total)}의 확률로 뽑혔습니다.`;
	});

	function choose(id: number) {
		const whole = full, here = pos;
		run.pause(); run.count = 0; run.done = false;
		hand = [...hand.filter((h) => h < here), here];
		ids = whole ? g.write([...ids.slice(0, here), id], n, hold, given + ROOM) : [...ids.slice(0, here), id];
		at = whole ? here : null;
	}

	const line = (a: readonly number[], b: (i: number) => number) => a.map((v, i) => [i + 1, (v / b(i)) * 100] as const);
	const HITS = line(EXAM.hit, () => EXAM.all), OLDS = line(COPY.old, (i) => COPY.made[i]);
	const per = (v: number) => `${Math.round(v)}%`;
</script>

<Sim
	legend={[{ tone: 'hand', text: '센 앞말', mark: 'line' }, { tone: 'hand', text: '고른 낱말', mark: 'ring' }, { tone: 'hand', text: '직접 준 말', mark: 'area' }, { tone: 'model', text: '새로 이은 말', mark: 'area' }, { tone: 'ink3', text: `배운 글과 ${LEAST}낱말 이상 똑같은 구간`, mark: 'area' }]}
	predict={{
		ask: `앞의 네 낱말을 보고 쓰면 글이 아주 매끄러워집니다. 그 글에서 배운 글과 ${LEAST}낱말 이상 똑같이 이어지는 부분은 얼마나 될까요?`,
		options: ['거의 없다', '절반쯤', '거의 전부'],
		answer: 2,
		because: `네 낱말까지 똑같은 자리는 배운 글에 몇 곳 없습니다. 열 번에 여덟 번은 다음에 온 낱말이 한 가지뿐이라 그 글을 그대로 따라 쓰게 됩니다. ${int(COPY.times)}편을 쓰게 했더니 쓴 낱말의 ${per(OLDS[4][1])}가 베낀 구간에 들었습니다.`,
		check: '‘앞에서 볼 낱말’을 4개로 옮기고 회색 구간이 얼마나 되는지 보세요.'
	}}
	change={{ from: 'topic-model', text: '한 글에 함께 나왔는지가 아니라, 바로 뒤에 어떤 낱말이 왔는지를 셉니다.' }}
	tries={[
		{ title: '앞말을 보지 않고 쓰기', look: '‘딸기를’ 뒤에 ‘를’이 또 나왔습니다. 많이 나온 낱말을 차례 없이 뽑아 놓을 뿐이라 문장이 되지 않습니다. 어느 낱말을 눌러도 아래 표의 횟수는 그대로입니다.', run: () => set({ n: 1, seed: SEED, at: 5 }) },
		{ title: '두 글이 이어 붙은 자리', look: '배가 아픈 사람은 예은이인데 할머니는 도윤이의 배를 만져 주십니다. ‘아팠다. 할머니가’ 다음 자리는 두 곳으로, 하나에는 ‘예은이’, 하나에는 ‘도윤이’가 왔습니다. 여기서 120번 글을 떠나 126번 글로 넘어갔습니다.', run: () => set({ n: 5, seed: 411, at: 20 }) },
		{ title: '배운 글에 없는 말로 시작하기', look: '‘펭귄’은 배운 글에 없는 낱말입니다. ‘펭귄이 빵을’도 ‘이 빵을’도 셀 것이 없어 ‘빵을’까지 줄이고서야 3곳을 찾았습니다.', run: () => set({ ask: '펭귄이 빵을', n: 5, seed: 2, at: 5 }) },
		{ title: '잃어버린 우산 찾기', look: '우산을 잃어버린 사람은 민수인데, 예은이가 찾아다니고 목도리가 나옵니다. ‘함께 찾아 주셨다.’ 뒤에 온 낱말은 ‘마침내’, ‘연필’, ‘목도리’뿐이라 우산은 뽑힐 수 없습니다. GPT 편에서 같은 말로 시작해 견주어 보세요.', run: () => set({ ask: '민수는 노란 우산을 잃어버렸다.', n: 5, seed: 19, at: 26 }) }
	]}
	data="{STORY_SOURCE}. 배운 이야기 {LEARNED.length}편과 떼어 둔 이야기 {KEPT.length}편."
	pre="그래프와 예상하기 답의 비율(n마다 {int(COPY.times)}편을 쓰게 하고, 떼어 둔 이야기에서 다음 낱말을 {int(EXAM.all)}번 맞혀 본 결과), 기준을 바꾸었을 때의 비율, 떼어 둔 이야기에서 배운 글과 겹친 비율"
>
	{#snippet intro()}
		<p>짧은 이야기 {LEARNED.length}편을 낱말로 나누어 두었습니다. 글을 이어 쓸 때마다 바로 앞의 몇 낱말(앞말)이 똑같은 자리를 모두 찾아, 그 뒤에 온 낱말 하나를 뽑아 붙입니다. 뜻은 모른 채 횟수만 셉니다.</p>
	{/snippet}

	{#snippet stage()}
		<label class="ask"><span>시작하는 말</span><input type="text" value={ask} oninput={(e) => { ask = e.currentTarget.value; rewrite(); }} maxlength="40" spellcheck="false" autocomplete="off" placeholder="비워 두면 첫 낱말부터 씁니다" /></label>

		<div class="board">
			<p class="cap up">{n === 1 ? '앞말을 보지 않고 쓴 글' : `앞의 ${DIGITS[n - 2]} 낱말을 보고 쓴 글`}<small>낱말을 누르면 그 자리에서 무엇을 셌는지 아래에 나옵니다</small></p>
			<div class="text">
				<Passage {items} size={23} room={19} label="쓴 글. 낱말을 고르면 그 자리에서 무엇을 셌는지 아래에 나옵니다" can={(_, k) => k + 1 >= given} picked={(_, k) => k + 1 === pos} onpick={(_, k) => { run.pause(); at = k + 1; }} css={wash}>
					{#snippet under(w)}{#if w.over}<i class={['over', { gone: w.over === 2, on: w.bond }]}></i>{/if}{#if w.span}<i class={['band', { on: w.tie }]}></i>{/if}{#if w.tag}<small class="tag">{w.tag}번 글</small>{/if}{/snippet}
					{#snippet tail()}{#if !full}<span class="slot">?</span>{:else if ids[ids.length - 1] !== EOS}<span class="cut">…</span>{/if}{/snippet}
				</Passage>
			</div>

			<div class="low">
				<p class="cap">{where} <b class="num">{int(total)}곳</b><small>{#if look.used < look.want}{lost}{:else if total > ROWS}다음 낱말 {int(counts.length)}가지를 많은 것부터 한 곳씩. 누르면 그 낱말로 이어 씁니다{:else}줄을 누르면 그 낱말로 이어 씁니다{/if}</small></p>
				<ol>
					{#each rows as r (r.q)}
						<li class={{ head: r.head }}><button type="button" class={{ on: r.id === drawn }} onclick={() => choose(r.id)}>
							<span class="no num">{r.doc}번 글</span>
							<span class="l"><span>{r.left}{#if look.used}<b>{#if r.top}<small>첫머리</small>{/if}{r.seen}</b>{/if}</span></span>
							<span class="r"><b class={{ stop: r.id === EOS }}>{name(r.id)}</b><span>{r.right}</span></span>
							{#if r.head}<span class="lane"><i style:width="{((r.n / total) * 100).toFixed(1)}%"></i></span><span class="n num">{int(r.n)}곳 <span>{share(r.n / total)}</span></span>{/if}
						</button></li>
					{/each}
				</ol>
				{#each sources as o (o.doc)}
					<div class={{ from: true, other: !o.here }}>
						<p class="cap">{o.doc}번 글 ‘{o.plot}’<small>회색 {o.long}낱말이 위에 쓴 글과 똑같습니다</small></p>
						<p class="story">{#each o.parts as p, k (k)}<span class={p.kind || undefined}>{p.text}</span>{/each}</p>
					</div>
				{/each}
			</div>
		</div>
	{/snippet}

	{#snippet controls()}
		<Player {run} play={full ? '새로 쓰기' : '이어 쓰기'} step="한 낱말" reset="시작하는 말만" always />
		<Slider label="앞에서 볼 낱말" bind:value={n} min={1} max={5} f={(v) => `${v - 1}개 (n = ${v})`} onchange={() => rewrite()} />
	{/snippet}

	{#snippet now()}
		<p>{#if n === 1}앞말을 보지 않으니 배운 낱말 <b class="num">{int(total)}곳</b>을 모두 셉니다. 그래서 어느 자리에서나 센 수가 같습니다.{:else if !look.used}{lost}. 그래서 배운 낱말 <b class="num">{int(total)}곳</b>을 모두 셉니다.{:else if look.used < look.want}{look.want < pos ? '' : '글 첫머리의 '}‘{wide}’ 다음 자리는 배운 글에 없습니다. 앞말을 ‘{phrase}’{jo(phrase, '으로')} 줄여 <b class="num">{int(total)}곳</b>을 찾았습니다.{:else}{josa(where, '은')} 배운 글에 <b class="num">{int(total)}곳</b> 있습니다.{/if} {verdict}</p>
		{#if made}
			<p>이어 쓴 {made}낱말{#if !old}{' '}가운데 배운 글과 {LEAST}낱말 이상 똑같은 구간은 없습니다.{:else if old === made && spans.length === 1}이 모두 <b>{longest.doc + 1}번 글과 똑같습니다.</b>{:else if old === made}이 <b>모두 베낀 구간에 듭니다.</b>{#if pasted > 1}{' '}배운 글 {pasted}편을 이어 붙인 셈입니다.{/if}{:else}{' '}가운데 <b class="num">{old}낱말({pct(old / made)})</b>이 베낀 구간에 듭니다. 가장 긴 구간은 {longest.doc + 1}번 글과 같은 {longest.long}낱말입니다.{/if}</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>배운 글에서 지금 앞말과 <b>똑같은 자리를 모두 찾습니다.</b> 그 가운데 한 곳을 제비로 뽑아, 바로 뒤에 온 낱말을 이어 씁니다. 많이 나온 낱말일수록 자주 뽑힙니다. 조사와 마침표, 글의 끝도 한 낱말로 칩니다.</p>
		<p>앞말에 다음 낱말을 더한 길이가 <M t={itex`n`} />입니다. 앞의 두 낱말을 보면 세 낱말짜리 덩어리를 세는 셈이라 <span class="nb">3-gram</span>이라고 부릅니다. 이렇게 앞말을 보고 다음 낱말의 확률을 내는 것을 <b>언어 모델</b>이라고 합니다.</p>
		<p>앞말이 배운 글에 한 번도 없으면 셀 것이 없습니다. 이때는 먼 쪽부터 한 낱말씩 줄여, 나온 적이 있는 앞말로 물러납니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\model{P(w\mid h)}=\frac{c(h,w)}{c(h)}`} say="앞말 에이치 다음에 낱말 더블유가 올 확률은, 에이치 뒤에 더블유가 온 횟수를 에이치가 나온 횟수로 나눈 값">
			<M t={itex`h`} />는 앞말, 곧 앞의 <M t={itex`n-1`} />낱말이고 <M t={itex`w`} />는 다음 낱말입니다. <M t={itex`c(h)`} />는 앞말이 배운 글에 나온 횟수, <M t={itex`c(h,w)`} />는 그 뒤에 <M t={itex`w`} />가 온 횟수입니다.
		</Formula>
		<Formula html={tex`\frac{\live{a}{2}}{\live{b}{10}}=\model{\live{p}{0.200}}`} live={{ a: int(picked.n), b: int(total), p: fmt(picked.n / total, 3) }} say="지금 고른 자리에서 센 횟수를 넣은 식">
			지금 고른 자리에서 {look.used ? `‘${phrase}’ 뒤에` : '배운 글 전체에'} {call(picked.id, '이')} 온 횟수를 넣었습니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="n에 따라 처음 보는 글의 다음 낱말을 맞힌 비율과, 쓴 글에서 베낀 구간의 비율" series={[{ name: '처음 보는 글에서 맞힌 비율', data: HITS, tone: 'model' }, { name: '베낀 비율', data: OLDS, tone: 'ink' }]} x={[1, 5]} y={[0, 100]} height={240} xlabel="n (앞에서 볼 낱말 수 + 1)" fx={(v) => (Number.isInteger(v) ? String(v) : '')} fy={per} vline={{ at: n, text: `n = ${n}` }} />
		<p class="more">떼어 둔 이야기 {KEPT.length}편에서 가장 많이 온 낱말을 답으로 내게 했습니다. 앞의 한 낱말만 보아도 다음 낱말의 {per(HITS[1][1])}를 맞히고, 두 낱말을 보면 {per(HITS[2][1])}를 맞힙니다. 그 뒤로는 조금씩만 오르는데 베낀 비율은 {per(OLDS[2][1])}에서 {per(OLDS[4][1])}로 뜁니다.</p>
		<p class="more">베꼈다고 치는 {LEAST}낱말은 여기서 정한 기준입니다. {BAR.low}낱말만 똑같아도 베꼈다고 치면 두 낱말을 볼 때도 {per((BAR.two / COPY.made[2]) * 100)}가 되고, {BAR.high}낱말로 높이면 네 낱말을 볼 때 {per((BAR.four / COPY.made[4]) * 100)}로 내려갑니다.</p>
	{/snippet}

	{#snippet limit()}
		<p>문장이 매끄러운 것은 뜻을 알아서가 아니라, 배운 글을 조각째 옮겨서입니다. 그래서 몇 낱말 앞에 나온 이름도 잊습니다. 앞말을 모두 보고 확률을 계산하는 방법은 GPT 편에서 봅니다.</p>
		<p>앞말이 길면 처음 보는 앞말도 많아집니다. 낱말 {FOUR.words}가지로 만들 수 있는 네 낱말짜리 앞말은 약 1,400억 가지인데, 배운 글에는 {int(FOUR.kinds)}가지만 나옵니다. 그래서 글을 되도록 많이 모읍니다. 구글이 2006년에 공개한 자료는 웹에서 모은 약 1조 낱말을 다섯 낱말 덩어리까지 센 것입니다.</p>
		<p>여기 이야기들은 정해진 틀로 지어 같은 문장이 자주 나옵니다. 맞힌 비율도 베낀 비율도 그만큼 높습니다. 배우지 않고 떼어 둔 이야기에서도 낱말의 {per((NEW.old / NEW.all) * 100)}가 배운 글과 {LEAST}낱말 이상 똑같은 구간에 듭니다.</p>
	{/snippet}

	{#snippet history()}
		<p>1948년 섀넌이 통신을 수학으로 다룬 논문에서, 앞의 글자나 낱말을 보고 다음 것을 고르는 방식으로 영어를 흉내 냈습니다. 횟수를 표로 만드는 대신, 책을 아무 데나 펴서 앞 글자가 나올 때까지 읽고 그다음 글자를 적는 일을 되풀이했습니다. 그보다 앞서 1913년에는 마르코프가 『예브게니 오네긴』의 글자를 세어 앞뒤 글자의 관계를 살폈습니다.</p>
	{/snippet}
</Sim>

<style>
	.ask { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; margin-bottom: 12px; font-size: 15px; font-weight: 600; }
	input { flex: 1 1 260px; min-width: 0; height: 40px; padding: 0 12px; border: 1px solid var(--rule2); border-radius: 3px; background: var(--paper); font-size: 16px; font-weight: 500; }
	input:hover, input:focus { border-color: var(--hand); }
	.cap { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 8px; margin: 0 0 8px; font-size: 15px; font-weight: 600; line-height: 1.4; }
	.up { margin-bottom: 13px; }
	.cap small { font-size: 13px; font-weight: 400; color: var(--ink2); }

	.text, .low { --k-hand: color-mix(in oklab, var(--hand) 16%, var(--paper)); --k-old: color-mix(in oklab, var(--ink3) 26%, var(--paper)); --k-fresh: var(--model-wash); }
	.text { --rows: 3; }
	.over, .band, .tag { position: absolute; left: 0; right: 0; }
	.over { top: -5px; height: 3px; background: var(--hand); }
	.gone { background: repeating-linear-gradient(90deg, var(--hand) 0 4px, transparent 4px 8px); }
	.band { top: calc(100% - var(--under)); height: 4px; background: var(--ink2); }
	.band.on, .over.on { right: -0.32em; }
	.tag { right: auto; top: calc(100% - var(--under) + 5px); z-index: 2; font-size: 12px; font-weight: 500; line-height: 14px; white-space: nowrap; color: var(--ink2); }
	.cut { color: var(--ink3); }
	.slot { display: inline-block; padding: 0 0.4em; border: 2px dashed var(--hand); line-height: 1.2; color: var(--ink3); }

	.board { min-height: 506px; }
	.text { clip-path: inset(-12px -3px -6px -6px); }
	.low { margin-top: 10px; }
	ol { list-style: none; margin: 0; padding: 0; }
	li { border-top: 1px solid transparent; }
	li.head { border-color: var(--rule); }
	li button { display: grid; grid-template-columns: 58px minmax(0, 1.15fr) minmax(0, 1fr) 120px 96px; align-items: center; width: 100%; height: 25px; padding: 0; border: 0; background: none; text-align: left; font-size: 15px; line-height: 1.35; cursor: pointer; }
	li button:hover .r b { text-decoration: underline; text-underline-offset: 0.2em; }
	.no { font-size: 13px; color: var(--ink2); }
	.l, .r { overflow: hidden; text-overflow: ellipsis; white-space: pre; color: var(--ink2); }
	.l { direction: rtl; text-align: right; }
	.l > span { direction: ltr; unicode-bidi: isolate; }
	.l b, .r b { padding: 1px 2px; font-weight: 600; color: var(--ink); }
	.l b { background: var(--k-hand); }
	.l b small { margin-right: 4px; font-size: 12px; font-weight: 400; color: var(--ink2); }
	.r { margin: 0 14px 0 3px; }
	.r b { background: var(--model-wash); }
	.on .r b { box-shadow: inset 0 0 0 2px var(--hand); }
	.r .stop { color: var(--ink2); }
	.lane { height: 13px; background: linear-gradient(var(--rule2), var(--rule2)) left / 1px 100% no-repeat; }
	.lane i { display: block; height: 100%; background: var(--model); }
	.n { text-align: right; }
	.n span { display: inline-block; min-width: 2.9em; color: var(--ink2); }
	.from { margin-top: 16px; }
	.from .cap { margin-bottom: 4px; }
	.story { margin: 0; font-size: 16px; line-height: 1.7; color: var(--ink2); }
	.story .old { background: var(--k-old); color: var(--ink); }
	.story .here { position: relative; z-index: 1; background: var(--hand-wash); box-shadow: 0 0 0 2px var(--hand); color: var(--ink); }
	.nb { white-space: nowrap; }
	.more { margin: 10px 0 0; font-size: 15px; line-height: 1.65; color: var(--ink2); }
	@media (max-width: 640px) {
		.text { --rows: 4; }
		.board { min-height: 720px; }
		.other { display: none; }
		li button { grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr) 40px 42px; height: 34px; }
		.no, .n span { display: none; }
	}
</style>
