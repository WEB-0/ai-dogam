<script lang="ts">
	import { Sim, Plot, Handle, Player, Choice, Btn, Bars, Chart, Formula, M, Runner, tex, itex, fmt, pct, josa, mark, arrow, type Scale } from '#kit';
	import { GROUPS } from '../../worlds/words/corpus';
	import { BAD, GOOD, TRIED } from '../../worlds/words/analogies';
	import { KINDS, SOURCE, WORDS, indexOf, mix, nearest, plane, vec } from '../../worlds/words/words';
	import Tags from '../../worlds/words/Tags.svelte';
	import type { Tag } from '../../worlds/words/labels';
	import { Flat, LINES, NOUNS, TOPICS, WINDOW, has, rewrite, teamOf, type Line, type Look, type Team } from './algo';

	let mode = $state<'small' | 'big'>('small');

	/* ── 적은 글로 직접 배우기 ── */
	const SEED = 52, LAP = 60, TONES = ['c1', 'c2', 'c3', 'c4'] as const;
	/** 무리마다 자리를 빌려줄 낱말 하나 */
	const SEATS: Record<Team, string> = { 동물: '강아지', 음식: '사과', 탈것: '기차', 옷: '모자' };
	const start = new Flat(SEED), first = start.look(), vocab = start.vocab;
	let net = $state.raw(start);
	let pick = $state('사과'), seat = $state('');
	let hist = $state.raw<Look[]>([first]);
	let since = 0, beat = 0;
	let turned = $state<number | null>(null);
	let epochs = $state(0);
	/** 재생하지 않고 손으로 점을 옮겼나 */
	let touched = $state(false);
	/** 지금 보이는 문장과, 그 안에서 짚은 곁 낱말 */
	let line = $state(0), side = $state(0);
	let fakes = $state.raw<readonly number[]>([]);
	let odds = $state(0), dot = $state.raw<number[]>([0, 0, 0, 0]);

	const now_ = $derived(hist[hist.length - 1]);
	const lines = $derived(rewrite(pick, seat).filter((l) => has(l, pick)));
	/** 문장에서 고른 낱말의 곁(앞뒤 두 낱말). 드문 낱말을 뺀 뒤에 센다 */
	function besides(l: Line): number[] {
		const kept = l.flatMap((b, i) => (net.index.has(b.base) ? [i] : [])), me = kept.findIndex((i) => l[i].base === pick);
		return kept.filter((_, k) => k !== me && Math.abs(k - me) <= WINDOW);
	}
	const beside = $derived(lines[line] ? besides(lines[line]) : []);
	const mate = $derived(lines[line]?.[beside[side]]?.base ?? '');
	/** 짚은 짝의 숫자를 그때의 벡터에서 읽는다 */
	function read() {
		const c = net.index.get(pick)!, o = net.index.get(mate); if (o === undefined) return;
		fakes = net.seen.findLast((s) => s.context === o)?.fakes ?? net.fakes(o);
		odds = net.guess(c, o); dot = [net.V[2 * c], net.V[2 * c + 1], net.U[2 * o], net.U[2 * o + 1]];
	}
	function next() { if (side + 1 < beside.length) side++; else { side = 0; line = (line + 1) % lines.length; } }
	read();

	const run = new Runner({
		rate: 16,
		step() {
			net.sweep(net.index.get(pick)!); epochs++; since++;
			hist = [...hist, net.look()];
			if (++beat % 14 === 0) next();
			read();
			return since < LAP;
		},
		reset() { net = new Flat(SEED); if (seat) net.teach(rewrite(pick, seat)); hist = [net.look()]; epochs = 0; since = 0; beat = 0; turned = null; line = 0; side = 0; touched = false; read(); }
	});
	const again = () => { since = 0; run.done = false; run.play(); };
	/** 고른 낱말을 다른 낱말 자리에 넣고 이어서 배운다 */
	function sit(to: string) { seat = to; net.teach(rewrite(pick, to)); line = 0; side = 0; if (epochs) turned = epochs; read(); again(); }
	function choose(w: string) { if (w === pick) return; const back = !!seat; pick = w; seat = ''; line = 0; side = 0; turned = null; if (back) net.teach(LINES); net.seen = []; read(); if (back && epochs) again(); }
	/** 문장 하나만 열 번 배운다 */
	function drill(i: number) { run.pause(); touched = true; line = i; side = 0; net.drill(lines[i], 10, net.index.get(pick)!); hist = [...hist.slice(0, -1), net.look()]; read(); }
	function drag(p: { x: number; y: number }) { run.pause(); touched = true; const i = net.index.get(pick)! * 2; net.V[i] = p.x; net.V[i + 1] = p.y; hist = [...hist.slice(0, -1), net.look()]; read(); }

	const seats = $derived([{ value: '', label: '원래대로' }, ...TOPICS.filter((t) => t !== teamOf(pick)).map((t) => ({ value: SEATS[t], label: SEATS[t] }))]);
	const team = $derived((seat ? teamOf(seat) : teamOf(pick))!);
	const near = $derived(now_.close(pick)), tidy = $derived(now_.tidy(pick, team));
	const curves = $derived(TOPICS.map((t, k) => ({ name: t, tone: TONES[k], data: hist.map((h) => h.reach(pick, t)) })));

	/* 지도 */
	const MID = [0.5, -0.05], HALF = 2.55, AS = 1.26;
	/** 오래 배우면 점들이 바깥으로 퍼진다. 그림을 벗어날 만큼 퍼지면 그만큼 넓게 본다 */
	const wide = $derived(HALF * Math.max(1, ...vocab.map((w) => { const [x, y] = now_.at(w); return Math.max(Math.abs(x - MID[0]) / AS, Math.abs(y - MID[1])) / (HALF * 0.94); })));
	const X = $derived<[number, number]>([MID[0] - wide * AS, MID[0] + wide * AS]), Y = $derived<[number, number]>([MID[1] - wide, MID[1] + wide]);
	const px = (s: Scale, w: string) => { const [x, y] = now_.at(w); return { x: s.x(x), y: s.y(y) }; };
	const dotsOf = (s: Scale) => vocab.map((w) => ({ ...px(s, w), r: w === pick ? 9 : teamOf(w) ? 5 : 3 }));
	const loud = $derived(new Set([mate, ...fakes.map((i) => vocab[i])]));
	function tagsOf(s: Scale): Tag[] {
		const size = s.w < 460 ? 12.5 : 14, words = [pick, mate, ...[...loud].filter((w) => w !== mate), ...NOUNS.filter((w) => !loud.has(w))].filter((w, i, a) => w && a.indexOf(w) === i);
		return words.map((w) => ({ id: w, text: w, ...px(s, w), r: w === pick ? 10 : 5, size: w === pick ? size + 2 : size, look: w === pick ? 'hand' : w === mate ? 'main' : teamOf(w) ? 'plain' : 'soft' }));
	}
	function draw(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, a = px(s, pick);
		g.lineWidth = 1; g.strokeStyle = c.rule; g.beginPath(); g.moveTo(s.x(0), s.t); g.lineTo(s.x(0), s.b); g.moveTo(s.l, s.y(0)); g.lineTo(s.r, s.y(0)); g.stroke();
		g.lineWidth = 1.6; g.strokeStyle = c.err; g.setLineDash([5, 5]);
		for (const f of fakes) { const b = px(s, vocab[f]); g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); }
		g.setLineDash([]);
		if (mate) { const b = px(s, mate); g.lineWidth = 3; g.strokeStyle = c.model; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); }
		for (const w of vocab) {
			if (w === pick) continue;
			const p = px(s, w), t = teamOf(w), k = t ? TOPICS.indexOf(t) : -1;
			if (k < 0) mark(g, p.x, p.y, 3, c.ink3, c.paper);
			else mark(g, p.x, p.y, 5.5, c[TONES[k]], c.paper, (['dot', 'tri', 'square', 'diamond'] as const)[k]);
		}
	}
	function tap(p: { x: number; y: number }) { const [w, far] = NOUNS.map((v): [string, number] => { const [x, y] = now_.at(v); return [v, Math.hypot(x - p.x, y - p.y)]; }).sort((a, b) => a[1] - b[1])[0]; if (far < wide * 0.16) choose(w); }

	/* ── 많은 글로 배운 벡터로 셈하기 ── */
	let qa = $state('왕'), qb = $state('남자'), qc = $state('여자');
	const sumOf = $derived(!!qb || !!qc), used = $derived([...new Set([qa, qb, qc].filter(Boolean))]);
	/** 같은 낱말을 빼기만 하면 남는 것이 없다 */
	const gone = $derived(qa === qb && !qc);
	const goal = $derived(mix([[qa, 1], ...(qb ? [[qb, -1] as const] : []), ...(qc ? [[qc, 1] as const] : [])]));
	const ranks = $derived(gone ? [] : nearest(goal, 7).filter(([i]) => sumOf || WORDS[i].w !== qa).slice(0, 6).map(([i, v]) => ({ w: WORDS[i].w, v, mine: used.includes(WORDS[i].w) })));
	const answers = $derived(ranks.filter((r) => !r.mine));
	const note = $derived(sumOf ? [...GOOD, ...BAD].find((q) => q.a === qa && q.b === qb && q.c === qc)?.note : WORDS[indexOf(qa)].weird?.note);
	const flat = $derived.by(() => {
		if (gone) return { at: new Map([[qa, [0, 0] as [number, number]]]), end: [0, 0] as [number, number], kept: 0, x: [-AS, AS] as [number, number], y: [-1, 1] as [number, number] };
		const words = [...used, ...answers.slice(0, sumOf ? 4 : 6).map((r) => r.w)], p = plane(words), at = new Map(words.map((w, i) => [w, p.xy[i]] as const));
		/* 화살표는 길이를 맞추기 전의 셈으로 그린다. 그래야 두 화살표의 방향과 길이가 같다 */
		const sum = Float32Array.from(vec(qa), (v, d) => v - (qb ? vec(qb)[d] : 0) + (qc ? vec(qc)[d] : 0)), end = p.at(sum);
		const all = [...at.values(), ...(sumOf ? [end] : [])], xs = all.map((q) => q[0]), ys = all.map((q) => q[1]);
		const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2, h = Math.max((Math.max(...ys) - Math.min(...ys)) / 2, (Math.max(...xs) - Math.min(...xs)) / 2 / AS, 0.2) * 1.3;
		return { at, end, kept: p.kept, x: [cx - h * AS, cx + h * AS] as [number, number], y: [cy - h, cy + h] as [number, number] };
	});
	function drawSum(g: CanvasRenderingContext2D, s: Scale) {
		const c = s.c, to = (q: readonly number[]): [number, number] => [s.x(q[0]), s.y(q[1])];
		if (sumOf && !gone) {
			const o = qb ? flat.at.get(qb)! : null, a = flat.at.get(qa)!;
			if (o) arrow(g, ...to(o), ...to(a), c.ink3, 2.2, 9);
			if (qc) arrow(g, ...to(flat.at.get(qc)!), ...to(flat.end), c.model, 2.8, 10);
			g.beginPath(); g.arc(...to(flat.end), 9, 0, 7); g.strokeStyle = c.model; g.lineWidth = 2; g.stroke();
		}
		for (const [w, q] of flat.at) { const mine = used.includes(w); mark(g, ...to(q), mine ? 7 : 5, mine ? c.hand : w === answers[0]?.w ? c.model : c.ink3, c.paper); }
	}
	const sumTags = (s: Scale): Tag[] => [...flat.at].map(([w, q]) => ({ id: w, text: w, x: s.x(q[0]), y: s.y(q[1]), r: used.includes(w) ? 7 : 6, size: used.includes(w) || w === answers[0]?.w ? 16 : 14, look: used.includes(w) ? 'hand' : w === answers[0]?.w ? 'main' : 'plain' }));
	const sumDots = (s: Scale) => [...flat.at.values(), flat.end].map((q) => ({ x: s.x(q[0]), y: s.y(q[1]), r: 7 }));

	/** ‘다른 셈 보기’가 차례로 보여 줄 셈. 되는 것 사이에 안 되는 것을 섞는다 */
	const SHOW = [GOOD[1], GOOD[6], BAD[0], GOOD[12], GOOD[13], BAD[1], GOOD[10], BAD[6], GOOD[5], GOOD[11], BAD[5], GOOD[0]];
	let shown = -1;
	function ask(a: string, b = '', c = '') { run.pause(); mode = 'big'; qa = a; qb = b; qc = c; }
	function other() { shown = (shown + 1) % SHOW.length; const q = SHOW[shown]; ask(q.a, q.b, q.c); }
	const jo = (w: string, j: Parameters<typeof josa>[1]) => josa(w, j).slice(w.length);
	const expr = $derived(sumOf ? `${qa}${qb ? ` − ${qb}` : ''}${qc ? ` + ${qc}` : ''}` : qa);
</script>

{#snippet words()}
	{#each KINDS as k (k)}<optgroup label={k}>{#each WORDS.filter((d) => d.kind === k) as d (d.w)}<option value={d.w}>{d.w}</option>{/each}</optgroup>{/each}
{/snippet}

<Sim
	legend={mode === 'small'
		? [{ tone: 'c1', text: '동물' }, { tone: 'c2', text: '음식', mark: 'tri' }, { tone: 'c3', text: '탈것', mark: 'square' }, { tone: 'c4', text: '옷', mark: 'diamond' }, { tone: 'model', text: '곁에 나온 낱말: 당긴다', mark: 'line' }, { tone: 'err', text: '아무렇게나 뽑은 낱말: 민다', mark: 'dash' }]
		: [{ tone: 'hand', text: '고른 낱말' }, ...(sumOf ? [{ tone: 'model' as const, text: '계산한 자리', mark: 'ring' as const }] : []), { tone: 'model', text: '가장 가까운 낱말' }]}
	predict={{
		ask: '‘사과’가 나오던 문장을 모두 빼고, ‘기차’가 있던 자리에 ‘사과’를 넣은 문장으로 가르칩니다. 지도에서 ‘사과’는 어디로 갈까요?',
		options: ['음식 낱말 곁에 그대로 있다', '음식과 탈것의 한가운데로 간다', '탈것 낱말 곁으로 간다'],
		answer: 2,
		because: '배울 때 쓰는 단서는 곁에 나온 낱말뿐입니다. ‘타다’나 ‘기다리다’ 같은 말 곁에만 나오면, 먹는 것이라고 짐작할 거리가 하나도 남지 않습니다.',
		check: '‘학습시키기’를 눌러 낱말을 모은 다음, ‘사과’를 넣을 자리로 ‘기차’를 골라 보세요.'
	}}
	tries={[
		{ title: '‘사과’를 ‘기차’ 자리에 넣기', look: '‘역에서 사과를 기다린다’ 같은 문장으로 다시 배웁니다. ‘사과’ 점이 음식을 떠나 탈것 사이로 들어갑니다.', run: () => { mode = 'small'; choose('사과'); if (seat) seat = ''; run.reset(); net.teach(LINES); run.skip(LAP); sit('기차'); } },
		{ title: '‘여름’ 곁의 낱말 보기', look: '가장 가까운 낱말은 반대쪽 계절인 ‘겨울’입니다. ‘여름 방학’과 ‘겨울 방학’처럼 같은 자리에 쓰이기 때문입니다. ‘덥다’를 골라도 맨 위는 ‘춥다’입니다. 가깝다고 뜻이 같은 말은 아닙니다.', run: () => ask('여름') },
		{ title: '왕 − 남자 + 여자', look: '남자에서 왕으로 가는 화살표를 여자에 그대로 댑니다. ‘왕자’, ‘왕비’, ‘여왕’이 차례로 가깝습니다. 계산에 쓴 ‘왕’을 빼지 않으면 ‘왕’이 1위입니다.', run: () => ask('왕', '남자', '여자') },
		{ title: '눈 − 겨울 + 여름', look: '‘비’를 바랐는데 ‘얼굴’이 나옵니다. 내리는 눈과 얼굴의 눈은 글자가 같아 벡터 하나를 함께 씁니다. 그 벡터가 ‘비’나 ‘겨울’보다 ‘얼굴’과 ‘머리’에 훨씬 가깝습니다.', run: () => ask('눈', '겨울', '여름') }
	]}
	data="문장 {LINES.length}개 (직접 만듦, CC0). {SOURCE}"
	pre="많은 글로 배운 낱말 {WORDS.length}개의 벡터, 낱말 계산 {TRIED.n}개의 성적"
>
	{#snippet intro()}
		<p>컴퓨터가 보기에 낱말은 뜻 없는 글자입니다. 사전을 넣어 주는 대신 문장 {LINES.length}개를 주고, 어떤 낱말 곁에 어떤 낱말이 나오는지만 보게 했습니다. 그것만으로 낱말을 지도에 놓습니다.</p>
	{/snippet}

	{#snippet stage()}
		{#if mode === 'small'}
			<div class="two">
				<Plot x={X} y={Y} aspect={AS} axes={false} maxHeight={450} label="낱말 {vocab.length}개를 놓은 지도. 고른 낱말은 {pick}" {draw} onpress={tap} cursor="pointer">
					{#snippet children(s)}
						<Tags {s} tags={tagsOf(s)} dots={dotsOf(s)} glide />
						<Handle {s} x={now_.at(pick)[0]} y={now_.at(pick)[1]} r={8} tone={TONES[TOPICS.indexOf(teamOf(pick)!)]} label={pick} onmove={drag} onend={() => epochs && again()} />
					{/snippet}
				</Plot>
				<div class="side">
					<p class="cap"><select aria-label="문장을 바꿔 가르칠 낱말" value={pick} onchange={(e) => choose(e.currentTarget.value)}>{#each TOPICS as t (t)}<optgroup label={t}>{#each GROUPS[t] as w (w)}<option value={w}>{w}</option>{/each}</optgroup>{/each}</select>{jo(pick, '이')} 나오는 문장 {lines.length}개</p>
					<ol class="lines">
						{#each lines as l, i (l.map((b) => b.text).join(' '))}
							{const at = $derived(besides(l))}
							<li class={{ on: i === line }}><button type="button" onclick={() => drill(i)}>{#each l as b, k (k)}{k ? ' ' : ''}<span class={{ me: b.base === pick, mate: i === line && k === beside[side], by: at.includes(k), rare: !net.index.has(b.base) }}>{b.text}</span>{/each}</button></li>
						{/each}
					</ol>
					<p class="hint">파란 밑줄이 ‘{pick}’의 곁(앞뒤 두 낱말)입니다. 흐린 말은 다섯 번도 나오지 않아 빼고 셉니다. 문장을 누르면 그 문장만 열 번 배웁니다.</p>
				</div>
			</div>
		{:else}
			<div class="ask">
				<select aria-label="첫 낱말" bind:value={qa}>{@render words()}</select><b>−</b>
				<select aria-label="뺄 낱말" bind:value={qb}><option value="">없음</option>{@render words()}</select><b>+</b>
				<select aria-label="더할 낱말" bind:value={qc}><option value="">없음</option>{@render words()}</select>
			</div>
			<div class="two">
				<Plot x={flat.x} y={flat.y} aspect={AS} axes={false} maxHeight={400} label="계산에 나온 낱말을 놓은 평면" draw={drawSum}>
					{#snippet children(s)}<Tags {s} tags={sumTags(s)} dots={sumDots(s)} />{/snippet}
				</Plot>
				<div class="side">
					<p class="cap">‘{expr}’에 가까운 낱말</p>
					{#if gone}<p class="hint">없습니다.</p>{/if}
					<Bars label="{expr}에 가까운 낱말과 가까운 정도" max={1} items={ranks.map((r) => ({ label: r.w, value: r.v, off: r.mine, note: r.mine ? '계산에 쓴 말' : undefined }))} />
					{#if note}<p class="hint">{note}</p>{/if}
				</div>
			</div>
		{/if}
	{/snippet}

	{#snippet controls()}
		{#if mode === 'small'}
			<Player {run} play="학습시키기" step="한 번 훑기" always={touched} />
			<Choice label="‘{pick}’{jo(pick, '을')} 넣을 자리" value={seat} options={seats} onchange={sit} />
		{:else}
			<Btn main onclick={other}>다른 계산 보기</Btn>
		{/if}
		<Choice label="쓸 글" hideLabel bind:value={mode} options={[{ value: 'small', label: '적은 글로 직접 배우기' }, { value: 'big', label: '많은 글로 배운 낱말 계산' }]} onchange={() => run.pause()} />
	{/snippet}

	{#snippet now()}
		{#if mode === 'big'}
			{#if gone}
				<p>‘{qa}’에서 ‘{qa}’&#8288;{jo(qa, '을')} 빼면 남는 것이 없습니다. 방향이 없으니 가까운 낱말도 없습니다.</p>
			{:else if sumOf}
				<p>‘{expr}’의 자리에서 가장 가까운 낱말은 <b>‘{answers[0].w}’</b>입니다(가까운 정도 <b class="num">{fmt(answers[0].v)}</b>). 계산에 쓴 낱말은 답에서 뺐습니다.{#if ranks[0].mine}{' '}빼지 않으면 ‘{ranks[0].w}’&#8288;{jo(ranks[0].w, '이')} 1위입니다.{/if}</p>
			{:else}
				<p>‘{qa}’&#8288;{jo(qa, '과')} 가장 가까운 낱말은 <b>‘{answers[0].w}’</b>, 다음은 ‘{answers[1].w}’입니다(가까운 정도 <b class="num">{fmt(answers[0].v)}</b>, <b class="num">{fmt(answers[1].v)}</b>).</p>
			{/if}
			{#if !gone}<p>숫자 64개짜리 벡터를 평면에 눌러 그려서, 원래 있던 차이의 <b class="num">{pct(flat.kept)}</b>만 보입니다. 순위는 눌러 그리기 전의 숫자로 매깁니다.</p>{/if}
		{:else if !epochs}
			<p>낱말 {vocab.length}개를 아무 데나 흩어 놓았습니다. 색을 칠한 24개 가운데 가장 가까운 이웃이 같은 무리인 것은 <b class="num">{tidy}</b>개입니다. 재생하면 문장을 훑으며 곁에 나온 낱말끼리 당깁니다.</p>
		{:else}
			<p>문장을 모두 <b class="num">{epochs}</b>번 훑었습니다. {#if seat}‘{pick}’&#8288;{jo(pick, '을')} {josa(team, '으로')} 치면{' '}{/if}24개 {#if tidy === 24}<b>모두</b>{:else}가운데 <b class="num">{tidy}</b>개는{/if} 가장 가까운 이웃이 같은 무리입니다. 처음에는 {first.tidy()}개였습니다.</p>
			<p>‘{pick}’&#8288;{jo(pick, '과')} 가까운 낱말은 ‘{near[0][0]}’, ‘{near[1][0]}’입니다.{#if seat}{' '}‘{pick}’&#8288;{jo(pick, '은')} ‘{seat}’ 자리에 넣은 문장으로만 배우고 있습니다.{/if}</p>
		{/if}
	{/snippet}

	{#snippet how()}
		<p>문장에서 낱말 하나를 고르고, 앞뒤로 두 낱말까지를 ‘곁’으로 봅니다. 곁에 나온 낱말과는 두 점을 서로 <b>당기고</b>, 아무렇게나 뽑은 낱말 다섯은 <b>밀어냅니다</b>. 문장을 여러 번 훑으며 이 일만 되풀이합니다. 이렇게 정해진 자리의 숫자 묶음을 낱말 벡터라고 합니다. 여기서는 숫자 두 개라 지도에 바로 찍히고, 실제로는 수백 개를 씁니다.</p>
		<p>‘떡’과 ‘사과’는 어느 문장에도 함께 나오지 않습니다. 그런데도 가까이 모입니다. 둘 다 ‘먹다’에 끌려가기 때문입니다. 무엇이 음식이고 무엇이 탈것인지는 알려 주지 않았습니다. 색은 보기 쉽게 나중에 칠한 것입니다.</p>
	{/snippet}

	{#snippet formula()}
		<Formula html={tex`\begin{aligned}p&=\sigma(\hand{v}\cdot\model{u}-1.61)\\&=\sigma\big(\hand{(\live{a}{0.00},\,\live{b}{0.00})}\cdot\model{(\live{c}{0.00},\,\live{d}{0.00})}-1.61\big)=\live{p}{0.50}\end{aligned}`} live={{ a: fmt(dot[0]), b: fmt(dot[1]), c: fmt(dot[2]), d: fmt(dot[3]), p: fmt(odds) }} say="p는 고른 낱말의 벡터 v와 곁 낱말의 벡터 u를 곱해 더한 값에서 1.61을 빼고, 시그모이드 함수로 0과 1 사이로 바꾼 것">
			p는 ‘<span class="k-hand">{pick}</span>’ 곁에 ‘<span class="k-model">{mate}</span>’{jo(mate, '이')} 나올 만한 정도입니다. <span class="k-hand">v</span>는 ‘{pick}’의 벡터, <span class="k-model">u</span>는 ‘{mate}’의 벡터입니다. 가로끼리, 세로끼리 곱해 더하면 방향이 비슷할수록 커집니다. <M t={itex`\sigma`} />는 어떤 수든 0과 1 사이로 바꿉니다. 1.61은 5의 자연로그(ln 5)로, 우연히 만나는 짝의 곱이 0이 되게 맞춘 값입니다.
		</Formula>
		<Formula html={tex`\hand{v}\leftarrow\hand{v}+0.05\Big[(1-p)\,\model{u_{\text{곁}}}-\sum_{\text{아무 낱말 5개}}p'\,\err{u_{\text{아무}}}\Big]`} say="v에 곁 낱말의 벡터를 1 빼기 p만큼 더하고, 아무렇게나 뽑은 낱말의 벡터를 p만큼 뺀다">
			<span class="k-model">곁에 나온 낱말</span> 쪽으로 다가가고 <span class="k-err">아무렇게나 뽑은 낱말</span>에서 멀어집니다. p′은 뽑은 낱말마다 같은 방법으로 계산한 p이고, 0.05는 한 번에 옮기는 정도입니다. 이미 잘 맞히는 짝은 p가 1에 가까워 거의 움직이지 않습니다. 낱말마다 가운데에 설 때(v)와 곁에 설 때(u)의 벡터가 따로 있고, 지도의 점은 v입니다.
		</Formula>
	{/snippet}

	{#snippet graph()}
		<Chart label="‘{pick}’에서 무리마다의 한가운데까지 거리" series={curves} x={[0, Math.max(LAP, hist.length - 1)]} zero xlabel="문장을 훑은 횟수" ylabel="‘{pick}’에서 무리 한가운데까지 거리" vline={turned === null ? undefined : { at: turned, text: '문장을 바꿈' }} />
	{/snippet}

	{#snippet limit()}
		<p>글자가 같으면 뜻이 달라도 점은 하나뿐이고, 배운 적 없는 낱말에는 자리를 주지 못합니다. 낱말 계산도 자주 빗나갑니다. 계산 {TRIED.n}개를 시험해 보니 바라던 낱말이 1위인 것은 {TRIED.top1}개였습니다.</p>
		<p>여기서 배우는 문장 {LINES.length}개는 같은 낱말이 되풀이되도록 직접 쓴 것이라 이렇게 깔끔하게 모입니다. 많은 글로 배운 벡터는 FastText처럼 글자 조각까지 보고 배운 것이라, 끝 글자가 같은 말도 조금 가까워집니다.</p>
	{/snippet}

	{#snippet history()}
		<p>2013년 구글의 미콜로프와 동료들이 아주 많은 글에서 낱말 벡터를 적은 계산으로 배우려고 Word2Vec을 냈습니다. 낱말 16억 개로 된 자료를 하루 안에 학습했다고 밝혔습니다. 이듬해 나온 GloVe는 문장을 하나씩 읽는 대신, 낱말끼리 곁에 나온 횟수를 모두 센 표에서 벡터를 배웁니다.</p>
	{/snippet}
</Sim>

<style>
	.two { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); gap: 8px 22px; align-items: start; }
	.cap { display: flex; flex-wrap: wrap; align-items: center; margin: 4px 0 8px; font-size: 15px; font-weight: 600; line-height: 1.4; }
	select { height: 36px; padding: 0 6px; border: 1px solid var(--rule2); border-radius: 3px; background: var(--paper); color: var(--hand-ink); font: inherit; font-size: 16px; font-weight: 650; cursor: pointer; }
	select:hover { border-color: var(--hand); }
	.lines { list-style: none; margin: 0; padding: 0; }
	.lines button { width: 100%; min-height: 36px; padding: 3px 8px; border: 0; border-left: 3px solid transparent; background: none; color: var(--ink); text-align: left; font-size: 15px; line-height: 1.4; cursor: pointer; }
	.lines button:hover { background: var(--paper2); }
	.on button { border-left-color: var(--hand); background: var(--paper2); }
	.me { color: var(--hand-ink); font-weight: 700; }
	.by { box-shadow: inset 0 -1px 0 var(--model); }
	.mate { box-shadow: inset 0 -3px 0 var(--model); font-weight: 650; }
	.rare { color: var(--ink3); }
	.hint { margin: 10px 0 0; font-size: 14px; line-height: 1.55; color: var(--ink2); }
	.ask { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; margin-bottom: 10px; font-size: 18px; }
	.ask select { min-width: 6.5em; height: 40px; }
	@media (max-width: 640px) {
		.two { grid-template-columns: minmax(0, 1fr); }
		.ask { gap: 6px; } .ask select { min-width: 0; flex: 1 1 0; }
	}
</style>
